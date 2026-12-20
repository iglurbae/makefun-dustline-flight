// scenery.js — everything standing still in the Dustline canyon: the
// heightfield terrain with stratified cliff bands, the turquoise river ribbon,
// Solace Flats town and its strip, the copper bridge, ranch, mine, cacti,
// clouds and thermal dust devils. Built once into static meshes.

import { MeshBuilder } from './engine.js';
import { mulberry32, clamp } from './rng.js';
import {
  terrainHeight, terrainColor, riverCenterX, PLACES, MESAS, THERMALS, WATER_LEVEL,
} from './world.js';

const SAND = [0.9, 0.68, 0.43];
const WHITE = [0.97, 0.96, 0.92];
const TURQUOISE = [0.1, 0.75, 0.78];
const DEEP_WATER = [0.05, 0.55, 0.68];

/** The canyon heightfield: 150x150 cells of vertex-coloured desert. */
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

/** Turquoise river ribbon following the canyon floor, with pale riffles. */
export function buildRiverMesh() {
  const b = new MeshBuilder();
  const rand = mulberry32(4242);
  for (let z = -1340; z < 1340; z += 26) {
    const x0 = riverCenterX(z), x1 = riverCenterX(z + 26);
    const w = 30;
    b.quad([x0 - w, WATER_LEVEL, z], [x1 - w, WATER_LEVEL, z + 26],
      [x1 + w, WATER_LEVEL, z + 26], [x0 + w, WATER_LEVEL, z],
      rand() > 0.72 ? [0.35, 0.88, 0.86] : (rand() > 0.5 ? TURQUOISE : DEEP_WATER));
  }
  return b;
}

function house(b, x, z, w, d, h, wall, roof, yaw = 0) {
  const y = terrainHeight(x, z);
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const rot = (lx, lz) => [x + lx * cos - lz * sin, z + lx * sin + lz * cos];
  // Walls as a box, roof as a prism ridge.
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
  // Door + window glints on the street face.
  const door = rot(0, d / 2 + 0.06);
  b.box(door[0], y + 1.6, door[1], 1.6, 3.2, 0.15, [0.25, 0.16, 0.1]);
}

