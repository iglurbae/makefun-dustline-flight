// scenery.js — everything standing still in the Lagoon Bomber archipelago:
// seven green islands in a turquoise sea, Coral Bay town and its strip, a
// red-and-white lighthouse, pier and boats, Turtle village, palm jungle,
// lagoon buoys, clouds and thermal spirals. Built once into static meshes.

import { MeshBuilder } from './engine.js';
import { mulberry32, clamp } from './rng.js';
import {
  terrainHeight, terrainColor, PLACES, ISLANDS, THERMALS, WATER_LEVEL,
} from './world.js';

const SAND = [0.96, 0.87, 0.62];
const WHITE = [0.98, 0.97, 0.94];
const RED = [0.85, 0.16, 0.12];

/** The island heightfield: 150x150 cells of vertex-coloured land and reef. */
export function buildTerrainMesh() {
  const b = new MeshBuilder();
  const N = 150, SIZE = 2700, step = SIZE / N;
  const heights = [];
  for (let j = 0; j <= N; j++) {
    heights.push([]);
    for (let i = 0; i <= N; i++) {
      heights[j].push(terrainHeight(-SIZE / 2 + i * step, -SIZE / 2 + j * step));
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -SIZE / 2 + i * step, z = -SIZE / 2 + j * step;
    const h00 = heights[j][i], h10 = heights[j][i + 1];
    const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
    const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
    const c = terrainColor(x + step / 2, z + step / 2, (h00 + h11) / 2, slope);
    b.quad([x, h00, z], [x, h01, z + step], [x + step, h11, z + step], [x + step, h10, z], c);
  }
  return b;
}

/**
 * The sea: a turquoise sheet whose colour follows the depth beneath it —
 * pale aqua over the reef shallows, deep blue in the channels — so the
 * lagoon reads as a chart of itself from the air.
 */
export function buildSeaMesh() {
  const b = new MeshBuilder();
  const rand = mulberry32(777);
  const N = 54, SIZE = 2760, step = SIZE / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -SIZE / 2 + i * step, z = -SIZE / 2 + j * step;
    const depth = -terrainHeight(x + step / 2, z + step / 2);
    let c;
    if (depth < 2) c = [0.42, 0.9, 0.85]; // reef shallows, almost white-aqua
    else if (depth < 7) c = [0.12, 0.78, 0.8]; // lagoon turquoise
    else if (depth < 13) c = [0.06, 0.58, 0.78]; // channel blue
    else c = [0.04, 0.42, 0.72]; // open sea
    if (rand() > 0.9) c = c.map((v) => Math.min(1, v * 1.12)); // sun glitter
    b.quad([x, WATER_LEVEL, z], [x, WATER_LEVEL, z + step],
      [x + step, WATER_LEVEL, z + step], [x + step, WATER_LEVEL, z], c);
  }
  return b;
}

function house(b, x, z, w, d, h, wall, roof, yaw = 0) {
  const y = terrainHeight(x, z);
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const rot = (lx, lz) => [x + lx * cos - lz * sin, z + lx * sin + lz * cos];
  const c = [rot(-w / 2, -d / 2), rot(w / 2, -d / 2), rot(w / 2, d / 2), rot(-w / 2, d / 2)];
  for (let i = 0; i < 4; i++) {
    const a = c[i], n = c[(i + 1) % 4];
    b.quad([a[0], y, a[1]], [n[0], y, n[1]], [n[0], y + h, n[1]], [a[0], y + h, a[1]],
      wall.map((v) => v * (0.85 + i * 0.05)));
  }
  const ridge = h + Math.min(w, d) * 0.42;
  const r0 = rot(0, -d / 2 - 1), r1 = rot(0, d / 2 + 1);
  b.quad([c[3][0], y + h, c[3][1]], [r1[0], y + ridge, r1[1]], [r0[0], y + ridge, r0[1]], [c[0][0], y + h, c[0][1]], roof);
  b.quad([r1[0], y + ridge, r1[1]], [c[2][0], y + h, c[2][1]], [c[1][0], y + h, c[1][1]], [r0[0], y + ridge, r0[1]], roof.map((v) => v * 0.88));
  const door = rot(0, d / 2 + 0.06);
  b.box(door[0], y + 1.6, door[1], 1.6, 3.2, 0.15, [0.25, 0.16, 0.1]);
}

