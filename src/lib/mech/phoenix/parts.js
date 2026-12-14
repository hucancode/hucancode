// PHOENIX PART KIT — a hovering mech bird: a chest and belly on a waist ball, crested head, a three-bone
// wing (upper wing, fore wing, hand) carrying rows of pinned feathers, a fan tail
// with streamers, and small tucked legs ending in four-toed clawed feet.
//
// Local frame: the `mount` slot is the part's bolting face and its ORIGIN. Limb
// parts hang along -Y from it; the head and tail hub grow along ±Z. A wing bone's
// plane is its Y-Z plane (span along -Y, leading edge +Z), so its X is the wing
// normal — the axis every feather quill pin runs along.
import { HPI, ballDims } from "../joints.js";
import { createPartKit, moveRows, turnRows } from "../kit.js";

const DEG = Math.PI / 180;

export const PHOENIX_PARAMS = {
  chest: { len: 0.85, w: 0.72, h: 0.76 },
  belly: { len: 0.75, w: 0.66, h: 0.6 },
  head: { headL: 0.5, headW: 0.42, beakL: 0.5, crestL: 0.8 },
  upperWing: { len: 0.8, w: 0.22, top: -1 },
  foreWing: { len: 1.0, w: 0.18, top: -1 },
  hand: { len: 0.6, w: 0.26, top: -1 },
  feather: { len: 1.0, w: 0.34 },
  covert: { len: 0.5, w: 0.3 },
  plume: { len: 3.1, w: 0.34 },
  plumeLink: { len: 3.1, w: 0.34, k: 1 },
  tailHub: { w: 0.5, len: 0.36 },
  streamer: { len: 0.55, w: 0.2 },
  ribbonRoot: { len: 0.14 },
  ocellus: { r: 0.26 },
  thigh: { len: 0.22, w: 0.18 },
  shin: { len: 0.24, w: 0.13 },
  foot: { w: 0.2, h: 0.1, d: 0.2 },
  toe: { len: 0.1, w: 0.065 },
  claw: { len: 0.16, w: 0.055 },
};

export const PHOENIX_JOINTS = {
  // the chest holds the socket, the belly brings the stud and rocks on it
  waist: {
    kind: "ball",
    p: {
      ballR: 0.15,
      socketT: 0.055,
      studLen: 0.03,
      flangeW: 0.56,
      flangeT: 0.06,
      base: "disc",
    },
  },
  neck: {
    kind: "ball",
    p: {
      ballR: 0.13,
      socketT: 0.05,
      studLen: 0.06,
      flangeW: 0.36,
      flangeT: 0.05,
      base: "disc",
    },
  },
  tail: {
    kind: "ball",
    p: {
      ballR: 0.11,
      socketT: 0.045,
      studLen: 0.05,
      flangeW: 0.32,
      flangeT: 0.05,
      base: "disc",
    },
  },
  // each streamer's root: a small ball on the hub deck, so the ribbons swing apart
  ribbon: {
    kind: "ball",
    p: {
      ballR: 0.045,
      socketT: 0.02,
      studLen: 0.02,
      flangeW: 0.12,
      flangeT: 0.025,
      base: "disc",
    },
  },
  // the shoulder sits on the BACK, its disc flat on the body's top: the disc spins
  // the wing fore/aft (sweep), the pin beats it up/down (flap), and the male disc
  // rolls it about its own span (twist)
  shoulder: {
    kind: "discHinge",
    p: {
      jaw: 0.12,
      lugT: 0.06,
      lugL: 0.24,
      lugD: 0.26,
      pinR: 0.055,
      pinOut: 0,
    },
  },
  elbow: {
    kind: "cardan",
    p: {
      jaw: 0.1,
      lugT: 0.05,
      lugL: 0.2,
      lugD: 0.2,
      pinR: 0.045,
      pinOut: 0,
      discF: 1,
      discM: 1,
    },
  },
  wrist: {
    kind: "cardan",
    p: {
      jaw: 0.09,
      lugT: 0.045,
      lugL: 0.18,
      lugD: 0.18,
      pinR: 0.04,
      pinOut: 0,
      discF: 1,
      discM: 1,
    },
  },
  hip: {
    kind: "discHinge",
    p: {
      jaw: 0.07,
      lugT: 0.04,
      lugL: 0.16,
      lugD: 0.16,
      pinR: 0.035,
      pinOut: 0,
    },
  },
  knee: {
    kind: "hinge",
    p: {
      jaw: 0.08,
      lugT: 0.04,
      lugL: 0.16,
      lugD: 0.18,
      pinR: 0.04,
      tang: 1,
      pinOut: 0,
    },
  },
  ankle: {
    kind: "hingeTwist",
    p: {
      jaw: 0.04,
      lugT: 0.02,
      lugL: 0.08,
      lugD: 0.09,
      pinR: 0.02,
      pinOut: 0,
      tang: 1,
      clr: 0.005,
      flangeT: 0.03,
      discF: 1,
    },
  },
  // a feather root: fans on the pin, flexes on the knuckle, rolls in the ferrule
  quill: {
    kind: "gimbal",
    p: { pinR: 0.028, jaw: 0.04, lugT: 0.01, clr: 0.005, pinOut: 0.01 },
  },
  // the tail fan's plumes all turn on ONE bolt through the hub's clevis; each
  // plume's own pin hides inside it
  fan: {
    kind: "pin",
    p: { pinR: 0.02, jaw: 0.03, lugT: 0.005, clr: 0.002, pinOut: 0.002 },
  },
  // a plume's hinge across its vane, at a cut between two of its pieces
  plumeHinge: {
    kind: "pin",
    p: { pinR: 0.02, jaw: 0.06, lugT: 0.008, clr: 0.004, pinOut: 0.005 },
  },
  claw: {
    kind: "pin",
    p: { pinR: 0.022, jaw: 0.05, lugT: 0.008, clr: 0.004, pinOut: 0.005 },
  },
};
const J = PHOENIX_JOINTS;

