// physics.js — the water bomber's flight model and scoring rules, as pure
// functions over a plain state object. Arcade-honest: throttle drives speed,
// pitch trades speed for height, banking turns, slow flight stalls, thermals
// lift, crosswind drifts, hard arrivals bend the airframe. Node tests fly
// this exact code without a browser.

import { clamp, lerp } from './rng.js';
import { terrainHeight, thermalLiftAt, windVector, PLACES } from './world.js';

export const PLANE = {
  maxSpeed: 62, // m/s at full throttle, level
  stallSpeed: 19, // below this the wing lets go
  rotateSpeed: 24, // liftoff speed on the strip
  maxBank: 1.05, // rad
  maxPitch: 0.62, // rad
  fuelCapacity: 100,
  fuelBurnPerSecond: 0.55, // at full throttle; ~3 minutes of hard flying
  gearHeight: 1.6,
};

export function createFlightState() {
  const r = PLACES.runway;
  return {
    x: r.x, y: terrainHeight(r.x, r.z + 130) + PLANE.gearHeight, z: r.z + 130,
    yaw: 0, pitch: 0, bank: 0, speed: 0, verticalSpeed: 0,
    throttle: 0, fuel: PLANE.fuelCapacity, damage: 0,
    airborne: false, stalled: false, crashed: false, landed: false,
    thermalLift: 0, groundSpeed: 0,
  };
}

