import { m3Mul, m3MulV, m3Inv, m3AxisAngle, vScale } from "../math/mat3.js";
import { qFromM3, qToM3, qSlerp } from "../math/quat.js";
import { eases } from "../math/ease.js";
import {
  hash01,
  homingParams,
  simulateHoming,
  approachBlend,
  snapIn,
} from "./homing.js";

// ---- ASSEMBLY ANIMATION --------------------------------------------------------
// The figure builds itself in FOUR phases, hierarchically: primitives belong to
// sub-assembly GROUPS (a part body or a joint block — the `group` tag on every
// item), and the groups belong to the figure.
//   1. each primitive FLIES from a scatter point to a standoff near its seat in the
//      group, while the group waits parked far out along its assembly normal
//   2. the primitive SNAPS into that seat — the group is formed
//   3. the formed group launches and HOMES on its moving mount point like a missile
//      (homing.js), in WORLD space, arriving ON the gate fully aligned with the live
//      seat. It banks rigidly along its velocity about its centroid, and levels onto
//      the mount axis as it arrives
//   4. the aligned group SNAPS IN down the live mount normal, gate -> seat
// Flights re-simulate from launch on every call with fixed steps, and all randomness
// is HASHED off group/item indices, so scrubbing the clock replays the same build.
// Distances are RIG UNITS and phase times relative durations — the clock is
// normalized so the last group seats exactly at u = 1, whatever they sum to.
export const BUILD_SECONDS = 6; // wall clock of a full 0 -> 1 build
export const ASSEMBLY = {
  gSpan: 0.7, // group start stagger (chain-ordered, head first)
  pSpan: 0.08, // primitive stagger within its group
  pJit: 0.03, // hashed extra primitive delay
  fly: 0.15, // phase 1 duration (prim flight)
  snap2: 0.1, // phase 2 duration (prim snap into group)
  travel: 0.4, // phases 3+4 duration (group homing flight + snap-in)
  approach: 0.72, // fraction of travel spent flying to the gate (rest = snap-in)
  align: 0.8, // rotation fully matches the live seat by this fraction of the approach
  fadeIn: 0.15, // fraction of the prim flight spent fading it in
  scatter: [12, 24], // prim start distance from its target
  standoff: [0.5, 1.0], // prim pre-snap standoff distance
  gOff: [3.6, 8.4], // group assembling offset along the normal (far)
  revs: [0.75, 1.75], // prim self-spin during flight, revolutions
  dock: [2.4, 5.6], // gate standoff = snap-in run length along the mount normal
  speed: [1.6, 2.2], // homing speed, fraction of the parked distance per approach
  turn: [8, 12], // homing turn rate, radians per approach
  kick: [0.35, 0.8], // launch kick: lateral mix (rest goes outward)
  capture: 0.18, // fraction of the approach spent settling onto the gate
  steps: 96, // fixed integration steps per flight (determinism grid)
};

const Q_ID = [0, 0, 0, 1];

// first-seen group registration + seat-centroid accumulation, shared by
// poseGroups and assembleModel's pass 1 (both walk items in the same order,
// so group indices always line up). Optional hooks let pass 1 fill its extra
// per-group / per-item tables in the same sweep without extra allocations:
// onNew(gi, item, i) fires when a group is first seen, onItem(gi, pi, i) on
// every item (pi = the item's index within its group).
function groupCentroids(arr, onNew = null, onItem = null) {
  const reg = new Map(),
    cen = [],
    cnt = [];
  for (let i = 0; i < arr.length; i++) {
    const it = arr[i];
    let gi = reg.get(it.group);
    if (gi === undefined) {
      gi = reg.size;
      reg.set(it.group, gi);
      cen.push([0, 0, 0]);
      cnt.push(0);
      if (onNew) onNew(gi, it, i);
    }
    if (onItem) onItem(gi, cnt[gi], i);
    const c = cen[gi];
    c[0] += it.t[0];
    c[1] += it.t[1];
    c[2] += it.t[2];
    cnt[gi]++;
  }
  for (let gi = 0; gi < cen.length; gi++)
    cen[gi] = vScale(cen[gi], 1 / cnt[gi]);
  return { reg, cen, cnt };
}

