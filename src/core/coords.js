// World units (centimetres) <-> the coordinates the game shows on its map.
// Same constants as the in-game readout; checked against a known alpha spot.
const TX = 123930.0;
const TY = 157935.0;
const SCALE = 459.0;

// The main island rectangle the world map image covers (world units).
export const MAIN_MAP = { minX: -1099400, minY: -724400, maxX: 349400, maxY: 724400 };

export function toMap(x, y) {
  return { x: Math.round((y - TY) / SCALE), y: Math.round((x + TX) / SCALE) };
}

export function toWorld(mx, my) {
  return { x: my * SCALE - TX, y: mx * SCALE + TY };
}

export function fmt(x, y) {
  const m = toMap(x, y);
  return `${m.x}, ${m.y}`;
}

// metres between two world points (ignores height)
export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y) / 100;
}

// compass bearing from a to b in degrees, 0 = map up (world +X), clockwise
export function bearing(a, b) {
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

// 0..1 position on the main map picture, origin top-left
export function toUV(x, y) {
  const r = MAIN_MAP;
  return { u: (y - r.minY) / (r.maxY - r.minY), v: 1 - (x - r.minX) / (r.maxX - r.minX) };
}

export function nearest(list, from, n = 1) {
  return list
    .map((p) => ({ ...p, dist: distance(p, from) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, n);
}