// FEATHER ROWS — each wing bone carries a FLIGHT row of sword feathers along its
// trailing edge and a shorter COVERT row of plain blades layered over its roots.
// A bone's rows form one feather GROUP, named by its flight row's prefix, whose
// angles the rig solves (see phoenix/rig.js); here a row only says where its quill
// pins sit (`at`, along the bone), how long and wide each feather is, and how much
// of the wing's flex / vent it takes. A row runs a little past its bone's ends,
// onto the joint hardware, so the trailing edge carries on across elbow and wrist,
// and every row lengthens from the body outward, the primaries furthest, into a
// long pointed tip. The primaries ride a layer UNDER the secondaries, so a folding
// hand slides beneath the forearm; the coverts ride a layer over each row.
// A value is a constant, an [a, b] ramp root -> tip, or one entry per feather.
export const FEATHER_ROWS = {
  upperWing: [
    {
      prefix: "ter",
      part: "feather",
      n: 5,
      at: [0.1, 1.2],
      len: [0.7, 0.8, 0.9, 1.0, 1.08],
      w: 0.42,
      flex: [0.15, 0.25],
      vent: 0,
    },
    {
      prefix: "lcv",
      part: "covert",
      n: 5,
      at: [0.06, 1.15],
      len: 0.42,
      w: 0.28,
      layer: 1,
      flex: 0.1,
      vent: 0,
    },
  ],
  foreWing: [
    {
      prefix: "sec",
      part: "feather",
      n: 7,
      at: [-0.12, 1.12],
      len: [1.1, 1.15, 1.2, 1.25, 1.3, 1.36, 1.42],
      w: 0.44,
      flex: [0.3, 0.45],
      vent: [0.15, 0.3],
    },
    {
      prefix: "gcv",
      part: "covert",
      n: 7,
      at: [-0.1, 1.1],
      len: 0.5,
      w: 0.3,
      layer: 1,
      flex: 0.15,
      vent: 0,
    },
  ],
  hand: [
    {
      prefix: "pri",
      part: "feather",
      n: 7,
      layer: -2,
      stack: 0.006,
      at: [-0.15, 1],
      len: [1.55, 1.75, 1.95, 2.15, 2.3, 2.35, 2.2],
      w: [0.44, 0.52],
      flex: [0.5, 1],
      vent: [0.4, 1],
    },
    {
      prefix: "pcv",
      part: "covert",
      n: 5,
      at: [0.04, 0.95],
      len: [0.5, 0.54, 0.58, 0.58, 0.54],
      w: 0.28,
      layer: 1,
      flex: 0.2,
      vent: 0,
    },
  ],
};
export const featherGroup = (part) => FEATHER_ROWS[part][0].prefix;
const sample = (v, i, n) =>
  Array.isArray(v)
    ? v.length === n
      ? v[i]
      : v[0] + ((v[1] - v[0]) * i) / (n - 1)
    : v;
export const featherRow = (part) =>
  FEATHER_ROWS[part].flatMap((r) =>
    Array.from({ length: r.n }, (_, i) => {
      const at = (key) => sample(r[key], i, r.n);
      return {
        slot: `${r.prefix}${i}`,
        part: r.part,
        at: at("at"),
        u: i / (r.n - 1), // where it sits in its row, root (0) to tip (1)
        flex: at("flex"),
        vent: at("vent"),
        params: { len: at("len"), w: at("w") },
        // how far along the wing normal it sits: its row's layer, and each feather
        // a hair past the last so overlapping vanes never share a plane
        lift: (r.layer ?? 0) * 0.05 + i * (r.stack ?? 0.012),
      };
    }),
  );

