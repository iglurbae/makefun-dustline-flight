// shots.js — deterministic screenshot presets (?shot=hero|cockpit|lagoon|menu).
// Each preset parks the plane, camera, sortie and score in a composed moment
// of real gameplay so the entry screenshots are honest renders of the game:
// chase view with the gold ring ahead over the lagoon, lit cockpit on final
// approach to Coral Bay, the scoop-and-drop run at the village fire, and the
// notice-board menu with its three sortie cards.

import { terrainHeight } from './world.js';

export const SHOT_NAMES = ['hero', 'cockpit', 'lagoon', 'menu'];

/**
 * Apply a preset to the game object. Returns true when the name matched.
 * game: { state, sortie, scoreCard, cameraMode, screen, message, ... }
 */
export function applyShotPreset(game, name) {
  let s = game.state;
  if (name === 'menu') {
    game.screen = 'menu';
    // Orbit the parked bomber in front of Coral Bay for the backdrop.
    s.x = 430; s.z = 330; s.y = terrainHeight(430, 330) + 1.6;
    s.yaw = 0.5; s.pitch = 0; s.bank = 0; s.speed = 0; s.throttle = 0;
    game.menuOrbitAngle = 1.9;
    return true;
  }
  game.screen = 'flying';
  game.messageTimer = 0;

  if (name === 'hero') {
    // Chase view over the lagoon: big yellow-and-red bomber, gold spotter
    // ring dead ahead, green islands and turquoise sea below. Objective 1
    // of Reef Fireline Rescue.
    game.startSortie('reef-fireline', { keepScreen: true });
    s = game.state;
    const obj = game.sortie.objectives[0];
    s.x = obj.x - 14; s.y = obj.y + 5; s.z = obj.z + 155;
    s.yaw = Math.atan2(-(obj.x - s.x), -(obj.z - s.z));
    s.pitch = 0.02; s.bank = -0.18; s.speed = 48; s.throttle = 0.84;
    s.fuel = 88; s.airborne = true;
    // A working bomber, not a showroom one: bent left wing, tired engine,
    // weak radio — the SYSTEMS panel tells the story at a glance.
    s.components = { leftWing: 68, rightWing: 100, engine: 82, tank: 100, radio: 74 };
    s.damage = 26; s.spares = 2;
    game.cameraMode = 'chase';
    game.scoreCard.points = 1250; game.scoreCard.combo = 2; game.scoreCard.bestCombo = 2;
    game.message = 'Bent left wing, storm cell on the chart — thread the gate, repair at home (R)!';
    game.messageTimer = 9;
    return true;
  }
  if (name === 'cockpit') {
    // Final approach to Coral Bay: lit gauges, strip and harbour town ahead,
    // lagoon off the left wing. Last objective of Reef Fireline Rescue.
    game.startSortie('reef-fireline', { keepScreen: true });
    s = game.state;
    game.sortie.index = game.sortie.objectives.length - 1;
    s.x = 408; s.y = terrainHeight(408, 640) + 96; s.z = 640;
    s.yaw = Math.atan2(-(430 - s.x), -(240 - s.z));
    s.pitch = -0.1; s.bank = 0.05; s.speed = 34; s.throttle = 0.42;
    s.fuel = 43; s.airborne = true;
    game.cameraMode = 'cockpit';
    game.scoreCard.points = 3860; game.scoreCard.combo = 3; game.scoreCard.bestCombo = 4;
    game.message = 'Final approach — mind the sea breeze, grease her on.';
    game.messageTimer = 9;
    return true;
  }
  if (name === 'lagoon') {
    // Scoop & Drop Chain mid-run: tank full off the lagoon, banking toward
    // the Turtle village fire with its smoke column and target beacon.
    game.startSortie('scoop-drop', { keepScreen: true });
    s = game.state;
    game.sortie.index = 2; // first douse drop
    game.sortie.tankFull = true;
    const obj = game.sortie.objectives[2];
    s.x = obj.x + 235; s.y = 104; s.z = obj.z + 205;
    s.yaw = Math.atan2(-(obj.x - s.x), -(obj.z - s.z));
    s.pitch = -0.05; s.bank = 0.4; s.speed = 50; s.throttle = 0.88;
    s.fuel = 66; s.airborne = true;
    // Skirting the storm cell's edge: light rain streaks, cell on the chart,
    // tank weeping a little after a hard scoop.
    s.storm = 0.42; s.rain = 0.4;
    s.components = { leftWing: 100, rightWing: 88, engine: 100, tank: 76, radio: 100 };
    s.damage = 13; s.spares = 3;
    game.cameraMode = 'chase';
    game.scoreCard.points = 2140; game.scoreCard.combo = 3; game.scoreCard.bestCombo = 3;
    game.message = 'Tank full, storm cell astern — line up the village fire, B to drop!';
    game.messageTimer = 9;
    return true;
  }
  return false;
}
