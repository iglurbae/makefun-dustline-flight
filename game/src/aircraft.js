// aircraft.js — the Dustline mail plane and the things it flies through:
// a big teal-and-cream high-wing bush plane with a spinning prop, golden
// checkpoint rings, ground target discs, the mail sack / water load, and
// fire smoke columns for the River Run drops. Model space: nose is -Z.

import { MeshBuilder } from './engine.js';

export const TEAL = [0.05, 0.52, 0.56];
export const CREAM = [0.97, 0.92, 0.8];
export const GOLD = [1, 0.78, 0.12];
export const MAIL_RED = [0.85, 0.22, 0.16];

/** The mail plane, ~15 m wingspan so it reads large in the chase view. */
export function buildAircraftMesh(propAngle, carryingLoad) {
  const b = new MeshBuilder();
  // Fuselage: cream belly, teal spine, tapered tail cone.
  b.box(0, 0, 0.6, 2.3, 2.5, 8.6, CREAM);
  b.box(0, 0.95, 0.4, 2.34, 0.9, 7.4, TEAL);
  b.box(0, 0.35, 5.6, 1.5, 1.7, 3.4, CREAM);
  b.box(0, 0.7, 8.2, 0.8, 1.1, 2.2, TEAL);
  // Engine cowling + spinner.
  b.box(0, 0.15, -3.9, 2.5, 2.6, 1.8, TEAL);
  b.box(0, 0.15, -5.05, 0.9, 0.9, 0.7, GOLD);
  // Cockpit glasshouse.
  b.box(0, 1.55, -1.3, 2.0, 1.5, 3.0, [0.35, 0.75, 0.9], [0.6, 0.9, 1]);
  b.box(0, 1.5, 0.6, 1.9, 1.3, 1.2, [0.3, 0.68, 0.85]);
  // High wing with cream tips and red mail stripes; struts to the fuselage.
  b.box(0, 2.15, -0.7, 15.2, 0.42, 2.7, TEAL, [0.1, 0.62, 0.66]);
  b.box(-6.9, 2.16, -0.7, 1.6, 0.46, 2.72, CREAM);
  b.box(6.9, 2.16, -0.7, 1.6, 0.46, 2.72, CREAM);
  b.box(-3.4, 2.17, -0.7, 0.9, 0.46, 2.72, MAIL_RED);
  b.box(3.4, 2.17, -0.7, 0.9, 0.46, 2.72, MAIL_RED);
  for (const side of [-1, 1]) {
    b.box(side * 2.6, 1.1, -0.7, 3.4, 0.28, 0.28, [0.75, 0.78, 0.8]);
    // Fixed gear legs + big tundra wheels.
    b.box(side * 1.5, -1.7, -1.6, 0.4, 2.2, 0.4, [0.4, 0.42, 0.45]);
    b.box(side * 1.9, -2.75, -1.6, 0.95, 1.9, 1.9, [0.16, 0.16, 0.18]);
    b.box(side * 1.9, -2.75, -1.6, 1.0, 0.8, 0.8, CREAM);
  }
  b.box(0, -1.15, 7.6, 0.5, 1.4, 0.5, [0.4, 0.42, 0.45]);
  b.box(0, -1.95, 7.6, 0.6, 0.9, 0.9, [0.16, 0.16, 0.18]);
  // Tail: cream stabiliser, teal fin with a gold sun disc stripe.
  b.box(0, 0.95, 8.6, 6.2, 0.34, 1.9, CREAM);
  b.box(-2.9, 0.96, 8.6, 0.8, 0.38, 1.92, MAIL_RED);
  b.box(2.9, 0.96, 8.6, 0.8, 0.38, 1.92, MAIL_RED);
  b.box(0, 2.3, 8.5, 0.36, 3.1, 2.1, TEAL);
  b.box(0, 3.15, 8.5, 0.4, 0.9, 2.12, GOLD);
  // Belly mail sack / water tank slung under the fuselage.
  if (carryingLoad) {
    b.box(0, -1.75, 0.9, 1.9, 1.5, 3.6, [0.72, 0.55, 0.34]);
    b.box(0, -1.75, 0.9, 1.94, 0.5, 3.64, MAIL_RED);
  }
  // Propeller: two blades at propAngle plus a faint blur disc rim.
  const c = Math.cos(propAngle), s = Math.sin(propAngle);
  for (const sign of [1, -1]) {
    const bx = sign * c * 2.5, by = 0.15 + sign * s * 2.5;
    b.box(bx, by, -5.45, Math.abs(c) * 4.4 + 0.5, Math.abs(s) * 4.4 + 0.5, 0.16, [0.25, 0.18, 0.12]);
    b.box(sign * c * 4.35, 0.15 + sign * s * 4.35, -5.45, 0.85, 0.85, 0.18, GOLD);
  }
  return b;
}