// TAIL FAN — the under tail: a hand fan of plumes stacked one above the next on a
// single upright bolt, so they fan sideways without ever touching; the middle
// ones longest
export const TAIL_FAN = [
  [-48, 2.5],
  [-32, 3.1],
  [-16, 3.5],
  [0, 3.8],
  [16, 3.5],
  [32, 3.1],
  [48, 2.5],
].map(([fan, len]) => ({ fan: fan * DEG, len }));
const FAN_PITCH = 0.045; // bolt length each plume's knuckle takes
const FAN_KNUCKLE = { r: 0.06, t: 0.034 };
const fanStack = () => TAIL_FAN.length * FAN_PITCH;
// each plume is cut across its vane into equal pieces that bend on hinges, so a
// wave can run down it
export const PLUME_SEGMENTS = 10;
const PLUME_GAP = 0.03; // a vane piece stops this short of a hinge pin
const PLUME_DROP = FAN_KNUCKLE.r * 0.8; // the vane's root below the fan bolt
export const STREAMERS = 2;

// FOOT — three toes forward, one back, each splayed `yaw` off the foot's front and
// pitched down. A toe is `segs` phalanges and a hooked claw, `scale` times the base
// part's girth and `reach` times its length; the front toes reach long, the back
// toe is the thumb: one phalanx and a big claw.
const TOE_PITCH = 25 * DEG;
export const FOOT_TOES = [
  { yaw: -28, segs: 2, scale: 1, reach: 1.8 },
  { yaw: 0, segs: 2, scale: 1.05, reach: 2 },
  { yaw: 28, segs: 2, scale: 1, reach: 1.8 },
  { yaw: 180, segs: 1, scale: 1.6, reach: 1.6 },
].map((t) => ({ ...t, yaw: t.yaw * DEG }));

// ---- SHAPES -----------------------------------------------------------------

// HULL — chest and belly are each an upper block over a keel, flush on one seam
// plane, with a belt band round the seam and rib bands wrapping the keel. A sloped
// box is `sloped` deep at fraction u along it, from its full end (0) to the end its
// slope drops (1).
const sloped = ({ s, k }, H, u) => H * (1 - s * (u - k * u * (1 - u)));
// a box turned so its slope drops under and to the rear (keel), or just to the rear
// (deck)
const keelBlock = (w, H, len, slope, at) => ({
  prim: "box",
  args: [w, H, len, slope.s, slope.k],
  rot: [["x", Math.PI]],
  at,
});
const deckBlock = (w, H, len, slope, at) => ({
  prim: "box",
  args: [w, H, len, slope.s, slope.k],
  rot: [["y", Math.PI]],
  at,
});

const hullBands = ({ w, keelW, len, zMid, ribs, keelDepth }) => [
  { prim: "box", args: [w + 0.05, 0.08, len * 0.94], at: [0, 0, zMid] }, // seam belt
  ...ribs.map((z) => {
    const d = keelDepth(z);
    return {
      prim: "box",
      args: [keelW + 0.05, d + 0.02, 0.07],
      at: [0, -d / 2, z],
    };
  }),
];

// CHEST — the root: it carries the waist socket at its rear face (its origin) and grows +Z: a
// flat-backed upper block carrying the shoulder discs, a shallow keel deepest at
// the breast, and a front armour plate with a low breast boss.
const CORE_Z = 0.12; // how far the breast boss stands proud of the plate
const chestLayout = (p) => {
  const upH = p.h * 0.45,
    keelH = p.h * 0.46,
    KEEL = { s: 0.45, k: 0.5 };
  return {
    upH,
    keelH,
    keelW: p.w * 0.9,
    KEEL,
    keelDepth: (z) => sloped(KEEL, keelH, 1 - z / p.len),
  };
};
const chestShapes = (p, C) => {
  const front = p.len,
    y = p.h * 0.05,
    top = C.upH * 0.9,
    bottom = C.keelH * 0.8;
  return [
    { prim: "box", args: [p.w, C.upH, p.len], at: [0, C.upH / 2, p.len / 2] },
    keelBlock(C.keelW, C.keelH, p.len, C.KEEL, [0, -C.keelH / 2, p.len / 2]),
    hullBands({
      w: p.w,
      keelW: C.keelW,
      len: p.len,
      zMid: p.len / 2,
      ribs: [0.3, 0.62].map((u) => u * p.len),
      keelDepth: C.keelDepth,
    }),
    {
      prim: "box", // armour plate
      args: [p.w * 0.84, top + bottom, 0.05],
      at: [0, (top - bottom) / 2, front + 0.025],
    },
    {
      prim: "coneCut", // breast boss
      args: [p.w * 0.3, p.w * 0.22, CORE_Z - 0.06, 20],
      rot: [["x", HPI]],
      at: [0, y, front + 0.05],
    },
  ];
};

