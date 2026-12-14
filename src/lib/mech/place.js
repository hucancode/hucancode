// PLACEMENT — puts a figure into a host scene. A rig emits items in its own space
// (y-up, rig units); a host has its own axes, size and palette. `basis` is the
// rotation taking rig axes to host axes, `scale` the host units per rig unit.
//
//   host = scale · basis · rig
import { m3T } from "../math/mat3.js";

// rig y-up -> z-up: (x, y, z) -> (x, -z, y)
export const Z_UP = [1, 0, 0, 0, 0, -1, 0, 1, 0];

// a placer owns its output items and rewrites them in place on every call, so
// placing a figure each frame allocates nothing once the item count settles
export function createPlacer({ basis = Z_UP, scale = 1, color = (c) => c }) {
  const out = [];
  const R = basis.map((v) => v * scale);
  return (items) => {
    for (let i = 0; i < items.length; i++) {
      const { key, m, t, color: c, a = 1 } = items[i];
      const o = (out[i] ??= {
        key,
        m: new Array(9),
        t: new Array(3),
        a,
        color: c,
      });
      o.key = key;
      o.a = a;
      o.color = color(c);
      for (let r = 0; r < 3; r++) {
        for (let k = 0; k < 3; k++)
          o.m[r * 3 + k] =
            R[r * 3] * m[k] + R[r * 3 + 1] * m[3 + k] + R[r * 3 + 2] * m[6 + k];
        o.t[r] = R[r * 3] * t[0] + R[r * 3 + 1] * t[1] + R[r * 3 + 2] * t[2];
      }
    }
    out.length = items.length;
    return out;
  };
}

// a host curve `sample(arc) -> {x,y,z}` re-expressed in rig space, as the
// { total, posAt, tangentAt } ride path a rig solves against. Inverse of the placer's
// transform: rig = basisᵀ · host / scale.
export function rideFromCurve(sample, total, { basis = Z_UP, scale = 1 } = {}) {
  const k = 1 / scale,
    Rt = m3T(basis);
  const toRig = (p) => [
    k * (Rt[0] * p.x + Rt[1] * p.y + Rt[2] * (p.z ?? 0)),
    k * (Rt[3] * p.x + Rt[4] * p.y + Rt[5] * (p.z ?? 0)),
    k * (Rt[6] * p.x + Rt[7] * p.y + Rt[8] * (p.z ?? 0)),
  ];
  const rigTotal = total * k;
  const posAt = (s) => toRig(sample(s / k));
  const eps = rigTotal / 2000;
  const tangentAt = (s) => {
    const a = posAt(s - eps),
      b = posAt(s + eps);
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  return { total: rigTotal, posAt, tangentAt };
}
