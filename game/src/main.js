// main.js — Lagoon Bomber: Reef Fireline. Wires the archipelago together:
// WebGL scene (islands, sea, town, plane, rings, targets), flight physics,
// sortie objectives, HUD, screens, procedural audio and input. Offline,
// no libraries: open game/index.html in a desktop browser and fly.

import {
  Renderer, identityMatrix, multiplyMatrix, perspectiveMatrix, lookAtMatrix,
  translationMatrix, rotationXMatrix, rotationYMatrix, rotationZMatrix, scaleMatrix,
} from './engine.js';
import { dailySeed, clamp, headingDegrees, compassPoint } from './rng.js';
import { terrainHeight, dailyWeather, frontCentreAt, PLACES } from './world.js';
import {
  createFlightState, stepFlight, isParkedAtStrip, createScoreCard,
  awardHit, breakCombo, medalFor, forwardVector,
  LOADOUTS, repairComponent, worstComponent, COMPONENT_LABELS, REPAIR_SCORE_COST,
} from './physics.js';
import { SORTIES, buildSortie, currentObjective, checkObjective, objectiveDistance } from './missions.js';
import {
  buildTerrainMesh, buildSeaMesh, buildSceneryMesh, buildCloudMesh, buildThermalMesh,
} from './scenery.js';
import {
  buildAircraftMesh, buildRingMesh, buildTargetMesh, buildSurveyMesh, buildFireMesh, buildParcelMesh,
} from './aircraft.js';
import { drawFlightHud } from './hud.js';
import { drawMenu, drawHelp, drawPause, drawDebrief, sortieCardRects } from './screens.js';
import { Input } from './input.js';
import { FlightAudio } from './audio.js';
import { applyShotPreset } from './shots.js';

const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : dailySeed();
const weather = dailyWeather(seed);

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const statusEl = document.getElementById('status');
const renderer = new Renderer(glCanvas);
const hud = hudCanvas.getContext('2d');
const audio = new FlightAudio();
const input = new Input(hudCanvas, () => audio.unlock());

// Static scene meshes, built once from the daily seed.
const terrainMesh = renderer.uploadMesh(buildTerrainMesh());
const seaMesh = renderer.uploadMesh(buildSeaMesh());
const sceneryMesh = renderer.uploadMesh(buildSceneryMesh(seed));
const cloudMesh = renderer.uploadMesh(buildCloudMesh(seed));

const game = {
  screen: 'menu', // menu | flying | paused | help | debrief
  helpReturn: 'menu',
  state: createFlightState(),
  sortie: null,
  scoreCard: createScoreCard(),
  cameraMode: 'chase', // chase | cockpit | orbit
  message: '',
  messageTimer: 0,
  time: 0,
  propAngle: 0,
  menuOrbitAngle: 2.45,
  parcels: [],
  bestScores: loadBestScores(),
  medal: 'C',
  loadoutIndex: 0,
  wasInStorm: false,
  startSortie,
};
let shotFrozen = false;

function loadBestScores() {
  try { return JSON.parse(localStorage.getItem('lagoon-bomber-best') || '{}'); }
  catch { return {}; }
}
function saveBestScore(sortieId, score, medal) {
  const prev = game.bestScores[sortieId];
  if (!prev || score > prev.score) {
    game.bestScores[sortieId] = { score, medal };
    try { localStorage.setItem('lagoon-bomber-best', JSON.stringify(game.bestScores)); } catch { /* private mode */ }
  }
}

function startSortie(sortieId, opts = {}) {
  const loadout = LOADOUTS[game.loadoutIndex];
  game.sortie = buildSortie(sortieId, seed, loadout);
  game.state = createFlightState(loadout);
  game.wasInStorm = false;
  game.scoreCard = createScoreCard();
  game.parcels = [];
  game.cameraMode = 'chase';
  if (!opts.keepScreen) {
    game.screen = 'flying';
    const title = SORTIES.find((s) => s.id === sortieId)?.title ?? sortieId;
    say(`${title}: Shift for throttle, ↓ to climb. First job on the banner.`);
    announce(`${title} sortie started. ${currentObjective(game.sortie)?.label ?? ''}`);
  }
}
function say(message) { game.message = message; game.messageTimer = 4.5; }
function announce(message) { if (statusEl) statusEl.textContent = message; }

