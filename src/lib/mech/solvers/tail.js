// TAIL — a tree of links hanging off a moving root, each on a spring: every step,
// a link's tip is pulled toward its rest (the way its rest pose points, as the
// root carries it, from where its parent's end is now) against a damper on how
// fast it swings about its start, as a joint's friction would, then held
// at its length from the parent's end, its speed then however far it went, so a
// link carried along by its parent keeps going when the parent stops; pushed in
// toward its start, it buckles. The state is in the world, so the root's every
// move drags the tree: links fall behind as it speeds up, carry on as it slows,
// swing round it when it stops, and each pulls the ones after it along.
//
// A link points down its frame's -Z and turns off its parent's frame by pitch
// (about X, all the way round) then yaw (about Y, to either side). The tree is given as arrays, one entry per link, parents
// before children:
//   parent     the link it hangs from (-1: the root)
//   offset     where it starts, from its parent's end, in its parent's frame
//   length
//   yaw, pitch its rest turn off its parent
//   stiffness  the spring, per second squared
//   damping    the damping ratio of its swing about its start: 1 settles
//              without overshoot, less rings
//   limit      how far it can turn, any way, off its rest on its parent as the
//              parent has turned
//   buckle     how much of a push down the link, toward its start, turns into a
//              swing (the way it already swings) instead of being lost to its length
// `rootAt(τ)` is the root's `{ end, rot, stiffness, damping }` at any time: where
// the tree hangs from, the root's frame, and the multipliers (1 when absent) on
// every spring and on every damping ratio, so the tree can firm up or loosen.
//
// The tree steps by `dt` on one grid of time. `memo` keeps its state between
// calls: a call moving forward goes on from where the last one stopped; one
// going back, or further on than `window`, starts again from rest `window`
// before, which the damping forgets.
import { m3Mul, m3MulV, m3Rot, m3T } from "../../math/mat3.js";