// BELLY — the rig ROOT. Its front face (its origin) offers the waist socket and it
// grows -Z: an upper block sloping down to the tail, a keel rising to meet it,
// the hip discs on the keel's flanks and the tail boss on its rear face.
const bellyLayout = (p) => {
  const upH = p.h * 0.45,
    keelH = p.h * 0.5,
    UP = { s: 0.45, k: 0.3 },
    KEEL = { s: 0.7, k: 0.4 };
  return {
    upH,
    keelH,
    keelW: p.w * 0.84,
    UP,
    KEEL,
    deckTop: (z) => sloped(UP, upH, -z / p.len),
    keelDepth: (z) => sloped(KEEL, keelH, -z / p.len),
  };
};
const bellyShapes = (p, B) => [
  deckBlock(p.w, B.upH, p.len, B.UP, [0, B.upH / 2, -p.len / 2]),
  keelBlock(B.keelW, B.keelH, p.len, B.KEEL, [0, -B.keelH / 2, -p.len / 2]),
  hullBands({
    w: p.w,
    keelW: B.keelW,
    len: p.len,
    zMid: -p.len / 2,
    ribs: [-0.14, -0.8].map((u) => u * p.len),
    keelDepth: B.keelDepth,
  }),
  {
    prim: "coneCut", // tail boss
    args: [p.w * 0.36, p.w * 0.26, 0.16, 18],
    rot: [["x", -HPI]],
    at: [0, p.h * 0.1, -p.len],
  },
];

// PHOENIX HEAD — grows +Z out of the neck stud. A skull box whose brow slopes into
// the beak, rounded off at the back, cheek plates tapering to the beak, lens
// eyes under brow plates sunk into the skull's edge, and a flame crest: a fan of
// blades raked back off a ridge along the crown, with a pair flaring sideways.
const headLayout = (p) => {
  const W = p.headW,
    H = W * 0.85,
    z0 = 0.12,
    zc = z0 + p.headL / 2,
    yc = 0.06;
  const SKULL_BROW = { s: 0.35, k: 0.5 };
  return {
    W,
    H,
    z0,
    zc,
    yc,
    beakZ: z0 + p.headL + p.beakL / 2,
    eye: { y: yc + H * 0.14, z: zc + p.headL * 0.16 },
    // the skull's top over the eye, read off its sloped brow
    browTop:
      yc + H / 2 - sloped(SKULL_BROW, H, 0) + sloped(SKULL_BROW, H, 0.66),
    crownY: yc + H / 2,
  };
};
const CREST = [
  [20, 0.55],
  [36, 0.85],
  [52, 1],
  [68, 0.85],
  [84, 0.6],
];
const headShapes = (p, L) => {
  const { W, H, z0, zc, yc, beakZ, eye, browTop, crownY } = L;
  // a crest blade rooted on the crown, raked back and tilted off the vertical
  const blade = (len, rake, tilt, x, z, t) => ({
    prim: "box",
    args: [t, len, 0.13, 0.75, 0.4],
    from: [0, len / 2, 0],
    rot: [
      ["z", tilt],
      ["x", -rake],
    ],
    at: [x, crownY, z],
  });
  return [
    {
      prim: "cylinder", // collar
      args: [0.12, 0.12, 16],
      rot: [["x", HPI]],
    },
    {
      prim: "box", // skull
      args: [W, H, p.headL, 0.35, 0.5],
      at: [0, yc, zc],
    },
    {
      prim: "halfCylinder", // rounded back
      args: [W / 2, H * 0.9, 16],
      rot: [["y", Math.PI]],
      at: [0, yc - H / 2, z0],
    },
    {
      prim: "box", // upper beak
      args: [p.headW * 0.42, 0.16, p.beakL, 0.8, 0.3],
      at: [0, 0.02, beakZ],
    },
    {
      prim: "box", // lower beak
      args: [p.headW * 0.34, 0.08, p.beakL * 0.7, 0.7, 0],
      rot: [["z", Math.PI]],
      at: [0, -0.1, beakZ - p.beakL * 0.15],
    },
    ...[1, -1].map((s) => {
      const x = (s * W) / 2;
      // a disc facing out the side
      const out = (prim, args, dx) => ({
        prim,
        args,
        rot: [["z", -s * HPI]],
        at: [x + s * dx, eye.y, eye.z],
      });
      return [
        {
          prim: "box", // cheek plate
          args: [0.06, H * 0.45, p.headL * 0.75, 0.55, 0],
          at: [x + s * 0.02, yc - H * 0.24, zc + p.headL * 0.1],
        },
        {
          prim: "sphere", // lens
          args: [0.06, 14, 8],
          at: [x + s * 0.01, eye.y, eye.z],
        },
        out("cylinder", [0.024, 0.02, 10], 0.06), // pupil
        {
          prim: "box", // brow plate, half sunk in the skull
          args: [0.08, 0.06, 0.28, 0.4, 0],
          rot: [["x", 0.28]],
          at: [x, browTop - 0.02, eye.z],
        },
      ];
    }),
    {
      prim: "box", // crest ridge
      args: [0.07, 0.05, p.headL * 0.8],
      at: [0, crownY - 0.01, zc - p.headL * 0.1],
    },
    ...CREST.map(([rake, k], i) =>
      blade(
        p.crestL * k,
        rake * DEG,
        0,
        0,
        zc + p.headL * (0.2 - i * 0.14),
        0.03 + i * 0.006,
      ),
    ),
    ...[1, -1].map((s) =>
      blade(
        p.crestL * 0.65,
        50 * DEG,
        -s * 22 * DEG,
        s * 0.05,
        zc - p.headL * 0.05,
        0.03,
      ),
    ),
  ];
};

