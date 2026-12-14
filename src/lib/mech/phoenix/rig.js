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
import { createRig, rigCache, boundsY, createSides } from "../rig.js";
import { m3Rot, m3Mul } from "../../math/mat3.js";
import { clamp, smooth, TAU } from "../../math/scalar.js";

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
  "toeCurl",
];
export const RATIO_CHANNELS = new Set(["toeCurl", "tailSpread", "hover"]);
const STREAM_SEGMENTS = 10;
// a streamer link pitches (`stream`, up and down) and sways (`sway`, side to side)
const STREAM_CHANNELS = Array.from(
  { length: STREAM_SEGMENTS },
  (_, k) => `stream${k}`,
);
// each ribbon swivels on its own hub ball: `ribbonSplit` fans the pair apart,
// `ribbonSwing<i>` swings one ribbon alone
const SWING_CHANNELS = Array.from(
  { length: STREAMERS },
  (_, i) => `ribbonSwing${i}`,
);
const hubName = (i) => `hub:rib${i}`;
const splitSign = (i) => 2 * i - 1; // ribbon 0 sits on -X and splits that way
const SWAY_CHANNELS = Array.from(
  { length: STREAM_SEGMENTS },
  (_, k) => `sway${k}`,
);
const BEND_CHANNELS = Array.from(
  { length: PLUME_SEGMENTS - 1 },
  (_, k) => `plumeBend${k}`,
);

export const { SIDES, SIDED, chan, forSides } = createSides(SIDE_CHANNELS);