/** Golden checkpoint ring, gently pulsing via the caller's scale. */
export function buildRingMesh(objective, yawToFace) {
  const b = new MeshBuilder();
  b.ring(objective.x, objective.y, objective.z, objective.radius, 1.15, GOLD, yawToFace);
  // Four white marker blocks so the hoop reads at distance.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(objective.x + Math.cos(a) * objective.radius * Math.cos(yawToFace),
      objective.y + Math.sin(a) * objective.radius,
      objective.z - Math.cos(a) * objective.radius * Math.sin(yawToFace),
      2.2, 2.2, 2.2, CREAM);
  }
  return b;
}

/** Ground target: concentric red/white disc + tall beacon pillar of light. */
export function buildTargetMesh(x, groundY, z, radius) {
  const b = new MeshBuilder();
  b.disc(x, groundY + 0.5, z, radius, MAIL_RED);
  b.disc(x, groundY + 0.62, z, radius * 0.68, CREAM);
  b.disc(x, groundY + 0.74, z, radius * 0.38, MAIL_RED);
  b.disc(x, groundY + 0.86, z, radius * 0.16, GOLD);
  for (let i = 0; i < 6; i++) {
    b.box(x, groundY + 12 + i * 17, z, 2.6 - i * 0.3, 13, 2.6 - i * 0.3,
      i % 2 ? GOLD : [1, 0.92, 0.55]);
  }
  return b;
}

/** Photo-survey frame: four corner posts + a translucent-feel pale sheet. */
export function buildSurveyMesh(x, groundY, z, radius) {
  const b = new MeshBuilder();
  b.disc(x, groundY + 0.5, z, radius * 0.55, [0.55, 0.85, 0.95]);
  b.disc(x, groundY + 0.65, z, radius * 0.4, [0.8, 0.95, 1]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(x + Math.cos(a) * radius * 0.55, groundY + 16, z + Math.sin(a) * radius * 0.55,
      1.6, 32, 1.6, [0.2, 0.65, 0.85]);
  }
  return b;
}

/** Fire + smoke column for River Run douse targets. */
export function buildFireMesh(x, groundY, z, timeSeconds) {
  const b = new MeshBuilder();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + timeSeconds * 2.2;
    const rr = 5 + (i % 3) * 4;
    b.box(x + Math.cos(a) * rr, groundY + 3 + (i % 3) * 2.4, z + Math.sin(a) * rr,
      5.5, 7, 5.5, i % 2 ? [0.98, 0.45, 0.08] : [1, 0.72, 0.12]);
  }
  for (let i = 0; i < 10; i++) {
    const drift = i * 3.2;
    b.box(x + drift * 0.7, groundY + 14 + i * 9, z + Math.sin(i * 1.7 + timeSeconds) * 3,
      8 + i * 1.6, 7, 8 + i * 1.6, [0.42, 0.4, 0.42]);
  }
  return b;
}

/** A falling mail parcel with a red streamer. */
export function buildParcelMesh(x, y, z, spin) {
  const b = new MeshBuilder();
  b.box(x, y, z, 1.7, 1.3, 2.4, [0.72, 0.55, 0.34]);
  b.box(x, y, z, 1.74, 0.45, 2.44, MAIL_RED);
  b.box(x + Math.sin(spin) * 1.4, y + 2.2, z, 0.5, 3.4, 0.5, MAIL_RED);
  return b;
}
