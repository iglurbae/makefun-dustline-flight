// missions.js — the three Dustline sorties and their objective state machine.
// Each sortie is a chain of jobs a canyon post pilot actually flies: thread a
// checkpoint ring, drop the mail sack on a ranch target, hold a photo survey,
// slalom the river gates, scoop water low over the river, and bring her home
// to the strip. Pure logic over the flight state; main.js renders the result.

import { mulberry32, clamp } from './rng.js';
import { PLACES, MESAS, riverCenterX, terrainHeight } from './world.js';
import { predictDropLanding } from './physics.js';

export const SORTIES = [
  {
    id: 'canyon-post',
    title: 'Canyon Post',
    blurb: 'Ring, mail drop, photo survey, river slalom, home by supper.',
    parScore: 4200,
  },
  {
    id: 'river-run',
    title: 'River Run',
    blurb: 'Scoop low over the turquoise, douse the ranch fire, twice.',
    parScore: 3600,
  },
  {
    id: 'mesa-survey',
    title: 'Mesa Survey',
    blurb: 'Two clean photo passes and a ridge run over the caprock.',
    parScore: 3400,
  },
];

/**
 * Build today's objective chain for a sortie. Ring/gate positions jitter with
 * the daily seed so the route reshuffles every morning but stays fair.
 */
export function buildSortie(sortieId, seed) {
  const rand = mulberry32(seed ^ (sortieId.length * 2654435761));
  const jitter = (amount) => (rand() * 2 - 1) * amount;
  const ring = (x, y, z, label, radius = 17) =>
    ({ kind: 'ring', label, x, y, z, radius, basePoints: 600 });
  const objectives = [];

  if (sortieId === 'canyon-post') {
    objectives.push(ring(riverCenterX(-260) + jitter(30), 86, -260, 'Thread the Copper Bridge ring'));
    objectives.push({
      kind: 'drop', label: 'Drop the mail sack on Ranch B — press B over the target',
      x: PLACES.ranch.x, z: PLACES.ranch.z, radius: 42, basePoints: 900,
    });
    objectives.push({
      kind: 'photo', label: 'Photo survey: hold steady over the copper mine',
      x: PLACES.mine.x, z: PLACES.mine.z, radius: 130, holdSeconds: 4, basePoints: 800,
    });
    for (let i = 0; i < 3; i++) {
      const z = -40 + i * 230;
      objectives.push(ring(riverCenterX(z) + jitter(36), 58 + jitter(10), z,
        `River slalom gate ${i + 1} of 3`, 15));
    }
  } else if (sortieId === 'river-run') {
    objectives.push(ring(riverCenterX(-420) + jitter(24), 70, -420, 'North checkpoint ring'));
    for (let round = 0; round < 2; round++) {
      objectives.push({
        kind: 'scoop', label: `Scoop run ${round + 1}: skim the river below 22 m to fill the tank`,
        z: 60 + round * 320, radius: 60, basePoints: 500,
      });
      objectives.push({
        kind: 'drop', label: round === 0
          ? 'Douse the ranch fire — press B over the smoke'
          : 'Douse the depot fire — press B over the smoke',
        x: round === 0 ? PLACES.ranch.x : PLACES.depot.x,
        z: round === 0 ? PLACES.ranch.z : PLACES.depot.z,
        radius: 46, basePoints: 900, needsWater: true,
      });
    }
  } else {
    objectives.push({
      kind: 'photo', label: 'Photo survey: Postmark Mesa claim markers',
      x: MESAS[0].x, z: MESAS[0].z, radius: 150, holdSeconds: 4, basePoints: 800,
    });
    objectives.push(ring(-180 + jitter(30), 150, -640, 'Ridge run ring over Far Ridge', 18));
    objectives.push({
      kind: 'photo', label: 'Photo survey: the fire lookout on Stampede Mesa',
      x: PLACES.lookout.x, z: PLACES.lookout.z, radius: 150, holdSeconds: 4, basePoints: 800,
    });
    objectives.push(ring(riverCenterX(430) + jitter(30), 64, 430, 'Homeward ring over the falls'));
  }

  objectives.push({
    kind: 'land', label: 'Land on the strip, roll to a stop',
    x: PLACES.runway.x, z: PLACES.runway.z, radius: 90, basePoints: 700,
  });
  return { sortieId, objectives, index: 0, photoProgress: 0, tankFull: sortieId !== 'river-run', done: false };
}

