// world.js — the Dustline canyon: a deterministic heightfield with flat-top
// mesas, a carved river canyon, the post town of Solace Flats with its runway,
// and the named places every sortie route is built from. Pure data and maths:
// no DOM, no WebGL, so tests can fly over it in Node.
//
// Coordinates: metres, x east, z south, y up. Yaw 0 faces -Z (north).

import { mulberry32, clamp, smoothstep, lerp } from './rng.js';

export const WORLD_SIZE = 2600; // playable square, centred on origin
export const WATER_LEVEL = 3; // river surface height in the canyon floor

/** The river centreline: a lazy S-curve running north–south through the map. */
export function riverCenterX(z) {
  return 210 * Math.sin(z / 340) + 70 * Math.sin(z / 131 + 1.7);
}
export function distanceToRiver(x, z) {
  return Math.abs(x - riverCenterX(z));
}

// Flat-top mesas: centre, radius, plateau height. Their sun-baked tops hold
// the midday thermals and the survey targets.
export const MESAS = [
  { name: 'Postmark Mesa', x: -520, z: -430, r: 300, h: 118 },
  { name: 'Stampede Mesa', x: 560, z: -560, r: 340, h: 132 },
  { name: 'Dead Letter Mesa', x: -640, z: 380, r: 360, h: 104 },
  { name: 'Two-Cent Mesa', x: 620, z: 470, r: 320, h: 96 },
  { name: 'Far Ridge', x: -60, z: -980, r: 460, h: 150 },
];

// Named places the routes reference. The runway lies east of the river on a
// graded flat; the town hugs its west side.
export const PLACES = {
  runway: { name: 'Solace Flats strip', x: 430, z: 240, heading: 0, length: 340, width: 26 },
  town: { name: 'Solace Flats', x: 330, z: 150 },
  depot: { name: 'Mail depot', x: 392, z: 96 },
  bridge: { name: 'Copper Bridge', z: -120 },
  falls: { name: 'Turquoise Falls', z: 640 },
  mine: { name: 'Copper mine', x: -470, z: -330 },
  ranch: { name: 'Ranch B', x: -430, z: 520 },
  lookout: { name: 'Fire lookout', x: 560, z: -560 },
};
PLACES.bridge.x = riverCenterX(PLACES.bridge.z);
PLACES.falls.x = riverCenterX(PLACES.falls.z);

/** Thermals: rising columns over the mesa tops, strongest at midday. */
export const THERMALS = MESAS.slice(0, 4).map((m) => ({
  x: m.x, z: m.z, radius: m.r * 0.55, top: m.h + 190, strength: 7.5,
}));
export function thermalLiftAt(x, y, z) {
  let lift = 0;
  for (const t of THERMALS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.radius && y < t.top) {
      lift = Math.max(lift, t.strength * (1 - d / t.radius) * smoothstep(t.top, t.top - 60, y));
    }
  }
  return lift;
}

function duneNoise(x, z) {
  return (
    7 * Math.sin(x / 173 + 2.1) * Math.cos(z / 149 - 0.6) +
    4 * Math.sin(x / 61 - z / 83) +
    2 * Math.cos((x + z) / 37)
  );
}

/**
 * Terrain height at (x, z). Desert floor ~26 m, mesas rise to ~150 m, and the
 * river canyon is carved down to the water. The strip and town sit on a
 * graded flat so landings are fair.
 */
export function terrainHeight(x, z) {
  let h = 26 + duneNoise(x, z);
  for (const m of MESAS) {
    const d = Math.hypot(x - m.x, z - m.z);
    h = Math.max(h, lerp(20, m.h, smoothstep(m.r, m.r * 0.74, d)));
  }
  // Carve the canyon: steep stratified walls down to a narrow floor.
  const rd = distanceToRiver(x, z);
  const canyon = smoothstep(190, 46, rd);
  h = lerp(h, WATER_LEVEL - 2.5, canyon * canyon);
  // Graded flat for Solace Flats + strip.
  const flat = smoothstep(330, 190, Math.hypot(x - 400, z - 210));
  h = lerp(h, 30, flat);
  // Ranch B clearing on the west bank.
  const ranch = smoothstep(150, 80, Math.hypot(x - PLACES.ranch.x, z - PLACES.ranch.z));
  h = lerp(h, 34, ranch * 0.9);
  return h;
}

/** Surface colour by height, slope and strata band — the canyon's paint. */
export function terrainColor(x, z, h, slope) {
  const strata = Math.sin(h / 7.5) * 0.5 + 0.5; // sedimentary bands
  let r, g, b;
  if (h < WATER_LEVEL + 3) { r = 0.76; g = 0.62; b = 0.38; } // wet sand bank
  else if (slope > 0.55) { // cliff face: red-orange strata
    r = lerp(0.62, 0.85, strata); g = lerp(0.26, 0.42, strata); b = lerp(0.16, 0.22, strata);
  } else if (h > 92) { // mesa top: pale caprock with scrub tint
    r = lerp(0.82, 0.7, strata); g = lerp(0.55, 0.5, strata); b = lerp(0.34, 0.3, strata);
  } else { // desert floor: warm sand
    r = 0.88; g = 0.66; b = 0.42;
  }
  const jitter = 0.96 + 0.07 * Math.sin(x * 12.9898 + z * 78.233);
  return [clamp(r * jitter, 0, 1), clamp(g * jitter, 0, 1), clamp(b * jitter, 0, 1)];
}

/** Daily weather: crosswind direction/strength and thermal bonus. */
export function dailyWeather(seed) {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  return {
    windFromDeg: Math.floor(rand() * 360),
    windSpeed: 2 + rand() * 6, // m/s, felt as drift + landing crosswind
    gustPhase: rand() * Math.PI * 2,
  };
}
export function windVector(weather, timeSeconds) {
  const gust = 1 + 0.35 * Math.sin(timeSeconds * 0.7 + weather.gustPhase);
  const from = (weather.windFromDeg * Math.PI) / 180;
  // Wind blows FROM windFromDeg, so the air moves toward the opposite point.
  return {
    x: Math.sin(from) * weather.windSpeed * gust,
    z: -Math.cos(from) * weather.windSpeed * gust,
  };
}
