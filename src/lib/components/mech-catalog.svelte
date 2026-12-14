<script>
  // The merged catalog panel the mech playground's "blocks" tab mounts: the
  // JOINT blocks and the PRIMITIVE blocks they are built from, stacked in one
  // panel. Neither depends on a rig, so it stays self-contained; the active
  // list is whichever one the user last picked from, and that drives `model`
  // and `sel` so the page can frame the scene.
  import {
    JOINT_NAMES, JOINT_PARAMS, JOINT_POSE, jointCatalogModel,
  } from "#lib/mech/joint-catalog.js";
  import { primitiveModel, PRIM_PARAMS, PRIM_NAMES } from "#lib/mech/primitives-catalog.js";
  // ---- catalog UI surface (inlined from #lib/ui/catalog.js) ----
// CATALOG UI SURFACE — the slider rows and labels for the joint / primitive
// catalog panels shared by the mech playgrounds. The geometry they control lives
// in lib/mech (joints.js, primitives.js); the catalog model builders live in
// lib/mech/*-catalog.js.
const D = Math.PI / 180;

const JOINT_LABELS = {
  hinge: "hinge", hingeTwist: "hinge + twist", discHinge: "disc hinge",
  wrist: "wrist (2 pins + twist)", cardan: "cardan (2 pins, one spider)",
  pin: "bare pin", gimbal: "gimbal (pin + flex + roll)", ball: "ball", pivot: "pivot", prismatic: "prismatic",
};

// [key, label, min, max, step?] sliders per joint; a 0/1/1 row is a flag
const CLEVIS = [
  ["jaw", "clevis jaw", 0.1, 0.6], ["lugT", "lug thickness", 0.05, 0.3],
  ["lugL", "lug length", 0.3, 1.2], ["lugD", "lug depth", 0.2, 1.2],
  ["pinR", "pin radius", 0.06, 0.24], ["pinOut", "pin overhang", 0, 0.2],
  ["flangeT", "flange thickness", 0.08, 0.5], ["clr", "lug clearance", 0.004, 0.08],
];

const JOINT_CTL = {
  hinge: [...CLEVIS, ["tang", "solid tang", 0, 1, 1], ["discF", "female disc base", 0, 1, 1], ["discM", "male disc base", 0, 1, 1]],
  hingeTwist: [...CLEVIS, ["tang", "solid tang", 0, 1, 1], ["discF", "female disc base", 0, 1, 1]],
  discHinge: CLEVIS,
  cardan: [...CLEVIS, ["discF", "female disc base", 0, 1, 1], ["discM", "male disc base", 0, 1, 1]],
  wrist: [...CLEVIS, ["tang", "solid tang", 0, 1, 1], ["discF", "top disc base", 0, 1, 1], ["discMid", "middle disc base", 0, 1, 1], ["discM", "bottom disc base", 0, 1, 1]],
  pin: [["pinR", "pin radius", 0.04, 0.24], ["jaw", "span", 0.05, 0.6], ["lugT", "lug thickness", 0.02, 0.3], ["clr", "clearance", 0.004, 0.08], ["pinOut", "pin overhang", 0, 0.2]],
  gimbal: [["pinR", "pin radius", 0.04, 0.24], ["jaw", "span", 0.05, 0.6], ["lugT", "lug thickness", 0.02, 0.3], ["clr", "clearance", 0.004, 0.08], ["pinOut", "pin overhang", 0, 0.2]],
  pivot: [["barrelR", "barrel radius", 0.12, 0.6], ["barrelLen", "barrel length", 0.3, 1.8], ["flangeR", "flange radius", 0.2, 0.9], ["neckR", "neck radius", 0.08, 0.4], ["neckLen", "neck length", 0.05, 0.5], ["capR", "cap radius", 0.12, 0.6]],
  prismatic: [["sleeveW", "sleeve width", 0.2, 1.0], ["sleeveLen", "sleeve length", 0.3, 1.5], ["sleeveD", "sleeve depth", 0.2, 1.0], ["ramW", "ram width", 0.1, 0.7], ["ramLen", "ram length", 0.2, 1.5]],
  ball: [["ballR", "ball radius", 0.15, 0.6], ["socketT", "socket wall", 0.05, 0.25], ["cut", "socket mouth", 0.4, 0.9], ["studR", "stud radius", 0.05, 0.25], ["studLen", "stud length", 0.1, 0.9], ["flangeW", "flange width", 0.4, 1.6], ["disc", "disc base", 0, 1, 1]],
};

