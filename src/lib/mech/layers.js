// WAVE LAYERS — a periodic animation as rows of data over a few waveforms, layered
// on a base pose: every row writes channels as `base + offset`.
//
// The beat has one phase (cycles) and STAGES: stage j sees the phase `stagger·j`
// late, so a stroke rolls out along a chain, each joint a little behind the one
// before it. Each stage splits the beat into a fast DOWN stroke and a slower UP
// stroke, each eased 0 -> 1 across its own span (`raw`), with `effort` the bump
// over it: how hard the limb is moving through it.
//
// A row is one of
//   { key, sided?, scale, terms }   offset = scale · Σ coef · wave, a term being
//                                   [coef, "one" | "raw" | "effort", "down" | "up",
//                                   stage]
//   { keys | key, amp, lag, step? } a sine: amp · sin(τ(phase − lag − k·step)) on
//                                   each key, k its index
//   { draw: { from, to }, by, stage } sided: channel `to` is drawn toward `from` by
//                                   the share `by` of the up stroke's effort
//
// `scale` and `amp` are numbers or functions of the context the caller supplies
// (its knobs, and the flank being written).
import { clamp, smooth, TAU } from "../math/scalar.js";

const effort = (x) => Math.sin(Math.PI * x);
const WAVES = {
  one: () => 1,
  raw: (s) => s,
  effort: (s) => effort(s),
};

// the two strokes of a beat at `phase`; `down` is the share spent on the downstroke
export const strokes = (phase, down) => {
  const ph = ((phase % 1) + 1) % 1;
  return {
    down: smooth(clamp(ph / down, 0, 1)),
    up: smooth(clamp((ph - down) / (1 - down), 0, 1)),
  };
};

const valueOf = (v, ctx) => (typeof v === "function" ? v(ctx) : v);

export function createLayers({
  rows,
  sides: { SIDES, chan },
  down,
  stagger,
  stages,
}) {
  const rowKeys = (row) => row.keys ?? [row.key];
  return (phase, base, ctx) => {
    const stage = Array.from({ length: stages }, (_, j) =>
      strokes(phase - j * stagger, down),
    );
    const out = {};
    const put = (key, offset) => (out[key] = base[key] + offset);

    for (const row of rows) {
      if (row.terms) {
        for (const S of row.sided ? SIDES : [null]) {
          const c = { ...ctx, flank: S && ctx.flanks[S] };
          const sum = row.terms.reduce(
            (a, [coef, wave, part, j]) =>
              a + coef * WAVES[wave](part ? stage[j][part] : 0),
            0,
          );
          put(S ? chan(row.key, S) : row.key, valueOf(row.scale, c) * sum);
        }
      } else if (row.draw) {
        const { from, to } = row.draw;
        for (const S of SIDES) {
          const [a, b] = [base[chan(from, S)], base[chan(to, S)]];
          out[chan(to, S)] = b + (a - b) * row.by * effort(stage[row.stage].up);
        }
      } else {
        rowKeys(row).forEach((key, k) =>
          put(
            key,
            valueOf(row.amp, ctx) *
              Math.sin(TAU * (phase - (row.lag + k * (row.step ?? 0)))),
          ),
        );
      }
    }
    return out;
  };
}
