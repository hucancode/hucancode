// PHOENIX FIGURE — everything a host needs to show the phoenix, as data: the model
// builder, the pose channels with their slider ranges, the part picker's sliders,
// the ray tracer's material slots and the animation patterns. No DOM, no GL.
import { PHOENIX_KIT } from "./parts.js";
import {
  phoenixModel,
  phoenixPose,
  phoenixCenter,
  PHOENIX_PATTERNS,
  RATIO_CHANNELS,
  SIDES,
  SIDED,
  chan,
} from "./rig.js";

const DEG = Math.PI / 180;

// one tab each; a row is [key, label, min, max, step] on a BARE channel
const CHANNELS = {
  body: [
    ["hover", "hover", -1, 1, 0.01],
    ["bodyPitch", "chest pitch", -40 * DEG, 40 * DEG, DEG],
    ["waistPitch", "waist pitch", -30 * DEG, 30 * DEG, DEG],
    ["waistYaw", "waist yaw", -30 * DEG, 30 * DEG, DEG],
    ["headPitch", "head pitch", -45 * DEG, 45 * DEG, DEG],
    ["headYaw", "head yaw", -60 * DEG, 60 * DEG, DEG],
    ["thigh", "thigh swing", -60 * DEG, 120 * DEG, DEG],
    ["thighSplay", "thigh splay", -30 * DEG, 45 * DEG, DEG],
    ["knee", "knee fold", -20 * DEG, 150 * DEG, DEG],
    ["ankle", "ankle pitch", -90 * DEG, 90 * DEG, DEG],
    ["ankleTwist", "ankle yaw", -45 * DEG, 45 * DEG, DEG],
    ["toeCurl", "toe curl", 0, 1, 0.01],
  ],
  wing: [
    ["flap", "wing flap", -70 * DEG, 70 * DEG, DEG],
    ["sweep", "wing sweep", -45 * DEG, 45 * DEG, DEG],
    ["wingTwist", "wing twist", -40 * DEG, 40 * DEG, DEG],
    ["elbow", "elbow fold", -90 * DEG, 30 * DEG, DEG],
    ["elbowBend", "elbow bend", -30 * DEG, 30 * DEG, DEG],
    ["wrist", "wrist fold", -20 * DEG, 110 * DEG, DEG],
    ["wristBend", "wrist bend", -30 * DEG, 30 * DEG, DEG],
    ["terStart", "tertials start", -30 * DEG, 180 * DEG, DEG],
    ["terEnd", "tertials end", -30 * DEG, 180 * DEG, DEG],
    ["secStart", "secondaries start", -30 * DEG, 180 * DEG, DEG],
    ["secEnd", "secondaries end", -30 * DEG, 180 * DEG, DEG],
    ["priStart", "primaries start", -30 * DEG, 180 * DEG, DEG],
    ["priEnd", "primaries end", -30 * DEG, 180 * DEG, DEG],
    ["flex", "feather flex", -40 * DEG, 40 * DEG, DEG],
    ["vent", "feather vent", -60 * DEG, 60 * DEG, DEG],
  ],
  tail: [
    ["tailPitch", "tail pitch", -40 * DEG, 40 * DEG, DEG],
    ["tailYaw", "tail yaw", -40 * DEG, 40 * DEG, DEG],
    ["tailSpread", "tail spread", -1, 1, 0.01],
    ["ribbonSplit", "ribbon split", -20 * DEG, 45 * DEG, DEG],
    ["ribbonSwing0", "ribbon 1 swing", -45 * DEG, 45 * DEG, DEG],
    ["ribbonSwing1", "ribbon 2 swing", -45 * DEG, 45 * DEG, DEG],
  ],
};

// every pattern knob: [label, min, max, step] in slider units
const KNOBS = {
  rate: ["beats / s", 0.2, 2.5, 0.05],
  amp: ["stroke (°)", 0, 70, 1],
  bob: ["bob", 0, 1, 0.01],
  radius: ["radius", 3, 15, 0.1],
  lap: ["lap (s)", 3, 20, 0.5],
  bank: ["bank (°)", 0, 60, 1],
  period: ["period (s)", 5, 20, 0.5],
  depth: ["depth", 10, 20, 0.1],
  reach: ["reach", 0, 6, 0.1],
  angle: ["dive angle (°)", 20, 85, 1],
};
const KNOB_ANGLES = new Set(["amp", "bank", "angle"]);