function finishSortie() {
  const sortieDef = SORTIES.find((s) => s.id === game.sortie.sortieId);
  game.medal = game.state.crashed
    ? 'C'
    : medalFor(game.scoreCard.points, sortieDef.parScore, game.state.damage, game.state.fuel);
  saveBestScore(game.sortie.sortieId, game.scoreCard.points, game.medal);
  game.screen = 'debrief';
  audio.medalFanfare();
  announce(`Sortie complete. Score ${game.scoreCard.points}, medal ${game.medal}.`);
}

// ---- per-frame update ----

function handleActions() {
  for (const action of input.drainActions()) {
    if (game.screen === 'menu') {
      if (['1', '2', '3', '4', '5'].includes(action)) startSortie(SORTIES[Number(action) - 1].id);
      else if (action === 'f') {
        game.loadoutIndex = (game.loadoutIndex + 1) % LOADOUTS.length;
        const loadout = LOADOUTS[game.loadoutIndex];
        announce(`Loadout: ${loadout.name}. ${loadout.blurb}`);
      }
      else if (action === 'h') { game.helpReturn = 'menu'; game.screen = 'help'; }
      else if (action === 'pointer') {
        const rects = sortieCardRects(hudCanvas.clientWidth, hudCanvas.clientHeight);
        const i = rects.findIndex((r) =>
          input.pointerX >= r.x && input.pointerX <= r.x + r.w &&
          input.pointerY >= r.y && input.pointerY <= r.y + r.h);
        if (i >= 0) startSortie(SORTIES[i].id);
      }
    } else if (game.screen === 'flying') {
      if (action === 'c') {
        game.cameraMode = game.cameraMode === 'chase' ? 'cockpit'
          : game.cameraMode === 'cockpit' ? 'orbit' : 'chase';
      } else if (action === 'b') dropLoad();
      else if (action === 'r') repairWorst();
      else if (action === 'p' || action === 'escape') game.screen = 'paused';
      else if (action === 'h') { game.helpReturn = 'flying'; game.screen = 'help'; }
      else if (action === 'm') say(audio.toggleMute() ? 'Sound off.' : 'Sound on.');
    } else if (game.screen === 'paused') {
      if (action === 'p' || action === 'escape') game.screen = 'flying';
      else if (action === 'q') { game.screen = 'menu'; game.state = createFlightState(); }
      else if (action === 'm') audio.toggleMute();
    } else if (game.screen === 'help') {
      if (action === 'h' || action === 'escape') game.screen = game.helpReturn;
    } else if (game.screen === 'debrief') {
      if (action === 'enter' || action === 'pointer' || action === ' ') {
        game.screen = 'menu';
        game.state = createFlightState();
      }
    }
  }
}

let pendingDrop = false;
function dropLoad() {
  if (!game.state.airborne) { say('You are on the ground — take off first.'); return; }
  pendingDrop = true;
  const s = game.state;
  const fwd = forwardVector(s.yaw, s.pitch);
  game.parcels.push({
    x: s.x, y: s.y - 2, z: s.z,
    vx: fwd.x * s.speed, vy: fwd.y * s.speed, vz: fwd.z * s.speed, spin: 0,
  });
}

/** R on the strip: spend a spare part + score to patch the worst system. */
function repairWorst() {
  const s = game.state;
  if (s.airborne) { say('Repairs happen on the strip — land first.'); return; }
  if (!isParkedAtStrip(s)) { say('Roll onto the Coral Bay strip to repair.'); return; }
  const worst = worstComponent(s);
  if (s.components[worst] >= 100) { say('All five systems sound. No repair needed.'); return; }
  if (s.spares <= 0) { say('No spare parts left — fly her as she is.'); return; }
  const result = repairComponent(s, worst);
  if (result) {
    game.scoreCard.points = Math.max(0, game.scoreCard.points - REPAIR_SCORE_COST);
    say(`${COMPONENT_LABELS[worst]} patched +${result.repaired} (−${REPAIR_SCORE_COST} pts, ${result.sparesLeft} spares left).`);
    announce(`Repaired ${COMPONENT_LABELS[worst]} to ${Math.round(s.components[worst])}.`);
  }
}

