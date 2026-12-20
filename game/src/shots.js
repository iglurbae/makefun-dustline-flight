// shots.js — deterministic screenshot presets (?shot=hero|cockpit|canyon|menu).
// Each preset parks the plane, camera, sortie and score in a composed moment
// of real gameplay so the entry screenshots are honest renders of the game:
// chase view with the gold ring ahead, lit cockpit over the strip, canyon
// slalom over the river, and the notice-board menu.

import { riverCenterX, terrainHeight } from './world.js';

export const SHOT_NAMES = ['hero', 'cockpit', 'canyon', 'menu'];

/**
 * Apply a preset to the game object. Returns true when the name matched.
 * game: { state, sortie, scoreCard, cameraMode, screen, message, ... }
 */
export function applyShotPreset(game, name) {
  let s = game.state;
  if (name === 'menu') {
    game.screen = 'menu';
    // Orbit the parked mail plane in front of the town for the backdrop.
    s.x = 430; s.z = 330; s.y = terrainHeight(430, 330) + 1.6;
    s.yaw = 0.5; s.pitch = 0; s.bank = 0; s.speed = 0; s.throttle = 0;
    game.menuOrbitAngle = 2.45;
    return true;
  }
  game.screen = 'flying';
  game.messageTimer = 0;

  if (name === 'hero') {
    // Chase view inside the canyon: big teal plane, gold ring dead ahead,
    // turquoise river below, mesas either side. Objective 1 of Canyon Post.
    game.startSortie('canyon-post', { keepScreen: true });
    s = game.state;
    const obj = game.sortie.objectives[0];
    s.x = obj.x - 6; s.y = obj.y + 4; s.z = obj.z + 150;
    s.yaw = Math.atan2(-(obj.x - s.x), -(obj.z - s.z));
    s.pitch = 0.02; s.bank = -0.16; s.speed = 46; s.throttle = 0.82;
    s.fuel = 86; s.airborne = true;
    game.cameraMode = 'chase';
    game.scoreCard.points = 1250; game.scoreCard.combo = 2; game.scoreCard.bestCombo = 2;
    game.message = 'Thread the ring dead centre to chain the combo!';
    game.messageTimer = 9;
    return true;
  }
  if (name === 'cockpit') {
    // Final approach to Solace Flats: lit gauges, strip and town ahead,
    // river off the left wing. Last objective of Canyon Post.
    game.startSortie('canyon-post', { keepScreen: true });
    s = game.state;
    game.sortie.index = game.sortie.objectives.length - 1;
    s.x = 408; s.y = terrainHeight(408, 640) + 92; s.z = 640;
    s.yaw = Math.atan2(-(430 - s.x), -(240 - s.z));
    s.pitch = -0.1; s.bank = 0.05; s.speed = 34; s.throttle = 0.42;
    s.fuel = 41; s.airborne = true;
    game.cameraMode = 'cockpit';
    game.scoreCard.points = 3680; game.scoreCard.combo = 3; game.scoreCard.bestCombo = 4;
    game.message = 'Final approach — mind the crosswind, grease her on.';
    game.messageTimer = 9;
    return true;
  }
  if (name === 'canyon') {
    // River slalom from a high chase: S-bend river, stratified walls,
    // bridge behind, next gate ahead, thermal dust over the mesa.
    game.startSortie('canyon-post', { keepScreen: true });
    s = game.state;
    game.sortie.index = 3; // first slalom gate
    const obj = game.sortie.objectives[3];
    s.x = riverCenterX(190) + 26; s.y = 118; s.z = 190;
    s.yaw = Math.atan2(-(obj.x - s.x), -(obj.z - s.z));
    s.pitch = -0.06; s.bank = 0.42; s.speed = 52; s.throttle = 0.9;
    s.fuel = 63; s.airborne = true;
    game.cameraMode = 'chase';
    game.scoreCard.points = 2740; game.scoreCard.combo = 3; game.scoreCard.bestCombo = 3;
    game.message = 'Slalom the river gates — bank hard, keep the chain alive!';
    game.messageTimer = 9;
    return true;
  }
  return false;
}
