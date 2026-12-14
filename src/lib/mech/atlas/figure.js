// ATLAS FIGURE — everything a host needs to show the atlas, as data: the model
// builder, the pose channels with their slider ranges, the part picker's sliders,
// the ray tracer's material slots, and the choreography config (routines, channel
// depth, what a beat may drive). No DOM, no GL.
import { ATLAS_KIT } from "./parts.js";
import { createDance, flankMontages, flankOps } from "../dance.js";
import {
  atlasModel,
  atlasHeight,
  atlasPose,
  SIDES,
  ATLAS_DEF,
  chan,
  forSides,
  SIDED,
  CURL_SEG,
} from "./rig.js";

// ATLAS UI SURFACE — the slider rows, mirror helpers, montages and choreographer
// config the atlas playground renders and drives. Everything here is presentation
// and control; the rig itself (links, solve, model) lives in lib/mech/atlas/rig.js,
// which supplies the shared sided-channel naming and rig data.
const DEG = Math.PI / 180; // radian value of one degree, for writing constants

// the bare channel a flanked one came off (`elbowR` -> `elbow`); spine keys pass
// ratio channels (a rate, a 0..1 fist) have no angle grid to snap to — also
// what the UI uses to decide a channel passes through without degree conversion
const { mirrorWrites } = flankOps({ SIDES, SIDED });
const ATLAS_RATIO = new Set(["curl", "hipLevel"]);

// ---- THE SLIDER SURFACE ------------------------------------------------------
// Every pose channel, its range, and the MIRROR rule laid over them. The rig is
// always split (see rig.js SIDE_CHANNELS), so mirroring is these functions tying the
// two flanks together — a caller's rule, never a wiring.
// [key, label, min, max, step?], on BARE channel names
const ATLAS_CTL = [
  ["headYaw", "head yaw", -Math.PI, Math.PI, DEG],
  ["headPitch", "head pitch", -30 * DEG, 30 * DEG, DEG],
  ["twist", "waist twist", -Math.PI, Math.PI, DEG],
  ["waistBend", "waist bend", -45 * DEG, 45 * DEG, DEG],
  ["waistTilt", "waist tilt", -45 * DEG, 45 * DEG, DEG],
  ["shoulder", "arm swing", -Math.PI, Math.PI, DEG],
  ["armOut", "arm raise", -10 * DEG, Math.PI, DEG],
  ["armTwist", "arm twist", -Math.PI, Math.PI, DEG],
  ["elbow", "elbow bend", -Math.PI / 2, Math.PI / 2, DEG],
  ["foreTwist", "forearm twist", -Math.PI, Math.PI, DEG],
  ["wristBend", "wrist bend", -100 * DEG, 100 * DEG, DEG],
  ["wristTilt", "wrist tilt", -100 * DEG, 100 * DEG, DEG],
  ["wristTwist", "wrist twist", -Math.PI, Math.PI, DEG],
  ["curl", "finger curl", 0, 1, 0.01], // a 0..1 fist, not an angle
  ["hip", "leg swing", -45 * DEG, 45 * DEG, DEG],
  ["knee", "knee bend", -Math.PI / 3, 0, DEG],
  ["ankle", "ankle bend", -30 * DEG, 30 * DEG, DEG],
];
const LEVEL_CTL = [["hipLevel", "hip level", -1.5, 0, 0.01]];

// bare rows -> flanked ones; mirrored, the left channel stands for both
// ---- ROUTINES ---------------------------------------------------------------
// A setup pose the rig strikes, then a KEYFRAME timeline: each key is a partial
// pose and the `hold` (in beats) it takes to reach it. A routine is an ARM routine,
// so REST stands the legs squarely and the solver folds them into whatever stance
// the hip level asks for.
const REST = {
  armOut: 0,
  shoulder: 0,
  armTwist: 0,
  elbow: 0,
  foreTwist: 0,
  wristBend: 0,
  wristTilt: 0,
  wristTwist: 0,
  curl: 0,
  twist: 0,
  waistBend: 0,
  waistTilt: 0,
  headPitch: 0,
  headYaw: 0,
  hip: 0,
  knee: 0,
  ankle: 0,
};

