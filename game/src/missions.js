// missions.js — the three Lagoon Bomber sorties and their objective state
// machine. Each sortie is a chain of jobs a reef fireline pilot actually
// flies: thread a spotter ring, drop the water load on a burning slope,
// hold a photo survey, slalom the lagoon gates, scoop the sea low to refill
// the tank, and bring her home to the Coral Bay strip. Pure logic over the
// flight state; main.js renders the result.

import { mulberry32, clamp } from './rng.js';
import { PLACES, ISLANDS, overWater, terrainHeight } from './world.js';
import { predictDropLanding, componentEffects, LOADOUTS } from './physics.js';

export const SORTIES = [
  {
    id: 'reef-fireline',
    title: 'Reef Fireline Rescue',
    blurb: 'Spotter gate, one big drop on the fire, smoke survey, lagoon slalom home.',
    parScore: 4400,
  },
  {
    id: 'scoop-drop',
    title: 'Scoop & Drop Chain',
    blurb: 'Skim the lagoon to fill the tank, douse a fire, scoop again, drop again.',
    parScore: 4200,
  },
  {
    id: 'reef-survey',
    title: 'Reef Photo Survey',
    blurb: 'Three steady photo passes over reef, turtle shore and lighthouse.',
    parScore: 3600,
  },
  {
    id: 'storm-patrol',
    title: 'Storm Front Patrol',
    blurb: 'Thread the squall gates, winch-rescue the dinghy, survey the front.',
    parScore: 4800,
  },
  {
    id: 'harbour-supply',
    title: 'Harbour Supply Run',
    blurb: 'Supply drops to lighthouse and village, a rescue, then home.',
    parScore: 4600,
  },
];

/**
 * Build today's objective chain for a sortie. Ring/gate positions jitter with
 * the daily seed so the route reshuffles every morning but stays fair.
 */
