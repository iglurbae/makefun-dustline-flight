// flight.test.mjs — Node tests for Lagoon Bomber's pure logic: world shape,
// flight model, sortie state machine, scoring and the daily route.
// Run: node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mulberry32, hashString, dailySeed, headingDegrees, compassPoint } from '../game/src/rng.js';
import {
  terrainHeight, overWater, thermalLiftAt, dailyWeather, weatherAt, frontCentreAt,
  PLACES, ISLANDS, WATER_LEVEL,
} from '../game/src/world.js';
import {
  createFlightState, stepFlight, isParkedAtStrip, createScoreCard, awardHit,
  medalFor, predictDropLanding, PLANE,
  applyComponentDamage, componentEffects, repairComponent, worstComponent,
  LOADOUTS, COMPONENTS,
} from '../game/src/physics.js';
import { SORTIES, buildSortie, currentObjective, checkObjective } from '../game/src/missions.js';

const calm = { windFromDeg: 0, windSpeed: 0, gustPhase: 0 };
const noInput = { pitchInput: 0, bankInput: 0, throttleDelta: 0, brake: false };

test('seeded rng is deterministic and in range', () => {
  const a = mulberry32(7), b = mulberry32(7);
  for (let i = 0; i < 50; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
  assert.equal(hashString('lagoon-bomber'), hashString('lagoon-bomber'));
  assert.equal(dailySeed(new Date(2026, 11, 20)), dailySeed(new Date(2026, 11, 20)));
  assert.notEqual(dailySeed(new Date(2026, 11, 20)), dailySeed(new Date(2026, 11, 21)));
});

test('heading and compass agree with yaw', () => {
  assert.equal(Math.round(headingDegrees(0)), 0); // north
  assert.equal(compassPoint(0), 'N');
  assert.equal(compassPoint(90), 'E');
  assert.equal(compassPoint(180), 'S');
});

test('seven islands stand in a turquoise sea', () => {
  assert.equal(ISLANDS.length, 7);
  assert.ok(overWater(-40, 40), 'lagoon scoop channel is open water');
  assert.ok(terrainHeight(-40, 40) < WATER_LEVEL);
  const volcanoTop = terrainHeight(PLACES.volcano.x, PLACES.volcano.z);
  assert.ok(volcanoTop > 150, `Ember Peak top ${volcanoTop}`);
  for (const isl of ISLANDS) {
    assert.ok(terrainHeight(isl.x, isl.z) > 20, `${isl.name} rises above the sea`);
  }
  const strip = terrainHeight(PLACES.runway.x, PLACES.runway.z);
  assert.ok(Math.abs(strip - 22) < 3, `graded strip at ${strip}`);
  assert.ok(thermalLiftAt(-560, 160, -460) > 2, 'thermal lifts over Palm Isle');
  assert.equal(thermalLiftAt(0, 420, 0), 0);
});

test('daily weather is deterministic', () => {
  assert.deepEqual(dailyWeather(99), dailyWeather(99));
  const w = dailyWeather(99);
  assert.ok(w.windSpeed >= 2 && w.windSpeed <= 8);
});

test('plane accelerates, lifts off, and burns fuel', () => {
  const s = createFlightState();
  let lifted = false;
  for (let i = 0; i < 60 * 14; i++) {
    const controls = { ...noInput, throttleDelta: i === 0 ? 1 : 0, pitchInput: s.speed > 26 ? 0.55 : 0 };
    const events = stepFlight(s, controls, calm, 1 / 60, i / 60);
    if (events.includes('liftoff')) lifted = true;
  }
  assert.ok(lifted, 'liftoff event fired');
  assert.ok(s.airborne);
  assert.ok(s.y > terrainHeight(s.x, s.z) + 20, `climbed to ${s.y}`);
  assert.ok(s.fuel < PLANE.fuelCapacity);
});

test('slow flight stalls and drops the nose', () => {
  const s = createFlightState();
  Object.assign(s, { x: 0, y: 220, z: 0, speed: 13, throttle: 0, pitch: 0.4, airborne: true });
  let stalled = false;
  for (let i = 0; i < 90; i++) {
    const events = stepFlight(s, { ...noInput, pitchInput: 0.6 }, calm, 1 / 60, i / 60);
    if (events.includes('stall')) stalled = true;
  }
  assert.ok(stalled);
  assert.ok(s.pitch < 0.1, `nose dropped to ${s.pitch}`);
});

test('banking turns the plane', () => {
  const s = createFlightState();
  Object.assign(s, { x: 0, y: 240, z: 0, speed: 46, throttle: 0.8, airborne: true });
  const yaw0 = s.yaw;
  for (let i = 0; i < 180; i++) {
    stepFlight(s, { ...noInput, bankInput: 1 }, calm, 1 / 60, i / 60);
  }
  assert.ok(Math.abs(s.yaw - yaw0) > 0.5, `yaw moved ${s.yaw - yaw0}`);
});

test('hard arrival damages, gentle arrival does not', () => {
  const gentle = createFlightState();
  Object.assign(gentle, {
    x: PLACES.runway.x, z: PLACES.runway.z, speed: 30, throttle: 0.2,
    y: terrainHeight(PLACES.runway.x, PLACES.runway.z) + 3, pitch: -0.02, airborne: true,
  });
  for (let i = 0; i < 240 && gentle.airborne; i++) stepFlight(gentle, noInput, calm, 1 / 60, i / 60);
  assert.equal(gentle.damage, 0);

  const hard = createFlightState();
  Object.assign(hard, {
    x: PLACES.runway.x, z: PLACES.runway.z, speed: 30, throttle: 0,
    y: terrainHeight(PLACES.runway.x, PLACES.runway.z) + 60, pitch: -0.55, airborne: true,
  });
  for (let i = 0; i < 300 && hard.airborne; i++) {
    stepFlight(hard, { ...noInput, pitchInput: -1 }, calm, 1 / 60, i / 60);
  }
  assert.ok(hard.damage > 0, `damage ${hard.damage}`);
});

test('parked detection needs strip + stopped', () => {
  const s = createFlightState();
  assert.equal(isParkedAtStrip(s), true); // spawns parked on the strip
  s.speed = 20;
  assert.equal(isParkedAtStrip(s), false);
});

test('combo chain multiplies clean hits and breaks on sloppy ones', () => {
  const card = createScoreCard();
  const first = awardHit(card, 'ring', 600, 0.95);
  const second = awardHit(card, 'ring', 600, 0.95);
  assert.ok(second.points > first.points, 'chain pays more');
  assert.equal(card.bestCombo, 2);
  awardHit(card, 'ring', 600, 0.3);
  assert.equal(card.combo, 0);
});

test('medals grade score against par with damage penalty', () => {
  assert.equal(medalFor(4200, 4200, 0, 50), 'S');
  assert.equal(medalFor(3300, 4200, 0, 50), 'A');
  assert.equal(medalFor(2400, 4200, 0, 50), 'B');
  assert.equal(medalFor(900, 4200, 60, 2), 'C');
});

test('drop prediction lands ahead of the plane', () => {
  const s = createFlightState();
  Object.assign(s, { x: 0, y: 140, z: 0, speed: 44, yaw: 0, pitch: 0, airborne: true });
  const landing = predictDropLanding(s, terrainHeight);
  assert.ok(landing.z < -60, `parcel carried north to ${landing.z}`);
});

test('every sortie builds a full chain ending in landing', () => {
  for (const def of SORTIES) {
    const sortie = buildSortie(def.id, 12345);
    assert.ok(sortie.objectives.length >= 5, `${def.id} has ${sortie.objectives.length} objectives`);
    assert.equal(sortie.objectives.at(-1).kind, 'land');
    // Same seed, same route; different seed, jittered route.
    assert.deepEqual(buildSortie(def.id, 12345).objectives, sortie.objectives);
  }
  const kinds = buildSortie('reef-fireline', 1).objectives.map((o) => o.kind);
  assert.deepEqual(kinds, ['ring', 'drop', 'photo', 'ring', 'ring', 'ring', 'land']);
  const chain = buildSortie('scoop-drop', 1).objectives.map((o) => o.kind);
  assert.deepEqual(chain, ['ring', 'scoop', 'drop', 'scoop', 'drop', 'ring', 'land']);
});

test('ring, photo, scoop and drop objectives complete in order', () => {
  const sortie = buildSortie('reef-fireline', 777);
  const s = createFlightState();
  const ring = currentObjective(sortie);
  Object.assign(s, { x: ring.x, y: ring.y, z: ring.z, speed: 45, airborne: true });
  const ringResult = checkObjective(sortie, s, 1 / 60);
  assert.ok(ringResult.quality > 0.9);
  assert.equal(currentObjective(sortie).kind, 'drop');

  // Drop from directly above the fire slope at low speed: near-bullseye.
  const drop = currentObjective(sortie);
  Object.assign(s, { x: drop.x, y: terrainHeight(drop.x, drop.z) + 46, z: drop.z + 26, speed: 24, yaw: 0 });
  const dropResult = checkObjective(sortie, s, 1 / 60, { dropPressed: true });
  assert.ok(dropResult.quality > 0.4, `drop quality ${dropResult.quality}`);

  // Photo survey needs a steady hold.
  const photo = currentObjective(sortie);
  assert.equal(photo.kind, 'photo');
  Object.assign(s, { x: photo.x, z: photo.z, y: 220, bank: 0, airborne: true, stalled: false });
  let photoResult = null;
  for (let i = 0; i < 60 * 6 && !photoResult; i++) photoResult = checkObjective(sortie, s, 1 / 60);
  assert.ok(photoResult, 'photo completed after hold');
});

test('scoop chain refuses an empty-tank drop, scoop refills', () => {
  const sortie = buildSortie('scoop-drop', 31);
  const s = createFlightState();
  // Skip the checkpoint ring.
  const ring = currentObjective(sortie);
  Object.assign(s, { x: ring.x, y: ring.y, z: ring.z, speed: 45, airborne: true });
  checkObjective(sortie, s, 1 / 60);
  assert.equal(currentObjective(sortie).kind, 'scoop');
  assert.equal(sortie.tankFull, false);
  // Skim the lagoon low inside the buoy channel.
  const scoop = currentObjective(sortie);
  Object.assign(s, { x: scoop.x, y: 15, z: scoop.z, speed: 40, airborne: true });
  const scoopResult = checkObjective(sortie, s, 1 / 60);
  assert.ok(scoopResult && sortie.tankFull, 'tank filled on the scoop run');
  // Drop on the village fire.
  const drop = currentObjective(sortie);
  Object.assign(s, { x: drop.x, y: terrainHeight(drop.x, drop.z) + 50, z: drop.z + 30, speed: 26, yaw: 0 });
  const dropResult = checkObjective(sortie, s, 1 / 60, { dropPressed: true });
  assert.ok(dropResult.quality > 0.3);
  assert.equal(sortie.tankFull, false, 'tank emptied by the drop');
});

test('storm front drifts, rains on its core and spares the clear side', () => {
  const w = dailyWeather(7);
  assert.deepEqual(dailyWeather(7), w, 'same front all day');
  const c0 = frontCentreAt(w, 0);
  const c1 = frontCentreAt(w, 120);
  assert.ok(Math.hypot(c1.x - c0.x, c1.z - c0.z) > 300, 'cell actually moves');
  const core = weatherAt(w, c0.x, c0.z, 0);
  assert.ok(core.storm > 0.6 && core.rain > 0.7, `core storm ${core.storm}`);
  assert.ok(core.visibility < 0.65);
  const clear = weatherAt(w, c0.x + 900, c0.z + 900, 0);
  assert.equal(clear.storm, 0);
  assert.equal(clear.rain, 0);
});

test('flying through the cell shakes her and kills the thermals', () => {
  const w = dailyWeather(7);
  const c = frontCentreAt(w, 30);
  const s = createFlightState();
  Object.assign(s, { x: c.x, y: 200, z: c.z, speed: 48, throttle: 0.85, airborne: true });
  let sawStorm = false;
  for (let i = 0; i < 120; i++) {
    stepFlight(s, noInput, w, 1 / 60, 30 + i / 60);
    if (s.storm > 0.35) sawStorm = true;
  }
  assert.ok(sawStorm, 'storm registered in flight state');
  assert.ok(s.rain > 0.3, 'rain registered');
});

test('component damage changes handling in the right directions', () => {
  const s = createFlightState();
  assert.equal(s.damage, 0);
  applyComponentDamage(s, 'leftWing', 70);
  const fx = componentEffects(s);
  assert.ok(fx.rollBias > 0.2, `rolls toward hurt left wing: ${fx.rollBias}`);
  assert.ok(fx.rollAuthorityLeft < fx.rollAuthorityRight);
  assert.ok(fx.stallSpeed > PLANE.stallSpeed + 2, `stall ${fx.stallSpeed}`);
  assert.ok(s.damage > 30, `headline damage ${s.damage}`);
  applyComponentDamage(s, 'engine', 60);
  applyComponentDamage(s, 'tank', 80);
  applyComponentDamage(s, 'radio', 50);
  const fx2 = componentEffects(s);
  assert.ok(fx2.maxSpeedFactor < 0.8 && fx2.fuelBurnFactor > 1.4);
  assert.ok(fx2.fuelLeakPerSecond > 0.25, `leak ${fx2.fuelLeakPerSecond}`);
  assert.ok(fx2.dropRadiusFactor < 0.7);
  assert.ok(fx2.radioErrorM > 200);
  // In the air, the bent wing really does bank her with no stick input.
  Object.assign(s, { x: 0, y: 240, z: 0, speed: 46, throttle: 0.8, airborne: true, bank: 0 });
  for (let i = 0; i < 180; i++) stepFlight(s, noInput, calm, 1 / 60, i / 60);
  assert.ok(Math.abs(s.bank) > 0.12, `uncommanded bank ${s.bank}`);
});

test('hard landing writes damage into specific systems; repair trades spares', () => {
  const s = createFlightState();
  Object.assign(s, {
    x: PLACES.runway.x, z: PLACES.runway.z, speed: 30, throttle: 0.25,
    y: terrainHeight(PLACES.runway.x, PLACES.runway.z) + 12, pitch: -0.22, bank: 0.62, airborne: true,
  });
  for (let i = 0; i < 300 && s.airborne && !s.crashed; i++) {
    stepFlight(s, { ...noInput, pitchInput: -0.35, bankInput: 0.7 }, calm, 1 / 60, i / 60);
  }
  assert.equal(s.crashed, false, 'bent, not wrecked');
  assert.ok(s.damage > 0, `damage ${s.damage}`);
  const hurt = COMPONENTS.filter((c) => s.components[c] < 100);
  assert.ok(hurt.length >= 2, `systems hurt: ${hurt.join(',')}`);
  // Repair: parked only, one spare, +60 capped at sound.
  s.airborne = false; s.speed = 0;
  const worst = worstComponent(s);
  const before = s.components[worst];
  const sparesBefore = s.spares;
  const result = repairComponent(s, worst);
  assert.ok(result && result.repaired > 0);
  assert.equal(s.components[worst], Math.min(100, before + 60));
  assert.equal(s.spares, sparesBefore - 1);
  s.spares = 0;
  assert.equal(repairComponent(s, worstComponent(s)), null, 'no spares, no repair');
});

test('loadouts trade speed, fuel, drop width and photo speed', () => {
  assert.equal(LOADOUTS.length, 4);
  const heavy = LOADOUTS.find((l) => l.id === 'heavy-scoop');
  const survey = LOADOUTS.find((l) => l.id === 'survey');
  const tanks = LOADOUTS.find((l) => l.id === 'long-range');
  assert.ok(heavy.dropRadiusFactor > 1.4 && heavy.speedFactor < 0.9);
  assert.ok(survey.photoHoldFactor < 0.7 && survey.fuelCapacity < 100);
  assert.equal(createFlightState(tanks).fuel, 140);
  // Heavy scoop really scores a wider drop than the survey rig.
  const dropQuality = (loadout) => {
    const sortie = buildSortie('reef-fireline', 5, loadout);
    const s = createFlightState(loadout);
    const ring = currentObjective(sortie);
    Object.assign(s, { x: ring.x, y: ring.y, z: ring.z, speed: 45, airborne: true });
    checkObjective(sortie, s, 1 / 60);
    const drop = currentObjective(sortie);
    Object.assign(s, { x: drop.x + 30, y: terrainHeight(drop.x, drop.z) + 60, z: drop.z + 40, speed: 26, yaw: 0 });
    return checkObjective(sortie, s, 1 / 60, { dropPressed: true }).quality;
  };
  assert.ok(dropQuality(heavy) > dropQuality(survey), 'wider scoop, better score');
});

test('five sorties, rescue winch and supply delivery complete', () => {
  assert.equal(SORTIES.length, 5);
  const patrol = buildSortie('storm-patrol', 9);
  assert.deepEqual(patrol.objectives.map((o) => o.kind),
    ['ring', 'ring', 'rescue', 'photo', 'ring', 'land']);
  const supply = buildSortie('harbour-supply', 9);
  assert.deepEqual(supply.objectives.map((o) => o.kind),
    ['ring', 'delivery', 'rescue', 'delivery', 'ring', 'land']);

  // Winch: too fast earns nothing, low-and-slow hold completes.
  const s = createFlightState();
  patrol.index = 2;
  const rescue = currentObjective(patrol);
  Object.assign(s, { x: rescue.x, y: 40, z: rescue.z, speed: 55, bank: 0, airborne: true, stalled: false });
  for (let i = 0; i < 60 * 4; i++) checkObjective(patrol, s, 1 / 60);
  assert.equal(currentObjective(patrol).kind, 'rescue', 'too fast: no winch');
  s.speed = 30;
  let result = null;
  for (let i = 0; i < 60 * 5 && !result; i++) result = checkObjective(patrol, s, 1 / 60);
  assert.ok(result && result.quality > 0.5, 'winch rescue completed');

  // Delivery drop needs no scoop and scores on accuracy.
  supply.index = 1;
  const delivery = currentObjective(supply);
  Object.assign(s, {
    x: delivery.x, y: terrainHeight(delivery.x, delivery.z) + 50,
    z: delivery.z + 30, speed: 26, yaw: 0, airborne: true,
  });
  const dropResult = checkObjective(supply, s, 1 / 60, { dropPressed: true });
  assert.ok(dropResult.quality > 0.3, `delivery quality ${dropResult.quality}`);
});

test('touching the sea ditches the bomber', () => {
  const s = createFlightState();
  Object.assign(s, { x: -40, y: 6, z: 40, speed: 40, throttle: 0.6, pitch: -0.3, airborne: true });
  let ditched = false;
  for (let i = 0; i < 240 && !s.crashed; i++) {
    const events = stepFlight(s, { ...noInput, pitchInput: -1 }, calm, 1 / 60, i / 60);
    if (events.includes('ditched')) ditched = true;
  }
  assert.ok(ditched, 'ditched event fired');
  assert.equal(s.damage, 100);
});