const LABELS = {
  upperWing: "upper wing",
  foreWing: "fore wing",
  tailHub: "tail hub",
};
const PART_SLIDERS = {
  chest: [
    ["len", "length", 0.5, 1.4],
    ["w", "width", 0.4, 1.2],
    ["h", "height", 0.4, 1.2],
  ],
  belly: [
    ["len", "length", 0.4, 1.2],
    ["w", "width", 0.4, 1.0],
    ["h", "height", 0.3, 1.0],
  ],
  head: [
    ["headL", "skull length", 0.25, 0.8],
    ["headW", "skull width", 0.2, 0.6],
    ["beakL", "beak length", 0.2, 0.8],
    ["crestL", "crest length", 0.2, 1.2],
  ],
  upperWing: [
    ["len", "length", 0.4, 1.4],
    ["w", "width", 0.12, 0.4],
  ],
  foreWing: [
    ["len", "length", 0.4, 1.6],
    ["w", "width", 0.1, 0.35],
  ],
  hand: [
    ["len", "length", 0.3, 1.0],
    ["w", "width", 0.12, 0.45],
  ],
  feather: [
    ["len", "length", 0.4, 2.0],
    ["w", "width", 0.1, 0.45],
  ],
  tailHub: [
    ["w", "width", 0.2, 0.7],
    ["len", "length", 0.15, 0.6],
  ],
  streamer: [
    ["len", "length", 0.25, 1.0],
    ["w", "width", 0.08, 0.3],
  ],
  ocellus: [["r", "radius", 0.1, 0.5]],
  thigh: [
    ["len", "length", 0.15, 0.6],
    ["w", "width", 0.1, 0.3],
  ],
  shin: [
    ["len", "length", 0.15, 0.7],
    ["w", "width", 0.08, 0.25],
  ],
  foot: [
    ["w", "width", 0.1, 0.4],
    ["h", "height", 0.05, 0.25],
    ["d", "depth", 0.1, 0.4],
  ],
  toe: [
    ["len", "length", 0.06, 0.3],
    ["w", "width", 0.03, 0.12],
  ],
  claw: [
    ["len", "length", 0.08, 0.35],
    ["w", "width", 0.03, 0.12],
  ],
  plume: [
    ["len", "length", 1, 5],
    ["w", "width", 0.15, 0.5],
  ],
  plumeLink: [
    ["len", "length", 1, 5],
    ["w", "width", 0.15, 0.5],
  ],
  covert: [
    ["len", "length", 0.2, 1],
    ["w", "width", 0.1, 0.5],
  ],
};
const PART_DIST = {
  feather: 3.5,
  covert: 2,
  streamer: 2.5,
  ocellus: 1.5,
  ribbonRoot: 1,
  foot: 1.2,
  toe: 1,
  claw: 1,
  thigh: 2,
  shin: 2,
  tailHub: 2.5,
  head: 3,
  hand: 3,
};

// ray tracer material slots: links fold onto a picker entry by name prefix
const MATERIAL_SLOTS = [
  ["body", "body"],
  ["head", "head"],
  ["wing", "wing"],
  ["feather", "feather"],
  ["tail", "tail"],
  ["plume", "plume"],
  ["leg", "leg"],
];
const LINK_PREFIX = [
  ["head", "head"],
  ["wing", "wing"],
  ["fore", "wing"],
  ["hand", "wing"],
  ["tail", "tail"],
  ["plume", "plume"],
  ["str", "plume"],
  ["rib", "tail"],
  ["eye", "plume"],
  ["thigh", "leg"],
  ["shin", "leg"],
  ["foot", "leg"],
  ["toe", "leg"],
  ["claw", "leg"],
  ["chest", "body"],
  ["belly", "body"],
];
const materialOf = (group) => {
  const link = group ? group.slice(0, group.indexOf(":")) : "";
  const feather = /(ter|lcv|sec|gcv|pri|pcv)\d$/.test(link);
  return feather
    ? "feather"
    : (LINK_PREFIX.find(([p]) => link.startsWith(p))?.[1] ?? "body");
};

const DEFAULT_MATERIALS = {
  body: { type: "metal", fuzz: 0.08 },
  head: { type: "metal", fuzz: 0.05 },
  wing: { type: "lambertian", roughness: 0.3 },
  feather: { type: "metal", fuzz: 0.15 },
  tail: { type: "lambertian", roughness: 0.3 },
  plume: { type: "dielectric", ior: 1.5 },
  leg: { type: "metal", fuzz: 0.1 },
};

export const PHOENIX = {
  id: "phoenix",
  kit: PHOENIX_KIT,
  model: phoenixModel,
  center: phoenixCenter,
  pose: phoenixPose,
  viewDist: 15,
  sides: { SIDES, SIDED, chan },
  isRatio: (key) => RATIO_CHANNELS.has(key),
  channels: CHANNELS,
  patterns: {
    set: PHOENIX_PATTERNS,
    knobs: KNOBS,
    angles: KNOB_ANGLES,
    circular: new Set(["heading"]),
  },
  parts: { labels: LABELS, sliders: PART_SLIDERS, dist: PART_DIST },
  materials: {
    slots: MATERIAL_SLOTS,
    defaults: DEFAULT_MATERIALS,
    of: materialOf,
  },
};
