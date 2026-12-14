// DRAGON RIG — DATA, plus the one thing really the dragon's own: the spine solve.
// Everything mechanical belongs to the engines (parts, joints, skeleton, assemble);
// this file only says WHICH parts hang off which, and drives the bones it was handed.
//
// The body rides a CLOSED CATMULL-ROM LOOP: the spine's ball joints are chord-marched
// along the curve at the exact pitches the assembly reports, so every stud lands in
// its socket, and `offset` slides the dragon along it.
//
// The public surface is a handful of SLIDERS (DRAGON_POSE) — all a choreographer or a
// page ever touches.
import { DRAGON_KIT, DRAGON_JOINTS } from "./parts.js";
import { createRig, rigCache } from "../rig.js";
import { rideLoop, spineOnPath } from "../solvers/ride.js";

// angles are RADIANS end to end here; degrees live only in the UI pages.
const DEG = Math.PI / 180; // radian value of one degree, for writing constants

// runtime rig controls (radians, except offset = 0..1 along the loop)
export const DRAGON_POSE = {
  offset: 0,
  jaw: 12 * DEG,
  armSwing: Math.PI / 6,
  elbow: Math.PI / 4,
  legSwing: -25 * DEG,
  knee: 35 * DEG,
};

const SEG_P = { bodyR: 0.5, segLen: 1.35, discs: 3, finR: 0.38 };
const SEG7_P = { rFront: 0.5, rRear: 0.42, segLen: 1.15, finR: 0.34 }; // first taper stage
const TAPER_P = { rFront: 0.42, rRear: 0.34, segLen: 1.15, finR: 0.3 }; // tapers into the tail
const TAIL_P = { coreLen: 1.3, bodyR: 0.34, tipLen: 1.4 }; // bodyR matches the taper's rRear

// THE RIG DEFINITION — every link: a part, the parent slot it bolts to, and
// (for a limb) the pose channels its joint's DOFs listen to. `spine` links get
// their bone rotations solved from the ride curve instead. The limb joints are
// declared on the LINK, not the segment's slot: a flank pad only grows a
// shoulder where a limb actually hangs.
const segment = (name, parent, params = SEG_P, part = "bodySegment") => ({
  name,
  part,
  params,
  parent,
  at: "rear",
  spine: true,
});

// one limb: an upper piece on a flank's disc hinge, a lower piece on its hinge.
// `sign` flips the channels on the right flank, `phase` offsets the swim stroke.
const limb = (S, seg, kind, sign, phase) => {
  const up = kind === "arm" ? "upperArm" : "thigh";
  const lo = kind === "arm" ? "forearm" : "shin";
  const joint = kind === "arm" ? DRAGON_JOINTS.shoulder : DRAGON_JOINTS.hip;
  return [
    {
      name: `${kind}${S}`,
      part: up,
      parent: seg,
      at: `flank${S}`,
      joint,
      limb: kind,
      sign,
      phase,
    },
    {
      name: `${lo}${S}`,
      part: lo,
      parent: `${kind}${S}`,
      at: kind === "arm" ? "elbow" : "knee",
      limb: lo,
      sign,
      phase,
    },
  ];
};

export const DRAGON_DEF = [
  { name: "head", part: "head", pivot: "neck" }, // root
  { name: "jaw", part: "jaw", parent: "head", at: "jaw", angles: [["jaw", 1]] },
  {
    name: "seg1",
    part: "bodySegment",
    params: SEG_P,
    parent: "head",
    at: "neck",
    spine: true,
  },
  segment("seg2", "seg1"),
  segment("seg3", "seg2"),
  segment("seg4", "seg3"),
  segment("seg5", "seg4"),
  segment("seg6", "seg5"),
  segment("seg7", "seg6", SEG7_P, "bodySegment2"),
  segment("taper1", "seg7", TAPER_P, "bodySegment2"),
  segment("taper2", "taper1", TAPER_P, "bodySegment2"),
  segment("taper3", "taper2", TAPER_P, "bodySegment2"),
  segment("tail", "taper3", TAIL_P, "tail"),
  // limbs: the shoulder / hip disc hinge spends 3 bones (disc spin, pin swing,
  // disc spin) — the stroke rides the first, the other two rest at zero. The
  // right flank seats the SAME joint with its pin reversed (a joint can only be
  // seated by a rotation, never a reflection — see the flank slots), so that
  // side's channels take the opposite `sign` and the pair strokes together.
  ...limb("L", "seg2", "arm", 1, 0),
  ...limb("R", "seg2", "arm", -1, 0.5),
  ...limb("L", "seg5", "leg", 1, 0.5),
  ...limb("R", "seg5", "leg", -1, 0),
];

