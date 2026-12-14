// PHOENIX RIG — links name parts and the parent slots they bolt to; the pose
// channels (radians, L/R keyed, a few ratios) are the whole public surface.
//
// Ratio channels need no solve: a link's `angles` entry is [channel, gain], so the
// tail plumes bind `tailSpread` (-1..1, negative fans each plume to the opposite
// side) with their own full-fan angle as the gain, and the toes `toeCurl`, the same
// way. The root takes `travelX/Z`, `heading` and `bank`, so the body can fly a
// path.
//
// The one thing solved: every flight feather's angle off its bone (see THE WING).
//
// PHOENIX_PATTERNS are the animations: each a pure function (t, knobs, base) of
// time layered over a base pose, so a page samples one per frame.
import {
  PHOENIX_KIT,
  PHOENIX_PARAMS,
  PHOENIX_JOINTS,
  featherRow,
  featherGroup,
  TAIL_FAN,
  PLUME_SEGMENTS,
  STREAMERS,
  FOOT_TOES,
} from "./parts.js";
import { hingeDims } from "../joints.js";
import { createRig, rigCache, createSides, chain, boundsY } from "../rig.js";
import { morphItems } from "../build-anim.js";
import { createLayers } from "../layers.js";
import { lagSample } from "../lag.js";
import { simulateTail } from "../solvers/tail.js";
import { m3Rot, m3Mul, m3MulV } from "../../math/mat3.js";
import { TAU } from "../../math/scalar.js";

const DEG = Math.PI / 180;

const WING_BONES = ["upperWing", "foreWing", "hand"];
export const FEATHER_GROUPS = WING_BONES.map(featherGroup);
const startOf = (g) => `${g}Start`,
  endOf = (g) => `${g}End`;
const GROUP_CHANNELS = FEATHER_GROUPS.flatMap((g) => [startOf(g), endOf(g)]);
export const WING_CHANNELS = [
  "sweep",
  "flap",
  "wingTwist",
  "elbow",
  "elbowBend",
  "wrist",
  "wristBend",
  ...GROUP_CHANNELS,
  "flex",
  "vent",
];
export const SIDE_CHANNELS = [
  ...WING_CHANNELS,
  "thigh",
  "thighSplay",
  "knee",
  "ankle",
  "ankleTwist",
  "toeCurl",
];
export const RATIO_CHANNELS = new Set(["toeCurl", "tailSpread", "hover"]);
const STREAM_SEGMENTS = 10;
// a streamer link pitches (`stream<i>.<k>`, ribbon i's link k, up and down) and
// sways (`sway<i>.<k>`, side to side)
const ribbonChannels = (name) =>
  Array.from({ length: STREAMERS }, (_, i) =>
    Array.from({ length: STREAM_SEGMENTS }, (_, k) => `${name}${i}.${k}`),
  );
const STREAMS = ribbonChannels("stream");
const SWAYS = ribbonChannels("sway");
// each ribbon swivels on its own hub ball: `ribbonSplit` fans the pair apart,
// `ribbonSwing<i>` swings one ribbon alone
const SWING_CHANNELS = Array.from(
  { length: STREAMERS },
  (_, i) => `ribbonSwing${i}`,
);
const hubName = (i) => `hub:rib${i}`;
const splitSign = (i) => 2 * i - 1; // ribbon 0 sits on -X and splits that way
const BEND_CHANNELS = Array.from(
  { length: PLUME_SEGMENTS - 1 },
  (_, k) => `plumeBend${k}`,
);

export const { SIDES, SIDED, chan, forSides } = createSides(SIDE_CHANNELS);

export const PHOENIX_POSE = {
  bodyPitch: -10 * DEG,
  waistPitch: 0,
  waistYaw: 0,
  headPitch: -12 * DEG,
  headYaw: 0,
  tailPitch: 6 * DEG,
  tailYaw: 0,
  tailSpread: 0.6,
  ribbonSplit: 8 * DEG,
  hover: 0,
  travelX: 0,
  travelZ: 0,
  heading: 0,
  bank: 0,
  // the wing at rest bows into a bird's curve: the wrist leads, the hand sweeps back
  sweep: 8 * DEG,
  flap: 10 * DEG,
  wingTwist: 0,
  elbow: -10 * DEG,
  elbowBend: 0,
  wrist: 22 * DEG,
  wristBend: 0,
  // each feather group fans from its start angle (root feather) to its end angle
  // (tip feather), measured off its bone's span toward the trailing edge
  terStart: 78 * DEG,
  terEnd: 88 * DEG,
  secStart: 90 * DEG,
  secEnd: 85 * DEG,
  priStart: 74 * DEG,
  priEnd: 9 * DEG,
  flex: 0,
  vent: 0,
  thigh: 55 * DEG,
  thighSplay: 0,
  knee: 99 * DEG,
  ankle: 0,
  ankleTwist: 0,
  toeCurl: 0.6,
  ...Object.fromEntries(
    [
      ...STREAMS.flat(),
      ...SWAYS.flat(),
      ...SWING_CHANNELS,
      ...BEND_CHANNELS,
    ].map((k) => [k, 0]),
  ),
};
export const phoenixPose = () => forSides(PHOENIX_POSE);

const TOE_CURL = { toe: 30 * DEG, claw: 55 * DEG }; // full curl, per knuckle and claw

// ---- THE WING ---------------------------------------------------------------
// All three wing bones fold in ONE plane (elbow, wrist and every quill pin turn
// about the wing normal), so the fold is 2D, worked in a bone's own (span, chord)
// coordinates: span runs out along the bone, chord forward; a feather at angle φ
// points along (cos φ, -sin φ), and a joint turned α swings the next bone the same
// way. A group's feathers sit at angles lerped root -> tip from its start to its
// end. Then, from the hand inward, the next bone's first flight feather draws a
// line, and a bone's flight feathers keep to the side of it AWAY from the next
// bone (the side its span does not run into): one whose tip would cross swings
// back, toward the body, just far enough that its point stops `TIP_CLEARANCE`
// short of the line. Coverts sit at their group's lerped angles.
const TIP_CLEARANCE = 0.08;
const SWING_STEPS = 16;
const WING_CHAIN = [
  { link: "fore", part: "foreWing", next: "hand", joint: "wrist" },
  { link: "wing", part: "upperWing", next: "foreWing", joint: "elbow" },
];
const fanName = (link) => `fan:${link}`;
const lerp = (a, b, u) => a + (b - a) * u;
const groupAngle = (o, S, part, u) => {
  const g = featherGroup(part);
  return lerp(o[chan(startOf(g), S)], o[chan(endOf(g), S)], u);
};
const flightRow = (part) =>
  featherRow(part).filter((f) => f.part === "feather");
