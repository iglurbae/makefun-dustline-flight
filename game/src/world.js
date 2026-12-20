// world.js — the Lagoon Bomber archipelago: seven procedural tropical
// islands in a turquoise sea, the harbour town of Coral Bay with its strip,
// a smoking volcano, and the named places every sortie route is built from.
// Pure data and maths: no DOM, no WebGL, so tests can fly over it in Node.
//
// Coordinates: metres, x east, z south, y up. Yaw 0 faces -Z (north).

import { mulberry32, clamp, smoothstep, lerp } from './rng.js';

export const WORLD_SIZE = 2600; // playable square, centred on origin
export const WATER_LEVEL = 0; // sea surface

// Seven islands: centre, radius, peak height. Ember Peak is the volcano
// whose slopes keep catching fire; the rest hold the town, the village,
// the lookout and the survey targets.
export const ISLANDS = [
  { name: 'Coral Bay Isle', x: 430, z: 260, r: 480, h: 48 },
  { name: 'Palm Isle', x: -560, z: -460, r: 400, h: 105 },
  { name: 'Ember Peak', x: 580, z: -580, r: 440, h: 175, volcano: true },
  { name: 'Turtle Isle', x: -680, z: 400, r: 430, h: 82 },
  { name: 'Frigate Cay', x: 900, z: -60, r: 300, h: 58 },
  { name: 'Gull Rock', x: -80, z: -920, r: 360, h: 92 },
  { name: 'Sandbar Isle', x: -180, z: 840, r: 340, h: 38 },
];

// Named places the routes reference. The runway lies on Coral Bay Isle on a
// graded flat; the town hugs its west side, the pier reaches into the lagoon.
export const PLACES = {
  runway: { name: 'Coral Bay strip', x: 430, z: 240, heading: 0, length: 340, width: 26 },
  town: { name: 'Coral Bay', x: 330, z: 150 },
  depot: { name: 'Lagoon depot', x: 392, z: 96 },
  lighthouse: { name: 'Gull Rock light', x: -80, z: -920 },
  volcano: { name: 'Ember Peak', x: 580, z: -580 },
  village: { name: 'Turtle village', x: -620, z: 470 },
  lookout: { name: 'Palm Isle lookout', x: -560, z: -460 },
  reef: { name: 'the coral reef', x: -40, z: 40 },
};

/** Thermals: rising columns over the sun-baked island peaks at midday. */
export const THERMALS = ISLANDS.slice(1, 5).map((m) => ({
  x: m.x, z: m.z, radius: m.r * 0.5, top: m.h + 210, strength: 7.5,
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

function swellNoise(x, z) {
  return (
    5 * Math.sin(x / 173 + 2.1) * Math.cos(z / 149 - 0.6) +
    3 * Math.sin(x / 61 - z / 83) +
    1.5 * Math.cos((x + z) / 37)
  );
}

/**
 * Terrain height at (x, z). Sea floor ~-16 m, islands rise to 175 m at the
 * volcano, and the strip/town sit on a graded flat so landings are fair.
 * Negative means open water: the scoop runs skim it, ditching ends a sortie.
 */
export function terrainHeight(x, z) {
  let h = -16 + swellNoise(x, z) * 0.4;
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z);
    const cone = lerp(-14, isl.h, smoothstep(isl.r, isl.r * 0.22, d));
    h = Math.max(h, cone + (cone > 2 ? swellNoise(x, z) * 0.55 : 0));
  }
  // Graded flat for Coral Bay + strip.
  const flat = smoothstep(330, 190, Math.hypot(x - 400, z - 210));
  h = lerp(h, 22, flat);
  // Turtle village clearing on its shore.
  const village = smoothstep(175, 105, Math.hypot(x - PLACES.village.x, z - PLACES.village.z));
  h = lerp(h, 28, village * 0.72);
  return h;
}

/** True over open sea or lagoon shallows — where the scoop can fill. */
export function overWater(x, z) {
  return terrainHeight(x, z) < WATER_LEVEL - 1;
}

/** Surface colour by height and slope — the archipelago's paint. */
export function terrainColor(x, z, h, slope) {
  let r, g, b;
  const dVolc = Math.hypot(x - PLACES.volcano.x, z - PLACES.volcano.z);
  if (h < WATER_LEVEL - 7) { r = 0.1; g = 0.45; b = 0.55; } // deep lagoon floor
  else if (h < WATER_LEVEL + 1.5) { r = 0.45; g = 0.85; b = 0.8; } // pale reef shallows
  else if (h < 7) { r = 0.96; g = 0.87; b = 0.62; } // white-sand beach
  else if (dVolc < 300 && h > 105) { // ash cone, ember tint near the crater
    const ember = smoothstep(150, 40, dVolc);
    r = lerp(0.42, 0.85, ember); g = lerp(0.36, 0.4, ember); b = lerp(0.34, 0.22, ember);
  } else if (slope > 0.98) { r = 0.55; g = 0.52; b = 0.46; } // bare rock
  else if (h > 62) { r = 0.16; g = 0.5; b = 0.26; } // jungle highland
  else { r = 0.28; g = 0.72; b = 0.32; } // bright island grass
  const jitter = 0.96 + 0.07 * Math.sin(x * 12.9898 + z * 78.233);
  return [clamp(r * jitter, 0, 1), clamp(g * jitter, 0, 1), clamp(b * jitter, 0, 1)];
}

/** Daily weather: sea-breeze direction/strength and gust phase. */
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