// one slider per DOF — the same channels a rig's bones bind to (radians; the
// prismatic slide is a distance, hence its sub-degree step)
const POSE_CTL = {
  hinge: [["swing", "swing (pin)", -90 * D, 90 * D, D]],
  pin: [["swing", "swing (pin)", -90 * D, 90 * D, D]],
  gimbal: [["swing", "swing (pin)", -90 * D, 90 * D, D], ["flex", "flex (knuckle)", -60 * D, 60 * D, D], ["roll", "roll (ferrule)", -90 * D, 90 * D, D]],
  cardan: [["swing", "swing (pin 1)", -90 * D, 90 * D, D], ["tilt", "tilt (pin 2)", -30 * D, 30 * D, D]],
  hingeTwist: [["swing", "swing (pin)", -90 * D, 90 * D, D], ["twist", "twist (disc)", -180 * D, 180 * D, D]],
  discHinge: [["spinF", "female disc spin", -180 * D, 180 * D, D], ["swing", "swing (pin)", -90 * D, 90 * D, D], ["spinM", "male disc spin", -180 * D, 180 * D, D]],
  wrist: [["bend", "bend (pin 1)", -90 * D, 90 * D, D], ["tilt", "tilt (pin 2)", -90 * D, 90 * D, D], ["twist", "twist (disc)", -180 * D, 180 * D, D]],
  pivot: [["spin", "spin", -180 * D, 180 * D, D]],
  prismatic: [["slide", "slide", 0, 0.5, 0.01]],
  ball: [["rx", "rotate x", -50 * D, 50 * D, D], ["ry", "rotate y", -180 * D, 180 * D, D], ["rz", "rotate z", -50 * D, 50 * D, D]],
};

// pose channels are radians by default; the prismatic slide is a distance
// ("raw") and passes through the UI untouched
const JOINT_POSE_UNIT = { prismatic: "raw" };

// ---- PRIMITIVES -------------------------------------------------------------
const PRIM_LABELS = {
  cylinder: "cylinder", cone: "cone", coneCut: "cut cone",
  box: "box", sphere: "sphere", hemisphere: "hemisphere",
  cutHemisphere: "cut hemisphere",
  halfCylinder: "half cylinder", halfCylinderBox: "arch box",
  quarterCylinder: "quarter disc",
  gear: "gear",
};

// [key, label, min, max, step?] sliders per primitive
const PRIM_CTL = {
  cylinder: [["r", "radius", 0.1, 1.2], ["h", "height", 0.1, 2.5]],
  cone: [["r", "radius", 0.1, 1.2], ["h", "height", 0.1, 2.5]],
  coneCut: [["r0", "base radius", 0.1, 1.2], ["r1", "top radius", 0, 1.2], ["h", "height", 0.1, 2.5]],
  box: [["w", "width", 0.1, 2.5], ["h", "height", 0.1, 2.5], ["d", "depth", 0.1, 2.5], ["slope", "top slope %", 0, 1], ["curve", "slope curve", -1, 1]],
  sphere: [["r", "radius", 0.1, 1.4]],
  hemisphere: [["r", "radius", 0.1, 1.4]],
  cutHemisphere: [["r", "radius", 0.15, 1.2], ["t", "wall %", 0.05, 0.5], ["cut", "cut height %", 0.2, 0.9]],
  halfCylinder: [["r", "radius", 0.1, 1.2], ["h", "height", 0.1, 2.5]],
  halfCylinderBox: [["r", "radius", 0.1, 1.2], ["h", "height", 0.1, 2.5], ["depth", "box depth", 0.05, 1.5]],
  quarterCylinder: [["r", "radius", 0.1, 1.2], ["h", "thickness", 0.05, 1.5]],
  // teeth counts are integers; a side under 3 teeth is flat (0 = plain ring)
  gear: [["r", "radius", 0.1, 1.2], ["h", "thickness", 0.05, 1.5], ["teethOut", "outer teeth", 0, 32, 1], ["teethIn", "inner teeth", 0, 32, 1]],
};
  import { rad, deg } from "#lib/math/scalar.js";

  let { seed = 1, model = $bindable(null), sel = $bindable("") } = $props();

  const JOINTS = JOINT_NAMES;

  let selJoint = $state(JOINTS[0]);
  let selPrim = $state(PRIM_NAMES[0]);
  let jparams = $state(structuredClone(JOINT_PARAMS));
  let jpose = $state(structuredClone(JOINT_POSE));      // DOF channels, radians
  let pparams = $state(structuredClone(PRIM_PARAMS));

  // which catalog list is driving the scene: the one the user picked from last
  let active = $state("joints");

  function resetJoint() {
    jparams[selJoint] = structuredClone(JOINT_PARAMS[selJoint]);
    jpose[selJoint] = structuredClone(JOINT_POSE[selJoint]);
  }
  function resetPrim() { pparams[selPrim] = structuredClone(PRIM_PARAMS[selPrim]); }

  // pose channels live in RADIANS; the sliders speak degrees (a prismatic slide
  // is a distance, so it passes through unconverted)
  const poseIsDeg = $derived(!(JOINT_POSE_UNIT[selJoint] === "raw"));
  const poseRows = $derived(poseIsDeg
    ? POSE_CTL[selJoint].map(([key, label, min, max, step]) =>
        [key, label, deg(min), deg(max), step ? deg(step) : 0.01])
    : POSE_CTL[selJoint]);
  const poseOut = (key) => (poseIsDeg ? deg(jpose[selJoint][key]) : jpose[selJoint][key]);
  const poseIn = (key, v) => { jpose[selJoint][key] = poseIsDeg ? rad(+v) : +v; };

  $effect(() => { sel = active === "blocks" ? selPrim : selJoint; });
  $effect(() => {
    model = active === "blocks"
      ? primitiveModel(selPrim, $state.snapshot(pparams)[selPrim], seed)
      : jointCatalogModel(selJoint, seed, $state.snapshot(jparams)[selJoint], $state.snapshot(jpose)[selJoint]);
  });
