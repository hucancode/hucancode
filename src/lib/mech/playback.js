// PLAYBACK — which patterns a figure is showing, as data. A pattern with a
// `duration` is an ACTION: it plays once from the moment it is triggered, over
// whatever the figure is doing. Every other pattern is a STATE: it plays until
// another state is entered. Each newcomer eases in over BLEND seconds and an action
// eases out the same way, so a pose never jumps. The pose at any time is a pure
// function of the playback and the clock.
//
//   { states: [{ name, start }], actions: [{ name, start }] }   oldest first

export const BLEND = 1;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => clamp01(x) ** 2 * (3 - 2 * clamp01(x));

export const kindsOf = (set) => {
  const names = Object.keys(set);
  return {
    states: names.filter((n) => !set[n].duration),
    actions: names.filter((n) => set[n].duration),
  };
};

export const startPlayback = (name) => ({
  states: [{ name, start: 0 }],
  actions: [],
});

export const enter = (playback, name, now) =>
  playback.states.at(-1).name === name
    ? playback
    : { ...playback, states: [...playback.states, { name, start: now }] };

export const trigger = (playback, name, now) => ({
  ...playback,
  actions: [...playback.actions, { name, start: now }],
});

const weightOf = ({ name, start }, now, set, knobs) => {
  const into = smooth((now - start) / BLEND);
  const length = set[name].duration?.(knobs[name]);
  return length === undefined
    ? into
    : into * smooth((start + length - now) / BLEND);
};

// the playback with whatever no longer shows dropped: everything under a layer
// that fully covers it, and actions that have run their course; the same object
// when nothing is
export function advance(playback, now, set, knobs) {
  const weights = (layers) =>
    layers.map((layer) => weightOf(layer, now, set, knobs));
  const covered = (layers) => {
    const last = weights(layers).lastIndexOf(1);
    return last < 0 ? layers : layers.slice(last);
  };
  const states = covered(playback.states);
  const actions = covered(playback.actions).filter(
    (a) => now < a.start + set[a.name].duration(knobs[a.name]),
  );
  return states.length === playback.states.length &&
    actions.length === playback.actions.length
    ? playback
    : { states, actions };
}

// the pose `b` ends in when `w` of the way from `a`: numbers blend (the `circular`
// channels the short way round), the rest comes from whichever is nearer
export function blendPoses(a, b, w, circular = new Set()) {
  const nearer = w < 0.5 ? a : b;
  return Object.fromEntries(
    Object.entries(nearer).map(([key, v]) => {
      if (typeof a[key] !== "number" || typeof b[key] !== "number")
        return [key, v];
      const gap = b[key] - a[key];
      const turns = circular.has(key) ? Math.round(gap / (2 * Math.PI)) : 0;
      return [key, a[key] + (gap - turns * 2 * Math.PI) * w];
    }),
  );
}

export function poseAt(playback, now, { set, knobs, base, circular }) {
  const run = ({ name, start }) =>
    set[name].run(now - start, knobs[name], base);
  const over = (below, layer) =>
    blendPoses(below, run(layer), weightOf(layer, now, set, knobs), circular);
  const [first, ...entering] = playback.states;
  return [...entering, ...playback.actions].reduce(over, run(first));
}