// WING BONE — a beam along -Y with a tapered leading-edge spar
const wingBone = ({ len, w }) => [
  { prim: "box", args: [w * 0.55, len, w], at: [0, -len / 2, -w * 0.1] },
  {
    prim: "coneCut",
    args: [w * 0.32, w * 0.2, len, 14],
    rot: [["x", Math.PI]],
    at: [0, 0, w * 0.45],
  },
];
// HAND — a flat manus plate the primaries ride on
const handShapes = (p) => [
  { prim: "box", args: [0.1, p.len, p.w, 0.5, 0.4], at: [0, -p.len / 2, 0] },
  {
    prim: "cylinder",
    args: [0.05, p.len * 0.9, 12],
    rot: [["x", Math.PI]],
    at: [0, 0, p.w * 0.45],
  },
];

// FEATHER — a sword-shaped vane hanging -Y off its quill pin (its origin), the wing
// normal along X: a bare quill, then a blade widening toward the tip, then a point.
// Each half of a vane section is a sloped box laid on its side, its flat edge on
// the rachis.
const VANE_T = 0.03;
const FEATHER_SHAPE = { quill: 0.1, widest: 0.74, rootW: 0.28 }; // fractions of length / width
// one vane section from y0 down to y1 (y0 > y1), wa wide at y0 and wb at y1: a
// widening section slopes its halves toward the root, a narrowing one toward the tip
const vaneSection = (y0, y1, wa, wb) => {
  const L = y0 - y1,
    wMax = Math.max(wa, wb),
    slope = 1 - Math.min(wa, wb) / wMax,
    widening = +(wb > wa);
  return [1, -1].map((side) => ({
    prim: "box",
    args: [VANE_T, wMax / 2, L, slope, 0.2],
    rot: [
      ["x", HPI],
      ["z", widening * Math.PI],
      ["y", (1 - side) * HPI],
    ],
    at: [0, (y0 + y1) / 2, (side * wMax) / 4],
  }));
};
// the vane's width (fraction of w) is piecewise linear through these knots
const VANE_KNOTS = [FEATHER_SHAPE.quill, FEATHER_SHAPE.widest, 1];
const VANE_WIDTHS = [FEATHER_SHAPE.rootW, 1, 0];
const vaneWidth = (u) => {
  const i = Math.max(
    1,
    VANE_KNOTS.findIndex((k) => k >= u),
  );
  const t = (u - VANE_KNOTS[i - 1]) / (VANE_KNOTS[i] - VANE_KNOTS[i - 1]);
  return VANE_WIDTHS[i - 1] + (VANE_WIDTHS[i] - VANE_WIDTHS[i - 1]) * t;
};
// the vane between fractions a and b of its length
const vaneSpan = (len, w, a, b) => {
  const us = [a, ...VANE_KNOTS.filter((u) => u > a && u < b), b];
  const width = (u) => Math.max(0.001, w * vaneWidth(u));
  return us
    .slice(1)
    .map((u, i) => vaneSection(-us[i] * len, -u * len, width(us[i]), width(u)));
};
const quill = (len, w) => {
  const q = len * FEATHER_SHAPE.quill;
  return {
    prim: "box",
    args: [VANE_T * 1.4, q + 0.02, w * 0.16],
    at: [0, -q / 2, 0],
  };
};
const rachis = (r, h, y) => ({
  prim: "cylinder",
  args: [r, h, 8],
  at: [0, y, 0],
});
const vane = ({ len, w }) => {
  const q = len * FEATHER_SHAPE.quill;
  return [
    quill(len, w),
    vaneSpan(len, w, FEATHER_SHAPE.quill, 1),
    rachis(0.018, len - q * 0.5, -len),
  ];
};
// COVERT — a plain rectangular blade on its rachis, for the layer over the roots
const covertShapes = (p) => [
  { prim: "box", args: [VANE_T, p.len, p.w], at: [0, -p.len / 2 - 0.02, 0] },
  rachis(0.016, p.len, -p.len - 0.02),
];
// PLUME — an under-tail feather: the same vane on a knuckle ring that turns on the
// fan bolt (the bolt runs along X, through the ring), cut into PLUME_SEGMENTS
// pieces. Piece k hangs from its own hinge pin at its origin.
const plumePiece = ({ len, w }, k) => {
  const n = PLUME_SEGMENTS;
  const [a, b] = [k / n, (k + 1) / n];
  const gap = PLUME_GAP / len;
  const lo = a + gap * +(k > 0);
  const hi = b - gap * +(k < n - 1);
  return moveRows(
    [vaneSpan(len, w, lo, hi), rachis(0.018, (hi - lo) * len, -hi * len)],
    [0, a * len, 0],
  );
};
const plumeShapes = (p) => [
  {
    prim: "cylinder",
    args: [FAN_KNUCKLE.r, FAN_KNUCKLE.t, 16],
    rot: [["z", -HPI]],
    at: [-FAN_KNUCKLE.t / 2, 0, 0],
  },
  moveRows([quill(p.len, p.w), plumePiece(p, 0)], [0, -PLUME_DROP, 0]),
];
// PLUME LINK — an outer piece of a plume, turned so its hinge pin (X) runs across
// the vane
const plumeLinkShapes = (p) => turnRows(plumePiece(p, p.k), "y", HPI);

