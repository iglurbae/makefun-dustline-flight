// physics.js — the water bomber's flight model and scoring rules, as pure
// functions over a plain state object. Arcade-honest: throttle drives speed,
// pitch trades speed for height, banking turns, slow flight stalls, thermals
// lift, crosswind drifts, hard arrivals bend the airframe. Node tests fly
// this exact code without a browser.

import { clamp, lerp } from './rng.js';
import { terrainHeight, thermalLiftAt, windVector, weatherAt, PLACES } from './world.js';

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

/**
 * Component damage: five systems, each 0 (wrecked) .. 100 (sound), and each
 * one changes how the bomber flies when it is hurt — not just a number:
 *  leftWing/rightWing — the hurt side drops: a constant roll bias toward it,
 *    weaker roll authority that way, and a higher stall speed.
 *  engine — less top speed and acceleration, thirstier at the same throttle.
 *  tank — fuel leaks away in flight; a holed tank also spills the drop early
 *    (missions shrink the effective drop radius).
 *  radio — the objective distance readout and chart marker go vague.
 * `damage` stays as the headline number: 100 minus the worst component,
 * weighted so one bent wing reads worse than five scratches.
 */
export const COMPONENTS = ['leftWing', 'rightWing', 'engine', 'tank', 'radio'];
export const COMPONENT_LABELS = {
  leftWing: 'L WING', rightWing: 'R WING', engine: 'ENGINE', tank: 'TANK', radio: 'RADIO',
};
export function soundComponents() {
  return { leftWing: 100, rightWing: 100, engine: 100, tank: 100, radio: 100 };
}
export function headlineDamage(components) {
  const worst = Math.min(...COMPONENTS.map((c) => components[c]));
  const mean = COMPONENTS.reduce((sum, c) => sum + components[c], 0) / COMPONENTS.length;
  return clamp(Math.round(0.65 * (100 - worst) + 0.35 * (100 - mean)), 0, 100);
}
export function applyComponentDamage(state, component, amount) {
  if (!COMPONENTS.includes(component) || amount <= 0) return 0;
  const before = state.components[component];
  state.components[component] = clamp(before - amount, 0, 100);
  state.damage = headlineDamage(state.components);
  return before - state.components[component];
}

/** What the current component state does to the flying, in numbers. */
export function componentEffects(state) {
  const c = state.components ?? soundComponents();
  const wingGap = (c.rightWing - c.leftWing) / 100; // + = left wing hurt
  return {
    // Roll bias toward the hurt wing, up to 0.34 rad of unwanted bank.
    rollBias: clamp(wingGap, -1, 1) * 0.34,
    // Rolling toward the hurt wing is weaker; away from it stays strong.
    rollAuthorityLeft: 0.45 + 0.55 * (c.leftWing / 100),
    rollAuthorityRight: 0.45 + 0.55 * (c.rightWing / 100),
    // Bent wings stall earlier: +7 m/s with both wings wrecked.
    stallSpeed: PLANE.stallSpeed + (2 - (c.leftWing + c.rightWing) / 100) * 3.5,
    maxSpeedFactor: 0.55 + 0.45 * (c.engine / 100),
    accelFactor: 0.5 + 0.5 * (c.engine / 100),
    fuelBurnFactor: 1 + (1 - c.engine / 100) * 0.8,
    fuelLeakPerSecond: (1 - c.tank / 100) * 0.35, // %/s, airborne or not
    dropRadiusFactor: 0.55 + 0.45 * (c.tank / 100),
    radioErrorM: (1 - c.radio / 100) * 420, // ± metres on the readout
  };
}

/**
 * Field repair on the strip: one spare part restores 60 points to one
 * component (never past sound). Spares are finite — 3 per sortie — so the
 * trade-off is real: patch the wing now or save the part for the engine.
 * Returns { repaired, component } or null when it cannot be done.
 */
