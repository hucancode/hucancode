// PART KIT — the registry a rig's part catalog is declared with: pure data, being
// default params, body builders and a slot table.
//
// A part is a BODY and its SLOTS, nothing else. It models no joint, has no pose and
// no moving piece — every rotation happens in a JOINT the assemble engine puts on
// the slot that offers it, which is why a builder takes only (add, params).
//
//   partModel(name, seed, params)   a standalone { items, meshes } preview
//   buildPart(name, add, params)    raw build for an assembler (a rig)
//   partSlots(name, params)         the part's slots, in part space
//
// A part is declared as DATA: its params, an optional `layout(p)` of derived numbers the
// body and its slots both read, a list of SHAPES and a table of SLOTS.
//
//   shapes(p, L) -> [{ prim, args, at, rot }]   a primitive by name, its positional
//                                               args, a rotation list applied in order
//                                               ([axis, radians], or ["move", [x,y,z]]),
//                                               then the placement
//   slots(p, L)  -> { name: { pos, n, f, joint?, anchor? } }
//
// Rows may nest (a mirrored pair is `[1, -1].map(...)`); they are flattened.
//
// Kits are SCOPED: a part name need only be unique inside its own kit, so the atlas
// has a plain "head" next to the dragon's.
import {
  bake,
  modelOf,
  translate,
  rotX,
  rotY,
  rotZ,
  box,
  cylinder,
  cone,
  coneCut,
  sphere,
  hemisphere,
  cutHemisphere,
  halfCylinder,
  halfCylinderBox,
  quarterCylinder,
  gear,
} from "./primitives.js";
import { colorOf } from "./color.js";

// build a model from one builder: instance handles + the unit meshes they
// reference, so the renderer draws one instanced call per key
export function collect(builderFn, seed, params) {
  const items = [];
  const add = (g) => {
    const b = bake(g);
    items.push({ ...b, color: colorOf(b.id, seed) });
  };
  builderFn(add, params);
  return modelOf(items);
}

const PRIMITIVES = {
  box,
  cylinder,
  cone,
  coneCut,
  sphere,
  hemisphere,
  cutHemisphere,
  halfCylinder,
  halfCylinderBox,
  quarterCylinder,
  gear,
};
// a rotation list is applied in order; `move` slots a translation between turns
const TURN = {
  x: rotX,
  y: rotY,
  z: rotZ,
  move: (g, [x, y, z]) => translate(g, x, y, z),
};

// `from` offsets the body before it is rotated (a blade hinged at its root), `at`
// places the turned body
export function shapeOf({
  prim,
  args = [],
  rot = [],
  from = [0, 0, 0],
  at = [0, 0, 0],
}) {
  const g = rot.reduce(
    (body, [axis, angle]) => TURN[axis](body, angle),
    translate(PRIMITIVES[prim](...args), ...from),
  );
  return translate(g, ...at);
}

// a group of rows moved, or turned about the part's origin, as one body
export const moveRows = (rows, [dx, dy, dz]) =>
  rows.flat(Infinity).map((r) => {
    const [x, y, z] = r.at ?? [0, 0, 0];
    return { ...r, at: [x + dx, y + dy, z + dz] };
  });

const TURN_AXES = { x: [1, 2], y: [2, 0], z: [0, 1] };
export const turnRows = (rows, axis, angle) => {
  const [i, j] = TURN_AXES[axis];
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return rows.flat(Infinity).map((r) => {
    const t = [...(r.at ?? [0, 0, 0])];
    [t[i], t[j]] = [c * t[i] - s * t[j], s * t[i] + c * t[j]];
    return { ...r, rot: [...(r.rot ?? []), [axis, angle]], at: t };
  });
};

// a kit declared part by part: the three tables createKit wants, derived from one
export function createPartKit(parts) {
  const names = Object.keys(parts);
  const layoutOf = (name, p) => parts[name].layout?.(p) ?? {};
  return createKit({
    params: Object.fromEntries(names.map((n) => [n, parts[n].params])),
    builders: Object.fromEntries(
      names.map((n) => [
        n,
        (add, p) =>
          parts[n]
            .shapes(p, layoutOf(n, p))
            .flat(Infinity)
            .forEach((row) => add(shapeOf(row))),
      ]),
    ),
    slots: (name, p) => parts[name]?.slots?.(p, layoutOf(name, p)) ?? {},
  });
}

// `slots` maps (name, mergedParams) -> { slotName: { pos, n, f, joint?, anchor? } }
export function createKit({ params, builders, slots = () => ({}) }) {
  const names = Object.keys(builders);
  const merge = (name, p) => ({ ...params[name], ...(p || {}) });
  return {
    names,
    params,
    partModel(name, seed = 1, p = null) {
      const key = builders[name] ? name : names[0];
      return collect(builders[key], seed, merge(key, p));
    },
    // parts stay the single source of body geometry: an assembler supplies the
    // add() sink and applies its own placement transform
    buildPart(name, add, p = null) {
      builders[name](add, merge(name, p));
    },
    partSlots(name, p = null) {
      return slots(name, merge(name, p));
    },
  };
}