</script>

<fieldset>
  <legend>joints</legend>
  <ul>
    {#each JOINTS as jn}
      <li><label><input type="radio" name="mech-joint" value={jn} bind:group={selJoint}
        onchange={() => (active = "joints")} />{JOINT_LABELS[jn] ?? jn}</label></li>
    {/each}
  </ul>
</fieldset>
<fieldset>
  <legend>params<button type="button" onclick={resetJoint}>reset</button></legend>
  {#each JOINT_CTL[selJoint] as [key, label, min, max, step]}
    {#if min === 0 && max === 1 && step === 1}
      <label><input type="checkbox" checked={!!jparams[selJoint][key]}
        onchange={(e) => (jparams[selJoint][key] = e.currentTarget.checked ? 1 : 0)} /><span>{label}</span></label>
    {:else}
      <label><span>{label}</span>
        <input type="range" {min} {max} step={step ?? 0.01} value={jparams[selJoint][key]}
          oninput={(e) => (jparams[selJoint][key] = +e.currentTarget.value)} />
        <output>{jparams[selJoint][key].toFixed(step && step >= 1 ? 0 : 2)}</output></label>
    {/if}
  {/each}
  <hr />
  {#each poseRows as [key, label, min, max, step]}
    {#if min === 0 && max === 1 && step === 1}
      <label><input type="checkbox" checked={!!jpose[selJoint][key]}
        onchange={(e) => (jpose[selJoint][key] = e.currentTarget.checked ? 1 : 0)} /><span>{label}</span></label>
    {:else}
      <label><span>{label}</span>
        <input type="range" {min} {max} step={step ?? 0.01} value={poseOut(key)}
          oninput={(e) => poseIn(key, e.currentTarget.value)} />
        <output>{poseOut(key).toFixed(step && step >= 1 ? 0 : 2)}</output></label>
    {/if}
  {/each}
</fieldset>

<fieldset>
  <legend>primitives</legend>
  <ul>
    {#each PRIM_NAMES as pn}
      <li><label><input type="radio" name="mech-prim" value={pn} bind:group={selPrim}
        onchange={() => (active = "blocks")} />{PRIM_LABELS[pn] ?? pn}</label></li>
    {/each}
  </ul>
</fieldset>
<fieldset>
  <legend>params<button type="button" onclick={resetPrim}>reset</button></legend>
  {#each PRIM_CTL[selPrim] as [key, label, min, max, step]}
    {#if min === 0 && max === 1 && step === 1}
      <label><input type="checkbox" checked={!!pparams[selPrim][key]}
        onchange={(e) => (pparams[selPrim][key] = e.currentTarget.checked ? 1 : 0)} /><span>{label}</span></label>
    {:else}
      <label><span>{label}</span>
        <input type="range" {min} {max} step={step ?? 0.01} value={pparams[selPrim][key]}
          oninput={(e) => (pparams[selPrim][key] = +e.currentTarget.value)} />
        <output>{pparams[selPrim][key].toFixed(step && step >= 1 ? 0 : 2)}</output></label>
    {/if}
  {/each}
</fieldset>