const fist = (n) => Math.abs(n) / (Math.PI / 2);
const WAVE = (lead, level, n) => [
  { hold: 0.15, pose: { [lead]: level + n, elbow: -2 * n, wristBend: n } },
  { hold: 0.12, pose: { [lead]: level, elbow: n, wristBend: -2 * n } },
  { hold: 0.12, pose: { elbow: 0, wristBend: n } },
  { hold: 0.12, pose: { wristBend: 0, curl: fist(n) } },
  { hold: 0.15, pose: { curl: 0 } },
];

const P2 = Math.PI / 2; // 90°
const STYLE = {
  sideOut: {
    raise: { armOut: P2, armTwist: -P2 },
    keys: WAVE("armOut", P2, 35 * DEG),
    loops: 2,
  },
  front: {
    raise: { shoulder: P2 },
    keys: WAVE("shoulder", P2, 35 * DEG),
    loops: 2,
  },
  back: {
    raise: { shoulder: -P2 },
    keys: WAVE("shoulder", -P2, -35 * DEG),
    loops: 2,
  },
};

const ROUTINES = {
  armWave: { L: STYLE.sideOut, R: STYLE.sideOut },
  frontWave: { L: STYLE.front, R: STYLE.front },
  frontWaveOpposed: { L: STYLE.front, R: STYLE.back },
};

const atlasMontages = flankMontages(
  ROUTINES,
  { SIDES, chan, forSides },
  { rest: REST, opposed: (name) => name.endsWith("Opposed") },
);

const MONTAGE_LABELS = { armWave: "arm wave", frontWave: "front wave" };
const montageLabel = (name) => {
  const base = name.replace(/Opposed$/, "");
  return (MONTAGE_LABELS[base] ?? base) + (base === name ? "" : " opposed");
};

// ---- WHAT A CHOREOGRAPHER MAY DRIVE -----------------------------------------
// the digits ride the segment channels, so the `curl` slider binds nothing of its
// own: it is as deep as the knuckles it rolls
const danceFor = createDance({
  links: ATLAS_DEF,
  rows: [...LEVEL_CTL, ...ATLAS_CTL],
  sides: { SIDES, SIDED },
  ratio: ATLAS_RATIO,
  tiers: {
    hipLevel: 0,
    twist: 0,
    waistBend: 0,
    waistTilt: 0,
    hip: 0,
    shoulder: 1,
    armOut: 1,
    armTwist: 1,
    elbow: 1,
    foreTwist: 1,
    knee: 1,
  },
  drives: { curl: CURL_SEG },
  legs: ["hip", "knee", "ankle"],
  exclusives: [["twist", "waistBend", "waistTilt"]], // one waist ball
  pulse: ["hipLevel"], // whole-body: its own slot in the beat
  spin: "twist",
  home: atlasPose(),
  montages: atlasMontages,
});

// ---- PART PICKER ------------------------------------------------------------
// Slider surface for the part picker, in model units (no unit conversion).
const PART_LABELS = { upperArm: "upper arm" };