function palm(b, x, z, rand) {
  const y = terrainHeight(x, z);
  const lean = (rand() - 0.5) * 2.4;
  const h = 7 + rand() * 4;
  b.box(x + lean / 2, y + h / 2, z, 0.55, h, 0.55, [0.55, 0.42, 0.28]);
  const green = [0.14, 0.62, 0.3];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand() * 0.5;
    b.box(x + lean + Math.cos(a) * 2.6, y + h + 0.4 - Math.abs(Math.sin(a)) * 0.6,
      z + Math.sin(a) * 2.6, 4.6, 0.35, 1.5, green);
  }
  b.box(x + lean, y + h - 0.5, z, 1.1, 1.1, 1.1, [0.6, 0.45, 0.2]); // coconuts
}

/** Town, strip, lighthouse, pier, village, jungle — all the set dressing. */
export function buildSceneryMesh(seed) {
  const b = new MeshBuilder();
  const rand = mulberry32(seed ^ 0x51ab);
  const r = PLACES.runway;
  const stripY = terrainHeight(r.x, r.z) + 0.25;

  // The strip: dark asphalt, white threshold bars, centreline dashes.
  b.box(r.x, stripY, r.z, r.width, 0.5, r.length, [0.23, 0.23, 0.26]);
  for (let i = 0; i < 9; i++) {
    b.box(r.x, stripY + 0.3, r.z - r.length / 2 + 24 + i * 36, 1.6, 0.12, 15, WHITE);
  }
  for (const end of [-1, 1]) for (let i = -2; i <= 2; i++) {
    b.box(r.x + i * 4.4, stripY + 0.3, r.z + end * (r.length / 2 - 9), 2.4, 0.12, 11, WHITE);
  }
  for (let i = 0; i < 10; i++) {
    const z = r.z - r.length / 2 + i * (r.length / 9);
    b.box(r.x - r.width / 2 - 3, stripY + 0.8, z, 1.4, 1.6, 1.4, [0.95, 0.45, 0.1]);
    b.box(r.x + r.width / 2 + 3, stripY + 0.8, z, 1.4, 1.6, 1.4, [0.95, 0.45, 0.1]);
  }
  const sockY = terrainHeight(r.x + 34, r.z - 40);
  b.box(r.x + 34, sockY + 6, r.z - 40, 0.5, 12, 0.5, [0.9, 0.9, 0.9]);
  b.box(r.x + 38, sockY + 11.4, r.z - 40, 7, 1.5, 1.5, [0.98, 0.5, 0.08]);
  // Hangar painted like the bomber + fuel drums beside the strip.
  house(b, r.x + 52, r.z + 70, 30, 22, 9, [0.98, 0.8, 0.15], RED);
  for (let i = 0; i < 6; i++) {
    b.box(r.x + 40 + (i % 3) * 2.4, terrainHeight(r.x + 40, r.z + 30) + 1.1,
      r.z + 30 + Math.floor(i / 3) * 2.4, 1.7, 2.2, 1.7, i % 2 ? RED : [0.1, 0.6, 0.7]);
  }

  // Coral Bay: pastel harbour houses along two streets, a water tower.
  const walls = [[0.98, 0.9, 0.78], [0.65, 0.9, 0.88], [0.98, 0.72, 0.6], [0.98, 0.85, 0.5], [0.8, 0.92, 0.7]];
  const roofs = [RED, [0.1, 0.6, 0.68], [0.95, 0.55, 0.15]];
  for (let i = 0; i < 26; i++) {
    const street = i % 2;
    const x = PLACES.town.x - 60 + street * 74 + (rand() - 0.5) * 16;
    const z = PLACES.town.z - 130 + Math.floor(i / 2) * 22 + (rand() - 0.5) * 8;
    house(b, x, z, 11 + rand() * 7, 10 + rand() * 6, 5.5 + rand() * 3.5,
      walls[i % walls.length], roofs[i % roofs.length], (rand() - 0.5) * 0.22);
  }
  const towerY = terrainHeight(PLACES.town.x + 6, PLACES.town.z - 40);
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
    b.box(PLACES.town.x + 6 + dx, towerY + 11, PLACES.town.z - 40 + dz, 0.8, 22, 0.8, [0.45, 0.32, 0.2]);
  }
  b.box(PLACES.town.x + 6, towerY + 26, PLACES.town.z - 40, 13, 9, 13, [0.1, 0.65, 0.72],
    [0.2, 0.75, 0.8]);
  house(b, PLACES.depot.x, PLACES.depot.z, 26, 16, 8, [0.98, 0.9, 0.75], RED);

  // Pier reaching west into the lagoon, with moored fishing boats.
  const pierZ = 300;
  for (let i = 0; i < 9; i++) {
    const x = 210 - i * 22;
    b.box(x, 3.2, pierZ, 23, 1.2, 9, [0.6, 0.45, 0.3]);
    b.box(x, 1, pierZ - 3.6, 1.2, 5, 1.2, [0.45, 0.34, 0.22]);
    b.box(x, 1, pierZ + 3.6, 1.2, 5, 1.2, [0.45, 0.34, 0.22]);
  }
  for (let i = 0; i < 6; i++) {
    const x = 70 + rand() * 150, z = pierZ + (i % 2 ? 26 : -26) + (rand() - 0.5) * 14;
    const hull = [RED, [0.1, 0.6, 0.75], [0.98, 0.8, 0.15]][i % 3];
    b.box(x, 1.4, z, 13, 2.6, 4.6, hull);
    b.box(x - 2, 3.6, z, 4.5, 2.4, 3.6, WHITE);
    b.box(x + 2.6, 7.5, z, 0.4, 11, 0.4, [0.5, 0.4, 0.28]);
    b.box(x + 2.6, 9.5, z + 1.8, 0.25, 7.5, 3.6, WHITE); // furled sail
  }

  // Gull Rock lighthouse: red-white bands, lamp room, keeper's cottage.
  const lx = PLACES.lighthouse.x, lz = PLACES.lighthouse.z;
  const ly = terrainHeight(lx, lz);
  for (let i = 0; i < 5; i++) {
    b.box(lx, ly + 4 + i * 8, lz, 9 - i * 0.7, 8.2, 9 - i * 0.7, i % 2 ? WHITE : RED);
  }
  b.box(lx, ly + 46, lz, 7.5, 5, 7.5, [0.2, 0.25, 0.3]);
  b.box(lx, ly + 46, lz, 5.6, 3.4, 5.6, [1, 0.9, 0.45], [1, 0.95, 0.6]);
  b.box(lx, ly + 50.5, lz, 8.6, 2.6, 8.6, RED);
  house(b, lx + 26, lz + 14, 14, 11, 6, WHITE, RED);

  // Ember Peak crater glow + scorched ring on the fire slope.
  const vy = terrainHeight(PLACES.volcano.x, PLACES.volcano.z);
  b.disc(PLACES.volcano.x, vy + 1.2, PLACES.volcano.z, 42, [0.98, 0.42, 0.08]);
  b.disc(PLACES.volcano.x, vy + 2, PLACES.volcano.z, 24, [1, 0.72, 0.15]);

  // Turtle village: thatch huts around a green, fences, beached canoes.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const x = PLACES.village.x + Math.cos(a) * 46, z = PLACES.village.z + Math.sin(a) * 40;
    house(b, x, z, 10 + rand() * 4, 9 + rand() * 3, 5,
      walls[i % walls.length], [0.72, 0.58, 0.3], -a);
  }
  for (let i = 0; i < 4; i++) {
    const x = PLACES.village.x - 70 + i * 16, z = PLACES.village.z + 78;
    b.box(x, terrainHeight(x, z) + 1.2, z, 11, 1.8, 3.2, [0.1, 0.65, 0.7]);
  }

  // Palm Isle fire lookout.
  const lookY = terrainHeight(PLACES.lookout.x, PLACES.lookout.z);
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
    b.box(PLACES.lookout.x + dx, lookY + 10, PLACES.lookout.z + dz, 0.9, 20, 0.9, [0.45, 0.33, 0.22]);
  }
  house(b, PLACES.lookout.x, PLACES.lookout.z, 11, 11, 6, WHITE, RED);

  // Lagoon buoys marking the scoop channels.
  for (const [bx, bz] of [[-40, 40], [-320, 140], [-40, -90], [-280, 170], [120, -260], [-60, 520]]) {
    for (const [dx, dz] of [[-26, 0], [26, 0], [0, -26], [0, 26]]) {
      b.box(bx + dx, 1.6, bz + dz, 3.2, 3.2, 3.2, [0.98, 0.5, 0.08]);
      b.box(bx + dx, 4.4, bz + dz, 1.4, 2.6, 1.4, WHITE);
    }
  }

  // Palm jungle + round canopy trees scattered over the green islands.
  let planted = 0;
  for (let i = 0; i < 2600 && planted < 620; i++) {
    const x = (rand() * 2 - 1) * 1280, z = (rand() * 2 - 1) * 1280;
    const h = terrainHeight(x, z);
    if (h < 5 || h > 95) continue;
    if (Math.hypot(x - 400, z - 210) < 250) continue; // keep Coral Bay clear
    if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 95) continue;
    const slope = Math.abs(terrainHeight(x + 8, z) - h);
    if (slope > 3.6) continue;
    planted++;
    if (h < 26 && rand() > 0.35) palm(b, x, z, rand);
    else { // canopy tree
      const green = [0.13 + rand() * 0.12, 0.52 + rand() * 0.2, 0.24];
      b.box(x, h + 3, z, 1.1, 6, 1.1, [0.45, 0.33, 0.22]);
      b.box(x, h + 8, z, 6.5, 4.6, 6.5, green);
      b.box(x + 2.2, h + 10.2, z + 1.4, 4, 3.2, 4, green.map((v) => Math.min(1, v * 1.15)));
    }
  }
  return b;
}

