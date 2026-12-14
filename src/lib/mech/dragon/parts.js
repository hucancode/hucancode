// DRAGON PART KIT — head, jaw, body segments, tapering segments, limbs, tail.
//
// A part is a BODY and its SLOTS. It models NO joint: a slot that offers one
// just names the kind and its proportions, and the assemble engine instantiates
// the real hardware there — female half on this part, male half on the child,
// bones on the axis. So the numbers below are body numbers only; nothing here
// stacks up a joint's internal reach.
//
// Slot convention: a slot is the FACE the joint bolts to, `n` pointing out of
// the body, `f` naming the part axis that lands on the joint's pin. A slot
// marked anchor: "axis" instead puts the joint's AXIS on it — used where the
// body is modeled around a bare pin (the jaw).
import { HPI } from "../joints.js";
import { createPartKit } from "../kit.js";

// editable per-part parameters — BODY shape only
export const DRAGON_PARAMS = {
  head: { headW: 1.2, snoutLen: 1.1, eyeR: 0.17, hornLen: 0.9 },
  jaw: { jawW: 0.66, jawLen: 1.55 },
  bodySegment: { bodyR: 0.55, segLen: 1.6, discs: 4, finR: 0.45 },
  bodySegment2: { rFront: 0.55, rRear: 0.36, segLen: 1.6, finR: 0.4 },
  upperArm: { len: 0.45, w: 0.38 },
  forearm: { len: 0.4, clawR: 0.3 },
  thigh: { len: 0.5, w: 0.46 },
  shin: { len: 0.45, footLen: 0.35, clawR: 0.28 },
  tail: { coreLen: 1.4, bodyR: 0.4, tipLen: 1.2 },
};

// The joints the dragon is bolted together with. A part names these on the
// slots it offers; the two halves of one joint therefore come from ONE
// declaration and can never drift apart.
export const DRAGON_JOINTS = {
  spine: {
    kind: "ball",
    p: {
      ballR: 0.26,
      socketT: 0.09,
      studLen: 0.14,
      flangeT: 0.12,
      flangeW: 0.8,
      base: "disc",
    },
  },
  spine2: {
    kind: "ball",
    p: {
      ballR: 0.24,
      socketT: 0.08,
      studLen: 0.13,
      flangeT: 0.12,
      flangeW: 0.7,
      base: "disc",
    },
  },
  jaw: {
    kind: "hinge",
    p: { jaw: 0.4, lugT: 0.1, lugL: 0.36, lugD: 0.32, pinR: 0.09 },
  },
  shoulder: {
    kind: "discHinge",
    p: { jaw: 0.1, lugT: 0.055, lugL: 0.34, lugD: 0.22, pinR: 0.045 },
  },
  hip: {
    kind: "discHinge",
    p: { jaw: 0.12, lugT: 0.065, lugL: 0.38, lugD: 0.26, pinR: 0.055 },
  },
  elbow: {
    kind: "hinge",
    p: { jaw: 0.14, lugT: 0.07, lugL: 0.3, lugD: 0.28, pinR: 0.06 },
  },
  knee: {
    kind: "hinge",
    p: { jaw: 0.16, lugT: 0.075, lugL: 0.32, lugD: 0.3, pinR: 0.07 },
  },
};

// head anchors: where the neck boss ends, and the jaw pin the mandible swings on
const HEAD_NECK_Z = -1.18; // rear face of the neck boss
const HEAD_JAW_PIN = [0, 0.02, -0.12]; // jaw hinge pin (X axis), under the skull

// DRAGON HEAD — boxes only for the skull (the engine has no boolean cut, so the
// EYE HOLES are real gaps: a roof box, a floor box and a narrow core box leave
// an open rectangular window on each side of the mid-section; the eyeball sits
// on the core inside the window). Slope-top boxes shape the brow and snout.
// +Z = forward (snout), Y up. The jaw is its OWN part, hinged under the skull.
const cuboid = (args, at, rot) => ({ prim: "box", args, at, rot });

