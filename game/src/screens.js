// screens.js — menu, help, pause and debrief overlays for Lagoon Bomber,
// drawn on the HUD canvas over the live archipelago. The menu is the harbour
// notice board: big title, the feature line, a three-step tutorial strip,
// and the three sortie cards.

import { panel, text } from './hud.js';
import { SORTIES } from './missions.js';
import { CONTROL_HELP } from './input.js';

const GOLD = '#ffd66e';
const AQUA = '#5fe8e0';

/** Sortie card hit-boxes, shared by drawing and pointer picking. */
export function sortieCardRects(w, h) {
  const cardW = Math.min(232, (w - 110) / SORTIES.length), cardH = 168;
  const totalW = cardW * SORTIES.length + 14 * (SORTIES.length - 1);
  const x0 = (w - totalW) / 2, y = h * 0.56;
  return SORTIES.map((_, i) => ({ x: x0 + i * (cardW + 14), y, w: cardW, h: cardH }));
}

export function drawMenu(ctx, w, h, view) {
  // Title block.
  panel(ctx, w / 2 - 460, 30, 920, 166, 18);
  text(ctx, 'LAGOON BOMBER', w / 2, 86, 72, GOLD, 'center', 900);
  text(ctx, '— REEF FIRELINE —', w / 2, 134, 26, AQUA, 'center', 800);
  text(ctx, '7 islands · 5 sorties · 5 damageable systems · storm front · 4 loadouts · combo medals',
    w / 2, 168, 19, '#ffffff', 'center', 700);

  // Tutorial strip: three steps, readable at a glance.
  const steps = [
    ['1 · TAKE OFF', 'Shift for throttle,\n↓ to climb off the strip'],
    ['2 · FLY THE JOBS', 'Gold rings, B to drop,\nskim the sea to scoop'],
    ['3 · COME HOME', 'Land on the strip,\nroll to a stop, medal!'],
  ];
  const stripW = Math.min(1020, w - 60), stripX = (w - stripW) / 2;
  panel(ctx, stripX, h * 0.335, stripW, 104, 14);
  steps.forEach(([title, body], i) => {
    const cx = stripX + stripW * (i + 0.5) / 3;
    text(ctx, title, cx, h * 0.335 + 26, 19, GOLD, 'center', 800);
    body.split('\n').forEach((line, j) =>
      text(ctx, line, cx, h * 0.335 + 56 + j * 24, 16, '#ffffff', 'center', 600));
    if (i < 2) text(ctx, '›', stripX + stripW * (i + 1) / 3, h * 0.335 + 52, 34, AQUA, 'center', 800);
  });

  // Sortie cards.
  const rects = sortieCardRects(w, h);
  const cardColors = ['#c22a1c', '#0e7c9c', '#1d8a4c', '#3d4a7a', '#8a5a1e'];
  SORTIES.forEach((sortie, i) => {
    const r = rects[i];
    panel(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = cardColors[i % cardColors.length];
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, 46, 14); ctx.fill();
    ctx.fillRect(r.x, r.y + 32, r.w, 14);
    text(ctx, `${i + 1}`, r.x + 22, r.y + 24, 24, GOLD, 'center', 900);
    // Two-line titles fit the narrower five-card row.
    const words = sortie.title.toUpperCase().split(' ');
    const mid = Math.ceil(words.length / 2);
    text(ctx, words.slice(0, mid).join(' '), r.x + r.w / 2 + 10, r.y + 16, 16, '#ffffff', 'center', 800);
    text(ctx, words.slice(mid).join(' '), r.x + r.w / 2 + 10, r.y + 34, 16, '#ffffff', 'center', 800);
    wrapText(ctx, sortie.blurb, r.x + r.w / 2, r.y + 72, r.w - 28, 22, 15);
    const best = view.bestScores?.[sortie.id];
    text(ctx, best ? `best ${best.score} · medal ${best.medal}` : `par ${sortie.parScore} pts`,
      r.x + r.w / 2, r.y + r.h - 24, 15, GOLD, 'center', 700);
  });

  panel(ctx, w / 2 - 530, h - 64, 1060, 46, 12);
  text(ctx, 'Press 1–5 or click a card · F loadout · Shift throttle · ↓ climb · ← → bank · B drop · R repair · C camera · H help',
    w / 2, h - 41, 15, '#ffffff', 'center', 700);
  if (view.weatherLine) {
    text(ctx, view.weatherLine, w / 2, h * 0.56 - 26, 15, '#ffffff', 'center', 700);
  }
  if (view.loadoutLine) {
    text(ctx, view.loadoutLine, w / 2, h * 0.56 + 186, 16, GOLD, 'center', 800);
  }
}