/** Puffy midday cumulus: clustered white slabs drifting over the lagoon. */
export function buildCloudMesh(seed) {
  const b = new MeshBuilder();
  const rand = mulberry32(seed ^ 0xc10d);
  for (let i = 0; i < 26; i++) {
    const cx = (rand() * 2 - 1) * 1500, cz = (rand() * 2 - 1) * 1500;
    const cy = 310 + rand() * 130;
    const puffs = 4 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p++) {
      const w = 60 + rand() * 110;
      b.box(cx + (rand() - 0.5) * 130, cy + (rand() - 0.5) * 16, cz + (rand() - 0.5) * 60,
        w, 22 + rand() * 16, 48 + rand() * 42,
        p === 0 ? WHITE : [0.93, 0.96, 0.99], WHITE);
    }
  }
  return b;
}

/** Thermal markers: pale spirals climbing off each sun-baked peak. */
export function buildThermalMesh(timeSeconds) {
  const b = new MeshBuilder();
  for (const t of THERMALS) {
    for (let i = 0; i < 14; i++) {
      const frac = i / 14;
      const a = timeSeconds * 1.6 + frac * 7;
      const radius = 12 + frac * 34;
      const y = terrainHeight(t.x, t.z) + 8 + frac * 150;
      b.box(t.x + Math.cos(a) * radius, y, t.z + Math.sin(a) * radius,
        9 - frac * 4, 2.2, 9 - frac * 4, [1, 0.98, 0.9]);
    }
  }
  return b;
}

export { SAND, clamp, ISLANDS };