// group seat centroids + assembly normals of a pose (same first-seen group
// order as assembleModel's pass 1). Cached per item-array identity: callers
// cache their ref poses, so each sampled pose is reduced exactly once.
const poseCache = new WeakMap();
function poseGroups(arr) {
  let e = poseCache.get(arr);
  if (e) return e;
  const an = [];
  const { cen } = groupCentroids(arr, (gi, it) => an.push(it.an));
  e = { cen, an };
  poseCache.set(arr, e);
  return e;
}

// quantize a ref-sample time to a 1/64 grid so a whole build touches at most
// ~64 distinct poses — the callers' ref caches absorb the rest
const quant64 = (uu) => Math.round(uu * 64) / 64;

// Animate a dragonModel() item list at build progress u (0 = nothing placed,
// 1 = fully assembled). Returns a NEW item list: items not yet spawned are
// dropped, moving items get displaced m/t and an alpha `a`.
//
// `refFn` (optional) = the ride sampled over build progress, in WORLD space:
// a function (uStart) -> same-order item list, the pose at that progress.
// Phases 1-2 anchor on it (groups form at fixed spots instead of chasing the
// moving body) and the homing flight aims at it (the mount point at each
// moment of the flight). Without it the live items are their own base
// (static body).
export function assembleModel(items, u, refFn = null) {
  if (u >= 1) return items;
  if (u <= 0) return [];
  const A = ASSEMBLY;

  // authored phase times are durations, not fractions of the build — scale
  // the clock so the deepest group's snap-in lands exactly at u = 1 (refFn
  // still speaks build progress 0..1, so its args divide back by T)
  const T = A.gSpan + A.pSpan + A.pJit + A.fly + A.snap2 + A.travel;
  const uu = u * T;

  // ---- pass 1: group the items (first-seen order, stable per build).
  // `depth` = skeleton chain depth (head/root = 0), pose-independent — the
  // build follows the chain, head first. gCen = live seat centroids
  const gOf = new Int32Array(items.length),
    pOf = new Int32Array(items.length);
  const gDepth = [],
    gFirst = [];
  const {
    reg,
    cen: gCen,
    cnt: counts,
  } = groupCentroids(
    items,
    (gi, it, i) => {
      gDepth.push(it.depth);
      gFirst.push(i);
    },
    (gi, pi, i) => {
      gOf[i] = gi;
      pOf[i] = pi;
    },
  );
  const nG = reg.size;
  const maxDepth = Math.max(1, ...gDepth);

  // ---- pass 2: per-group clock + frozen anchor pose. Chain-ordered stagger:
  // same-depth groups (a link's body + its joints, mirrored limbs) start
  // together, children start after their parent link. `anW` = the assembly
  // normal (rig tags it off the link's mating slot) in the anchor pose
  const gd = [],
    gDone = [],
    gRef = [],
    gAnW = [],
    gFar = [];
  for (let gi = 0; gi < nG; gi++) {
    gd.push((gDepth[gi] / maxDepth) * A.gSpan);
    gDone.push(gd[gi] + A.pSpan + A.pJit + A.fly + A.snap2); // group formed
    gRef.push(refFn ? refFn(gd[gi] / T) : null);
    const h = gRef[gi]?.[gFirst[gi]] ?? items[gFirst[gi]];
    gAnW.push(h.an);
    gFar.push(A.gOff[0] + (A.gOff[1] - A.gOff[0]) * hash01(gi, 22));
  }

  // ---- pass 3: flight state, all WORLD space. The parked centroid (anchor
  // pose) is the launch pad; the homing integrator chases the gate off the
  // mount point sampled along the ride; the arrival blend and the snap-in
  // run target the LIVE pose so the landing is exact no matter how the body
  // moved. `gBank` = rigid velocity alignment: the minimal rotation taking
  // the plug axis (-n) onto the current flight direction, eased in over the
  // approach — the group noses along its trajectory and levels onto the
  // mount axis as it arrives at the gate; through the snap-in dir === -n so
  // the bank is already identity.
  const gPos = [],
    gRot = [],
    gBank = [],
    gSeated = [],
    gCenA = [];
  for (let gi = 0; gi < nG; gi++) gCenA.push([0, 0, 0]);
  for (let i = 0; i < items.length; i++) {
    // parked (anchor) centroids
    const gi = gOf[i];
    if (uu <= gDone[gi]) continue;
    const a = gRef[gi]?.[i] ?? items[i];
    const ca = gCenA[gi];
    ca[0] += a.t[0];
    ca[1] += a.t[1];
    ca[2] += a.t[2];
  }
  for (let gi = 0; gi < nG; gi++) {
    const p3 = (uu - gDone[gi]) / A.travel;
    if (p3 <= 0 || p3 >= 1) {
      // parked or seated: no sim
      gPos.push(null);
      gRot.push(0);
      gBank.push(null);
      gSeated.push(p3 >= 1);
      continue;
    }
    gSeated.push(false);
    gCenA[gi] = vScale(gCenA[gi], 1 / counts[gi]);
    const nLive = items[gFirst[gi]].an;
    const [ax, ay, az] = gAnW[gi];
    const from = [
      gCenA[gi][0] + ax * gFar[gi],
      gCenA[gi][1] + ay * gFar[gi],
      gCenA[gi][2] + az * gFar[gi],
    ];
    const P = homingParams(gi, gFar[gi], A);
    const t0 = gDone[gi],
      tw = A.travel;
    const aimAt = refFn
      ? (tk) => {
          const pose = poseGroups(refFn(quant64((t0 + tk * tw) / T)));
          return { seat: pose.cen[gi], n: pose.an[gi] };
        }
      : () => ({ seat: gCen[gi], n: nLive });
    let p, dir;
    if (p3 < P.approach) {
      // phase 3: fly to the gate
      const sim = simulateHoming(from, gAnW[gi], p3, P, aimAt);
      ({ p, dir } = approachBlend(sim, gCen[gi], nLive, p3, P));
    } else {
      // phase 4: snap in along the normal
      ({ p, dir } = snapIn(gCen[gi], nLive, p3, P));
    }
    const rot = eases.inOutCubic(Math.min(1, p3 / (A.align * A.approach)));
    gPos.push(p);
    gRot.push(rot);
    const cx = -nLive[1] * dir[2] + nLive[2] * dir[1]; // cross(-n, dir)
    const cy = -nLive[2] * dir[0] + nLive[0] * dir[2];
    const cz = -nLive[0] * dir[1] + nLive[1] * dir[0];
    const sl = Math.hypot(cx, cy, cz);
    const dt = -(nLive[0] * dir[0] + nLive[1] * dir[1] + nLive[2] * dir[2]);
    gBank.push(
      sl > 1e-4
        ? m3AxisAngle(cx / sl, cy / sl, cz / sl, Math.atan2(sl, dt) * rot)
        : null,
    );
  }

  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const gi = gOf[i];
    if (gSeated[gi]) {
      out.push({ ...it, a: 1 });
      continue;
    } // flight done
    const base = gRef[gi]?.[i] ?? it; // WORLD transform source (phases 1-2)
    const cnt = counts[gi];
    const pFrac = cnt > 1 ? pOf[i] / (cnt - 1) : 0;
    const pt = uu - gd[gi] - pFrac * A.pSpan - hash01(i, 1) * A.pJit;
    if (pt <= 0) continue; // not spawned yet

    // ---- group position: parked FAR out on its approach line in WORLD
    // space (frozen anchor pose) while the prims assemble it (phases 1-2);
    // once formed it homes on the live mount (position precomputed per
    // group above): item offsets settle from the parked arrangement to the
    // live seats and rotate with the group's bank about the centroid —
    // rigid at both ends, no frame jump, no snap.
    const [wx, wy, wz] = gAnW[gi];
    const far = gFar[gi];
    const P3 = gPos[gi];
    let tr,
      phase34 = 0; // rotation blend base -> live
    if (P3) {
      const C = gCen[gi],
        CA = gCenA[gi];
      const oax = base.t[0] - CA[0],
        oay = base.t[1] - CA[1],
        oaz = base.t[2] - CA[2];
      const k34 = gRot[gi];
      const o = [
        // parked -> live offset settle
        oax + (it.t[0] - C[0] - oax) * k34,
        oay + (it.t[1] - C[1] - oay) * k34,
        oaz + (it.t[2] - C[2] - oaz) * k34,
      ];
      const ro = gBank[gi] ? m3MulV(gBank[gi], o) : o;
      tr = [P3[0] + ro[0], P3[1] + ro[1], P3[2] + ro[2]];
      phase34 = k34;
    } else {
      tr = [base.t[0] + wx * far, base.t[1] + wy * far, base.t[2] + wz * far];
    }

    // ---- primitive offset within the group (phases 1-2): scatter-fly to a
    // standoff near its seat, then snap in
    let m = base.m,
      a = 1,
      dist = 0;
    if (pt < A.fly) {
      // phase 1: fly in
      const fp = eases.inOutCubic(pt / A.fly);
      const r0 = A.scatter[0] + (A.scatter[1] - A.scatter[0]) * hash01(i, 4);
      const off =
        A.standoff[0] + (A.standoff[1] - A.standoff[0]) * hash01(i, 5);
      dist = off + (r0 - off) * (1 - fp);
      // self-spin unwinds to 0 exactly when the flight ends
      const revs =
        (hash01(i, 6) < 0.5 ? -1 : 1) *
        (A.revs[0] + (A.revs[1] - A.revs[0]) * hash01(i, 7));
      const ang = revs * 2 * Math.PI * (1 - fp);
      const axY = 2 * hash01(i, 8) - 1,
        axS = Math.sqrt(Math.max(0, 1 - axY * axY));
      const axA = Math.PI * 2 * hash01(i, 9);
      m = m3Mul(
        m3AxisAngle(Math.cos(axA) * axS, axY, Math.sin(axA) * axS, ang),
        m,
      );
      a = Math.min(1, pt / (A.fly * A.fadeIn));
    } else if (pt < A.fly + A.snap2) {
      // phase 2: snap into the group
      const off =
        A.standoff[0] + (A.standoff[1] - A.standoff[0]) * hash01(i, 5);
      dist = off * (1 - eases.outBack((pt - A.fly) / A.snap2));
    }
    if (dist !== 0) {
      // scatter direction: deterministic, mostly from above (rig is y-up)
      const saz = Math.PI * 2 * hash01(i, 2);
      const dy = 0.25 + 0.7 * hash01(i, 3);
      const s = Math.sqrt(Math.max(0, 1 - dy * dy));
      tr[0] += Math.cos(saz) * s * dist;
      tr[1] += dy * dist;
      tr[2] += Math.sin(saz) * s * dist;
    }
    // rotation during the flight: settle from the formed (anchor-pose)
    // orientation to the seat orientation, then bank the result along the
    // velocity — the bank unwinds to identity as the arrival levels the
    // heading onto the mount axis, so the group reaches the gate exactly in
    // its seat pose and the snap-in carries it straight down the normal.
    // The settle slerps the PURE rotation delta base -> live on
    // the quaternion sphere (the item's local scale cancels through the
    // inverse) — a component-wise matrix lerp would shear the group.
    if (phase34 > 0) {
      if (m !== it.m) {
        if (phase34 >= 1) m = it.m;
        else {
          const dq = qFromM3(m3Mul(it.m, m3Inv(m)));
          m = m3Mul(qToM3(qSlerp(Q_ID, dq, phase34)), m);
        }
      }
      if (gBank[gi]) m = m3Mul(gBank[gi], m);
    }
    out.push({ ...it, m, t: tr, a });
  }
  return out;
}