function updateFlying(dt) {
  const controls = input.readControls(dt);
  const events = stepFlight(game.state, controls, weather, dt, game.time);
  for (const event of events) {
    if (event === 'liftoff') say('Airborne! Follow the gold marker on the minimap.');
    else if (event === 'stall') { say('Stall! Nose down, throttle up.'); audio.stallWarning(); }
    else if (event === 'greased-landing') say('Greased it on. Roll to a stop to finish.');
    else if (event === 'landing') say('Down. Roll to a stop on the strip.');
    else if (event === 'hard-landing') { say('Hard arrival — the airframe felt that.'); audio.hardLanding(); breakCombo(game.scoreCard); }
    else if (event === 'ditched') { say('Ditched in the lagoon! The crew swims home.'); audio.hardLanding(); }
    else if (event === 'crashed') { say('Bent beyond flying. The reef keeps the plane.'); audio.hardLanding(); }
    else if (event.startsWith('component:')) {
      const name = event.slice('component:'.length);
      say(`${COMPONENT_LABELS[name]} hurt (${Math.round(game.state.components[name])}) — she will fly like it. R repairs on the strip.`);
    }
  }
  const inStorm = game.state.storm > 0.35;
  if (inStorm && !game.wasInStorm) say('Into the storm cell — turbulence, rain drag, thermals dead.');
  else if (!inStorm && game.wasInStorm) say('Out of the cell. Clear midday again.');
  game.wasInStorm = inStorm;
  if (game.state.crashed && game.sortie && !game.sortie.done) {
    game.sortie.done = true;
    setTimeout(finishSortie, 900);
  }

  // Falling parcels.
  for (const p of game.parcels) {
    p.vy -= 9.81 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.spin += dt * 3;
    p.y = Math.max(p.y, terrainHeight(p.x, p.z) + 0.7);
  }
  game.parcels = game.parcels.filter((p) => p.y > terrainHeight(p.x, p.z) + 0.75);

  // Objective state machine.
  if (game.sortie && !game.sortie.done) {
    const result = checkObjective(game.sortie, game.state, dt, {
      dropPressed: pendingDrop,
      parked: isParkedAtStrip(game.state),
    });
    if (result) {
      if (result.failed) {
        say(result.label);
      } else {
        const award = awardHit(game.scoreCard, result.label, result.basePoints, result.quality);
        const qualityWord = result.quality >= 0.85 ? 'Dead centre!' : result.quality >= 0.6 ? 'Clean!' : 'Got it.';
        say(`${qualityWord} +${award.points} pts${award.multiplier > 1 ? ` (combo ×${award.multiplier.toFixed(1)})` : ''}`);
        const kind = game.sortie.objectives[game.sortie.index - 1]?.kind;
        if (kind === 'drop') audio.dropThump();
        else if (kind === 'photo') audio.photoClick();
        else audio.ringChime(game.scoreCard.combo);
        announce(`${result.label} complete. Score ${game.scoreCard.points}.`);
        if (game.sortie.done) finishSortie();
      }
    }
  }
  pendingDrop = false;
  audio.update(game.state.throttle, game.state.speed, game.state.airborne);
}

// ---- rendering ----

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const canvas of [glCanvas, hudCanvas]) {
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
  }
}
window.addEventListener('resize', resize);
resize();