// TAIL HUB — the block behind the tail ball. Its rear carries the fan housing and,
// off that, a clevis: two plates with the plume stack between them and one upright
// bolt through all of it. A deck plate on top carries the streamers.
const hubLayout = (p) => {
  const stack = fanStack();
  return {
    stack,
    boltZ: -p.len - 0.1,
    plateY: stack / 2 + 0.02,
    deckY: stack / 2 + 0.07,
  };
};
const tailHubShapes = (p, H) => [
  { prim: "box", args: [p.w, 0.16, p.len, 0.3, 0], at: [0, 0, -p.len / 2] },
  {
    prim: "box", // fan housing
    args: [0.26, H.stack + 0.1, 0.12],
    at: [0, 0, -p.len + 0.04],
  },
  ...[1, -1].map((s) => ({
    prim: "box", // clevis plates
    args: [0.24, 0.035, 0.26],
    at: [0, s * H.plateY, H.boltZ + 0.04],
  })),
  {
    prim: "cylinder", // bolt
    args: [0.032, H.stack + 0.12, 14],
    at: [0, -H.stack / 2 - 0.06, H.boltZ],
  },
  {
    prim: "box", // deck plate
    args: [p.w * 0.6, 0.05, p.len * 0.9],
    at: [0, H.deckY, -p.len * 0.55],
  },
];

// RIBBON ROOT — the stub riding a streamer's hub ball, carrying the ribbon's first
// pin at its rear end
const ribbonRootShapes = (p) => [
  {
    prim: "cylinder",
    args: [0.035, p.len, 14],
    rot: [["x", -HPI]],
    at: [0, 0, -0.02],
  },
  { prim: "box", args: [0.07, 0.05, 0.05], at: [0, 0, -p.len] },
];

// STREAMER — one link of a trailing ribbon, lying flat (thin along Z) so its
// lateral pin pitches it up and down
const streamerShapes = (p) => [
  { prim: "box", args: [p.w, p.len, 0.03], at: [0, -p.len / 2 - 0.02, 0] },
  { prim: "cylinder", args: [0.02, p.len, 8], at: [0, -p.len - 0.02, 0] },
];

// OCELLUS — the peacock eye closing a streamer: a stem off its pin, then nested
// discs (rim, ring, heart, pupil), each smaller, sitting nearer the root, and
// standing a little prouder of both faces than the one beneath
const OCELLUS_STEM = 0.12;
const OCELLUS_RINGS = [
  { r: 1, lift: 0, t: 0.03 },
  { r: 0.74, lift: 0.08, t: 0.045 },
  { r: 0.48, lift: 0.16, t: 0.06 },
  { r: 0.22, lift: 0.22, t: 0.075 },
];
const ocellusShapes = (p) => [
  {
    prim: "box",
    args: [0.05, OCELLUS_STEM + 0.02, 0.03],
    at: [0, -OCELLUS_STEM / 2, 0],
  },
  ...OCELLUS_RINGS.map(({ r, lift, t }) => ({
    prim: "cylinder",
    args: [p.r * r, t, 32],
    rot: [["x", HPI]],
    at: [0, -OCELLUS_STEM - p.r + lift * p.r, -t / 2],
  })),
];

const thighShapes = (p) => [
  {
    prim: "box",
    args: [p.w, p.len + 0.06, p.w * 1.1],
    at: [0, -(p.len + 0.06) / 2 + 0.04, 0],
  },
];
// SHIN — a barrel with a hydraulic tendon running down its front to the ankle
const shinShapes = (p) => [
  { prim: "cylinder", args: [p.w / 2, p.len, 14], at: [0, -p.len, 0] },
  { prim: "cylinder", args: [p.w * 0.6, 0.05, 14], at: [0, -0.12, 0] }, // collar
  {
    prim: "cylinder", // tendon rod
    args: [0.022, p.len * 0.85, 8],
    at: [0, -p.len * 0.9, p.w * 0.65],
  },
  {
    prim: "cylinder", // tendon cylinder
    args: [0.035, p.len * 0.35, 10],
    at: [0, -p.len * 0.4, p.w * 0.65],
  },
];
// FOOT — the hub the toes splay from: a block with a knuckle ring round it
const footShapes = (p) => [
  { prim: "box", args: [p.w, p.h, p.d], at: [0, -p.h / 2, 0] },
  { prim: "cylinder", args: [p.w * 0.62, 0.04, 16], at: [0, -p.h * 0.75, 0] },
];
// TOE — one phalanx hanging off its knuckle pin
const toeShapes = (p) => [
  {
    prim: "box",
    args: [p.w, p.len + 0.03, p.w * 1.2],
    at: [0, -(p.len + 0.03) / 2 + 0.01, 0],
  },
];
// CLAW — a hooked talon: its top runs convex down to the point
const clawShapes = (p) => [
  {
    prim: "box",
    args: [p.w, p.w * 1.8, p.len, 0.85, 0.6],
    rot: [["x", HPI]],
    at: [0, -p.len / 2 - 0.01, 0],
  },
];

