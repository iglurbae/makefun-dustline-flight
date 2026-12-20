// aircraft.js — the Lagoon Bomber and the things it flies through: a big
// yellow-and-red water bomber with a spinning prop and belly tank, golden
// checkpoint rings, ground target discs, the falling water load, and fire
// smoke columns for the douse targets. Model space: nose is -Z.

import { MeshBuilder } from './engine.js';

export const YELLOW = [1, 0.78, 0.08];
export const CREAM = [0.98, 0.95, 0.88];
export const GOLD = [1, 0.78, 0.12];
export const BOMBER_RED = [0.88, 0.14, 0.1];

/** The water bomber, ~17.5 m wingspan so it reads large in the chase view. */
export function buildAircraftMesh(propAngle, carryingLoad) {
  const b = new MeshBuilder();
  // Fuselage: yellow hull, red spine stripe, tapered tail cone.
  b.box(0, 0, 0.6, 2.6, 2.8, 9.2, YELLOW);
  b.box(0, 1.05, 0.4, 2.64, 0.95, 7.8, BOMBER_RED);
  b.box(0, -0.95, 0.6, 2.64, 0.8, 8.4, CREAM); // pale belly band
  b.box(0, 0.35, 5.9, 1.7, 1.9, 3.6, YELLOW);
  b.box(0, 0.75, 8.6, 0.9, 1.2, 2.3, BOMBER_RED);
  // Engine cowling + spinner.
  b.box(0, 0.15, -4.2, 2.8, 2.9, 1.9, BOMBER_RED);
  b.box(0, 0.15, -5.4, 1, 1, 0.7, GOLD);
  // Cockpit glasshouse.
  b.box(0, 1.7, -1.4, 2.2, 1.6, 3.2, [0.3, 0.72, 0.92], [0.55, 0.88, 1]);
  b.box(0, 1.65, 0.7, 2.1, 1.4, 1.3, [0.25, 0.65, 0.88]);
  // High wing: yellow with red bands and white tips; struts to the hull.
  b.box(0, 2.35, -0.7, 17.5, 0.45, 3, YELLOW, [1, 0.85, 0.2]);
  b.box(-7.9, 2.36, -0.7, 1.8, 0.49, 3.02, CREAM);
  b.box(7.9, 2.36, -0.7, 1.8, 0.49, 3.02, CREAM);
  b.box(-4.2, 2.37, -0.7, 1.6, 0.49, 3.02, BOMBER_RED);
  b.box(4.2, 2.37, -0.7, 1.6, 0.49, 3.02, BOMBER_RED);
  for (const side of [-1, 1]) {
    b.box(side * 3, 1.2, -0.7, 3.8, 0.3, 0.3, [0.8, 0.82, 0.85]);
    // Fixed gear legs + big tundra wheels with red hubs.
    b.box(side * 1.7, -1.9, -1.7, 0.45, 2.4, 0.45, [0.4, 0.42, 0.45]);
    b.box(side * 2.1, -3, -1.7, 1, 2, 2, [0.14, 0.14, 0.16]);
    b.box(side * 2.1, -3, -1.7, 1.06, 0.85, 0.85, BOMBER_RED);
    // Wingtip floats, the water bomber's signature.
    b.box(side * 6.4, -0.6, -0.7, 0.9, 0.9, 4.6, BOMBER_RED);
    b.box(side * 6.4, 0.9, -0.7, 0.35, 2.4, 0.35, [0.8, 0.82, 0.85]);
  }
  b.box(0, -1.25, 8, 0.55, 1.5, 0.55, [0.4, 0.42, 0.45]);
  b.box(0, -2.1, 8, 0.65, 0.95, 0.95, [0.14, 0.14, 0.16]);
  // Tail: cream stabiliser with red tips, red fin with a gold band.
  b.box(0, 1, 9, 6.8, 0.36, 2, CREAM);
  b.box(-3.1, 1.01, 9, 0.9, 0.4, 2.02, BOMBER_RED);
  b.box(3.1, 1.01, 9, 0.9, 0.4, 2.02, BOMBER_RED);
  b.box(0, 2.55, 8.9, 0.4, 3.4, 2.3, BOMBER_RED);
  b.box(0, 3.5, 8.9, 0.44, 1, 2.32, GOLD);
  // Belly water tank, slung under the hull, red doors underneath.
  if (carryingLoad) {
    b.box(0, -1.95, 0.9, 2.2, 1.6, 4.2, [0.12, 0.62, 0.78]);
    b.box(0, -2.5, 0.9, 2.24, 0.55, 4.24, BOMBER_RED);
  }
  // Propeller: two blades at propAngle with gold tips.
  const c = Math.cos(propAngle), s = Math.sin(propAngle);
  for (const sign of [1, -1]) {
    const bx = sign * c * 2.7, by = 0.15 + sign * s * 2.7;
    b.box(bx, by, -5.85, Math.abs(c) * 4.8 + 0.5, Math.abs(s) * 4.8 + 0.5, 0.16, [0.22, 0.16, 0.12]);
    b.box(sign * c * 4.7, 0.15 + sign * s * 4.7, -5.85, 0.9, 0.9, 0.18, GOLD);
  }
  return b;
}