const headShapes = (p) => {
  const W = p.headW;
  const sides = [1, -1];
  return [
    cuboid([W, 0.7, 1.0], [0, 0.55, -0.4]), // cranium: rear skull block, y 0.2..0.9
    // mid-section z 0.1..0.5 — the eye window lives here
    cuboid([W, 0.18, 0.4], [0, 0.81, 0.3]), // roof strip
    cuboid([W, 0.18, 0.4], [0, 0.29, 0.3]), // floor strip
    cuboid([W * 0.42, 0.34, 0.4], [0, 0.55, 0.3]), // core between the eyes
    // eyes in the window holes: a camera-lens stack along the outward X axis —
    // eyeball, iris ring proud of the ball's surface, pupil boss poking past
    // the front pole
    sides.map((s) => {
      const R = p.eyeR,
        xc = s * (W * 0.21 + R * 0.55);
      const lens = (args, off) => ({
        prim: "cylinder",
        args,
        rot: [["z", s * -HPI]],
        at: [xc + s * off, 0.55, 0.3],
      });
      return [
        { prim: "sphere", args: [R, 16, 10], at: [xc, 0.55, 0.3] },
        lens([R * 0.8, 0.08, 14], R * 0.8), // iris ring
        lens([R * 0.45, 0.07, 12], R * 1.02), // pupil boss
      ];
    }),
    // brow: slope box over the window, dropping toward the snout
    cuboid([W, 0.26, 0.5, 0.62], [0, 1.03, 0.15]),
    // per-eye brow ridges: small slope blocks jutting past the brow's front edge
    sides.map((s) =>
      cuboid([W * 0.3, 0.13, 0.3, 0.55], [s * W * 0.32, 0.95, 0.48]),
    ),
    // snout: slope-top box, nose end lower
    cuboid([W * 0.65, 0.5, p.snoutLen, 0.44], [0, 0.62, 0.5 + p.snoutLen / 2]),
    // nasal crest: thin slope ridge riding the snout centerline
    cuboid(
      [0.12, 0.16, p.snoutLen * 0.65, 0.5],
      [0, 0.86, 0.5 + p.snoutLen * 0.38],
    ),
    // nose tip: small steep slope block
    cuboid([W * 0.45, 0.24, 0.18, 0.5], [0, 0.49, 0.5 + p.snoutLen + 0.09]),
    // nostrils: short bosses buried in the nose tip, barely proud of its face
    sides.map((s) => ({
      prim: "cylinder",
      args: [0.06, 0.08, 10],
      rot: [["x", HPI]],
      at: [s * W * 0.12, 0.5, 0.5 + p.snoutLen + 0.12],
    })),
    // upper fangs: two per side hanging from the snout underside, the rear shorter
    sides.map((s) =>
      [0.18, 0.12].map((h, i) =>
        cuboid(
          [0.08, h, 0.08],
          [s * W * 0.22, 0.37 - h / 2, 0.5 + p.snoutLen - 0.1 - i * 0.35],
        ),
      ),
    ),
    // cheek armor: slope plate on each skull flank with vent slats
    sides.map((s) => [
      cuboid([0.12, 0.52, 0.78, 0.55], [s * (W / 2 + 0.06), 0.5, -0.38]),
      [0.36, 0.5].map((y) =>
        cuboid([0.05, 0.07, 0.44], [s * (W / 2 + 0.13), y, -0.42]),
      ),
    ]),
    // antlers: a root block seated flat on the roof, then a stepped run of
    // axis-aligned boxes hanging off its outer side face, extending BACK along
    // -Z and up (full-wedge tip turned 180deg so the point aims -Z)
    sides.map((s) => {
      const L = p.hornLen;
      const x = s * W * 0.32;
      const ax = x + s * 0.21; // side plane, 0.04 into the root
      const L1 = L * 0.6,
        L2 = L * 0.45;
      const kz = -0.55 - L1; // step point
      return [
        cuboid([0.3, 0.3, 0.36], [x, 1.05, -0.64]), // root block on the roof
        cuboid([0.2, 0.24, L1], [ax, 1.05, -0.55 - L1 / 2]), // lower shaft
        cuboid([0.24, 0.36, 0.28], [ax, 1.17, kz + 0.05]), // riser
        cuboid([0.18, 0.2, L2], [ax, 1.25, kz + 0.05 - L2 / 2]), // upper shaft
        cuboid(
          [0.18, 0.2, 0.5, 0.96],
          [ax, 1.25, kz - L2 - 0.13],
          [["y", Math.PI]],
        ), // wedge tip
      ];
    }),
    {
      prim: "halfCylinderBox", // crest fin: D-plate on the skull roof, round side up
      args: [0.32, 0.09, 0.35, 16],
      rot: [
        ["x", -HPI],
        ["y", HPI],
      ],
      at: [0.045, 0.92, -0.5],
    },
    // neck mount: seat plate + cylinder boss pointing out the back (-Z). The
    // boss's rear FACE is the neck slot — the spine ball bolts straight onto it.
    {
      prim: "box", // plate, sunk in
      args: [0.5, 0.16, 0.5],
      rot: [
        ["move", [0, -0.08, 0]],
        ["x", -HPI],
      ],
      at: [0, 0.55, -0.9],
    },
    {
      prim: "cylinder", // boss
      args: [0.25, 0.28, 20],
      rot: [["x", -HPI]],
      at: [0, 0.55, -0.9],
    },
  ];
};

