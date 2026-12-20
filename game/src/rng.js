// rng.js — deterministic randomness for Lagoon Bomber: a seeded PRNG, a string
// hash for the daily route, and small numeric helpers shared by every module.
// The same seed always builds the same islands, weather and sortie route, so a
// screenshot preset, a test and a player's morning run all agree.

/** mulberry32: tiny fast seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string, as an unsigned 32-bit seed. */
export function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Seed for today's route: same fireline sortie for everyone, all day. */
export function dailySeed(date = new Date()) {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  return hashString(`lagoon-bomber:${key}`);
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Smooth 0→1 ramp between edge0 and edge1 (island slopes, reef shelves). */
export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
/** Shortest signed angle from a to b, in radians, wrapped to [-π, π]. */
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
/** Heading in degrees 0–359 from a yaw where 0 faces -Z (north). */
export function headingDegrees(yaw) {
  const deg = (-yaw * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}
export const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function compassPoint(degrees) {
  return COMPASS_POINTS[Math.round(degrees / 45) % 8];
}