// [key, label, min, max, step?] sliders per part
const PART_CTL = {
  head: [
    ["headR", "head radius", 0.18, 0.45],
    ["headD", "head depth", 0.3, 0.9],
    ["innerR", "inner ring radius", 0.06, 0.35],
  ],
  torso: [
    ["chestW", "chest width", 0.7, 1.6],
    ["chestH", "chest height", 0.5, 1.4],
    ["chestD", "chest depth", 0.4, 1.0],
  ],
  pelvis: [
    ["hipW", "disc width", 0.5, 1.3],
    ["hipH", "dome radius", 0.15, 0.5],
  ],
  upperArm: [
    ["len", "length", 0.2, 0.9],
    ["w", "width", 0.15, 0.5],
  ],
  forearm: [
    ["len", "length", 0.2, 0.9],
    ["w", "width", 0.12, 0.45],
  ],
  palm: [
    ["w", "width", 0.15, 0.5],
    ["h", "height", 0.15, 0.5],
    ["d", "depth", 0.12, 0.45],
  ],
  digit: [
    ["len", "digit length", 0.1, 0.4],
    ["w", "width", 0.05, 0.2],
  ],
  thigh: [
    ["len", "length", 0.3, 1.1],
    ["w", "width", 0.2, 0.6],
  ],
  shin: [
    ["len", "length", 0.3, 1.0],
    ["w", "width", 0.15, 0.5],
  ],
  foot: [
    ["len", "length", 0.3, 1.0],
    ["w", "width", 0.2, 0.5],
    ["heelD", "heel depth", 0.08, 0.4],
    ["heelCapD", "heel taper depth", 0.06, 0.35],
  ],
};

// raytracer material slots — symmetric atlas parts fold onto one picker entry
const MATERIAL_SLOTS = [
  ["pelvis", "pelvis"],
  ["torso", "torso"],
  ["head", "head"],
  ["upperArm", "upper arm"],
  ["forearm", "forearm"],
  ["hand", "hand"],
  ["thigh", "thigh"],
  ["shin", "shin"],
  ["foot", "foot"],
];
const DEFAULT_MATERIALS = {
  pelvis: { type: "metal", fuzz: 0.08 },
  torso: { type: "lambertian", roughness: 0.3 },
  head: { type: "dielectric", ior: 1.5 },
  upperArm: { type: "metal", fuzz: 0.1 },
  forearm: { type: "lambertian", roughness: 0.3 },
  hand: { type: "metal", fuzz: 0.15 },
  thigh: { type: "lambertian", roughness: 0.3 },
  shin: { type: "metal", fuzz: 0.1 },
  foot: { type: "metal", fuzz: 0.05 },
};
const materialOf = (group) => {
  const link = group ? group.slice(0, group.indexOf(":")) : "";
  if (link.startsWith("dig") || link.startsWith("palm")) return "hand";
  let base = link;
  if (base.endsWith("L") || base.endsWith("R")) base = base.slice(0, -1);
  switch (base) {
    case "arm":
      return "upperArm";
    case "fore":
      return "forearm";
    case "leg":
      return "thigh";
    case "shin":
      return "shin";
    case "foot":
      return "foot";
    default:
      return base;
  }
};

const PART_DIST = {
  digit: 2.5,
  palm: 3,
  forearm: 3.5,
  upperArm: 3.5,
  head: 3.5,
  foot: 3.5,
  shin: 4,
  thigh: 4,
  pelvis: 4,
  torso: 5.5,
};

const rowsOf = (keys) => ATLAS_CTL.filter(([key]) => keys.includes(key));
const CHANNELS = {
  body: [
    ...LEVEL_CTL,
    ...rowsOf(["headYaw", "headPitch", "twist", "waistBend", "waistTilt"]),
  ],
  arms: rowsOf([
    "shoulder",
    "armOut",
    "armTwist",
    "elbow",
    "foreTwist",
    "wristBend",
    "wristTilt",
    "wristTwist",
    "curl",
  ]),
  legs: rowsOf(["hip", "knee", "ankle"]),
};

export const ATLAS = {
  id: "atlas",
  kit: ATLAS_KIT,
  model: atlasModel,
  center: (seed) => atlasHeight(seed) / 2,
  pose: atlasPose,
  viewDist: 12,
  sides: { SIDES, SIDED, chan },
  isRatio: (key) => ATLAS_RATIO.has(key),
  channels: CHANNELS,
  patterns: null,
  parts: { labels: PART_LABELS, sliders: PART_CTL, dist: PART_DIST },
  materials: {
    slots: MATERIAL_SLOTS,
    defaults: DEFAULT_MATERIALS,
    of: materialOf,
  },
  dance: { choreo: danceFor, mirrorWrites, montageLabel },
};
