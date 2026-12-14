// TWO-LINK PLANAR IK — a chain of two rigid links Lt then Ls in one plane, the first
// turned `a` off straight down, the second `b` off the first (the angle a limb's two
// sliders hold). The tip sits
//   z = Lt·sin(a) + Ls·sin(a+b)   along the plane's forward axis
//   y = Lt·cos(a) + Ls·cos(a+b)   below the root
import { clamp } from "../../math/scalar.js";

export const tipOf = (Lt, Ls, a, b) => ({
  z: Lt * Math.sin(a) + Ls * Math.sin(a + b),
  y: Lt * Math.cos(a) + Ls * Math.cos(a + b),
});

// the angles reaching (z, y), elbow folding negative. A target further off than the
// chain is long straightens it and the chain reaches along the same line, so the tip
// falls SHORT of the target rather than off it.
export function ik2(Lt, Ls, z, y) {
  const r = Math.hypot(z, y);
  const b = -Math.acos(
    clamp((r * r - Lt * Lt - Ls * Ls) / (2 * Lt * Ls), -1, 1),
  );
  const a =
    Math.atan2(z, y) - Math.atan2(Ls * Math.sin(b), Lt + Ls * Math.cos(b));
  return { a, b };
}