export const SPARE_PARTS = 3;
export const REPAIR_POINTS = 60;
export const REPAIR_SCORE_COST = 150;
export function repairComponent(state, component) {
  if (state.airborne || state.crashed || state.spares <= 0) return null;
  if (!COMPONENTS.includes(component) || state.components[component] >= 100) return null;
  const before = state.components[component];
  state.components[component] = clamp(before + REPAIR_POINTS, 0, 100);
  state.spares -= 1;
  state.damage = headlineDamage(state.components);
  return { component, repaired: state.components[component] - before, sparesLeft: state.spares };
}
/** The most-hurt component, for one-key repair. */
export function worstComponent(state) {
  return COMPONENTS.reduce((worst, c) =>
    state.components[c] < state.components[worst] ? c : worst, COMPONENTS[0]);
}

/**
 * Loadouts, picked on the notice board with F. Each one trades something
 * real: heavy scoop douses wider but flies slower, long-range tanks carry
 * 40% more fuel but climb lazier, survey rig holds photos faster on a
 * lighter airframe with a smaller drop.
 */
export const LOADOUTS = [
  {
    id: 'standard', name: 'Standard bomber', speedFactor: 1, fuelCapacity: 100,
    dropRadiusFactor: 1, photoHoldFactor: 1, climbFactor: 1,
    blurb: '62 m/s · 100 fuel · balanced drop',
  },
  {
    id: 'heavy-scoop', name: 'Heavy scoop', speedFactor: 0.88, fuelCapacity: 100,
    dropRadiusFactor: 1.45, photoHoldFactor: 1.15, climbFactor: 0.9,
    blurb: '55 m/s · drop radius +45% · photos slower',
  },
  {
    id: 'long-range', name: 'Long-range tanks', speedFactor: 0.96, fuelCapacity: 140,
    dropRadiusFactor: 0.85, photoHoldFactor: 1, climbFactor: 0.85,
    blurb: '140 fuel · drop radius −15% · lazy climb',
  },
  {
    id: 'survey', name: 'Survey rig', speedFactor: 1.07, fuelCapacity: 85,
    dropRadiusFactor: 0.7, photoHoldFactor: 0.6, climbFactor: 1.1,
    blurb: '66 m/s · photo hold −40% · 85 fuel, small drop',
  },
];

