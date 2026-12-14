// LAG — lead and follow-through as one mechanism: each link of a chain reads the
// same signal at its own time, averaged over a short window so it settles after a
// jerk instead of copying it. Positive offsets follow (drag, overlapping action:
// a tail, a ribbon, a foot's toes after its heel); negative ones lead
// (anticipation: a hip turning before the shoulders).
//
// A lag is when link k of a chain reads its signal: averaged over `samples` reads
// (at least 1), read j (1 to samples) at
//   τ = t - delay - k · step - window · j / samples
// so `window` 0 is one read at t - delay - k · step. Each read also carries on
// from τ to t at `momentum` times the speed the signal had over the `span` before
// τ: a link keeps going as its leader was going, so it falls behind only where
// the leader speeds up or slows down, and swings on past where it stops. The
// signal is anything that can be evaluated at any time, so a lagged chain stays a
// pure function of time.
export const lagOffset = (
  { delay = 0, step = 0, window = 0, samples = 1 },
  link,
  j,
) => delay + link * step + (window * j) / Math.max(samples, 1);

// what link `link` reads of `signal` (a number at each time) at time `t`: the
// average of its reads
export const lagSample = (lag, link, t, signal) => {
  const n = Math.max(lag.samples ?? 1, 1);
  const { momentum = 0, span = 1 } = lag;
  const read = (τ) =>
    signal(τ) + (momentum * (t - τ) * (signal(τ) - signal(τ - span))) / span;
  return (
    Array.from({ length: n }, (_, j) =>
      read(t - lagOffset(lag, link, j + 1)),
    ).reduce((a, b) => a + b, 0) / n
  );
};