// which slider each limb link's driven bone reads, and where in its joint's DOF
// list that bone sits: an upper limb turns the shoulder/hip DISC (DOF 0), a
// lower limb swings the elbow/knee PIN (its only DOF)
const LIMB = {
  arm: { dof: 0, key: "armSwing", amp: "swing", lag: 0, mirror: true },
  forearm: { dof: 0, key: "elbow", amp: "bend", lag: -Math.PI / 2 },
  leg: { dof: 0, key: "legSwing", amp: "swing", lag: 0, mirror: true },
  shin: { dof: 0, key: "knee", amp: "bend", lag: -Math.PI / 2 },
};

// SWIM STROKE — a second animation layered on the base limb pose, its timeline
// driven by the SAME loop offset: `strokes` paddle cycles per lap, swing/bend =
// oscillation amplitudes (degrees) around the sliders, and bend LAGS swing by a
// quarter cycle so each limb whips like a paddle. Left/right run at OPPOSITE
// phases, and so do front/rear — diagonal pairs stroke together, a trot-like
// paddling gait.
const SWIM = { strokes: 4, swing: 22 * DEG, bend: 20 * DEG };

// closed flight loop the spine rides (roughly a ring, strongly undulating in Y
// — alternating crests and troughs so the dragon visibly swims up and down)
const LOOP_PTS = [
  [7.8, 5.5, 0],
  [5.5, 2.7, 5.5],
  [0, 5.2, 7.7],
  [-5.5, 2.5, 5.5],
  [-7.8, 5.6, 0],
  [-5.5, 2.6, -5.5],
  [0, 5.0, -7.7],
  [5.5, 2.8, -5.5],
];

let _defaultLoop = null;
const defaultLoop = () => (_defaultLoop ??= rideLoop(LOOP_PTS));

// the ride path is the solve argument; without one the dragon flies its own loop
const spineOnLoop = (o, d, ctx, path) =>
  spineOnPath(o, d, ctx, path ?? defaultLoop());

// LIMBS — the sliders, plus the swim stroke layered on top. One driven bone each:
// the shoulder / hip disc, the elbow / knee pin.
function swimLimbs(o, d) {
  const swimLap = o.swim ?? o.offset; // one timeline drives ride and gait
  for (const x of d.links) {
    if (!x.limb) continue;
    const m = LIMB[x.limb];
    const ph =
      ((((swimLap % 1) + 1) % 1) * SWIM.strokes + (x.phase || 0)) * 2 * Math.PI;
    // the disc channels read the flank's sign (its pin is reversed); the pin
    // channels (elbow, knee) bend the same way on both sides
    const s = m.mirror ? x.sign : 1;
    d.setDOF(
      x.name,
      m.dof,
      s * (o[m.key] + SWIM[m.amp] * Math.sin(ph + m.lag)),
    );
  }
}

export function createDragonRig(seed = 1) {
  const { model, rig, ctx } = createRig({
    kit: DRAGON_KIT,
    links: DRAGON_DEF,
    rest: DRAGON_POSE,
    seed,
    setup(d) {
      // the spine chain, and the PITCH of each link — the chord from its parent's
      // ball centre to its own. The assembly already worked that out when it seated
      // the joints: it IS the offset of the link's first bone (driver.reach).
      const spine = d.links.filter((x) => x.spine);
      for (const x of spine) x.pitch = d.reach(x.name);
      const pitch = spine.reduce((a, x) => a + x.pitch, 0);
      const tailChord = TAIL_P.coreLen; // orients the last link
      return { spine, pitch, tailChord };
    },
    solve: [spineOnLoop, swimLimbs],
  });

  return { model, pitch: ctx.pitch, rig };
}

// the compiled rig is cached per seed, so calling dragonModel() every frame
// stays cheap
const rigFor = rigCache(createDragonRig);

export function dragonModel(seed = 1, pose = {}, opts = {}, path = null) {
  return rigFor(seed).model(pose, opts, path);
}