function cameraView(w, h) {
  const s = game.state;
  const aspect = w / h;
  const proj = perspectiveMatrix(1.12, aspect, 0.5, 4200);
  let eye, target, up = [0, 1, 0];
  if (game.screen === 'menu' || game.screen === 'debrief') {
    const a = game.menuOrbitAngle;
    eye = [s.x + Math.sin(a) * 46, s.y + 15, s.z + Math.cos(a) * 46];
    target = [s.x - 26, s.y + 7, s.z - 44]; // plane left, town + strip right
  } else if (game.cameraMode === 'cockpit') {
    const fwd = forwardVector(s.yaw, s.pitch);
    eye = [s.x + fwd.x * 1.2, s.y + 2.1, s.z + fwd.z * 1.2];
    target = [eye[0] + fwd.x * 120, eye[1] + fwd.y * 120 - 4, eye[2] + fwd.z * 120];
    up = [Math.sin(s.bank) * Math.cos(s.yaw), Math.cos(s.bank), -Math.sin(s.bank) * Math.sin(s.yaw)];
  } else if (game.cameraMode === 'orbit') {
    const a = game.time * 0.16;
    eye = [s.x + Math.sin(a) * 58, s.y + 20, s.z + Math.cos(a) * 58];
    target = [s.x, s.y + 2, s.z];
  } else { // chase: behind and above, plane big in frame
    const back = forwardVector(s.yaw, 0);
    eye = [s.x - back.x * 30, s.y + 10.5, s.z - back.z * 30];
    const groundY = terrainHeight(eye[0], eye[2]) + 4;
    if (eye[1] < groundY) eye[1] = groundY;
    target = [s.x + back.x * 46, s.y + 3.2, s.z + back.z * 46];
  }
  return multiplyMatrix(proj, lookAtMatrix(eye, target, up));
}

function planeModelMatrix() {
  const s = game.state;
  let m = translationMatrix(s.x, s.y, s.z);
  m = multiplyMatrix(m, rotationYMatrix(s.yaw));
  m = multiplyMatrix(m, rotationXMatrix(-s.pitch));
  m = multiplyMatrix(m, rotationZMatrix(s.bank));
  return m;
}

function render() {
  const w = glCanvas.width, h = glCanvas.height;
  renderer.beginFrame(w, h);
  const vp = cameraView(w, h);
  renderer.draw(terrainMesh, vp);
  renderer.draw(seaMesh, vp, identityMatrix(), 0.2);
  renderer.draw(sceneryMesh, vp);
  renderer.draw(cloudMesh, vp, identityMatrix(), 0.52);

  // Animated bits rebuilt each frame (small meshes): thermals, objective, plane.
  const thermalMesh = renderer.uploadMesh(buildThermalMesh(game.time));
  renderer.draw(thermalMesh, vp, identityMatrix(), 0.22);

  const objective = game.sortie && game.screen !== 'menu' ? currentObjective(game.sortie) : null;
  if (objective) {
    if (objective.kind === 'ring') {
      const yawToFace = Math.atan2(-(game.state.x - objective.x), -(game.state.z - objective.z));
      const pulse = 1 + Math.sin(game.time * 3.2) * 0.03;
      const model = multiplyMatrix(
        translationMatrix(objective.x, objective.y, objective.z),
        multiplyMatrix(scaleMatrix(pulse, pulse, pulse),
          translationMatrix(-objective.x, -objective.y, -objective.z)));
      renderer.draw(renderer.uploadMesh(buildRingMesh(objective, yawToFace)), vp, model, 0.5);
    } else if (objective.kind === 'drop' || objective.kind === 'delivery') {
      const gy = terrainHeight(objective.x, objective.z);
      renderer.draw(renderer.uploadMesh(buildTargetMesh(objective.x, gy, objective.z, objective.radius * 0.62)), vp, identityMatrix(), 0.3);
      if (objective.needsWater) {
        renderer.draw(renderer.uploadMesh(buildFireMesh(objective.x, gy, objective.z, game.time)), vp, identityMatrix(), 0.45);
      }
    } else if (objective.kind === 'rescue') {
      // Winch circle on the sea + a low ring showing the height cap.
      renderer.draw(renderer.uploadMesh(buildSurveyMesh(objective.x, 0, objective.z, objective.radius)), vp, identityMatrix(), 0.3);
      const gate = { x: objective.x, y: objective.maxAlt - 12, z: objective.z, radius: 20 };
      renderer.draw(renderer.uploadMesh(buildRingMesh(gate, 0)), vp, identityMatrix(), 0.5);
    } else if (objective.kind === 'photo') {
      const gy = terrainHeight(objective.x, objective.z);
      renderer.draw(renderer.uploadMesh(buildSurveyMesh(objective.x, gy, objective.z, objective.radius)), vp, identityMatrix(), 0.3);
    } else if (objective.kind === 'scoop') {
      // Low gate over the lagoon showing the scoop line between the buoys.
      const gate = { x: objective.x, y: 16, z: objective.z, radius: 16 };
      renderer.draw(renderer.uploadMesh(buildRingMesh(gate, 0)), vp, identityMatrix(), 0.5);
    } else if (objective.kind === 'land') {
      const gy = terrainHeight(PLACES.runway.x, PLACES.runway.z);
      renderer.draw(renderer.uploadMesh(buildTargetMesh(PLACES.runway.x, gy, PLACES.runway.z - 60, 17)), vp, identityMatrix(), 0.25);
    }
  }
  for (const p of game.parcels) {
    renderer.draw(renderer.uploadMesh(buildParcelMesh(p.x, p.y, p.z, p.spin)), vp, identityMatrix(), 0.15);
  }

  const carrying = game.sortie ? game.sortie.tankFull : true;
  const planeMesh = renderer.uploadMesh(buildAircraftMesh(game.propAngle, carrying));
  if (game.cameraMode !== 'cockpit' || game.screen === 'menu') {
    renderer.draw(planeMesh, vp, planeModelMatrix(), 0.06);
  }

  drawHud();
}