const turnOf = (yaw, pitch) => m3Mul(m3Rot("x", pitch), m3Rot("y", yaw));
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// `v` turned by the least turn that takes unit `a` onto unit `b` (Rodrigues)
const swing = (a, b, v) => {
  const axis = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const sin = Math.hypot(...axis);
  const cos = dot(a, b);
  const u = axis.map((x) => x / (sin || 1));
  const across = [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  return v.map(
    (x, c) => x * cos + across[c] * sin + u[c] * dot(u, v) * (1 - cos),
  );
};

// the links' turns off their parents and their ends in the world at time `t`
export function simulateTail(
  tree,
  rootAt,
  t,
  { dt = 1 / 120, window = 2.5 },
  memo = {},
) {
  const {
    parent,
    offset,
    length,
    yaw,
    pitch,
    stiffness,
    damping,
    limit,
    buckle,
  } = tree;
  const n = parent.length;
  // each link's rest frame, and its reach and offset in the root's frame
  const rest = [];
  for (let k = 0; k < n; k++)
    rest.push(
      m3Mul(
        rest[parent[k]] ?? [1, 0, 0, 0, 1, 0, 0, 0, 1],
        turnOf(yaw[k], pitch[k]),
      ),
    );
  const reach = rest.map((r, k) => m3MulV(r, [0, 0, -length[k]]));
  const lead = offset.map((o, k) =>
    m3MulV(rest[parent[k]] ?? [1, 0, 0, 0, 1, 0, 0, 0, 1], o),
  );
  const startOf = (root, k, end) =>
    add(end[parent[k]] ?? root.end, m3MulV(root.rot, lead[k]));

  // each link's direction, and its rest direction as the root carries it
  const restDir = (root, k) =>
    m3MulV(root.rot, reach[k]).map((x) => x / length[k]);

  // steps fall on one grid of time, so every call walks the same steps
  const last = Math.floor(t / dt);
  const resume = memo.step <= last && last - memo.step <= window / dt;
  const first = resume ? memo.step : last - Math.round(window / dt);
  const root0 = rootAt(first * dt);
  const fresh = () => {
    const end = [];
    for (let k = 0; k < n; k++)
      end.push(add(startOf(root0, k, end), m3MulV(root0.rot, reach[k])));
    return {
      end,
      vel: Array.from({ length: n }, () => [0, 0, 0]),
      dir: reach.map((_, k) => restDir(root0, k)),
      from: end.map((_, k) => startOf(root0, k, end)),
    };
  };
  const { end, vel, dir, from } = resume ? memo : fresh();
  let root = root0;
  for (let step = first + 1; step <= last; step++) {
    root = rootAt(step * dt);
    for (let k = 0; k < n; k++) {
      const start = startOf(root, k, end);
      const target = add(start, m3MulV(root.rot, reach[k]));
      const spring = stiffness[k] * (root.stiffness ?? 1);
      const damper = 2 * Math.sqrt(spring) * damping[k] * (root.damping ?? 1);
      const v = vel[k];
      const e = end[k];
      const was = [...e];
      const carry = start.map((x, c) => (x - from[k][c]) / dt);
      // the end's speed off its start's: the spring pulls it toward rest, the
      // damper resists it (implicitly, so any damping settles, never overshoots)
      const pulled = v.map(
        (x, c) =>
          (x - carry[c] + (target[c] - e[c]) * spring * dt) / (1 + damper * dt),
      );
      // the link is rigid: none of that speed goes along it, and what pushes the
      // end in toward its start buckles it on the way it already swings
      const axis = dir[k];
      const along = dot(pulled, axis);
      const swung = pulled.map((x, c) => x - axis[c] * along);
      const buckled =
        (1 + (Math.max(-along, 0) * buckle[k]) / (Math.hypot(...swung) || 1)) *
        dt;
      const d = axis.map((x, c) => x * length[k] + swung[c] * buckled);
      const radial = d.map((x) => x / Math.hypot(...d));
      // and turns no further than its limit off its rest on its parent as it is
      const carried = restDir(root, k);
      const p = parent[k];
      const rest = swing(
        p < 0 ? carried : restDir(root, p),
        dir[p] ?? carried,
        carried,
      );
      const cos =
        rest[0] * radial[0] + rest[1] * radial[1] + rest[2] * radial[2];
      const off = radial.map((x, c) => x - rest[c] * cos);
      const offLength = Math.hypot(...off) || 1;
      const turned = Math.min(
        Math.acos(Math.max(-1, Math.min(1, cos))),
        limit[k],
      );
      const held = rest.map(
        (x, c) =>
          x * Math.cos(turned) + (off[c] / offLength) * Math.sin(turned),
      );
      dir[k] = held;
      for (let c = 0; c < 3; c++) {
        e[c] = start[c] + held[c] * length[k];
        // the speed is how far the end went, carried along by its start too
        v[c] = (e[c] - was[c]) / dt;
      }
      from[k] = start;
    }
  }

  // each link's turn off its parent: its direction in the parent's frame
  const rot = new Array(n);
  const turn = { yaw: new Float64Array(n), pitch: new Float64Array(n) };
  for (let k = 0; k < n; k++) {
    const frame = rot[parent[k]] ?? root.rot;
    const start = startOf(root, k, end);
    const local = m3MulV(
      m3T(frame),
      [0, 1, 2].map((c) => (end[k][c] - start[c]) / length[k]),
    );
    // the pitch nearest the rest, so a link curled round past its parent stays whole
    const raw = Math.atan2(local[1], -local[2]);
    turn.pitch[k] =
      pitch[k] + Math.atan2(Math.sin(raw - pitch[k]), Math.cos(raw - pitch[k]));
    turn.yaw[k] = Math.atan2(-local[0], Math.hypot(local[1], local[2]));
    rot[k] = m3Mul(frame, turnOf(turn.yaw[k], turn.pitch[k]));
  }
  Object.assign(memo, { step: last, end, vel, dir, from });
  return { ...turn, end };
}