/** Golden checkpoint ring, gently pulsing via the caller's scale. */
export function buildRingMesh(objective, yawToFace) {
  const b = new MeshBuilder();
  b.ring(objective.x, objective.y, objective.z, objective.radius, 1.25, GOLD, yawToFace);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(objective.x + Math.cos(a) * objective.radius * Math.cos(yawToFace),
      objective.y + Math.sin(a) * objective.radius,
      objective.z - Math.cos(a) * objective.radius * Math.sin(yawToFace),
      2.4, 2.4, 2.4, i % 2 ? CREAM : BOMBER_RED);
  }
  return b;
}

/** Ground target: concentric red/white disc + tall beacon pillar of light. */
export function buildTargetMesh(x, groundY, z, radius) {
  const b = new MeshBuilder();
  b.disc(x, groundY + 0.5, z, radius, BOMBER_RED);
  b.disc(x, groundY + 0.62, z, radius * 0.68, CREAM);
  b.disc(x, groundY + 0.74, z, radius * 0.38, BOMBER_RED);
  b.disc(x, groundY + 0.86, z, radius * 0.16, GOLD);
  for (let i = 0; i < 6; i++) {
    b.box(x, groundY + 12 + i * 17, z, 2.6 - i * 0.3, 13, 2.6 - i * 0.3,
      i % 2 ? GOLD : [1, 0.92, 0.55]);
  }
  return b;
}

/** Photo-survey frame: four corner posts + a pale sheet over the subject. */
export function buildSurveyMesh(x, groundY, z, radius) {
  const b = new MeshBuilder();
  b.disc(x, Math.max(groundY, 0) + 0.5, z, radius * 0.55, [0.5, 0.88, 0.95]);
  b.disc(x, Math.max(groundY, 0) + 0.65, z, radius * 0.4, [0.82, 0.96, 1]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(x + Math.cos(a) * radius * 0.55, Math.max(groundY, 0) + 16, z + Math.sin(a) * radius * 0.55,
      1.6, 32, 1.6, [0.15, 0.65, 0.85]);
  }
  return b;
}

/** Fire + smoke column for the douse targets. */
export function buildFireMesh(x, groundY, z, timeSeconds) {
  const b = new MeshBuilder();
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + timeSeconds * 2.2;
    const rr = 5 + (i % 3) * 5;
    b.box(x + Math.cos(a) * rr, groundY + 3 + (i % 3) * 2.6, z + Math.sin(a) * rr,
      6, 7.5, 6, i % 2 ? [0.98, 0.42, 0.06] : [1, 0.72, 0.12]);
  }
  for (let i = 0; i < 10; i++) {
    const drift = i * 3.2;
    b.box(x + drift * 0.7, groundY + 15 + i * 9.5, z + Math.sin(i * 1.7 + timeSeconds) * 3,
      8 + i * 1.7, 7, 8 + i * 1.7, [0.4, 0.38, 0.4]);
  }
  return b;
}

/** A falling water load: a turquoise slab breaking into spray. */
export function buildParcelMesh(x, y, z, spin) {
  const b = new MeshBuilder();
  b.box(x, y, z, 3.4, 2.2, 5, [0.15, 0.72, 0.85]);
  b.box(x + Math.sin(spin) * 1.8, y + 1.6, z, 2.2, 1.6, 3.4, [0.55, 0.92, 0.95]);
  b.box(x - Math.sin(spin) * 1.6, y - 1.8, z + 1, 1.6, 2.6, 2.4, [0.75, 0.97, 0.98]);
  return b;
}
