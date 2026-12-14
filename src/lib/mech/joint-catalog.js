// JOINT CATALOG — the reference view of the joint engine: one joint on its own,
// its modeling params and its DOFs exposed. Purely a viewer; the mechanisms live
// in joints.js and every rig bolts through the same specs.
//
// The pose sliders drive the joint's DOF channels — the SAME channels a rig's
// bones bind to, so what the catalog shows a joint doing is exactly what it
// does in a figure. Pose arrives in RADIANS (the catalog UI converts degrees).
import { JOINTS, JOINT_DEFAULTS, jointModel } from "./joints.js";
import { collect } from "./kit.js";

const D = JOINT_DEFAULTS;
const clevisPin = ({ pinR, jaw, lugT, clr, pinOut }) => ({
  pinR,
  jaw,
  lugT,
  clr,
  pinOut,
});

export const JOINT_PARAMS = {
  hinge: { ...D.hinge, tang: 0, discF: 0, discM: 0 },
  discHinge: { ...D.hinge },
  wrist: { ...D.hinge, tang: 0, discF: 0, discMid: 1, discM: 1 },
  // the yokes clear while each jaw is wider than the other's knuckle (lugD)
  cardan: { ...D.hinge, lugD: 0.45, discF: 0, discM: 0 },
  pin: clevisPin(D.hinge),
  gimbal: clevisPin(D.hinge),
  ball: { ...D.ball, disc: 0 },
  pivot: { ...D.pivot },
  prismatic: { ...D.prismatic },
};

// the DOF channels of each joint, in bone order — one slider per bone the joint
// would cost a rig (a ball's one free bone takes all three)
export const JOINT_POSE = Object.fromEntries(
  Object.keys(JOINT_PARAMS).map((k) => [
    k,
    Object.fromEntries(JOINTS[k].pose.map((c) => [c, 0])),
  ]),
);

export const JOINT_NAMES = Object.keys(JOINT_PARAMS);

export function jointCatalogModel(kind, seed = 1, params = null, pose = null) {
  const p = { ...JOINT_PARAMS[kind], ...(params || {}) };
  const q = {};
  for (const k of Object.keys(JOINT_POSE[kind])) q[k] = pose?.[k] ?? 0; // radians (a prismatic slide is a distance, same path)
  // the params carry the joint's build flags too (disc / tang), so one object
  // drives both geometry and build options
  return collect((add) => jointModel(kind, add, p, q), seed);
}