// DRAGON JAW — the mandible: a plate with teeth and slope side walls, modeled
// around the HINGE PIN it swings on (the pin is the local origin, so the bone
// the rig spends on the jaw turns it exactly where the hardware does).
const jawShapes = (p) => {
  const w = p.jawW,
    len = p.jawLen;
  return [
    cuboid([w, 0.22, len], [0, -0.24, len / 2 - 0.15]), // jaw plate
    [-w * 0.33, 0, w * 0.33].map((x) =>
      cuboid([0.07, 0.14, 0.07], [x, -0.06, len - 0.4]),
    ), // teeth
    [1, -1].map(
      (s) =>
        cuboid(
          [0.08, 0.2, len * 0.6, 0.5],
          [s * (w / 2 + 0.04), -0.2, len * 0.4],
        ), // mandible side walls
    ),
  ];
};

// spine fin: QUARTER disc standing on the back at height y — arc rising from
// the front like a lego curved slope, vertical trailing edge at the rear
const spineFin = (finR, y, z) => ({
  prim: "quarterCylinder",
  args: [finR, 0.12, 14],
  rot: [["z", HPI]],
  at: [0.06, y - 0.05, z],
});

// DRAGON BODY SEGMENT — same construction as the Blender kit piece: solid
// half-cylinder upper back, belly = stacked half-cylinder discs with small
// gaps, D-plate spine fins, side planks. The REAR face carries the spine ball
// the next segment plugs into; the FRONT face is where this one plugs in, so
// copies daisy-chain and the spine bends in any direction.
const bodySegmentShapes = (p) => {
  const R = p.bodyR,
    len = p.segLen,
    cy = R,
    plankT = 0.1;
  const n = Math.max(1, Math.round(p.discs));
  const pitch = len / n,
    t = pitch - 0.07;
  return [
    {
      prim: "halfCylinder", // upper back: one solid half cylinder, dome up
      args: [R, len, 20],
      rot: [["x", -HPI]],
      at: [0, cy, len],
    },
    // belly: stacked discs, dome down, small gaps between them
    Array.from({ length: n }, (_, i) => ({
      prim: "halfCylinder",
      args: [R * 0.94, t, 16],
      rot: [["x", HPI]],
      at: [0, cy, i * pitch + 0.035],
    })),
    // side planks slapped on both flanks — the limb mounting pads
    [1, -1].map((s) =>
      cuboid(
        [plankT, R * 0.95, len * 0.86],
        [s * (R + plankT / 2), cy, len / 2],
      ),
    ),
    // spine fins riding the back radius
    [0.3, 0.7].map((f) => spineFin(p.finR, cy + R, f * len)),
  ];
};

// DRAGON BODY SEGMENT TYPE 2 — tapered variant: the core is a CUT CONE lying
// along the spine (wide at the front, narrow at the rear), so a chain of them
// forms a shrinking neck or tail run.
const bodySegment2Shapes = (p) => {
  const len = p.segLen,
    R0 = p.rRear,
    R1 = p.rFront,
    cy = R1;
  return [
    {
      prim: "coneCut", // core cone
      args: [R0, R1, len, 24],
      rot: [["x", HPI]],
      at: [0, cy, 0],
    },
    [0.3, 0.7].map((f) => spineFin(p.finR, cy + R0 + (R1 - R0) * f, f * len)),
  ];
};