const linkOf = { upperWing: "wing", foreWing: "fore", hand: "hand" };
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dirAt = (phi) => [Math.cos(phi), -Math.sin(phi)];
const along = (p, d, t) => [p[0] + d[0] * t, p[1] + d[1] * t];

function fanWing(o, S) {
  for (const part of WING_BONES)
    for (const f of featherRow(part))
      o[fanName(`${linkOf[part]}${S}${f.slot}`)] = groupAngle(o, S, part, f.u);
  for (const b of WING_CHAIN) {
    const P = PHOENIX_PARAMS[b.part],
      N = PHOENIX_PARAMS[b.next];
    const reach = hingeDims(PHOENIX_JOINTS[b.joint].p).reach;
    const a = o[chan(b.joint, S)];
    const turn = ([s, c]) => [
      s * Math.cos(a) + c * Math.sin(a),
      -s * Math.sin(a) + c * Math.cos(a),
    ];
    // the next bone's first flight feather, as a line in this bone's frame
    const first = flightRow(b.next)[0];
    const q = turn([reach + N.len * first.at, -N.w / 2]);
    const Q = [P.len + reach + q[0], q[1]];
    const E = turn(dirAt(o[fanName(`${linkOf[b.next]}${S}${first.slot}`)]));
    // signed distance (scaled) to the line, positive away from the next bone
    const side = -Math.sign(cross(E, turn([1, 0])));
    const inside = (v) => side * cross(E, [v[0] - Q[0], v[1] - Q[1]]);
    for (const f of flightRow(b.part)) {
      const name = fanName(`${b.link}${S}${f.slot}`);
      const p = [P.len * f.at, -P.w / 2];
      const clear = (phi) =>
        inside(along(p, dirAt(phi), f.params.len + TIP_CLEARANCE)) >= 0;
      // bisect the swing back toward the body for the least angle that clears
      let lo = o[name],
        hi = Math.PI;
      for (let k = 0; k < SWING_STEPS * +!clear(lo); k++) {
        const mid = (lo + hi) / 2;
        [lo, hi] = clear(mid) ? [lo, mid] : [mid, hi];
      }
      o[name] = clear(lo) ? lo : hi;
    }
  }
}

// ---- THE LINKS --------------------------------------------------------------
// `sgn` flips the channels that must READ the same on both flanks: the right
// limbs hang off reversed pins. `flip` turns the right wing and shin back to face
// forward (see assemble's note on mirroring).
// a feather swings to the angle THE WING solves for it, bends on `flex` and rolls
// open on `vent`, each scaled by its own gain from the row
const feathers = (S, sgn, part, parent) =>
  featherRow(part).map((f) => ({
    name: `${parent}${f.slot}`,
    part: f.part,
    params: f.params,
    parent,
    at: f.slot,
    angles: [
      [fanName(`${parent}${f.slot}`), 1],
      [chan("flex", S), -sgn * f.flex],
      [chan("vent", S), -sgn * f.vent],
    ],
  }));

const side = (S, sgn) => {
  const c = (key, s) => [chan(key, S), s];
  return [
    {
      name: `wing${S}`,
      part: "upperWing",
      params: { top: -sgn },
      parent: "chest",
      at: `shoulder${S}`,
      flip: sgn < 0,
      angles: [c("sweep", -sgn), c("flap", -1), c("wingTwist", 1)],
    },
    {
      name: `fore${S}`,
      part: "foreWing",
      params: { top: -sgn },
      parent: `wing${S}`,
      at: "elbow",
      angles: [c("elbow", 1), c("elbowBend", -sgn)],
    },
    {
      name: `hand${S}`,
      part: "hand",
      params: { top: -sgn },
      parent: `fore${S}`,
      at: "wrist",
      angles: [c("wrist", 1), c("wristBend", -sgn)],
    },
    ...feathers(S, sgn, "upperWing", `wing${S}`),
    ...feathers(S, sgn, "foreWing", `fore${S}`),
    ...feathers(S, sgn, "hand", `hand${S}`),
    {
      name: `thigh${S}`,
      part: "thigh",
      parent: "belly",
      at: `hip${S}`,
      angles: [c("thigh", sgn), c("thighSplay", 1), null],
    },
    {
      name: `shin${S}`,
      part: "shin",
      parent: `thigh${S}`,
      at: "knee",
      flip: sgn < 0,
      angles: [c("knee", sgn)],
    },
    {
      name: `foot${S}`,
      part: "foot",
      parent: `shin${S}`,
      at: "ankle",
      angles: [c("ankle", 1), c("ankleTwist", sgn)],
    },
    ...FOOT_TOES.flatMap(({ segs, scale, reach }, i) => {
      const seg = (k) => `toe${S}${i}${k}`;
      const size = (part) => ({
        len: PHOENIX_PARAMS[part].len * reach,
        w: PHOENIX_PARAMS[part].w * scale,
      });
      return [
        ...chain(segs, {
          name: seg,
          parent: `foot${S}`,
          at: `toe${i}`,
          link: () => ({
            part: "toe",
            params: size("toe"),
            angles: [c("toeCurl", TOE_CURL.toe)],
          }),
        }),
        {
          name: `claw${S}${i}`,
          part: "claw",
          params: size("claw"),
          parent: seg(segs - 1),
          at: "tip",
          angles: [c("toeCurl", TOE_CURL.claw)],
        },
      ];
    }),
  ];
};