export function currentObjective(sortie) {
  return sortie.objectives[sortie.index] ?? null;
}

/**
 * Check the current objective against the flight state.
 * Returns null, or { quality, label, basePoints } when it completes.
 * `action` carries one-frame inputs: { dropPressed, parked }.
 */
export function checkObjective(sortie, state, dt, action = {}) {
  const obj = currentObjective(sortie);
  if (!obj || sortie.done) return null;
  let result = null;

  if (obj.kind === 'ring') {
    const d = Math.hypot(state.x - obj.x, state.y - obj.y, state.z - obj.z);
    if (d < obj.radius) {
      result = { quality: clamp(1 - d / obj.radius, 0.15, 1), label: obj.label, basePoints: obj.basePoints };
    }
  } else if (obj.kind === 'photo') {
    const d = Math.hypot(state.x - obj.x, state.z - obj.z);
    const steady = Math.abs(state.bank) < 0.34 && !state.stalled && state.airborne;
    if (d < obj.radius && steady) {
      sortie.photoProgress += dt;
      if (sortie.photoProgress >= obj.holdSeconds) {
        result = { quality: clamp(1 - d / (obj.radius * 1.6), 0.3, 1), label: obj.label, basePoints: obj.basePoints };
      }
    } else {
      sortie.photoProgress = Math.max(0, sortie.photoProgress - dt * 0.6);
    }
  } else if (obj.kind === 'scoop') {
    const overRiver = Math.abs(state.x - riverCenterX(state.z)) < 34;
    const low = state.y < 24 && state.airborne && state.speed > 26;
    if (overRiver && low && Math.abs(state.z - obj.z) < 260) {
      sortie.tankFull = true;
      result = { quality: clamp(1 - (state.y - 8) / 22, 0.25, 1), label: obj.label, basePoints: obj.basePoints };
    }
  } else if (obj.kind === 'drop') {
    if (action.dropPressed) {
      if (obj.needsWater && !sortie.tankFull) {
        result = { quality: 0, label: 'Tank was empty — scoop the river first', basePoints: 0, failed: true };
      } else {
        const landing = predictDropLanding(state, terrainHeight);
        const miss = Math.hypot(landing.x - obj.x, landing.z - obj.z);
        sortie.tankFull = false;
        if (miss < obj.radius * 2.4) {
          result = { quality: clamp(1 - miss / (obj.radius * 1.7), 0.1, 1), label: obj.label, basePoints: obj.basePoints, miss };
        } else {
          result = { quality: 0.05, label: `${obj.label} (missed by ${Math.round(miss)} m)`, basePoints: 150, miss };
        }
      }
    }
  } else if (obj.kind === 'land') {
    if (action.parked) {
      const quality = clamp(1 - state.damage / 130, 0.2, 1);
      result = { quality, label: obj.label, basePoints: obj.basePoints };
    }
  }

  if (result && !result.failed) {
    sortie.index += 1;
    sortie.photoProgress = 0;
    if (sortie.index >= sortie.objectives.length) sortie.done = true;
  }
  return result;
}

/** Distance + bearing helper for the HUD objective banner and minimap. */
export function objectiveDistance(obj, state) {
  if (!obj) return 0;
  const y = obj.y ?? terrainHeight(obj.x, obj.z);
  return Math.hypot(state.x - obj.x, state.y - y, state.z - obj.z);
}