// DRAGON UPPER ARM — a box limb hanging off the shoulder's disc hinge, with a
// slope armor plate on its front face. Its bottom face carries the elbow.
const upperArmShapes = (p) => [
  cuboid([p.w, p.len, 0.42], [0, -p.len / 2, 0]),
  cuboid([p.w * 0.84, p.len * 0.6, 0.08, 0.5], [0, -p.len * 0.4, 0.24]),
];

// DRAGON FOREARM — forearm box + armor, wrist barrel, palm block, and a claw of
// three segmented fingers with quarter-disc talons. The distal digits and their
// blades are CURLED about a shared knuckle line — a fixed shape, not a joint:
// nothing in the rig drives them.
const CLAW_CURL = 0.45;

const forearmShapes = (p) => {
  const L = p.len;
  const wy = -(L + 0.05); // wrist barrel
  const py = wy - 0.17; // palm block
  const jy = py - 0.26,
    jz = 0.06; // knuckle line
  const curled = (row, fx) => ({
    ...row,
    rot: [...(row.rot ?? []), ["x", -CLAW_CURL]],
    at: [fx, jy, jz],
  });
  return [
    cuboid([0.3, L, 0.34], [0, -L / 2, 0]),
    cuboid([0.24, L * 0.65, 0.08, 0.5], [0, -L * 0.45, 0.19]),
    {
      prim: "cylinder",
      args: [0.12, 0.36, 18],
      rot: [["z", -HPI]],
      at: [-0.18, wy, 0],
    },
    cuboid([0.34, 0.24, 0.3], [0, py, 0.02]),
    [-0.14, 0, 0.14].map((fx) => [
      cuboid([0.09, 0.16, 0.11], [fx, py - 0.18, jz]), // proximal digit
      // distal digit and talon, curled about the knuckle line
      curled(
        { ...cuboid([0.08, 0.14, 0.1]), rot: [["move", [0, -0.07, 0]]] },
        fx,
      ),
      curled(
        {
          prim: "quarterCylinder",
          args: [p.clawR, 0.08, 10],
          rot: [
            ["z", -HPI],
            ["move", [-0.04, -0.12, -0.05]],
          ],
        },
        fx,
      ),
    ]),
    {
      prim: "quarterCylinder", // thumb talon: smaller quarter disc off the palm's inner side
      args: [p.clawR * 0.7, 0.08, 10],
      rot: [["z", -HPI]],
      at: [0.21, py - 0.08, -0.06],
    },
  ];
};

// DRAGON THIGH — the chunkier limb box; its bottom face carries the knee.
const thighShapes = (p) => [cuboid([p.w, p.len, 0.54], [0, -p.len / 2, 0])];

// DRAGON SHIN — shin box, ankle barrel, flat foot, quarter-disc toe claws.
const shinShapes = (p) => {
  const L = p.len;
  const ay = -(L + 0.05);
  return [
    cuboid([0.34, L, 0.4], [0, -L / 2, 0]),
    {
      prim: "cylinder", // ankle barrel
      args: [0.13, 0.4, 18],
      rot: [["z", -HPI]],
      at: [-0.2, ay, 0],
    },
    cuboid([0.46, 0.2, p.footLen], [0, ay - 0.05, p.footLen / 2 - 0.12]),
    // toe nails: flat base on the ground, vertical rear edge against the foot,
    // arc curving over the top to a forward tip at ground level
    [-0.18, -0.04, 0.1].map((x) => ({
      prim: "quarterCylinder",
      args: [p.clawR, 0.08, 10],
      rot: [["z", HPI]],
      at: [x + 0.08, ay - 0.15, p.footLen - 0.15],
    })),
  ];
};

// DRAGON TAIL — a stack of FULL discs shrinking toward the tip (no shell, no
// fins) and a CONE spiking back from the smallest disc as the tip. A leaf: it
// only brings a mount face.
const tailShapes = (p) => {
  const R = p.bodyR,
    len = p.coreLen,
    cy = R;
  const n = Math.max(3, Math.round(len / 0.28));
  const pitch = len / n,
    t = pitch - 0.06;
  return [
    Array.from({ length: n }, (_, i) => {
      const f = (i + 0.5) / n; // 0 = tip end, 1 = front
      return {
        prim: "cylinder",
        args: [R * (0.5 + 0.5 * f), t, 20],
        rot: [["x", HPI]],
        at: [0, cy, i * pitch + 0.03],
      };
    }),
    {
      prim: "cone", // tip spike
      args: [R * 0.5, p.tipLen, 20],
      rot: [["x", -HPI]],
      at: [0, cy, 0.03],
    },
  ];
};