// ---- SLOTS ------------------------------------------------------------------
// A quill slot puts the pin's AXIS on the bone's trailing edge, its normal along
// the span: the rig swings each feather back off it to the angle it solves.
// `top` (±1) is the side of the bone's X the layers stack toward — the upper face.
const rowSlots = (part, p) =>
  Object.fromEntries(
    featherRow(part).map((f) => [
      f.slot,
      {
        pos: [p.top * f.lift, -p.len * f.at, -p.w / 2],
        n: [0, -1, 0],
        f: [1, 0, 0],
        anchor: "axis",
        joint: J.quill,
      },
    ]),
  );

const hangMount = (f = [0, 0, 1]) => ({ pos: [0, 0, 0], n: [0, 1, 0], f });
const plumeBend = (y, f) => ({
  pos: [0, y, 0],
  n: [0, -1, 0],
  f,
  anchor: "axis",
  joint: J.plumeHinge,
});
const axisMount = (f = [1, 0, 0]) => ({
  pos: [0, 0, 0],
  n: [0, 1, 0],
  f,
  anchor: "axis",
});
const endDown = (len, joint) => ({
  pos: [0, -len, 0],
  n: [0, -1, 0],
  f: [1, 0, 0],
  joint,
});
const streamerPin = (pos, n) => ({
  pos,
  n,
  f: [1, 0, 0],
  anchor: "axis",
  joint: J.quill,
});

// a toe pin runs across its toe, square to the way it points, so a positive curl
// always turns the toe down — the back toe's pin comes out reversed
const toeSlot = (p, { yaw }) => {
  const c = Math.cos(TOE_PITCH);
  return {
    pos: [Math.sin(yaw) * p.w * 0.4, -p.h * 0.55, Math.cos(yaw) * p.d * 0.4],
    n: [Math.sin(yaw) * c, -Math.sin(TOE_PITCH), Math.cos(yaw) * c],
    f: [Math.cos(yaw), 0, -Math.sin(yaw)],
    anchor: "axis",
    joint: J.claw,
  };
};