const tail = [
  {
    name: "tail",
    part: "tailHub",
    parent: "belly",
    at: "tail",
    angles: [[["tailYaw", -1], null, ["tailPitch", 1]]],
  },
  ...TAIL_FAN.flatMap(({ fan, len }, i) => [
    {
      name: `plume${i}`,
      part: "plume",
      params: { len },
      parent: "tail",
      at: `plume${i}`,
      angles: [["tailSpread", fan]],
    },
    ...chain(BEND_CHANNELS.length, {
      name: (k) => `plume${i}b${k}`,
      parent: `plume${i}`,
      at: "bend",
      next: "bend",
      link: (k) => ({
        part: "plumeLink",
        params: { len, k: k + 1 },
        angles: [[BEND_CHANNELS[k], 1]],
      }),
    }),
  ]),
  ...Array.from({ length: STREAMERS }, (_, i) => [
    {
      name: `rib${i}`,
      part: "ribbonRoot",
      parent: "tail",
      at: `stream${i}`,
      angles: [[[hubName(i), 1], null, null]],
    },
    ...chain(STREAM_SEGMENTS, {
      name: (k) => `str${i}${k}`,
      parent: `rib${i}`,
      at: "tip",
      link: (k) => ({
        part: "streamer",
        angles: [
          [STREAMS[i][k], 1],
          [SWAYS[i][k], 1],
        ],
      }),
    }),
    {
      name: `eye${i}`,
      part: "ocellus",
      parent: `str${i}${STREAM_SEGMENTS - 1}`,
      at: "tip",
      angles: [
        [STREAMS[i].at(-1), 1],
        [SWAYS[i].at(-1), 1],
      ],
    },
  ]).flat(),
];

export const PHOENIX_DEF = [
  // the chest is the root, pivoting on the neck ball; the belly hangs off its waist
  // ball. Waist and neck balls face along the spine: their euler X is yaw, Z is pitch
  { name: "chest", part: "chest", pivot: "pivot" },
  {
    name: "belly",
    part: "belly",
    parent: "chest",
    at: "waist",
    angles: [[["waistYaw", -1], null, ["waistPitch", 1]]],
  },
  {
    name: "head",
    part: "head",
    parent: "chest",
    at: "neck",
    angles: [[["headYaw", 1], null, ["headPitch", -1]]],
  },
  ...side("L", 1),
  ...side("R", -1),
  ...tail,
];

const HOVER_CLEARANCE = 1.2; // the feet this far above the grid at rest
const HOVER_SPAN = 0.6; // hover 1 lifts the body this far

// the root flies the path: travel, heading, bank and the body's pitch, about the
// neck ball
const neckOf = (o) => [o.travelX, o.hover * HOVER_SPAN, o.travelZ];
const chestOf = (o) =>
  [m3Rot("y", o.heading), m3Rot("z", o.bank), m3Rot("x", -o.bodyPitch)].reduce(
    m3Mul,
  );
function bodyOnPath(o, d, { rootY }) {
  const [x, y, z] = neckOf(o);
  d.root.set({ offset: [x, rootY + y, z], rot: chestOf(o) });
}

const fanWings = (o) => SIDES.forEach((S) => fanWing(o, S));

// each ribbon swivels on its hub: the pair fans apart by `ribbonSplit`
const ribbonHubs = (o) =>
  SWING_CHANNELS.forEach(
    (key, i) => (o[hubName(i)] = o[key] + splitSign(i) * o.ribbonSplit),
  );

export function createPhoenixRig(seed = 1) {
  const { model, rig, ctx } = createRig({
    kit: PHOENIX_KIT,
    links: PHOENIX_DEF,
    rest: phoenixPose(),
    seed,
    ground: HOVER_CLEARANCE,
    solve: [bodyOnPath, fanWings, ribbonHubs],
  });
  return { model, rootY: ctx.rootY, rig };
}

const rigFor = rigCache(createPhoenixRig);
// where the body hovers at rest — the page aims the camera there
export const phoenixCenter = (seed = 1) => rigFor(seed).rootY;
const MODELS = new WeakMap();
const itemsOf = (seed, pose, opts) => {
  if (MODELS.get(pose)?.seed !== seed)
    MODELS.set(pose, { seed, items: rigFor(seed).model(pose, opts).items });
  return MODELS.get(pose).items;
};
// a pose carrying `to` (the pose the pieces fly to), `morph` (how far along they are)
// and `anchor` (where each leaves from) is the figure in flight, its pieces apart
export function phoenixModel(
  seed = 1,
  { to, morph = 1, anchor, ...pose } = {},
  opts = {},
) {
  const model = rigFor(seed).model(pose, opts);
  if (!to || morph >= 1) return model;
  const anchors = (u) => itemsOf(seed, anchor(u), opts);
  return {
    ...model,
    items: morphItems(model.items, itemsOf(seed, to, opts), morph, anchors),
  };
}

