// SHAPE COLORING — one palette, one hash. A seed reproduces the same coloring
// across kits and rigs; bump it to reshuffle.
import { hashStr } from "../math/random.js";

export const PALETTE = [
  "#c0392b",
  "#e67e22",
  "#f1c40f",
  "#7dcb2f",
  "#27ae60",
  "#1abc9c",
  "#3498db",
  "#2c5aa0",
  "#8e44ad",
  "#d354a4",
  "#c8a165",
  "#8d6e63",
  "#95a5a6",
  "#5d6d7e",
  "#e8e4d8",
  "#37474f",
].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));

// color = palette[f(shape id, seed)]: identical primitives with the same
// parameters get the SAME color (like lego pieces); bumping the seed remaps
// shapes to other palette entries but keeps the identity property.
export function colorOf(id, seed = 1) {
  const h = (hashStr(id || "anon") ^ Math.imul(seed, 0x9e3779b1)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

// memoized colorOf for the rigs, which re-color the same shape ids every frame
export function colorMemo(seed) {
  const cache = new Map();
  return (id) => {
    let c = cache.get(id);
    if (!c) cache.set(id, (c = colorOf(id, seed)));
    return c;
  };
}

// a recoloring from one palette to another, entry for entry: shapes keep their
// identity (same shape -> same color) in the host's own colors. Colors are
// shared array references, so the lookup is by reference.
export function paletteMap(from, to) {
  const map = new Map(from.map((c, i) => [c, to[i % to.length]]));
  return (c) => map.get(c) ?? c;
}