function drawHud() {
  const w = hudCanvas.clientWidth, h = hudCanvas.clientHeight;
  const dpr = hudCanvas.width / Math.max(1, w);
  hud.setTransform(dpr, 0, 0, dpr, 0, 0);
  hud.clearRect(0, 0, w, h);
  const front = frontCentreAt(weather, game.time);
  const weatherLine =
    `Sea breeze from ${compassPoint(weather.windFromDeg)} ${weather.windFromDeg}° at ${Math.round(weather.windSpeed * 1.944)} kt`
    + ` · storm cell drifting ${front ? `near (${Math.round(front.x)}, ${Math.round(front.z)})` : ''} · thermals over the peaks`;
  const loadout = LOADOUTS[game.loadoutIndex];
  const loadoutLine = `Loadout [F]: ${loadout.name} — ${loadout.blurb}`;
  if (game.screen === 'menu') {
    drawMenu(hud, w, h, { bestScores: game.bestScores, weatherLine, loadoutLine });
  } else if (game.screen === 'help') {
    if (game.helpReturn === 'flying') drawFlightHudLayer(w, h);
    drawHelp(hud, w, h);
  } else if (game.screen === 'debrief') {
    drawDebrief(hud, w, h, {
      crashed: game.state.crashed, medal: game.medal, score: game.scoreCard.points,
      bestCombo: game.scoreCard.bestCombo, hits: game.scoreCard.hits,
      fuel: game.state.fuel, damage: game.state.damage,
      components: game.state.components,
    });
  } else {
    drawFlightHudLayer(w, h);
    if (game.screen === 'paused') drawPause(hud, w, h);
  }
}

function drawFlightHudLayer(w, h) {
  const objective = game.sortie ? currentObjective(game.sortie) : null;
  drawFlightHud(hud, w, h, {
    state: game.state,
    objective,
    objectiveDist: objective ? objectiveDistance(objective, game.state) : 0,
    sortie: game.sortie ?? { index: 0, objectives: [] },
    score: game.scoreCard.points,
    combo: game.scoreCard.combo,
    message: game.message,
    messageTimer: game.messageTimer,
    cameraName: game.cameraMode,
    muted: audio.muted,
    photoProgress: game.sortie?.photoProgress ?? 0,
    rescueProgress: game.sortie?.rescueProgress ?? 0,
    stormCentre: frontCentreAt(weather, game.time),
    time: game.time,
  });
}

// ---- boot + main loop ----

const shotName = params.get('shot');
if (shotName && applyShotPreset(game, shotName)) {
  shotFrozen = true; // composed moment: render, don't simulate away from it
  game.time = 12.5;
}
announce('Lagoon Bomber — Reef Fireline. Press 1, 2 or 3 to pick a sortie, H for help.');

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  handleActions();
  if (!shotFrozen) {
    game.time += dt;
    game.propAngle += dt * (4 + game.state.throttle * 46 + (game.screen === 'menu' ? 7 : 0));
    game.messageTimer = Math.max(0, game.messageTimer - dt);
    if (game.screen === 'menu') game.menuOrbitAngle += dt * 0.045;
    if (game.screen === 'flying') updateFlying(dt);
  }
  render();
}
requestAnimationFrame(frame);
