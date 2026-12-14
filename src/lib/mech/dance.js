// DANCE — turns a figure's channel table into what createChoreographer wants. A
// figure opts in with a small spec; nothing here knows which figure it is.
//
//   links        the rig's link table: a channel's depth is the chain depth of the
//                link whose joint it binds (root = 0), which is how a root move is
//                told from a leaf one
//   rows         [key, label, min, max, step] channel rows on BARE keys
//   tiers        bare key -> how far it travels in one beat: 0 core (slow),
//                1 limb, 2 tip (default)
//   drives       bare key -> the channels it rolls out into; it is as deep as the
//                shallowest of them (a fist is as deep as its knuckles)
//   legs         bare keys taken out of the beat while mirrored, since the legs move
//                as one and the figure would hop

// the flank vocabulary of a sided rig: names, mirror writes, twins
export function flankOps({ SIDES, SIDED }) {
  const baseChan = (key) => {
    const b = key.slice(0, -1);
    return SIDES.includes(key.slice(-1)) && SIDED.has(b) ? b : key;
  };
  const sided = (rows, mirror) =>
    rows.flatMap(([key, label, ...rest]) =>
      !SIDED.has(key)
        ? [[key, label, ...rest]]
        : mirror
          ? [[key + SIDES[0], label, ...rest]]
          : SIDES.map((S) => [key + S, `${label} ${S}`, ...rest]),
    );
  const twinOf = (key) =>
    key.endsWith(SIDES[0]) && SIDED.has(baseChan(key))
      ? baseChan(key) + SIDES[1]
      : null;
  // a pose whose first-flank writes land on the second flank too
  const mirrorWrites = (pose) =>
    new Proxy(pose, {
      set(t, key, v) {
        t[key] = v;
        const twin = typeof key === "string" && twinOf(key);
        if (twin) t[twin] = v;
        return true;
      },
    });
  return { baseChan, sided, twinOf, mirrorWrites };
}

// bone depth of every channel a link binds
export function channelDepths(links) {
  const depth = {},
    out = {};
  const note = (key, d) => {
    out[key] = key in out ? Math.min(out[key], d) : d;
  };
  for (const link of links) {
    const d = link.parent ? depth[link.parent] + 1 : 0;
    depth[link.name] = d;
    for (const bind of link.angles ?? []) {
      if (!bind) continue;
      if (Array.isArray(bind[0])) bind.forEach((b) => b && note(b[0], d));
      else note(bind[0], d);
    }
  }
  return out;
}

// ROUTINES — a keyframe clip per flank, played together as one montage: `{ L, R }`
// each give `{ raise, keys, loops }` on bare channels, `raise` the pose the figure
// strikes first and `keys` [{ hold, pose }] the timeline from there. A routine whose
// name `opposed` picks out has the two flanks do different things, so it is dropped
// while mirrored. Everything else starts from the `rest` pose.
export function flankMontages(
  routines,
  { SIDES, chan, forSides },
  { rest, opposed = () => false },
) {
  const [A, B] = SIDES;
  const onSide = (pose, S) =>
    Object.fromEntries(Object.entries(pose).map(([k, v]) => [chan(k, S), v]));
  return (mirror = false) =>
    Object.fromEntries(
      Object.entries(routines)
        .filter(([name]) => !mirror || !opposed(name))
        .map(([name, routine]) => [
          name,
          {
            setup: {
              ...forSides(rest),
              ...onSide(routine[A].raise, A),
              ...onSide(routine[B].raise, B),
            },
            keys: routine[A].keys.map((k, i) => ({
              ...k,
              pose: {
                ...onSide(k.pose, A),
                ...onSide(routine[B].keys[i].pose, B),
              },
            })),
            loops: routine[A].loops,
          },
        ]),
    );
}

export function createDance({
  links,
  rows,
  sides,
  ratio = new Set(),
  tiers = {},
  drives = {},
  bigDepth = 2,
  big = [],
  legs = [],
  exclusives = [],
  pulse = [],
  spin = null,
  home = {},
  montages = () => ({}),
}) {
  const { SIDES } = sides;
  const { baseChan, sided, twinOf } = flankOps(sides);
  const depth = channelDepths(links);
  for (const [key, segs] of Object.entries(drives))
    for (const S of SIDES)
      depth[key + S] = Math.min(...segs.map((s) => depth[s + S]));
  const grounded = [SIDES.map((S) => legs.map((key) => key + S))];
  const alwaysBig = new Set([...big, ...pulse]);

  return (mirror) => {
    const skip = new Set(mirror ? legs : []);
    return {
      sliders: sided(
        rows.filter(([key]) => !skip.has(key)),
        mirror,
      ).map(([key, , min, max]) => ({
        key,
        min,
        max,
        tier: tiers[baseChan(key)] ?? 2,
        big: alwaysBig.has(key) || depth[key] <= bigDepth,
        grid: ratio.has(baseChan(key)) ? 0 : undefined,
      })),
      home,
      montages: montages(mirror),
      exclusives,
      grounded: legs.length ? grounded : [],
      parked: mirror ? legs.flatMap((key) => SIDES.map((S) => key + S)) : [],
      pulse,
      spin,
      twin: mirror ? twinOf : null,
    };
  };
}