// ---- BODY -------------------------------------------------------------------
// The patterns key the flight (where the neck is, the way it heads and banks, the
// pitch of the shoulders) and the limbs; the body behind the shoulders is never
// keyed. The belly and the tail hub hang off the shoulders, each ribbon and the
// plumes off the hub, every link on a spring toward its rest on the link before
// (solvers/tail.js): the flight drags them through the world, so they fall behind
// as the neck speeds up, carry on as it slows and swing round it when it stops.
// how long a link is: the distance between two of its part's slots, side on
const linkLength = (part, from, to, params) => {
  const slots = PHOENIX_KIT.partSlots(part, params);
  return Math.hypot(
    slots[from].pos[1] - slots[to].pos[1],
    slots[from].pos[2] - slots[to].pos[2],
  );
};
const LENGTHS = {
  chest: linkLength("chest", "pivot", "waist"),
  belly: linkLength("belly", "mount", "tail"),
  hub: linkLength("tailHub", "mount", "stream0"),
  ribbonRoot: linkLength("ribbonRoot", "mount", "tip"),
  streamer: linkLength("streamer", "mount", "tip"),
  plume: linkLength("plumeLink", "mount", "bend", TAIL_FAN.at(-1)),
};
// where each ribbon leaves the hub, across it
const RIBBON_SIDE = Array.from(
  { length: STREAMERS },
  (_, i) => PHOENIX_KIT.partSlots("tailHub")[`stream${i}`].pos[0],
);
// each part's spring, per second squared, and its damping ratio
const SPRINGS = {
  chest: { stiffness: 50, damping: 0.3, limit: 75 * DEG, buckle: 1 },
  spine: { stiffness: 70, damping: 0.3, limit: 45 * DEG, buckle: 1 },
  tail: { stiffness: 80, damping: 0.4, limit: 30 * DEG, buckle: 1 },
  ribbon: { stiffness: 100, damping: 1.0, limit: 10 * DEG, buckle: 0.5 },
  plume: { stiffness: 100, damping: 0.9, limit: 20 * DEG, buckle: 0.0 },
};
// the tail's own beat follows the body's bob, not the wings' beat
const SWAYING = new Set([
  "waistPitch",
  "waistYaw",
  "tailPitch",
  "tailYaw",
  ...STREAMS.flat(),
  ...SWAYS.flat(),
  ...SWING_CHANNELS,
  ...BEND_CHANNELS,
]);
const SIM = { dt: 1 / 120, window: 2.5 };
const BODIES = { idle: {}, circle: {}, dive: {}, beating: {}, anchor: {} };
// the hub ball each ribbon swivels on (ribbonHubs)
const hubYawOf = (o, i) => o[SWING_CHANNELS[i]] + splitSign(i) * o.ribbonSplit;
// the tree hangs from the neck: the chest, resting where the flight keys the
// shoulders, the belly, the hub, then each ribbon's streamers and the plume
// links, with the yaw and pitch each rests at on the link before, read off `o`
const CHEST = 0;
const BELLY = 1;
const HUB = 2;
const ribbonLink = (i, k) => HUB + 1 + i * STREAM_SEGMENTS + k;
const plumeLink = (k) => ribbonLink(STREAMERS, 0) + k;
const treeOf = (o) => {
  const links = [
    { length: LENGTHS.chest, yaw: 0, pitch: 0, part: "chest" },
    {
      parent: CHEST,
      length: LENGTHS.belly,
      yaw: o.waistYaw,
      pitch: o.waistPitch,
      part: "spine",
    },
    {
      parent: BELLY,
      length: LENGTHS.hub,
      yaw: o.tailYaw,
      pitch: o.tailPitch,
      part: "tail",
    },
    ...STREAMS.flatMap((keys, i) =>
      keys.map((key, k) => ({
        parent: [HUB, ribbonLink(i, k - 1)][Math.sign(k)],
        offset: [
          [RIBBON_SIDE[i], 0, -LENGTHS.ribbonRoot],
          [0, 0, 0],
        ][Math.sign(k)],
        length: LENGTHS.streamer,
        yaw: -o[SWAYS[i][k]] - [hubYawOf(o, i), 0][Math.sign(k)],
        pitch: o[key],
        part: "ribbon",
      })),
    ),
    ...BEND_CHANNELS.map((key, k) => ({
      parent: [HUB, plumeLink(k - 1)][Math.sign(k)],
      length: LENGTHS.plume,
      yaw: 0,
      pitch: o[key],
      part: "plume",
    })),
  ];
  const field = (get) => links.map(get);
  return {
    parent: field((l) => l.parent ?? -1),
    offset: field((l) => l.offset ?? [0, 0, 0]),
    length: field((l) => l.length),
    yaw: field((l) => l.yaw),
    pitch: field((l) => l.pitch),
    stiffness: field((l) => SPRINGS[l.part].stiffness),
    damping: field((l) => SPRINGS[l.part].damping),
    limit: field((l) => SPRINGS[l.part].limit),
    buckle: field((l) => SPRINGS[l.part].buckle),
  };
};

// the body behind the neck at time `t`: `flightAt` gives the flight at any time,
// `o` the pose at `t` (the body's rest joints, the ribbons' hub swivels), `memo`
// the pattern's simulation, carried from frame to frame
function simulateBody(flightAt, t, o, memo) {
  const rootAt = (τ) => {
    const f = flightAt(τ);
    return {
      end: neckOf(f),
      rot: chestOf(f),
      stiffness: f.stiffness,
      damping: f.damping,
    };
  };
  const { yaw, pitch } = simulateTail(treeOf(o), rootAt, t, SIM, memo);
  const keyed = flightAt(t);
  return {
    // a link pitched down by a turn is that much less nose up
    bodyPitch: keyed.bodyPitch - pitch[CHEST],
    heading: keyed.heading + yaw[CHEST],
    waistYaw: yaw[BELLY],
    waistPitch: pitch[BELLY],
    tailYaw: yaw[HUB],
    tailPitch: pitch[HUB],
    ...Object.fromEntries(
      STREAMS.flatMap((keys, i) =>
        keys.flatMap((key, k) => [
          [key, pitch[ribbonLink(i, k)]],
          [
            SWAYS[i][k],
            -yaw[ribbonLink(i, k)] - [hubYawOf(o, i), 0][Math.sign(k)],
          ],
        ]),
      ),
    ),
    ...Object.fromEntries(
      BEND_CHANNELS.map((key, k) => [key, pitch[plumeLink(k)]]),
    ),
  };
}