export const PHOENIX_KIT = createPartKit({
  chest: {
    params: PHOENIX_PARAMS.chest,
    layout: chestLayout,
    shapes: chestShapes,
    slots: (p, C) => {
      const neck = [0, p.h * 0.05, p.len + CORE_Z + 0.04];
      const ball = ballDims(J.neck.p);
      return {
        waist: { pos: [0, 0, 0], n: [0, 0, -1], f: [1, 0, 0], joint: J.waist },
        neck: { pos: neck, n: [0, 0, 1], f: [1, 0, 0], joint: J.neck },
        // the figure turns and travels about the neck ball's centre
        pivot: {
          pos: [neck[0], neck[1], neck[2] + ball.drop + ball.flangeT],
          n: [0, 0, 1],
          f: [1, 0, 0],
        },
        // the disc lies on the deck; the pin's L turns the wing out sideways. The
        // right slot reverses the pin (a joint seats by rotation, never reflection)
        shoulderL: {
          pos: [-p.w * 0.3, C.upH, p.len * 0.55],
          n: [0, 1, 0],
          f: [0, 0, 1],
          joint: J.shoulder,
        },
        shoulderR: {
          pos: [p.w * 0.3, C.upH, p.len * 0.55],
          n: [0, 1, 0],
          f: [0, 0, -1],
          joint: J.shoulder,
        },
      };
    },
  },
  belly: {
    params: PHOENIX_PARAMS.belly,
    layout: bellyLayout,
    shapes: bellyShapes,
    slots: (p, B) => ({
      mount: { pos: [0, 0, 0], n: [0, 0, 1], f: [1, 0, 0] },
      tail: {
        pos: [0, p.h * 0.1, -p.len - 0.16],
        n: [0, 0, -1],
        f: [1, 0, 0],
        joint: J.tail,
      },
      hipL: {
        pos: [-B.keelW / 2, -p.h * 0.2, -p.len * 0.42],
        n: [-1, 0, 0],
        f: [0, 0, 1],
        joint: J.hip,
      },
      hipR: {
        pos: [B.keelW / 2, -p.h * 0.2, -p.len * 0.42],
        n: [1, 0, 0],
        f: [0, 0, -1],
        joint: J.hip,
      },
    }),
  },
  head: {
    params: PHOENIX_PARAMS.head,
    layout: headLayout,
    shapes: headShapes,
    slots: () => ({ mount: { pos: [0, 0, 0], n: [0, 0, -1], f: [1, 0, 0] } }),
  },
  upperWing: {
    params: PHOENIX_PARAMS.upperWing,
    shapes: wingBone,
    slots: (p) => ({
      mount: hangMount(),
      elbow: endDown(p.len, J.elbow),
      ...rowSlots("upperWing", p),
    }),
  },
  foreWing: {
    params: PHOENIX_PARAMS.foreWing,
    shapes: wingBone,
    slots: (p) => ({
      mount: hangMount([1, 0, 0]),
      wrist: endDown(p.len, J.wrist),
      ...rowSlots("foreWing", p),
    }),
  },
  hand: {
    params: PHOENIX_PARAMS.hand,
    shapes: handShapes,
    slots: (p) => ({ mount: hangMount([1, 0, 0]), ...rowSlots("hand", p) }),
  },
  feather: {
    params: PHOENIX_PARAMS.feather,
    shapes: vane,
    slots: () => ({ mount: axisMount() }),
  },
  covert: {
    params: PHOENIX_PARAMS.covert,
    shapes: covertShapes,
    slots: () => ({ mount: axisMount() }),
  },
  plume: {
    params: PHOENIX_PARAMS.plume,
    shapes: plumeShapes,
    slots: (p) => ({
      mount: axisMount(),
      bend: plumeBend(-PLUME_DROP - p.len / PLUME_SEGMENTS, [0, 0, 1]),
    }),
  },
  plumeLink: {
    params: PHOENIX_PARAMS.plumeLink,
    shapes: plumeLinkShapes,
    slots: (p) => ({
      mount: axisMount(),
      bend: plumeBend(-p.len / PLUME_SEGMENTS, [1, 0, 0]),
    }),
  },
  tailHub: {
    params: PHOENIX_PARAMS.tailHub,
    layout: hubLayout,
    shapes: tailHubShapes,
    slots: (p, H) => ({
      mount: { pos: [0, 0, 0], n: [0, 0, 1], f: [1, 0, 0] },
      // the plumes, bottom to top on the one upright bolt
      ...Object.fromEntries(
        TAIL_FAN.map((_, i) => [
          `plume${i}`,
          {
            pos: [0, -H.stack / 2 + (i + 0.5) * FAN_PITCH, H.boltZ],
            n: [0, 0, -1],
            f: [0, 1, 0],
            anchor: "axis",
            joint: J.fan,
          },
        ]),
      ),
      // streamers: a ball each on the deck's rear edge
      ...Object.fromEntries(
        Array.from({ length: STREAMERS }, (_, i) => [
          `stream${i}`,
          {
            pos: [(i - 0.5) * 0.22, H.deckY + 0.06, -p.len],
            n: [0, 0, -1],
            f: [1, 0, 0],
            joint: J.ribbon,
          },
        ]),
      ),
    }),
  },
  ribbonRoot: {
    params: PHOENIX_PARAMS.ribbonRoot,
    shapes: ribbonRootShapes,
    slots: (p) => ({
      mount: { pos: [0, 0, 0], n: [0, 0, 1], f: [1, 0, 0] },
      // the ribbon's first pin: lateral, so the ribbon waves up and down
      tip: streamerPin([0, 0, -p.len - 0.03], [0, 0.04, -1]),
    }),
  },
  streamer: {
    params: PHOENIX_PARAMS.streamer,
    shapes: streamerShapes,
    slots: (p) => ({
      mount: axisMount(),
      tip: streamerPin([0, -p.len - 0.04, 0], [0, -1, 0]),
    }),
  },
  ocellus: {
    params: PHOENIX_PARAMS.ocellus,
    shapes: ocellusShapes,
    slots: () => ({ mount: axisMount() }),
  },
  thigh: {
    params: PHOENIX_PARAMS.thigh,
    shapes: thighShapes,
    slots: (p) => ({ mount: hangMount(), knee: endDown(p.len, J.knee) }),
  },
  shin: {
    params: PHOENIX_PARAMS.shin,
    shapes: shinShapes,
    slots: (p) => ({
      mount: hangMount([1, 0, 0]),
      ankle: endDown(p.len, J.ankle),
    }),
  },
  foot: {
    params: PHOENIX_PARAMS.foot,
    shapes: footShapes,
    slots: (p) => ({
      mount: hangMount([1, 0, 0]),
      ...Object.fromEntries(
        FOOT_TOES.map((t, i) => [`toe${i}`, toeSlot(p, t)]),
      ),
    }),
  },
  toe: {
    params: PHOENIX_PARAMS.toe,
    shapes: toeShapes,
    slots: (p) => ({
      mount: axisMount(),
      tip: {
        pos: [0, -p.len - 0.01, 0],
        n: [0, -Math.cos(0.2), -Math.sin(0.2)],
        f: [1, 0, 0],
        anchor: "axis",
        joint: J.claw,
      },
    }),
  },
  claw: {
    params: PHOENIX_PARAMS.claw,
    shapes: clawShapes,
    slots: () => ({ mount: axisMount() }),
  },
});