export const PHOENIX_POSE = {
  bodyPitch: 14 * DEG,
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
  toeCurl: 0.6,
  ...Object.fromEntries(
    [
      ...STREAM_CHANNELS,
      ...SWAY_CHANNELS,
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
      angles: [c("ankle", 1)],
    },
    ...FOOT_TOES.flatMap(({ segs, scale, reach }, i) => {
      const seg = (k) => `toe${S}${i}${k}`;
      const size = (part) => ({
        len: PHOENIX_PARAMS[part].len * reach,
        w: PHOENIX_PARAMS[part].w * scale,
      });
      return [
        ...Array.from({ length: segs }, (_, k) => ({
          name: seg(k),
          part: "toe",
          params: size("toe"),
          parent: k ? seg(k - 1) : `foot${S}`,
          at: k ? "tip" : `toe${i}`,
          angles: [c("toeCurl", TOE_CURL.toe)],
        })),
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
    ...BEND_CHANNELS.map((key, k) => ({
      name: `plume${i}b${k}`,
      part: "plumeLink",
      params: { len, k: k + 1 },
      parent: k ? `plume${i}b${k - 1}` : `plume${i}`,
      at: "bend",
      angles: [[key, 1]],
    })),
  ]),
  ...Array.from({ length: STREAMERS }, (_, i) => [
    {
      name: `rib${i}`,
      part: "ribbonRoot",
      parent: "tail",
      at: `stream${i}`,
      angles: [[[hubName(i), 1], null, null]],
    },
    ...STREAM_CHANNELS.map((key, k) => ({
      name: `str${i}${k}`,
      part: "streamer",
      parent: k ? `str${i}${k - 1}` : `rib${i}`,
      at: "tip",
      angles: [
        [key, 1],
        [SWAY_CHANNELS[k], 1],
      ],
    })),
    {
      name: `eye${i}`,
      part: "ocellus",
      parent: `str${i}${STREAM_SEGMENTS - 1}`,
      at: "tip",
      angles: [
        [STREAM_CHANNELS.at(-1), 1],
        [SWAY_CHANNELS.at(-1), 1],
      ],
    },
  ]).flat(),
];

export const PHOENIX_DEF = [
  { name: "belly", part: "belly", pivot: "waist" }, // root
  // waist and neck balls face forward: their euler X is yaw, Z is pitch
  {
    name: "chest",
    part: "chest",
    parent: "belly",
    at: "waist",
    angles: [[["waistYaw", 1], null, ["waistPitch", -1]]],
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

export function createPhoenixRig(seed = 1) {
  let rootY = 0;
  const { model, rig } = createRig({
    kit: PHOENIX_KIT,
    links: PHOENIX_DEF,
    rest: phoenixPose(),
    seed,
    solve(o, d) {
      d.root.set({
        offset: [o.travelX, rootY + o.hover * HOVER_SPAN, o.travelZ],
        rot: [
          m3Rot("y", o.heading),
          m3Rot("z", o.bank),
          m3Rot("x", -o.bodyPitch),
        ].reduce(m3Mul),
      });
      SIDES.forEach((S) => fanWing(o, S));
      SWING_CHANNELS.forEach(
        (key, i) => (o[hubName(i)] = o[key] + splitSign(i) * o.ribbonSplit),
      );
    },
  });
  // lift the rest pose clear of the grid; the span it measures frames the view
  const { items, meshes } = model();
  const b = boundsY(items, meshes);
  rootY = HOVER_CLEARANCE - b.minY;
  return { model, rootY, height: b.height, rig };
}

const rigFor = rigCache(createPhoenixRig);
// where the body hovers at rest — the page aims the camera there
export const phoenixCenter = (seed = 1) => rigFor(seed).rootY;
export function phoenixModel(seed = 1, pose = {}, opts = {}) {
  return rigFor(seed).model(pose, opts);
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
// rides the lift a quarter beat behind the stroke, and an up-and-down wave runs
// down the streamers and the under-tail plumes.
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
const STREAM_WAVE = { amp: 6 * DEG, lag: 0.05 }; // per link
const PLUME_WAVE = { amp: 2.2 * DEG, lag: 0.03 }; // per hinge

// the two strokes of a beat at `phase`, each eased 0 -> 1 across its own span
const strokes = (phase) => {
  const ph = ((phase % 1) + 1) % 1;
  return {
    down: smooth(clamp(ph / DOWN, 0, 1)),
    up: smooth(clamp((ph - DOWN) / (1 - DOWN), 0, 1)),
  };
};
// a bump over each stroke: how hard the wing is moving through it
const effort = (x) => Math.sin(Math.PI * x);
const bend = ({ lift, droop }, { down, up }) =>
  lift * effort(down) - droop * effort(up);
const forFlanks = (L, R) => ({ L, R });
const waveOf = (channels, { amp, lag }, start, base, wave) =>
  Object.fromEntries(
    channels.map((key, k) => [key, base[key] + amp * wave(start + k * lag)]),
  );

// `flanks` scales each flank's beat (`stroke`) and how far its feathers vent
export function phoenixIdle(
  t,
  { rate, amp, bob } = IDLE_KNOBS,
  base = phoenixPose(),
  flanks = forFlanks({ stroke: 1, vent: 1 }, { stroke: 1, vent: 1 }),
) {
  const phase = t * rate;
  // the stroke as each joint out along the wing sees it
  const [shoulder, elbow, wrist, feathers] = [0, 1, 2, 3].map((j) =>
    strokes(phase - j * STAGGER),
  );
  const shape = (S) => ({
    // +amp top of the beat, -amp bottom
    flap: amp * flanks[S].stroke * (1 - 2 * shoulder.down + 2 * shoulder.up),
    wingTwist: TWIST * (effort(shoulder.down) - effort(shoulder.up)),
    elbow: FOLD.elbow * effort(elbow.up),
    wrist: FOLD.wrist * effort(wrist.up),
    elbowBend: bend(BEND.elbow, wrist),
    wristBend: bend(BEND.wrist, feathers),
    flex: FEATHER.flex * (effort(feathers.down) - 0.4 * effort(feathers.up)),
    vent:
      flanks[S].vent *
      (FEATHER.open * effort(feathers.up) -
        FEATHER.seal * effort(feathers.down)),
  });
  const wave = (lag) => Math.sin(TAU * (phase - lag));
  const flank = (S) => ({
    ...Object.fromEntries(
      Object.entries(shape(S)).map(([k, v]) => [
        chan(k, S),
        base[chan(k, S)] + v,
      ]),
    ),
    // a group closes by drawing its end angle toward its start
    ...Object.fromEntries(
      FEATHER_GROUPS.map((g, i) => {
        const [a, b] = [base[chan(startOf(g), S)], base[chan(endOf(g), S)]];
        const { up } = [shoulder, elbow, wrist][i];
        return [chan(endOf(g), S), b + (a - b) * FOLD.close * effort(up)];
      }),
    ),
  });
  return {
    ...base,
    ...Object.assign({}, ...SIDES.map(flank)),
    hover: base.hover + bob * wave(0.25),
    bodyPitch: base.bodyPitch + 3 * DEG * wave(0.1),
    waistPitch: base.waistPitch - 4 * DEG * wave(0.15),
    tailPitch: base.tailPitch + 5 * DEG * wave(0.3),
    tailSpread: base.tailSpread + 0.12 * wave(0),
    ...waveOf(STREAM_CHANNELS, STREAM_WAVE, 0.2, base, wave),
    ...waveOf(BEND_CHANNELS, PLUME_WAVE, 0.35, base, wave),
  };
}

// CIRCLE — the idle beat flown round a ring, clockwise seen from above, so the
// bird always turns right: it banks into the turn and looks into it, the tail and
// the streamers curve into it with the body, and the outer wing beats harder than
// the inner, which vents wider to spill lift. L/R name the flanks as seen from the
// front, so the outer wing, the bird's own left, is R.
export const CIRCLE_KNOBS = {
  ...IDLE_KNOBS,
  radius: 3,
  lap: 9,
  bank: 25 * DEG,
};
const TURN = {
  stroke: 0.2,
  vent: 0.5,
  look: 18 * DEG,
  tail: 12 * DEG,
  trail: 2 * DEG, // per streamer link
};
export function phoenixCircle(
  t,
  { radius, lap, bank, ...beat } = CIRCLE_KNOBS,
  base = phoenixPose(),
) {
  const heading = base.heading - (TAU * t) / lap;
  const turning = {
    ...base,
    headYaw: base.headYaw - TURN.look,
    waistYaw: base.waistYaw - TURN.look / 2,
    tailYaw: base.tailYaw + TURN.tail,
    ...Object.fromEntries(
      SWAY_CHANNELS.map((key) => [key, base[key] - TURN.trail]),
    ),
  };
  const outer = forFlanks(
    { stroke: 1 - TURN.stroke, vent: 1 + TURN.vent },
    { stroke: 1 + TURN.stroke, vent: 1 - TURN.vent },
  );
  // the ring's centre sits off the bird's right flank
  return {
    ...phoenixIdle(t, beat, turning, outer),
    heading,
    bank: base.bank + bank,
    travelX: base.travelX + radius * Math.cos(heading),
    travelZ: base.travelZ - radius * Math.sin(heading),
  };
}

// DIVE — three phases, each led by a different part of the bird with the rest
// following a little behind (see LAG):
//   PREPARE  beat up and back (wings raised, nose up): the shoulder leads and the
//            wing tips trail behind it
//   DIVE     TUCK (wings swept back and folded flat, feathers vented shut,
//            streamers pulled straight and together, nose down, feet up) and drop
//            forward past the hover: the head leads, the wings fold in after it
//   CURL     at the bottom of the dip the whole body curls up into a C, legs
//            first, then pelvis and torso, then neck and head, and relaxes again
//   RECOVER  pull out into a FLARE (wings thrown wide, feathers vented open into
//            braking slots, tail and ribbons fanned, feet forward) and settle back
//            to the hover: the talons lead, the body follows, the wings last
// Each move eases in over its span of the period and the next one takes over.
export const DIVE_KNOBS = { ...IDLE_KNOBS, period: 7, depth: 5, reach: 2.5 };
const DIVE = {
  climb: [0.02, 0.24],
  tuck: [0.24, 0.32],
  drop: [0.28, 0.46],
  flare: [0.42, 0.52],
  curlIn: [0.4, 0.5],
  curlOut: [0.56, 0.7],
  settle: [0.54, 0.85],
};
const OVERSHOOT = 0.15; // the drop's dip below the hover, as a share of the climb
const PHASE_OF = {
  climb: "prepare",
  tuck: "dive",
  drop: "dive",
  flare: "recover",
  settle: "recover",
  curlIn: "curl",
  curlOut: "curl",
};
// how late, as a share of the period, each part of the bird starts a phase's
// moves; the part that leads the phase is 0
const LAG = {
  prepare: {
    shoulder: 0,
    elbow: 0.02,
    wrist: 0.04,
    feather: 0.06,
    body: 0,
    head: 0,
    leg: 0.02,
    tail: 0.03,
  },
  dive: {
    head: 0,
    body: 0.02,
    leg: 0.04,
    shoulder: 0.04,
    elbow: 0.06,
    wrist: 0.08,
    feather: 0.1,
    tail: 0.05,
  },
  recover: {
    leg: 0,
    body: 0.03,
    head: 0.05,
    shoulder: 0.05,
    elbow: 0.07,
    wrist: 0.09,
    feather: 0.11,
    tail: 0.06,
  },
  curl: {
    leg: 0,
    body: 0.02,
    head: 0.04,
    shoulder: 0.03,
    elbow: 0.03,
    wrist: 0.03,
    feather: 0.03,
    tail: 0.03,
  },
};
const PART_OF = [
  ["head", /^head/],
  ["shoulder", /^(flap|sweep|wingTwist)/],
  ["elbow", /^elbow/],
  ["wrist", /^wrist/],
  ["feather", /^(flex|vent|ter|sec|pri)/],
  ["tail", /^(tail|ribbon|stream|sway|plumeBend)/],
  ["leg", /^(thigh|knee|ankle|toeCurl)/],
];
const partOf = (key) => PART_OF.find(([, re]) => re.test(key))?.[0] ?? "body";
// head tucked on the chest, the chest rolled onto the belly, the thighs drawn up
// and the knees, ankles and toes folded: the spine, hips and legs one curl
const CURL = forSides({
  headPitch: -80 * DEG,
  waistPitch: -85 * DEG,
  thigh: 150 * DEG,
  knee: 150 * DEG,
  toeCurl: 1,
});
// the wings cocked up and back, the tips drooping behind
const CLIMB = forSides({
  bodyPitch: 20 * DEG,
  headPitch: -10 * DEG,
  flap: 55 * DEG,
  wingTwist: -10 * DEG,
  elbowBend: 8 * DEG,
  wristBend: -12 * DEG,
  flex: -20 * DEG,
});
const TUCK = forSides({
  bodyPitch: -55 * DEG,
  headPitch: 25 * DEG,
  // swept right back with the arm and hand straight behind it and every feather
  // laid along the wing, so the wings form an arrow with the tips far to the rear
  sweep: -75 * DEG,
  flap: 10 * DEG,
  wingTwist: 0,
  elbow: 0,
  elbowBend: 0,
  wrist: 0,
  wristBend: 0,
  ...Object.fromEntries(GROUP_CHANNELS.map((key) => [key, 20 * DEG])),
  flex: 0,
  vent: -10 * DEG,
  tailPitch: 0,
  tailSpread: 0.05,
  thigh: 85 * DEG,
  knee: 120 * DEG,
  toeCurl: 1,
  // the rush of air pulls the streamers straight and together
  ribbonSplit: 0,
  ...Object.fromEntries(
    [...STREAM_CHANNELS, ...SWAY_CHANNELS, ...SWING_CHANNELS].map((k) => [
      k,
      0,
    ]),
  ),
});
const FLARE = forSides({
  bodyPitch: 45 * DEG,
  headPitch: -35 * DEG,
  sweep: 25 * DEG,
  flap: 40 * DEG,
  wingTwist: -20 * DEG,
  elbow: 0,
  elbowBend: 14 * DEG,
  wrist: 0,
  wristBend: 5 * DEG,
  priEnd: 0,
  flex: 25 * DEG,
  vent: 50 * DEG,
  tailPitch: 25 * DEG,
  tailSpread: 1,
  thigh: 10 * DEG,
  knee: 40 * DEG,
  toeCurl: 0.1,
  ribbonSplit: 30 * DEG,
});
const ease = ([a, b], x) => smooth(clamp((x - a) / (b - a), 0, 1));
// each target pose takes over from the one before it by its own weight
const TARGETS = [
  [CLIMB, (w) => w.climb * (1 - w.tuck)],
  [TUCK, (w) => w.tuck * (1 - w.flare)],
  [FLARE, (w) => w.flare * (1 - w.settle)],
  [CURL, (w) => w.curlIn * (1 - w.curlOut)],
];
// the move weights at `x` as a part of the bird sees them
const weightsFor = (part, x) =>
  Object.fromEntries(
    Object.entries(DIVE).map(([move, [a, b]]) => {
      const late = LAG[PHASE_OF[move]][part];
      return [move, ease([a + late, b + late], x)];
    }),
  );
export function phoenixDive(
  t,
  { period, depth, reach, ...beat } = DIVE_KNOBS,
  base = phoenixPose(),
) {
  const x = (((t / period) % 1) + 1) % 1;
  const idle = phoenixIdle(t, beat, base);
  const weights = Object.fromEntries(
    ["body", ...PART_OF.map(([part]) => part)].map((part) => [
      part,
      weightsFor(part, x),
    ]),
  );
  // the tail closes and fans to whichever side the base spread opens it
  const flown = Object.fromEntries(
    Object.entries(idle).map(([key, rest]) => {
      const w = weights[partOf(key)];
      const side = key === "tailSpread" ? Math.sign(base.tailSpread) || 1 : 1;
      return [
        key,
        TARGETS.reduce((v, [pose, share]) => {
          const target = pose[key];
          return target === undefined ? v : v + (target * side - v) * share(w);
        }, rest),
      ];
    }),
  );
  const { climb, drop, settle } = weights.body;
  const rise = climb - (1 + OVERSHOOT) * drop + OVERSHOOT * settle;
  return {
    ...flown,
    hover: flown.hover + (depth * rise) / HOVER_SPAN,
    travelZ: base.travelZ + reach * (drop - (climb + settle) / 2),
  };
}

export const PHOENIX_PATTERNS = {
  idle: { run: phoenixIdle, knobs: IDLE_KNOBS },
  circle: { run: phoenixCircle, knobs: CIRCLE_KNOBS },
  dive: { run: phoenixDive, knobs: DIVE_KNOBS },
};