export function buildSortie(sortieId, seed, loadout = LOADOUTS[0]) {
  const rand = mulberry32(seed ^ (sortieId.length * 2654435761));
  const jitter = (amount) => (rand() * 2 - 1) * amount;
  const ring = (x, y, z, label, radius = 18) =>
    ({ kind: 'ring', label, x, y, z, radius, basePoints: 600 });
  const objectives = [];

  if (sortieId === 'reef-fireline') {
    objectives.push(ring(170 + jitter(30), 88, -280, 'Spotter gate over the lagoon'));
    objectives.push({
      kind: 'drop', label: 'Drop on the Ember Peak fire — B over smoke',
      x: 430, z: -380, radius: 48, basePoints: 950, needsWater: true,
    });
    objectives.push({
      kind: 'photo', label: 'Smoke survey: hold steady over Ember Peak',
      x: PLACES.volcano.x, z: PLACES.volcano.z, radius: 150, holdSeconds: 4, basePoints: 800,
    });
    const gates = [[-40, -90], [-280, 170], [-60, 520]];
    gates.forEach(([gx, gz], i) => {
      objectives.push(ring(gx + jitter(36), 62 + jitter(10), gz,
        `Lagoon slalom gate ${i + 1} of 3`, 16));
    });
  } else if (sortieId === 'scoop-drop') {
    objectives.push(ring(120 + jitter(28), 78, -260, 'North checkpoint ring over the lagoon'));
    const rounds = [
      { scoop: [-40, 40], fire: PLACES.village, label: 'Douse the Turtle village fire — B to drop' },
      { scoop: [-320, 140], fire: PLACES.depot, label: 'Douse the lagoon depot fire — B to drop' },
    ];
    rounds.forEach((round, i) => {
      objectives.push({
        kind: 'scoop', x: round.scoop[0], z: round.scoop[1],
        label: `Scoop run ${i + 1}: skim the lagoon below 24 m to fill the tank`,
        radius: 90, basePoints: 550,
      });
      objectives.push({
        kind: 'drop', label: round.label,
        x: round.fire.x, z: round.fire.z, radius: 48, basePoints: 950, needsWater: true,
      });
    });
    objectives.push(ring(300 + jitter(30), 70, 560, 'Homeward ring over Sandbar Isle'));
  } else if (sortieId === 'storm-patrol') {
    // The front drifts all day; the patrol route crosses the whole lagoon so
    // the cell will be sitting on some leg of it. Gates are tighter (15 m)
    // and the rescue demands slow, low, steady flying in whatever weather
    // the cell brings — exactly where a bent wing starts to matter.
    objectives.push(ring(-160 + jitter(30), 92, -420, 'Squall gate north of the reef', 15));
    objectives.push(ring(-520 + jitter(30), 120, -120, 'Squall gate off Palm Isle', 15));
    objectives.push({
      kind: 'rescue', label: 'Winch rescue: hold low & slow over the dinghy',
      x: -300, z: 300, radius: 85, holdSeconds: 3, maxSpeed: 38, maxAlt: 62, basePoints: 1050,
    });
    objectives.push({
      kind: 'photo', label: 'Storm survey: hold steady off Frigate Cay',
      x: 900, z: -60, radius: 160, holdSeconds: 4, basePoints: 850,
    });
    objectives.push(ring(520 + jitter(30), 84, 620, 'Homeward gate south of Coral Bay', 16));
  } else if (sortieId === 'harbour-supply') {
    objectives.push(ring(60 + jitter(28), 76, -300, 'Harbour checkpoint ring', 17));
    objectives.push({
      kind: 'delivery', label: 'Supply drop: lighthouse keeper — B to drop',
      x: PLACES.lighthouse.x, z: PLACES.lighthouse.z, radius: 44, basePoints: 900,
    });
    objectives.push({
      kind: 'rescue', label: 'Winch rescue: fishing boat off Turtle Isle',
      x: -430, z: 640, radius: 85, holdSeconds: 3, maxSpeed: 38, maxAlt: 62, basePoints: 1050,
    });
    objectives.push({
      kind: 'delivery', label: 'Supply drop: Turtle village green — B to drop',
      x: PLACES.village.x, z: PLACES.village.z, radius: 44, basePoints: 900,
    });
    objectives.push(ring(-60 + jitter(30), 68, 760, 'Homeward ring over Sandbar Isle', 17));
  } else {
    objectives.push({
      kind: 'photo', label: 'Photo survey: the coral reef in the shallows',
      x: PLACES.reef.x, z: PLACES.reef.z, radius: 150, holdSeconds: 4, basePoints: 800,
    });
    objectives.push(ring(ISLANDS[2].x + jitter(30), 225, ISLANDS[2].z, 'Ridge ring over Ember Peak', 19));
    objectives.push({
      kind: 'photo', label: 'Photo survey: Turtle village and its shore',
      x: PLACES.village.x, z: PLACES.village.z, radius: 150, holdSeconds: 4, basePoints: 800,
    });
    objectives.push({
      kind: 'photo', label: 'Photo survey: the Gull Rock lighthouse',
      x: PLACES.lighthouse.x, z: PLACES.lighthouse.z, radius: 150, holdSeconds: 4, basePoints: 800,
    });
    objectives.push(ring(-180 + jitter(30), 66, 700, 'Homeward ring over Sandbar Isle'));
  }

  objectives.push({
    kind: 'land', label: 'Land on the Coral Bay strip, roll to a stop',
    x: PLACES.runway.x, z: PLACES.runway.z, radius: 90, basePoints: 700,
  });
  // The fireline sortie launches with a full tank; the chain sortie must
  // scoop its first load out of the lagoon. Loadout factors ride along so
  // the heavy scoop really does douse wider and the survey rig really does
  // finish photo holds sooner.
  return {
    sortieId, objectives, index: 0, photoProgress: 0, rescueProgress: 0,
    tankFull: sortieId === 'reef-fireline', done: false,
    loadoutId: loadout.id,
    dropRadiusFactor: loadout.dropRadiusFactor,
    photoHoldFactor: loadout.photoHoldFactor,
  };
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
      if (sortie.photoProgress >= obj.holdSeconds * (sortie.photoHoldFactor ?? 1)) {
        result = { quality: clamp(1 - d / (obj.radius * 1.6), 0.3, 1), label: obj.label, basePoints: obj.basePoints };
      }
    } else {
      sortie.photoProgress = Math.max(0, sortie.photoProgress - dt * 0.6);
    }
  } else if (obj.kind === 'scoop') {
    const nearGate = Math.hypot(state.x - obj.x, state.z - obj.z) < 300;
    const low = state.y < 24 && state.y > 2 && state.airborne && state.speed > 26;
    if (overWater(state.x, state.z) && low && nearGate) {
      sortie.tankFull = true;
      result = { quality: clamp(1 - (state.y - 6) / 22, 0.25, 1), label: obj.label, basePoints: obj.basePoints };
    }
  } else if (obj.kind === 'drop' || obj.kind === 'delivery') {
    if (action.dropPressed) {
      if (obj.kind === 'drop' && obj.needsWater && !sortie.tankFull) {
        result = { quality: 0, label: 'Tank was empty — scoop the lagoon first', basePoints: 0, failed: true };
      } else {
        const landing = predictDropLanding(state, terrainHeight);
        const miss = Math.hypot(landing.x - obj.x, landing.z - obj.z);
        if (obj.kind === 'drop') sortie.tankFull = false;
        // Effective radius: loadout (heavy scoop +45%) times tank health —
        // a holed tank spills half the load before it lands.
        const effRadius = obj.radius * (sortie.dropRadiusFactor ?? 1)
          * componentEffects(state).dropRadiusFactor;
        if (miss < effRadius * 2.4) {
          result = { quality: clamp(1 - miss / (effRadius * 1.7), 0.1, 1), label: obj.label, basePoints: obj.basePoints, miss };
        } else {
          result = { quality: 0.05, label: `${obj.label} (missed by ${Math.round(miss)} m)`, basePoints: 150, miss };
        }
      }
    }
  } else if (obj.kind === 'rescue') {
    // Winch work: low, slow and steady inside the circle for the hold time.
    // Too fast or too high and the cable swings — progress drains.
    const d = Math.hypot(state.x - obj.x, state.z - obj.z);
    const inWinch = d < obj.radius && state.airborne && !state.stalled
      && state.speed <= obj.maxSpeed && state.y <= obj.maxAlt
      && Math.abs(state.bank) < 0.4;
    if (inWinch) {
      sortie.rescueProgress = (sortie.rescueProgress ?? 0) + dt;
      if (sortie.rescueProgress >= obj.holdSeconds) {
        const steadiness = clamp(1 - Math.abs(state.bank) - Math.max(0, state.speed - 28) / 40, 0.25, 1);
        result = { quality: steadiness, label: obj.label, basePoints: obj.basePoints };
      }
    } else {
      sortie.rescueProgress = Math.max(0, (sortie.rescueProgress ?? 0) - dt * 0.8);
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
    sortie.rescueProgress = 0;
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
