// RIG — the shared shell every articulated figure builds on. A rig declares
// LINKS (parts bolted through parent slots) and a pose SOLVE (how pose channels
// become bone writes); createRig wraps createAssembly, runs a one-time `setup`
// to measure the built skeleton, and returns a `model(pose, opts, solveArg)` that
// merges the rest pose, runs the solve, poses the bones and emits the meshes.
//
// `setup(driver)` and `solve(pose, driver, ctx, solveArg)` receive a DRIVER,
// not the assembly: a small typed surface (set root, drive DOFs, place parts,
// read joint positions/reaches) that keeps rigs from touching bone internals.
//
// Pose channels are RADIANS end to end here (and in choreo.js): the UI pages
// hold degrees and convert at the boundary via math/scalar.js `rad`/`deg`.
import { createAssembly } from "./assemble.js";

export function createRig({
  kit,
  links,
  rest = {},
  seed = 1,
  setup = null,
  solve = null,
}) {
  const asm = createAssembly({ kit, links, seed });
  const driver = asm.driver;
  const ctx = setup ? setup(driver) : {};

  // `opts` are EMIT options (e.g. the build-animation group hook); `solveArg`
  // is whatever the solve needs beyond the pose (the dragon's ride path).
  function model(pose = {}, opts = {}, solveArg = null) {
    const o = { ...rest, ...pose };
    if (solve) solve(o, driver, ctx, solveArg);
    asm.setPose(o);
    return asm.emit(opts);
  }

  return { model, rig: driver, ctx };
}

// FLANKED CHANNELS — a symmetric rig is always split: `elbowL` and `elbowR` are two
// channels on two bones. `channels` names the ones that live on a flank; every
// other channel is a spine channel and keeps its bare name.
export function createSides(channels) {
  const SIDES = ["L", "R"];
  const SIDED = new Set(channels);
  const chan = (key, S) => (SIDED.has(key) ? key + S : key);
  // a bare pose spread onto both flanks
  const forSides = (pose) =>
    Object.fromEntries(
      Object.entries(pose).flatMap(([k, v]) =>
        SIDED.has(k) ? SIDES.map((S) => [k + S, v]) : [[k, v]],
      ),
    );
  return { SIDES, SIDED, chan, forSides };
}

// a rig is baked geometry: rebuild only when its seed changes
export function rigCache(create) {
  let cached = null,
    cachedSeed = null;
  return (seed = 1) => {
    if (!cached || cachedSeed !== seed) {
      cached = create(seed);
      cachedSeed = seed;
    }
    return cached;
  };
}

// world-space Y bounds of an emitted model's mesh vertices (y-up rig space).
// An atlas-style figure plants its root on the grid from these.
export function boundsY(items, meshes) {
  let minY = Infinity,
    maxY = -Infinity;
  for (const it of items) {
    const mesh = meshes?.[it.key];
    if (!mesh?.positions) continue;
    const p = mesh.positions;
    for (let i = 0; i < p.length; i += 3) {
      const y =
        it.m[3] * p[i] + it.m[4] * p[i + 1] + it.m[5] * p[i + 2] + it.t[1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { minY, maxY, height: maxY - minY };
}