// memoize a pose sampler `(u) -> items` over build progress, for assembleModel's
// refFn: a whole build asks for the same few starts again and again
export function refPoseCache(sampleAt) {
  const cache = new Map();
  return (u) => {
    const key = Math.round(u * 1e6);
    if (!cache.has(key)) cache.set(key, sampleAt(u));
    return cache.get(key);
  };
}

// ---- MORPH ----------------------------------------------------------------------
// Carries a figure on to another pose with its pieces coming apart: `live` is the
// figure as it is now and goes on moving, and each piece keeps following it until its
// moment to leave. Then it keeps its size, lifts off its seat where `anchorAt(moment)`
// had it, tumbles to a spot hanging near its seat
// in `to`, turned every which way, and once every piece is there, settles into its
// seat. Both lists are the same figure in two poses, item for item.
// Pieces go in chain order from the leaf bones down to the root, both ways, each piece
// at its own moment, so the pieces of one part come and go one by one, evenly
// spread from the first leaf to the root: the leaves
// leave first and the root last, and when the settling starts the leaves seat first
// and the root last. The first to leave fly longest and slowest, the last to leave fly
// short and fast, and each arrives at its spot on its own, the root last. A piece waiting for
// its turn hovers: it bobs and rocks where it hangs. On its turn it eases out to its
// ready spot, a little way off its seat along the seat's normal and turned true, then
// snaps in along the normal. The settling is quick for the first pieces to seat and
// slow for the last.
export const MORPH = {
  leave: 0.36, // when the root leaves, as a fraction of the morph
  flight: [0.24, 0.15], // how long a piece takes to reach its spot, leaf and root
  gather: 0.6, // when the settling starts, after the root has reached its spot
  seat: 0.26, // how long the settling takes to pass from the leaves to the root
  settle: [0.05, 0.14], // how long a piece takes to settle into its seat, leaf and root
  align: 0.65, // the share of that spent turning and moving to the ready spot; the rest snaps in
  ready: [0.5, 1], // how far out along its seat's normal the ready spot is
  chain: 0.5, // how much a piece's turn follows its bone's depth rather than chance
  jitter: 0.08,
  steps: 48, // the moments a piece can leave at, over the morph // hashed extra delay in leaving
  reach: [3, 9], // how far from its seat a piece hangs while it waits
  turns: [1, 2], // whole turns about its own axis during the flight
  bob: 0.4, // how far a waiting piece drifts about its spot
  rock: 0.3, // how far a waiting piece rocks, radians
  cycles: 3, // bobs and rocks over the morph
};