/** Town, strip, bridge, ranch, mine, lookout, cacti — all the set dressing. */
export function buildSceneryMesh(seed) {
  const b = new MeshBuilder();
  const rand = mulberry32(seed ^ 0x51ab);
  const r = PLACES.runway;
  const stripY = terrainHeight(r.x, r.z) + 0.25;

  // The strip: dark asphalt, white threshold bars, centreline dashes, numbers pad.
  b.box(r.x, stripY, r.z, r.width, 0.5, r.length, [0.23, 0.23, 0.26]);
  for (let i = 0; i < 9; i++) {
    b.box(r.x, stripY + 0.3, r.z - r.length / 2 + 24 + i * 36, 1.6, 0.12, 15, WHITE);
  }
  for (const end of [-1, 1]) for (let i = -2; i <= 2; i++) {
    b.box(r.x + i * 4.4, stripY + 0.3, r.z + end * (r.length / 2 - 9), 2.4, 0.12, 11, WHITE);
  }
  // Edge cones + windsock pole with an orange sock.
  for (let i = 0; i < 10; i++) {
    const z = r.z - r.length / 2 + i * (r.length / 9);
    b.box(r.x - r.width / 2 - 3, stripY + 0.8, z, 1.4, 1.6, 1.4, [0.95, 0.45, 0.1]);
    b.box(r.x + r.width / 2 + 3, stripY + 0.8, z, 1.4, 1.6, 1.4, [0.95, 0.45, 0.1]);
  }
  const sockY = terrainHeight(r.x + 34, r.z - 40);
  b.box(r.x + 34, sockY + 6, r.z - 40, 0.5, 12, 0.5, [0.9, 0.9, 0.9]);
  b.box(r.x + 38, sockY + 11.4, r.z - 40, 7, 1.5, 1.5, [0.98, 0.5, 0.08]);
  // Hangar + fuel drums beside the strip.
  house(b, r.x + 52, r.z + 70, 30, 22, 9, [0.55, 0.62, 0.66], [0.75, 0.3, 0.18]);
  for (let i = 0; i < 6; i++) {
    b.box(r.x + 40 + (i % 3) * 2.4, terrainHeight(r.x + 40, r.z + 30) + 1.1,
      r.z + 30 + Math.floor(i / 3) * 2.4, 1.7, 2.2, 1.7, i % 2 ? [0.8, 0.25, 0.15] : [0.15, 0.45, 0.55]);
  }

  // Solace Flats: adobe + painted houses along two streets, a water tower.
  const walls = [[0.92, 0.78, 0.58], [0.95, 0.88, 0.74], [0.88, 0.62, 0.44], [0.75, 0.85, 0.8], [0.94, 0.7, 0.55]];
  const roofs = [[0.72, 0.28, 0.16], [0.55, 0.32, 0.2], [0.2, 0.5, 0.55]];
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
  b.box(PLACES.town.x + 6, towerY + 26, PLACES.town.z - 40, 13, 9, 13, [0.2, 0.55, 0.6],
    [0.25, 0.65, 0.7]);
  // Mail depot: long teal-roofed shed with a white star pad for drops.
  house(b, PLACES.depot.x, PLACES.depot.z, 26, 16, 8, [0.93, 0.85, 0.66], [0.12, 0.55, 0.58]);

  // Copper Bridge spanning the canyon: deck, towers, cables.
  const bz = PLACES.bridge.z, bx = PLACES.bridge.x;
  b.box(bx, 52, bz, 330, 3, 12, [0.62, 0.34, 0.2]);
  for (const dx of [-120, 120]) {
    b.box(bx + dx, 40, bz - 5, 4, 84, 4, [0.5, 0.28, 0.18]);
    b.box(bx + dx, 40, bz + 5, 4, 84, 4, [0.5, 0.28, 0.18]);
    b.box(bx + dx, 78, bz, 4, 3, 14, [0.5, 0.28, 0.18]);
  }
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, x = bx - 160 + t * 320;
    const cableY = 56 + Math.sin(t * Math.PI) * 22;
    b.box(x, cableY, bz - 5.6, 3.4, 1, 1, [0.3, 0.2, 0.16]);
    b.box(x, cableY, bz + 5.6, 3.4, 1, 1, [0.3, 0.2, 0.16]);
  }

  // Ranch B: barn, corral fences, hay bales.
  house(b, PLACES.ranch.x - 26, PLACES.ranch.z - 18, 20, 14, 8, [0.72, 0.24, 0.16], [0.5, 0.36, 0.24]);
  house(b, PLACES.ranch.x + 30, PLACES.ranch.z + 22, 13, 11, 6, [0.94, 0.86, 0.7], [0.72, 0.28, 0.16]);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    b.box(PLACES.ranch.x + Math.cos(a) * 34, terrainHeight(PLACES.ranch.x, PLACES.ranch.z) + 1.4,
      PLACES.ranch.z + Math.sin(a) * 34, 4.5, 2.8, 0.5, [0.55, 0.4, 0.26]);
  }
  for (let i = 0; i < 7; i++) {
    const x = PLACES.ranch.x - 50 + rand() * 110, z = PLACES.ranch.z - 44 + rand() * 90;
    b.box(x, terrainHeight(x, z) + 1.6, z, 3.4, 3.2, 3.4, [0.9, 0.74, 0.38]);
  }

  // Copper mine on Postmark Mesa: headframe, ore piles, teal tailings pond.
  const mineY = terrainHeight(PLACES.mine.x, PLACES.mine.z);
  for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) {
    b.box(PLACES.mine.x + dx, mineY + 13, PLACES.mine.z + dz, 1.4, 26, 1.4, [0.4, 0.3, 0.22]);
  }
  b.box(PLACES.mine.x, mineY + 28, PLACES.mine.z, 16, 3, 16, [0.55, 0.36, 0.24]);
  b.disc(PLACES.mine.x + 44, mineY + 0.4, PLACES.mine.z + 30, 26, [0.15, 0.72, 0.7]);
  for (let i = 0; i < 8; i++) {
    const x = PLACES.mine.x - 40 + rand() * 80, z = PLACES.mine.z - 34 + rand() * 68;
    b.box(x, terrainHeight(x, z) + 2, z, 6 + rand() * 6, 4, 6 + rand() * 6, [0.66, 0.42, 0.3]);
  }

  // Fire lookout on Stampede Mesa.
  const lookY = terrainHeight(PLACES.lookout.x, PLACES.lookout.z);
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
    b.box(PLACES.lookout.x + dx, lookY + 10, PLACES.lookout.z + dz, 0.9, 20, 0.9, [0.45, 0.33, 0.22]);
  }
  house(b, PLACES.lookout.x, PLACES.lookout.z, 11, 11, 6, [0.95, 0.9, 0.78], [0.75, 0.3, 0.18]);

  // Saguaro cacti + scrub + boulders scattered where the ground is gentle.
  let planted = 0;
  for (let i = 0; i < 900 && planted < 340; i++) {
    const x = (rand() * 2 - 1) * 1240, z = (rand() * 2 - 1) * 1240;
    const h = terrainHeight(x, z);
    if (h < 14 || Math.hypot(x - 400, z - 210) < 240) continue;
    const slope = Math.abs(terrainHeight(x + 8, z) - h);
    if (slope > 3.4) continue;
    planted++;
    if (rand() > 0.45) { // saguaro: trunk + two arms
      const green = [0.22, 0.52, 0.3];
      b.box(x, h + 3.4, z, 1.5, 6.8, 1.5, green);
      b.box(x + 1.7, h + 4.6, z, 2.2, 1.1, 1.1, green);
      b.box(x + 2.6, h + 5.8, z, 1.1, 3.2, 1.1, green);
      b.box(x - 1.6, h + 3.8, z, 2, 1, 1, green);
      b.box(x - 2.4, h + 4.9, z, 1, 2.8, 1, green);
    } else if (rand() > 0.5) { // scrub bush
      b.box(x, h + 0.9, z, 2.6, 1.8, 2.6, [0.42, 0.52, 0.28]);
    } else { // boulder
      b.box(x, h + 1.1, z, 3 + rand() * 3, 2.2, 3 + rand() * 3, [0.72, 0.5, 0.38]);
    }
  }
  return b;
}

