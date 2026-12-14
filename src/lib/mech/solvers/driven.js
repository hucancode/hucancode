// DRIVEN KEYS — one slider rolled out into several channels through ramps: a fist
// closes knuckle first, then middle, then tip, each over its own slice of the slider.
//
//   { curl: [{ to: "curlBase", in: [0, 0.5], out: [0, -π/6] }, ...] }
//
// Channel `to` follows the driver linearly from `out[0]` to `out[1]` as the driver
// crosses `in`, and holds at either end beyond it. Flanked channels are driven per
// flank.
import { clamp } from "../../math/scalar.js";

export const drivenKeys = (table, { SIDES, SIDED, chan }) => {
  const flanked = (key, S) => (SIDED.has(key) ? chan(key, S) : key);
  return (o) => {
    for (const S of SIDES)
      for (const [driver, ramps] of Object.entries(table))
        for (const {
          to,
          in: [a, b],
          out: [lo, hi],
        } of ramps)
          o[flanked(to, S)] =
            lo + (hi - lo) * clamp((o[flanked(driver, S)] - a) / (b - a), 0, 1);
  };
};