/** Forward unit vector for a yaw/pitch pair (yaw 0 = north = -Z). */
export function forwardVector(yaw, pitch) {
  const cp = Math.cos(pitch);
  return { x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
}

/**
 * Advance the flight state by dt seconds.
 * controls: { pitchInput -1..1 (positive = pull back/climb), bankInput -1..1,
 *             throttleDelta, brake }
 * weather: dailyWeather() result. Returns events that happened this step.
 */
export function stepFlight(state, controls, weather, dt, timeSeconds) {
  const events = [];
  if (state.crashed) return events;
  state.throttle = clamp(state.throttle + (controls.throttleDelta || 0), 0, 1);
  if (state.fuel <= 0) state.throttle = 0;
  state.fuel = Math.max(0, state.fuel - state.throttle * PLANE.fuelBurnPerSecond * dt);

  const groundY = terrainHeight(state.x, state.z) + PLANE.gearHeight;
  const onGround = state.y <= groundY + 0.05;

  // Attitude follows the stick with a little lag, like a real cable run.
  const targetBank = onGround ? 0 : clamp(controls.bankInput, -1, 1) * PLANE.maxBank;
  state.bank = lerp(state.bank, targetBank, clamp(dt * 3.2, 0, 1));
  const targetPitch = onGround && state.speed < PLANE.rotateSpeed
    ? 0
    : clamp(controls.pitchInput, -1, 1) * PLANE.maxPitch;
  state.pitch = lerp(state.pitch, targetPitch, clamp(dt * 2.6, 0, 1));

  // Speed: engine thrust toward a throttle/pitch equilibrium, drag in turns.
  const equilibrium = state.throttle * PLANE.maxSpeed - Math.sin(state.pitch) * 26;
  const accel = onGround ? 0.55 : 0.34;
  state.speed = clamp(lerp(state.speed, equilibrium, clamp(dt * accel, 0, 1)), 0, 84);
  if (controls.brake && onGround) state.speed = Math.max(0, state.speed - 14 * dt);
  state.speed -= Math.abs(state.bank) * 2.2 * dt; // turning bleeds energy
  state.speed = Math.max(0, state.speed);

  // Coordinated turn from bank; rudder authority on the ground for taxi.
  if (!onGround && state.speed > 4) {
    state.yaw -= (Math.tan(state.bank) * 9.81 / Math.max(state.speed, 12)) * dt;
  } else if (onGround && state.speed > 1) {
    state.yaw -= clamp(controls.bankInput, -1, 1) * 0.35 * dt * clamp(state.speed / 10, 0, 1);
  }

  // Stall: too slow with the nose up, the wing drops and the nose follows.
  const wasStalled = state.stalled;
  state.stalled = !onGround && state.speed < PLANE.stallSpeed;
  if (state.stalled) {
    state.pitch = lerp(state.pitch, -0.42, clamp(dt * 1.8, 0, 1));
    if (!wasStalled) events.push('stall');
  }

  const fwd = forwardVector(state.yaw, state.pitch);
  const wind = windVector(weather, timeSeconds);
  state.thermalLift = onGround ? 0 : thermalLiftAt(state.x, state.y, state.z);

  const prevY = state.y;
  state.x += (fwd.x * state.speed + (onGround ? 0 : wind.x)) * dt;
  state.z += (fwd.z * state.speed + (onGround ? 0 : wind.z)) * dt;
  state.y += (fwd.y * state.speed + state.thermalLift - (state.stalled ? 6.5 : 0)) * dt;
  state.verticalSpeed = dt > 0 ? (state.y - prevY) / dt : 0;
  state.groundSpeed = Math.hypot(fwd.x, fwd.z) * state.speed;

  // Ditching: touching the sea ends the sortie (scoop runs skim above 2 m).
  if (state.airborne && state.y <= 1 && terrainHeight(state.x, state.z) < -2) {
    state.y = 1;
    state.damage = 100;
    state.crashed = true;
    state.airborne = false;
    events.push('ditched');
    return events;
  }

  // Ground contact: liftoff, touchdown quality, or a bent airframe.
  const newGroundY = terrainHeight(state.x, state.z) + PLANE.gearHeight;
  if (state.y <= newGroundY) {
    const sink = -state.verticalSpeed;
    const wasAirborne = state.airborne;
    state.y = newGroundY;
    if (wasAirborne && state.speed > PLANE.rotateSpeed && controls.pitchInput > 0.25) {
      state.y = newGroundY + 0.4; // still flying: ground effect hop
    } else {
      if (wasAirborne) {
        if (sink > 9 || Math.abs(state.bank) > 0.55) {
          state.damage = clamp(state.damage + (sink > 13 ? 100 : 34), 0, 100);
          events.push(state.damage >= 100 ? 'crashed' : 'hard-landing');
          if (state.damage >= 100) state.crashed = true;
        } else {
          events.push(sink < 2.2 ? 'greased-landing' : 'landing');
        }
        state.landed = true;
      }
      state.airborne = false;
      state.pitch = lerp(state.pitch, 0, clamp(dt * 6, 0, 1));
      state.bank = lerp(state.bank, 0, clamp(dt * 6, 0, 1));
    }
  } else if (state.y > newGroundY + 1.2) {
    if (!state.airborne && state.speed >= PLANE.rotateSpeed) events.push('liftoff');
    state.airborne = true;
    state.landed = false;
  }
  // Keep the sortie inside the archipelago.
  state.x = clamp(state.x, -1250, 1250);
  state.z = clamp(state.z, -1250, 1250);
  state.y = Math.min(state.y, 460);
  return events;
}

/** Is the plane stopped on (or beside) the home strip? Sortie complete. */
export function isParkedAtStrip(state) {
  const r = PLACES.runway;
  return !state.airborne && state.speed < 2.5 &&
    Math.abs(state.x - r.x) < 70 && Math.abs(state.z - r.z) < r.length / 2 + 60;
}

// ---- scoring: quality hits build a combo chain, medals grade the sortie ----

export function createScoreCard() {
  return { points: 0, combo: 0, bestCombo: 0, hits: [] };
}
/** quality 0..1 (1 = dead centre). Chain multiplies up to double points. */
export function awardHit(card, label, basePoints, quality) {
  const q = clamp(quality, 0, 1);
  if (q >= 0.72) card.combo += 1; else card.combo = 0;
  card.bestCombo = Math.max(card.bestCombo, card.combo);
  const multiplier = 1 + Math.min(card.combo, 5) * 0.2;
  const points = Math.round(basePoints * (0.45 + 0.55 * q) * multiplier);
  card.points += points;
  card.hits.push({ label, points, quality: q, combo: card.combo });
  return { points, multiplier, quality: q };
}
export function breakCombo(card) { card.combo = 0; }

export function medalFor(score, parScore, damage, fuelLeft) {
  const ratio = parScore > 0 ? score / parScore : 0;
  const penalty = damage / 220 + (fuelLeft < 8 ? 0.05 : 0);
  const grade = ratio - penalty;
  if (grade >= 0.92) return 'S';
  if (grade >= 0.74) return 'A';
  if (grade >= 0.52) return 'B';
  return 'C';
}

/** Drop accuracy: where a water load released now would land, ballistic. */
export function predictDropLanding(state, groundHeightAt) {
  const fwd = forwardVector(state.yaw, state.pitch);
  let px = state.x, py = state.y - 1, pz = state.z;
  let vx = fwd.x * state.speed, vy = fwd.y * state.speed, vz = fwd.z * state.speed;
  const dt = 1 / 30;
  for (let i = 0; i < 30 * 20; i++) {
    vy -= 9.81 * dt;
    vx *= 1 - 0.12 * dt; vz *= 1 - 0.12 * dt; // parcel drag + streamer
    px += vx * dt; py += vy * dt; pz += vz * dt;
    if (py <= groundHeightAt(px, pz)) break;
  }
  return { x: px, z: pz };
}