export function createFlightState(loadout = LOADOUTS[0]) {
  const r = PLACES.runway;
  return {
    x: r.x, y: terrainHeight(r.x, r.z + 130) + PLANE.gearHeight, z: r.z + 130,
    yaw: 0, pitch: 0, bank: 0, speed: 0, verticalSpeed: 0,
    throttle: 0, fuel: loadout.fuelCapacity, fuelCapacity: loadout.fuelCapacity,
    damage: 0, components: soundComponents(), spares: SPARE_PARTS,
    loadoutId: loadout.id,
    airborne: false, stalled: false, crashed: false, landed: false,
    thermalLift: 0, groundSpeed: 0, storm: 0, rain: 0,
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
  if (!state.components) { state.components = soundComponents(); state.spares = SPARE_PARTS; }
  const fx = componentEffects(state);
  const loadout = LOADOUTS.find((l) => l.id === state.loadoutId) ?? LOADOUTS[0];
  const local = weatherAt(weather, state.x, state.z, timeSeconds);
  state.storm = local.storm;
  state.rain = local.rain;
  state.throttle = clamp(state.throttle + (controls.throttleDelta || 0), 0, 1);
  if (state.fuel <= 0) state.throttle = 0;
  state.fuel = Math.max(0, state.fuel
    - state.throttle * PLANE.fuelBurnPerSecond * fx.fuelBurnFactor * dt
    - fx.fuelLeakPerSecond * dt);

  const groundY = terrainHeight(state.x, state.z) + PLANE.gearHeight;
  const onGround = state.y <= groundY + 0.05;

  // Attitude follows the stick with a little lag, like a real cable run.
  // A hurt wing adds its own roll bias and weakens roll toward that side;
  // storm turbulence shakes the stick whether you asked for it or not.
  const bankInput = clamp(controls.bankInput, -1, 1);
  const authority = bankInput < 0 ? fx.rollAuthorityLeft : fx.rollAuthorityRight;
  const turbulenceBank = onGround ? 0
    : local.turbulence * 0.3 * Math.sin(timeSeconds * 5.1 + weather.gustPhase * 3);
  const turbulencePitch = onGround ? 0
    : local.turbulence * 0.14 * Math.sin(timeSeconds * 4.3 + weather.gustPhase);
  const targetBank = onGround ? 0
    : clamp(bankInput * authority + fx.rollBias + turbulenceBank, -1.25, 1.25) * PLANE.maxBank;
  state.bank = lerp(state.bank, targetBank, clamp(dt * 3.2, 0, 1));
  const targetPitch = onGround && state.speed < PLANE.rotateSpeed
    ? 0
    : clamp(controls.pitchInput, -1, 1) * PLANE.maxPitch * loadout.climbFactor + turbulencePitch;
  state.pitch = lerp(state.pitch, targetPitch, clamp(dt * 2.6, 0, 1));

  // Wing stress: fast + hard bank bends the outer wing a little at a time.
  if (!onGround && state.speed > 66 && Math.abs(state.bank) > 0.8) {
    const outer = state.bank > 0 ? 'leftWing' : 'rightWing';
    if (applyComponentDamage(state, outer, dt * 2.4) > 0 && state.components[outer] % 25 < dt * 2.4) {
      events.push(`component:${outer}`);
    }
  }

  // Speed: engine thrust toward a throttle/pitch equilibrium, drag in turns.
  // A hurt engine, a heavy loadout and rain drag all lower the ceiling.
  const equilibrium = state.throttle * PLANE.maxSpeed * fx.maxSpeedFactor * loadout.speedFactor
    * (1 - local.rain * 0.12) - Math.sin(state.pitch) * 26;
  const accel = (onGround ? 0.55 : 0.34) * fx.accelFactor;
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
  state.stalled = !onGround && state.speed < fx.stallSpeed;
  if (state.stalled) {
    state.pitch = lerp(state.pitch, -0.42, clamp(dt * 1.8, 0, 1));
    if (!wasStalled) events.push('stall');
  }

  const fwd = forwardVector(state.yaw, state.pitch);
  const wind = windVector(weather, timeSeconds);
  // Rain kills the thermals: no free lift inside the storm cell.
  state.thermalLift = onGround ? 0
    : thermalLiftAt(state.x, state.y, state.z) * (1 - local.storm);

  const prevY = state.y;
  state.x += (fwd.x * state.speed + (onGround ? 0 : wind.x + local.gustX)) * dt;
  state.z += (fwd.z * state.speed + (onGround ? 0 : wind.z + local.gustZ)) * dt;
  const stormSink = local.turbulence * 2.6 * Math.sin(timeSeconds * 3.7 + weather.gustPhase * 2);
  state.y += (fwd.y * state.speed + state.thermalLift - (state.stalled ? 6.5 : 0)
    + (onGround ? 0 : stormSink)) * dt;
  state.verticalSpeed = dt > 0 ? (state.y - prevY) / dt : 0;
  state.groundSpeed = Math.hypot(fwd.x, fwd.z) * state.speed;

  // Ditching: touching the sea ends the sortie (scoop runs skim above 2 m).
  if (state.airborne && state.y <= 1 && terrainHeight(state.x, state.z) < -2) {
    state.y = 1;
    for (const c of COMPONENTS) state.components[c] = 0;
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
          // The arrival writes its signature into specific systems: the low
          // wing takes the scrape, the engine and tank take the slam, the
          // radio shakes loose. Sink past 13 m/s wrecks her outright.
          if (sink > 13) {
            for (const c of COMPONENTS) state.components[c] = 0;
            state.damage = 100;
          } else {
            const lowWing = state.bank > 0.12 ? 'rightWing'
              : state.bank < -0.12 ? 'leftWing'
              : (state.components.leftWing <= state.components.rightWing ? 'leftWing' : 'rightWing');
            const slam = clamp((sink - 6) * 6, 10, 46);
            applyComponentDamage(state, lowWing, slam + Math.abs(state.bank) * 26);
            applyComponentDamage(state, 'engine', slam * 0.55);
            applyComponentDamage(state, 'tank', slam * 0.45);
            applyComponentDamage(state, 'radio', slam * 0.35);
            events.push(`component:${lowWing}`);
          }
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