// PART SLOTS — the faces this part bolts through. `mount` is where the part
// itself hangs from its parent (its male half lands there); every other slot
// OFFERS a joint to a child, and the part owns that joint's female half.
//
// f = the part axis that ends up along the joint's pin. Spine balls spin freely,
// so their f only sets the roll; the limb pads put the shoulder pin along the
// body axis (Z), which leaves the disc turning fore/aft — the swim stroke.
const J = DRAGON_JOINTS;

const hang = (f) => ({ pos: [0, 0, 0], n: [0, 1, 0], f });
const endDown = (len, joint) => ({
  pos: [0, -len, 0],
  n: [0, -1, 0],
  f: [1, 0, 0],
  joint,
});

export const DRAGON_KIT = createPartKit({
  head: {
    params: DRAGON_PARAMS.head,
    shapes: headShapes,
    slots: () => ({
      // the head is the chain root: it hangs from nothing, and its neck boss
      // face carries the spine ball the first segment plugs into
      neck: {
        pos: [0, 0.55, HEAD_NECK_Z],
        n: [0, 0, -1],
        f: [0, 1, 0],
        joint: J.spine,
      },
      jaw: {
        pos: [...HEAD_JAW_PIN],
        n: [0, -1, 0],
        f: [1, 0, 0],
        anchor: "axis",
        joint: J.jaw,
      },
    }),
  },
  jaw: {
    params: DRAGON_PARAMS.jaw,
    shapes: jawShapes,
    slots: () => ({ mount: { ...hang([1, 0, 0]), anchor: "axis" } }),
  },
  bodySegment: {
    params: DRAGON_PARAMS.bodySegment,
    shapes: bodySegmentShapes,
    slots: (p) => {
      const cy = p.bodyR,
        x = p.bodyR + 0.1;
      return {
        mount: { pos: [0, cy, p.segLen], n: [0, 0, 1], f: [0, 1, 0] }, // front face
        rear: { pos: [0, cy, 0], n: [0, 0, -1], f: [0, 1, 0], joint: J.spine },
        // limb pads on the side planks: bare unless a link bolts a joint on.
        // The flanks are MIRROR IMAGES, and a joint can only be SEATED by a
        // rotation, never a reflection — so the right pad reverses the pin
        // direction (f) instead, which is what a mirrored clevis IS. The rig's
        // per-side signs then swim the two limbs together.
        flankL: { pos: [-x, cy, p.segLen / 2], n: [-1, 0, 0], f: [0, 0, 1] },
        flankR: { pos: [x, cy, p.segLen / 2], n: [1, 0, 0], f: [0, 0, -1] },
      };
    },
  },
  bodySegment2: {
    params: DRAGON_PARAMS.bodySegment2,
    shapes: bodySegment2Shapes,
    slots: (p) => ({
      mount: { pos: [0, p.rFront, p.segLen], n: [0, 0, 1], f: [0, 1, 0] },
      rear: {
        pos: [0, p.rFront, 0],
        n: [0, 0, -1],
        f: [0, 1, 0],
        joint: J.spine2,
      },
    }),
  },
  upperArm: {
    params: DRAGON_PARAMS.upperArm,
    shapes: upperArmShapes,
    slots: (p) => ({
      mount: hang([0, 0, 1]),
      elbow: endDown(p.len, J.elbow),
    }),
  },
  forearm: {
    params: DRAGON_PARAMS.forearm,
    shapes: forearmShapes,
    slots: () => ({ mount: hang([1, 0, 0]) }),
  },
  thigh: {
    params: DRAGON_PARAMS.thigh,
    shapes: thighShapes,
    slots: (p) => ({ mount: hang([0, 0, 1]), knee: endDown(p.len, J.knee) }),
  },
  shin: {
    params: DRAGON_PARAMS.shin,
    shapes: shinShapes,
    slots: () => ({ mount: hang([1, 0, 0]) }),
  },
  tail: {
    params: DRAGON_PARAMS.tail,
    shapes: tailShapes,
    slots: (p) => ({
      mount: { pos: [0, p.bodyR, p.coreLen], n: [0, 0, 1], f: [0, 1, 0] },
    }),
  },
});