/** Puffy midday cumulus: clustered white slabs drifting high over the mesas. */
export function buildCloudMesh(seed) {
  const b = new MeshBuilder();
  const rand = mulberry32(seed ^ 0xc10d);
  for (let i = 0; i < 26; i++) {
    const cx = (rand() * 2 - 1) * 1500, cz = (rand() * 2 - 1) * 1500;
    const cy = 300 + rand() * 130;
    const puffs = 4 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p++) {
      const w = 60 + rand() * 110;
      b.box(cx + (rand() - 0.5) * 130, cy + (rand() - 0.5) * 16, cz + (rand() - 0.5) * 60,
        w, 22 + rand() * 16, 48 + rand() * 42,
        p === 0 ? WHITE : [0.93, 0.95, 0.99], WHITE);
    }
  }
  return b;
}

/** Thermal markers: translucent-looking dust spirals over each mesa top. */
export function buildThermalMesh(timeSeconds) {
  const b = new MeshBuilder();
  for (const t of THERMALS) {
    for (let i = 0; i < 14; i++) {
      const frac = i / 14;
      const a = timeSeconds * 1.6 + frac * 7;
      const radius = 12 + frac * 34;
      const y = terrainHeight(t.x, t.z) + 8 + frac * 150;
      b.box(t.x + Math.cos(a) * radius, y, t.z + Math.sin(a) * radius,
        9 - frac * 4, 2.2, 9 - frac * 4, [0.96, 0.86, 0.66]);
    }
  }
  return b;
}

export { SAND, clamp };