// ---- PATTERNS ---------------------------------------------------------------
// IDLE — one beat: a fast DOWNSTROKE with the wing open and its leading edge
// pitched down, then a slower UPSTROKE with the wing folding at elbow and wrist and
// each feather group partly shut. The stroke rolls out along the wing: each joint
// from the shoulder out (shoulder, elbow, wrist, then the feathers) follows the one
// before it `STAGGER` of a beat late, and each feather group closes with its bone.
// The air bends the wing out of its plane at elbow and wrist, one step later
// still: tips up under the load of the downstroke, trailing down on the upstroke,
// so the hand whips through at the end of each stroke.
// The feathers' tips bend up under the load of the downstroke and down on the way
// back up. The vent rolls them about their shafts: shut tight to seal the wing on
// the downstroke, open into slots on the upstroke to let the air through. The body
// rides the lift a quarter beat behind the stroke, and its bob drags a wave down
// the spine, the streamers and the under-tail plumes.
export const IDLE_KNOBS = { rate: 0.9, amp: 38 * DEG, bob: 0.35 };
const DOWN = 0.4; // share of the beat spent on the downstroke
const FOLD = { elbow: -30 * DEG, wrist: 60 * DEG, close: 0.45 }; // a Z-fold: forearm forward, hand back
const TWIST = 14 * DEG;
const STAGGER = 0.04;
// how far the air bends each joint out of the wing plane: `lift` up under the
// downstroke, `droop` down on the upstroke. The hand lifts little against the
// forearm, so the primaries stay under the secondaries.
const BEND = {
  elbow: { lift: 12 * DEG, droop: 10 * DEG },
  wrist: { lift: 6 * DEG, droop: 20 * DEG },
};
const FEATHER = { flex: 20 * DEG, open: 35 * DEG, seal: 8 * DEG };

// the stroke as each joint out along the wing sees it: stage 0 the shoulder, 1 the
// elbow, 2 the wrist, 3 the feathers
const bendTerms = ({ lift, droop }, stage) => [
  [lift, "effort", "down", stage],
  [-droop, "effort", "up", stage],
];
const IDLE_ROWS = [
  // +amp top of the beat, -amp bottom
  {
    key: "flap",
    sided: true,
    scale: ({ knobs, flank }) => knobs.amp * flank.stroke,
    terms: [
      [1, "one"],
      [-2, "raw", "down", 0],
      [2, "raw", "up", 0],
    ],
  },
  {
    key: "wingTwist",
    sided: true,
    scale: TWIST,
    terms: [
      [1, "effort", "down", 0],
      [-1, "effort", "up", 0],
    ],
  },
  {
    key: "elbow",
    sided: true,
    scale: FOLD.elbow,
    terms: [[1, "effort", "up", 1]],
  },
  {
    key: "wrist",
    sided: true,
    scale: FOLD.wrist,
    terms: [[1, "effort", "up", 2]],
  },
  { key: "elbowBend", sided: true, scale: 1, terms: bendTerms(BEND.elbow, 2) },
  { key: "wristBend", sided: true, scale: 1, terms: bendTerms(BEND.wrist, 3) },
  {
    key: "flex",
    sided: true,
    scale: FEATHER.flex,
    terms: [
      [1, "effort", "down", 3],
      [-0.4, "effort", "up", 3],
    ],
  },
  {
    key: "vent",
    sided: true,
    scale: ({ flank }) => flank.vent,
    terms: [
      [FEATHER.open, "effort", "up", 3],
      [-FEATHER.seal, "effort", "down", 3],
    ],
  },
  // a group closes by drawing its end angle toward its start
  ...FEATHER_GROUPS.map((g, i) => ({
    draw: { from: startOf(g), to: endOf(g) },
    by: FOLD.close,
    stage: i,
  })),
  { key: "tailSpread", amp: 0.12, lag: 0 },
];
// the body rides the lift a quarter beat behind the stroke
const FLIGHT_ROWS = [
  { key: "hover", amp: ({ knobs }) => knobs.bob, lag: 0.25 },
  { key: "bodyPitch", amp: 3 * DEG, lag: 0.1 },
];
const layersOf = (rows) =>
  createLayers({
    rows,
    sides: { SIDES, chan },
    down: DOWN,
    stagger: STAGGER,
    stages: 4,
  });
const idleLayers = layersOf([...IDLE_ROWS, ...FLIGHT_ROWS]);
const flightLayers = layersOf(FLIGHT_ROWS);
const forFlanks = (L, R) => ({ L, R });
const EVEN = forFlanks({ stroke: 1, vent: 1 }, { stroke: 1, vent: 1 });

// `flanks` scales each flank's beat (`stroke`) and how far its feathers vent
export function phoenixIdle(
  t,
  knobs = IDLE_KNOBS,
  base = phoenixPose(),
  flanks = EVEN,
) {
  const beat = beatOf(t, knobs, base, flanks);
  return {
    ...beat,
    ...simulateBody((τ) => idleFlight(τ, knobs, base), t, beat, BODIES.idle),
  };
}
// the beat and the flight it gives, the body left at rest
const beatOf = (t, knobs, base, flanks = EVEN) => ({
  ...base,
  ...idleLayers(t * knobs.rate, base, { knobs, flanks }),
});
const idleFlight = (t, knobs, base) => ({
  travelX: base.travelX,
  travelZ: base.travelZ,
  heading: base.heading,
  bank: base.bank,
  ...flightLayers(t * knobs.rate, base, { knobs, flanks: EVEN }),
});

// CIRCLE — the idle beat flown round a ring, clockwise seen from above, so the
// bird always turns right: it banks into the turn and looks into it, and the outer
// wing beats harder than
// the inner, which vents wider to spill lift. L/R name the flanks as seen from the
// front, so the outer wing, the bird's own left, is R.
export const CIRCLE_KNOBS = {
  ...IDLE_KNOBS,
  radius: 3,
  lap: 9,
  bank: 25 * DEG,
};
const TURN = { stroke: 0.2, vent: 0.5, look: 18 * DEG };
export function phoenixCircle(
  t,
  { radius, lap, bank, ...beat } = CIRCLE_KNOBS,
  base = phoenixPose(),
) {
  const turning = {
    ...base,
    headYaw: base.headYaw - TURN.look,
  };
  const outer = forFlanks(
    { stroke: 1 - TURN.stroke, vent: 1 + TURN.vent },
    { stroke: 1 + TURN.stroke, vent: 1 - TURN.vent },
  );
  // the ring's centre sits off the bird's right flank
  const flightAt = (τ) => {
    const heading = base.heading - (TAU * τ) / lap;
    return {
      ...idleFlight(τ, beat, base),
      heading,
      bank: base.bank + bank,
      travelX: base.travelX + radius * Math.cos(heading),
      travelZ: base.travelZ - radius * Math.sin(heading),
    };
  };
  const beatPose = beatOf(t, beat, turning, outer);
  return {
    ...beatPose,
    ...flightAt(t),
    ...simulateBody(flightAt, t, beatPose, BODIES.circle),
  };
}

