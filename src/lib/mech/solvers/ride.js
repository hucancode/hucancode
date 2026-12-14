// RIDE — a chain of ball-jointed links rides a closed path. The path is the contract
// { total, posAt(s), tangentAt(s) } in rig space (y-up), arc-length parameterised;
// the spine's balls are chord-marched along it at the exact pitches the assembly
// reports, so every stud lands in its socket.
import { buildSpline } from "../../math/curve.js";
import { vSub, vLen, vNorm, vCross } from "../../math/mat3.js";

// buildSpline (math/curve.js) speaks {x,y,z}; the rig speaks [x,y,z] arrays —
// adapt, keeping the { total, posAt, tangentAt } contract (marchBack bisects
// through posAt). curve.tan already returns a unit vector.
export function rideLoop(pts) {
  const c = buildSpline(pts.map(([x, y, z]) => ({ x, y, z })));
  return {
    total: c.total,
    posAt: (s) => {
      const p = c.pos(s);
      return [p.x, p.y, p.z];
    },
    tangentAt: (s) => {
      const t = c.tan(s);
      return [t.x, t.y, t.z];
    },
  };
}

// walk BACKWARD along the loop from s until the CHORD to the anchor equals
// dist — chord, not arc, so a rigid part spans its two pivots exactly. Since
// the loop is arc-length parameterised, chord(k) <= k, so the crossing sits at
// k >= dist: bracket from there instead of scanning from zero.
function marchBack(loop, s, dist) {
  if (dist <= 1e-9) return s;
  const anchor = loop.posAt(s);
  const chord = (k) => vLen(vSub(loop.posAt(s - k), anchor));
  let lo = dist;
  if (chord(lo) >= dist - 1e-9) return s - lo; // straight run: chord == arc
  const cap = loop.total * 0.5;
  let hi = lo,
    step = Math.max(dist * 0.25, loop.total / 1500);
  while (hi < cap) {
    hi = Math.min(cap, hi + step);
    if (chord(hi) >= dist) break;
    step *= 2;
  }
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (chord(m) < dist) lo = m;
    else hi = m;
  }
  return s - (lo + hi) / 2;
}

// orthonormal frame with local +Z aligned to z, +Y as up as possible
// (columns X, Y, Z)
function frameFromZ(z) {
  const Z = vNorm(z);
  let X = vCross([0, 1, 0], Z);
  if (vLen(X) < 1e-4) X = vCross([1, 0, 0], Z); // tangent went vertical
  X = vNorm(X);
  const Y = vCross(Z, X);
  return [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]];
}

// SPINE — one free bone per ball, the chain chord-marched along the ride path from
// the head anchor. `loop` is a ride path { total, posAt(s), tangentAt(s) } in RIG
// SPACE (y-up); `o.offset` (0..1) slides the figure along it.
export function spineOnPath(o, d, { spine, tailChord }, loop) {
  // spine pivots, chord-marched backward from the head anchor
  const sList = [(((o.offset % 1) + 1) % 1) * loop.total];
  for (const x of spine) sList.push(marchBack(loop, sList.at(-1), x.pitch));
  const piv = sList.map((s) => loop.posAt(s));
  const qTail = loop.posAt(marchBack(loop, sList.at(-1), tailChord));

  // world frame per chain link: +Z = the forward chord from its own pivot to
  // the NEXT pivot down the chain (piv[i] -> piv[i+1] runs tailward)
  const frames = [frameFromZ(loop.tangentAt(sList[0]))]; // head
  for (let i = 1; i < piv.length - 1; i++)
    frames.push(frameFromZ(vSub(piv[i], piv[i + 1])));
  frames.push(frameFromZ(vSub(piv.at(-1), qTail))); // tail

  // setPartWorld takes the PART frame the curve wants and handles the seating
  // (seatRᵀ) and the bone's own rest rotation, so the solver only thinks about
  // part frames.
  d.root.set({ offset: piv[0], rot: frames[0] }); // the root part sits square on its bone
  spine.forEach((x, i) => d.setPartWorld(x.name, 0, frames[i + 1]));
}