function wrapText(ctx, str, cx, y, maxWidth, lineHeight, size) {
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, cx, yy, size, '#ffffff', 'center', 600);
      yy += lineHeight; line = word;
    } else line = trial;
  }
  if (line) text(ctx, line, cx, yy, size, '#ffffff', 'center', 600);
}

export function drawHelp(ctx, w, h) {
  panel(ctx, w / 2 - 340, h / 2 - 270, 680, 540, 16);
  text(ctx, 'HOW TO FLY THE LAGOON BOMBER', w / 2, h / 2 - 228, 28, GOLD, 'center', 900);
  CONTROL_HELP.forEach(([key, action], i) => {
    const y = h / 2 - 192 + i * 31;
    text(ctx, key, w / 2 - 300, y, 16, AQUA, 'left', 800);
    text(ctx, action, w / 2 + 300, y, 16, '#ffffff', 'right', 600);
  });
  text(ctx, 'Hurt systems fly hurt: a bent wing pulls and stalls early, a holed',
    w / 2, h / 2 + 196, 16, '#ffffff', 'center', 600);
  text(ctx, 'tank leaks. The storm cell kills thermals — watch the chart, mind the breeze.',
    w / 2, h / 2 + 222, 16, '#ffffff', 'center', 600);
  text(ctx, 'H or Esc to close', w / 2, h / 2 + 252, 15, GOLD, 'center', 700);
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(8, 40, 55, 0.45)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 220, h / 2 - 90, 440, 180, 16);
  text(ctx, 'PAUSED', w / 2, h / 2 - 40, 40, GOLD, 'center', 900);
  text(ctx, 'P / Esc to keep flying · Q back to the notice board',
    w / 2, h / 2 + 22, 16, '#ffffff', 'center', 600);
}

export function drawDebrief(ctx, w, h, view) {
  panel(ctx, w / 2 - 360, h / 2 - 262, 720, 524, 18);
  text(ctx, view.crashed ? 'THE REEF KEPT THE PLANE. CREW SWAM HOME.' : 'FIRELINE HELD!',
    w / 2, h / 2 - 216, 30, GOLD, 'center', 900);
  // Medal disc.
  ctx.beginPath(); ctx.arc(w / 2, h / 2 - 118, 58, 0, Math.PI * 2);
  ctx.fillStyle = view.medal === 'S' ? '#ffd66e' : view.medal === 'A' ? '#e8eef2' : '#e0a266';
  ctx.fill();
  ctx.strokeStyle = '#8a5a1e'; ctx.lineWidth = 4; ctx.stroke();
  text(ctx, view.medal, w / 2, h / 2 - 116, 64, '#5a3a10', 'center', 900);
  text(ctx, `${view.score} points · best combo chain ${view.bestCombo}`,
    w / 2, h / 2 - 34, 21, '#ffffff', 'center', 800);
  view.hits.slice(0, 7).forEach((hit, i) => {
    const y = h / 2 + 8 + i * 30;
    const label = hit.label.length > 52 ? `${hit.label.slice(0, 51)}…` : hit.label;
    text(ctx, label, w / 2 - 320, y, 15, '#dff5f2', 'left', 600);
    text(ctx, `+${hit.points}`, w / 2 + 320, y, 15, GOLD, 'right', 800);
  });
  const sys = view.components
    ? ` · L wing ${Math.round(view.components.leftWing)} R wing ${Math.round(view.components.rightWing)}`
      + ` engine ${Math.round(view.components.engine)} tank ${Math.round(view.components.tank)}`
      + ` radio ${Math.round(view.components.radio)}`
    : '';
  text(ctx, `fuel left ${Math.round(view.fuel)}% · airframe ${Math.round(100 - view.damage)}%${sys}`,
    w / 2, h / 2 + 228, 14, AQUA, 'center', 700);
  text(ctx, 'Enter / click — back to the notice board', w / 2, h / 2 + 254, 15, GOLD, 'center', 700);
}