// DIVE — one period. The root is the neck: its path leads and the rest follows.
//   RAISE     the neck dips forward; then it lifts back and up, the wings beating
//             all the way, and stops half way up with the head pulled back
//   BREAK UP  still beating there, the bird comes apart, leaf bones first, each
//             piece keeping its size and flying off on its own, the rest of the
//             bird carrying on; the pieces hang about turned every which way
//   REFORM    once the last piece is in place the pieces settle into the diving
//             pose, leaves first: wings swept back into an arrow, legs tucked, nose
//             down along the dive
//   BURST     the neck draws back, then plunges at the ground and stops dead where
//             the bird touches it
//   LAND      the body behind the neck carries on and swings round it, then takes
//             up a hero landing: one foot flat on the ground, the other knee down,
//             head down, wings dug deep into the ground, the ribbons lying along it
//   RECOVER   the wings come out of the ground one by one, the bird flaps and lifts
//             its head, then flaps on up to its hover and takes up the idle beat
// Only the neck's path, the shoulders, the head, the wings and the legs are keyed;
// the body behind the shoulders is dragged (BODY). The legs and wings follow
// through on their own (lag.js): each joint reads its keyed angle a step after the
// one it hangs from, carrying on at the speed it read. The main moves are fast;
// the anticipation before each and the follow-through after it are slow.
export const DIVE_KNOBS = {
  ...IDLE_KNOBS,
  period: 16.45,
  depth: 14,
  reach: 5,
  angle: 70 * DEG,
};

// each link a joint's channels
const FOLLOWERS = SIDES.flatMap((S) =>
  [
    {
      lag: {
        delay: 0.12,
        step: 0.06,
        window: 0.27,
        samples: 3,
        momentum: 0.6,
        span: 0.36,
      },
      links: [["thigh"], ["knee"], ["ankle", "ankleTwist"], ["toeCurl"]],
    },
    {
      lag: {
        delay: 0.09,
        step: 0.18,
        window: 0.27,
        samples: 3,
        momentum: 0.6,
        span: 0.36,
      },
      links: [
        ["flap", "sweep", "wingTwist"],
        ["elbow", "elbowBend"],
        ["wrist", "wristBend"],
        ["flex", "vent", ...GROUP_CHANNELS],
      ],
    },
  ].map(({ lag, links }) => ({
    lag,
    links: links.map((keys) => keys.map((key) => chan(key, S))),
  })),
);
// when every channel reads its keys: its chain's lag and its link on it
const READS = new Map([
  ...FOLLOWERS.flatMap(({ lag, links }) =>
    links.flatMap((keys, k) => keys.map((key) => [key, [lag, k]])),
  ),
]);
const readOf = (key) => READS.get(key) ?? [{}, 0];

const chainOf = (keys, angle) =>
  Object.fromEntries(keys.map((k) => [k, angle]));
// a wing folded in on the body
const CURLED_WING = {
  flap: -80 * DEG,
  sweep: -30 * DEG,
  elbow: 0,
  elbowBend: 0,
  wingTwist: 0,
  wrist: 130 * DEG,
  wristBend: 0,
  flex: 0,
  vent: -10 * DEG,
};
const FLUTTER = 0.12; // the share of the beat the wings keep while diving
// the brake firms the body up so the momentum swings it without folding it
const BRAKED = { stiffness: 1.5, damping: 1 };
// the landed body firms up further so the tail settles before the bird rises
const PLANTED = { stiffness: 4, damping: 1 };
// the body is held firmer and damped to follow the neck without whipping
const GRIPPED = { stiffness: 4, damping: 1.5 };
// wings swept right back, arm and hand straight behind and every feather laid
// along the wing; legs tucked; the streamers pulled straight and together
const ARROW = {
  sweep: -75 * DEG,
  flap: 6 * DEG,
  wingTwist: 0,
  elbow: 0,
  elbowBend: 0,
  wrist: 0,
  wristBend: 0,
  ...chainOf(GROUP_CHANNELS, 20 * DEG),
  flex: 0,
  vent: -10 * DEG,
  tailSpread: 0.05,
  thigh: 85 * DEG,
  knee: 120 * DEG,
  ankle: 0,
  toeCurl: 1,
  ribbonSplit: 0,
};
// the tail leaves the hub, each link turned off the one before it so the chain
// eases down onto the ground and lies along it
// a wing pulled up out of the ground, raised and open
const UPROOTED = { flap: 20 * DEG, sweep: 30 * DEG, wrist: 20 * DEG };
const onWing = (S, pose) =>
  Object.fromEntries(Object.entries(pose).map(([k, v]) => [k + S, v]));
const LAID = {
  ribbon: [-86, 9.5, 8.0, 7.1, 6.6, 6.2, 6.0, 5.8, 5.7, 2.9],
  plume: [-6, -6, -6, -6, -6, -6, -6, -6, -6],
};
// the bird sat back on its legs, the wings thrown forward and down with their
// tips in the ground, the head level
const LANDED = {
  bodyPitch: -10 * DEG,
  waistPitch: 15 * DEG,
  tailPitch: 5 * DEG,
  headPitch: -12 * DEG,
  tailSpread: 0.35,
  ribbonSplit: 10 * DEG,
  thighR: 50 * DEG,
  kneeR: 0 * DEG,
  ankleR: 0,
  thighL: -35 * DEG,
  kneeL: 100 * DEG,
  ankleL: 40 * DEG,
  toeCurl: 0.2,
  flap: -40 * DEG,
  sweep: 50 * DEG,
  wingTwist: 0,
  elbow: 0,
  elbowBend: 0,
  wrist: 40 * DEG,
  wristBend: 0,
  flex: 0,
  vent: 0,
  ...Object.fromEntries(
    STREAMS.flatMap((keys) =>
      keys.map((key, k) => [key, LAID.ribbon[k] * DEG]),
    ),
  ),
  ...Object.fromEntries(
    BEND_CHANNELS.map((key, k) => [key, LAID.plume[k] * DEG]),
  ),
};
// how far above the hover the neck stands when the feet reach the ground
const FEET = /^(foot|toe|claw|shin)/;
let landingRise;
export const standingRise = () => {
  if (landingRise === undefined) {
    const { items, meshes } = phoenixModel(1, forSides(LANDED));
    landingRise = -boundsY(
      items.filter((it) => FEET.test(it.group)),
      meshes,
    ).minY;
  }
  return landingRise;
};