// a hashed direction on the unit sphere
const unitAt = (i, salt) => {
  const y = 2 * hash01(i, salt) - 1;
  const r = Math.sqrt(1 - y * y);
  const a = Math.PI * 2 * hash01(i, salt + 1);
  return [Math.cos(a) * r, y, Math.sin(a) * r];
};
const turn = (axis, angle) => m3AxisAngle(...axis, angle);

export function morphItems(live, to, u, anchorAt, M = MORPH) {
  const maxDepth = Math.max(1, ...live.map((it) => it.depth));
  const rankOf = new Float64Array(live.length);
  live
    .map((it, i) => [
      i,
      (it.depth / maxDepth) * M.chain + hash01(i, 20) * (1 - M.chain),
    ])
    .sort((p, q) => q[1] - p[1])
    .forEach(([i], k) => (rankOf[i] = k / (live.length - 1)));
  return live.map((seated, i) => {
    const b = to[i];
    const rank = rankOf[i];
    const leave =
      Math.round((rank * M.leave + hash01(i, 1) * M.jitter) * M.steps) /
      M.steps;
    const a = u < leave ? seated : anchorAt(leave)[i];
    const progress = (start, span, ease) =>
      ease(Math.min(1, Math.max(0, (u - start) / span)));
    const fly = progress(
      leave,
      M.flight[0] + rank * (M.flight[1] - M.flight[0]),
      eases.inOutCubic,
    );
    const start = M.gather + rank * M.seat;
    const span = M.settle[0] + rank * (M.settle[1] - M.settle[0]);
    const align = progress(start, span * M.align, eases.outCubic);
    const snap = progress(
      start + span * M.align,
      span * (1 - M.align),
      eases.inCubic,
    );
    const waiting = fly * (1 - align);
    const sway = Math.sin(Math.PI * 2 * (M.cycles * u + hash01(i, 2)));
    const reach = M.reach[0] + (M.reach[1] - M.reach[0]) * hash01(i, 3);
    const [sx, sy, sz] = unitAt(i, 4);
    const spot = [sx, Math.abs(sy), sz].map((v, k) => b.t[k] + v * reach);
    const standoff = M.ready[0] + (M.ready[1] - M.ready[0]) * hash01(i, 16);
    const ready = b.t.map((v, k) => v + b.an[k] * standoff);
    const bob = unitAt(i, 6).map((v) => v * M.bob * sway * waiting);
    const t = [0, 1, 2].map(
      (k) =>
        a.t[k] +
        (spot[k] - a.t[k]) * fly +
        (ready[k] - spot[k]) * align +
        (b.t[k] - ready[k]) * snap +
        bob[k],
    );
    const turns =
      Math.round(M.turns[0] + (M.turns[1] - M.turns[0]) * hash01(i, 8)) *
      (hash01(i, 9) < 0.5 ? -1 : 1);
    const hung = m3Mul(turn(unitAt(i, 10), Math.PI * 2 * hash01(i, 12)), b.m);
    const toward = (m0, m1, w) =>
      qToM3(qSlerp(Q_ID, qFromM3(m3Mul(m1, m3Inv(m0))), w));
    const m = m3Mul(
      turn(unitAt(i, 13), M.rock * sway * waiting),
      m3Mul(
        toward(hung, b.m, align),
        m3Mul(
          turn(unitAt(i, 15), turns * 2 * Math.PI * fly),
          m3Mul(toward(a.m, hung, fly), a.m),
        ),
      ),
    );
    return { ...a, m, t };
  });
}
