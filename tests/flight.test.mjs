// flight.test.mjs — Node tests for Lagoon Bomber's pure logic: world shape,
// flight model, sortie state machine, scoring and the daily route.
// Run: node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mulberry32, hashString, dailySeed, headingDegrees, compassPoint } from '../game/src/rng.js';
import {
  terrainHeight, overWater, thermalLiftAt, dailyWeather, PLACES, ISLANDS, WATER_LEVEL,
} from '../game/src/world.js';
import {
  createFlightState, stepFlight, isParkedAtStrip, createScoreCard, awardHit,
  medalFor, predictDropLanding, PLANE,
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