// where the neck is, as [forward, up] from its hover: at the top of the raise,
// pulled back and up by shares of `reach` and `depth`; and where the plunge stops, `angle` below the
// horizontal from the top
const TOP = { z: -0.45, y: 0.5 }; // in shares of `reach` and `depth`
export const diveLine = ({ angle, depth, reach }) => {
  const top = [TOP.z * reach, TOP.y * depth];
  const land = [
    top[0] + (top[1] - standingRise()) / Math.tan(angle),
    standingRise(),
  ];
  return { top, land };
};
// how far the neck draws back along the line of the plunge before it goes
const PULL = 3;
const LOOK_AHEAD = 4; // the head aims this far on down the plunge from where it stops

// `path` is the neck's place [forward, up]; `beat` is how much of the idle beat the
// wings, tail and streamers keep, `bob` how much of its bob the body keeps (as much
// as `beat` unless given); `aim` how much the head looks down the dive;
// `cut` marks a move that arrives at that many times its average speed and does
// not carry on at it; `still` a pose reached and left at rest
const keyframesOf = ({ angle, depth, reach }) => {
  const { top, land } = diveLine({ angle, depth, reach });
  const share = (z, y) => [z * reach, y * depth];
  const cocked = {
    bodyPitch: 30 * DEG,
    thigh: 95 * DEG,
    knee: 130 * DEG,
    waistPitch: -90 * DEG,
    tailPitch: -80 * DEG,
    ...CURLED_WING,
    ...chainOf(STREAMS.flat(), -60 * DEG),
    ...chainOf(BEND_CHANNELS, -40 * DEG),
  };
  const diving = { ...ARROW, bodyPitch: -angle };
  return [
    { at: 0, pose: null, beat: 1 },
    {
      at: 0.0182,
      beat: 1,
      bob: 0,
      aim: 0,
      still: true,
      pose: { stiffness: 4, damping: 1.5 },
    },
    {
      at: 0.0657,
      beat: 1,
      bob: 0,
      aim: 1,
      path: share(0.4, -0.12),
      pose: {
        bodyPitch: 2 * DEG,
        thigh: 62 * DEG,
        knee: 106 * DEG,
        sweep: 14 * DEG,
        ...GRIPPED,
      },
    },
    {
      at: 0.1095,
      beat: 1,
      bob: 0,
      aim: 1,
      still: true,
      path: top,
      pose: { ...cocked, ...GRIPPED },
    },
    {
      at: 0.4134,
      beat: FLUTTER,
      aim: 1,
      still: true,
      path: top,
      pose: { ...diving, ...GRIPPED },
    },
    {
      at: 0.4559,
      beat: FLUTTER,
      aim: 1,
      still: true,
      path: [top[0] - PULL * Math.cos(angle), top[1] + PULL * Math.sin(angle)],
      pose: { ...diving, ...GRIPPED },
    },
    {
      at: 0.4651,
      beat: FLUTTER,
      aim: 1,
      cut: 1.6,
      path: land,
      pose: { ...diving, ...BRAKED },
    },
    {
      at: 0.4701,
      beat: 0,
      aim: 0,
      still: true,
      path: land,
      pose: { ...LANDED, ...PLANTED },
    },
    {
      at: 0.6596,
      beat: 0,
      aim: 0,
      still: true,
      path: land,
      pose: { ...LANDED, ...PLANTED },
    },
    {
      at: 0.7112,
      beat: 0,
      aim: 0,
      path: land,
      pose: { ...LANDED, ...PLANTED, ...onWing("R", UPROOTED) },
    },
    {
      at: 0.7599,
      beat: 0,
      aim: 0,
      path: land,
      pose: {
        ...LANDED,
        ...PLANTED,
        ...onWing("R", UPROOTED),
        ...onWing("L", UPROOTED),
      },
    },
    {
      at: 0.8146,
      beat: 0.4,
      aim: 0,
      path: [land[0] * 0.5, 0.5],
      pose: { flap: 55 * DEG, sweep: 10 * DEG, wrist: 0, ...PLANTED },
    },
    {
      at: 0.8875,
      beat: 0.8,
      aim: 0,
      path: [land[0] * 0.2, -0.3],
      pose: { flap: -10 * DEG, sweep: 10 * DEG, wrist: 0, ...PLANTED },
    },
    {
      at: 0.9422,
      beat: 1,
      aim: 0,
      path: [0, 0.1],
      pose: { flap: 40 * DEG, sweep: 10 * DEG, wrist: 0 },
    },
  ].map(({ path, pose, aim, ...f }) => ({
    ...f,
    pose:
      pose &&
      forSides({
        ...pose,
        aim,
        pathZ: path?.[0],
        pathY: path?.[1],
      }),
  }));
};

// a track is [{ at, v, cut? }] over one period: the cubic Hermite through its points,
// repeated every period, each point's slope that of the chord between its
// neighbours. A `cut` point is reached at `cut` times the slope of the chord before
// it and left at the slope of the chord after, so the speed can change at once.
// A `still` point is reached and left at rest, so the motion eases in and out
const curve = (track) => {
  const pts = [-2, -1, 0, 1, 2].flatMap((c) =>
    track.map((p) => ({ ...p, at: p.at + c })),
  );
  const slope = (a, b) => (pts[b].v - pts[a].v) / (pts[b].at - pts[a].at);
  const speed = (k, leaving) => {
    const { cut, still } = pts[k];
    return still
      ? 0
      : cut
        ? leaving
          ? slope(k, k + 1)
          : slope(k - 1, k) * cut
        : slope(k - 1, k + 1);
  };
  return (x) => {
    const i = pts.findIndex((p) => p.at > x) - 1;
    const dt = pts[i + 1].at - pts[i].at;
    const u = (x - pts[i].at) / dt;
    return (
      (2 * u ** 3 - 3 * u ** 2 + 1) * pts[i].v +
      (u ** 3 - 2 * u ** 2 + u) * dt * speed(i, true) +
      (3 * u ** 2 - 2 * u ** 3) * pts[i + 1].v +
      (u ** 3 - u ** 2) * dt * speed(i + 1, false)
    );
  };
};

// the neck bends the head off the chest no further than this, easing into it
const NECK_RANGE = 60 * DEG;

// While the bird comes apart and goes back together it stays at the top of the raise
// and keeps beating, and its pieces fly to the diving pose it is reformed in. The pose
// then carries `to`, that diving pose, `morph`, how far along the pieces are, and
// `anchor(u)`, the beating bird at progress u, where a piece that leaves then starts.
const MORPH = { from: 0.1095, to: 0.4134 };
const ANCHORS = { key: "", poses: new Map(), to: null };

export function phoenixDive(time, knobs = DIVE_KNOBS, base = phoenixPose()) {
  const { period } = knobs;
  const clock = (((time / period) % 1) + 1) % 1;
  if (clock < MORPH.from || clock >= MORPH.to) return diveAt(time, knobs, base);
  const cycle = Math.floor(time / period);
  const span = MORPH.to - MORPH.from;
  const key = JSON.stringify([cycle, knobs, base]);
  if (ANCHORS.key !== key)
    Object.assign(ANCHORS, {
      key,
      poses: new Map(),
      to: diveAt((cycle + MORPH.to) * period, knobs, base),
    });
  const anchor = (u) => {
    if (!ANCHORS.poses.has(u))
      ANCHORS.poses.set(
        u,
        diveAt(
          (cycle + MORPH.from + u * span) * period,
          knobs,
          base,
          MORPH.from,
        ),
      );
    return ANCHORS.poses.get(u);
  };
  return {
    ...diveAt(time, knobs, base, MORPH.from, BODIES.beating),
    to: ANCHORS.to,
    morph: (clock - MORPH.from) / span,
    anchor,
  };
}

// the time spent apart counts as the moment it ends, so the body comes out of it
// at rest in the diving pose and nothing springs; `held` is the moment of the
// keyframes a pose is held at instead, if it is
function diveAt(
  t,
  { period, depth, reach, angle, ...beat },
  base,
  held,
  body = BODIES.dive,
) {
  const at = (τ) => {
    const clock = (((τ / period) % 1) + 1) % 1;
    const apart = clock >= MORPH.from && clock < MORPH.to;
    return held ?? (apart ? MORPH.to : clock);
  };
  const x = at(t);
  // a whole number of beats to the period, so the loop closes
  const knobs = {
    ...beat,
    rate: Math.max(1, Math.round(beat.rate * period)) / period,
  };
  const rest = {
    ...base,
    pathZ: 0,
    pathY: 0,
    aim: 0,
    stiffness: 1,
    damping: 1,
  };
  const keyframes = keyframesOf({ angle, depth, reach });
  // the tail closes and fans to whichever side the base spread opens it
  const mirror = { tailSpread: Math.sign(base.tailSpread) || 1 };
  const keyed = Object.fromEntries(
    Object.keys(rest).map((key) => [
      key,
      curve(
        keyframes.map((f) => ({
          at: f.at,
          v:
            f.pose?.[key] === undefined
              ? rest[key]
              : f.pose[key] * (mirror[key] ?? 1),
          cut: f.cut,
          still: f.still,
        })),
      ),
    ]),
  );
  const beating = curve(
    keyframes.map(({ at, beat, cut, still }) => ({ at, v: beat, cut, still })),
  );
  const bobbing = curve(
    keyframes.map(({ at, beat, bob = beat, cut, still }) => ({
      at,
      v: bob,
      cut,
      still,
    })),
  );
  const flightAt = (τ) => {
    const u = at(τ);
    const bob = idleFlight(τ, knobs, base);
    return {
      stiffness: keyed.stiffness(u),
      damping: keyed.damping(u),
      travelX: base.travelX,
      travelZ: base.travelZ + keyed.pathZ(u),
      heading: base.heading,
      bank: base.bank,
      hover:
        keyed.hover(u) +
        keyed.pathY(u) / HOVER_SPAN +
        bobbing(u) * (bob.hover - base.hover),
      bodyPitch:
        keyed.bodyPitch(u) + bobbing(u) * (bob.bodyPitch - base.bodyPitch),
    };
  };
  const read = (key, signal) =>
    lagSample(...readOf(key), t, (τ) => signal(at(τ)));
  const idle = beatOf(t, knobs, base);
  const pose = Object.fromEntries(
    Object.keys(base).map((key) => [
      key,
      read(key, keyed[key]) +
        read(key, SWAYING.has(key) ? bobbing : beating) *
          (idle[key] - base[key]),
    ]),
  );
  const { stiffness, damping, ...flight } = flightAt(t);
  Object.assign(pose, flight, simulateBody(flightAt, t, pose, body));
  const { land } = diveLine({ angle, depth, reach });
  const target = [
    land[0] + LOOK_AHEAD * Math.cos(angle),
    land[1] - LOOK_AHEAD * Math.sin(angle),
  ];
  const look = Math.atan2(
    target[1] - (pose.hover - base.hover) * HOVER_SPAN,
    target[0] - (pose.travelZ - base.travelZ),
  );
  const aim = keyed.aim(x);
  pose.headPitch =
    (1 - aim) * pose.headPitch +
    aim * NECK_RANGE * Math.tanh((look - pose.bodyPitch) / NECK_RANGE);
  return pose;
}

export const PHOENIX_PATTERNS = {
  idle: { run: phoenixIdle, knobs: IDLE_KNOBS },
  circle: { run: phoenixCircle, knobs: CIRCLE_KNOBS },
  dive: {
    run: phoenixDive,
    knobs: DIVE_KNOBS,
    duration: ({ period }) => period,
  },
};
