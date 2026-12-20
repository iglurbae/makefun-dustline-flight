// screens.js — menu, help, pause and debrief overlays for DUSTLINE, drawn on
// the HUD canvas over the live canyon. The menu is the post office notice
// board: big title, a three-step tutorial strip, and the three sortie cards.

import { panel, text } from './hud.js';
import { SORTIES } from './missions.js';
import { CONTROL_HELP } from './input.js';

const GOLD = '#ffd66e';
const TEAL_LIGHT = '#5fe3e0';

/** Sortie card hit-boxes, shared by drawing and pointer picking. */
export function sortieCardRects(w, h) {
  const cardW = Math.min(330, w * 0.29), cardH = 168;
  const totalW = cardW * 3 + 36;
  const x0 = (w - totalW) / 2, y = h * 0.56;
  return SORTIES.map((_, i) => ({ x: x0 + i * (cardW + 18), y, w: cardW, h: cardH }));
}

export function drawMenu(ctx, w, h, view) {
  // Title block.
  panel(ctx, w / 2 - 430, 34, 860, 158, 18);
  text(ctx, 'DUSTLINE', w / 2, 92, 76, GOLD, 'center', 900);
  text(ctx, '— CANYON POST PILOT —', w / 2, 142, 25, TEAL_LIGHT, 'center', 800);
  text(ctx, 'Fly the mail over the turquoise river. Rings, drops, surveys — home by supper.',
    w / 2, 172, 17, '#ffffff', 'center', 600);

  // Tutorial strip: three steps, readable at a glance.
  const steps = [
    ['1 · TAKE OFF', 'Shift for throttle,\n↓ to climb off the strip'],
    ['2 · FLY THE JOBS', 'Gold rings, B to drop,\nhold steady for photos'],
    ['3 · COME HOME', 'Land on the strip,\nroll to a stop, medal!'],
  ];
  const stripW = Math.min(1020, w - 60), stripX = (w - stripW) / 2;
  panel(ctx, stripX, h * 0.335, stripW, 104, 14);
  steps.forEach(([title, body], i) => {
    const cx = stripX + stripW * (i + 0.5) / 3;
    text(ctx, title, cx, h * 0.335 + 26, 19, GOLD, 'center', 800);
    body.split('\n').forEach((line, j) =>
      text(ctx, line, cx, h * 0.335 + 56 + j * 24, 16, '#ffffff', 'center', 600));
    if (i < 2) text(ctx, '›', stripX + stripW * (i + 1) / 3, h * 0.335 + 52, 34, TEAL_LIGHT, 'center', 800);
  });

  // Sortie cards.
  const rects = sortieCardRects(w, h);
  SORTIES.forEach((sortie, i) => {
    const r = rects[i];
    panel(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = i === 0 ? '#0e7c86' : i === 1 ? '#1273a8' : '#b45a1e';
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, 46, 14); ctx.fill();
    ctx.fillRect(r.x, r.y + 32, r.w, 14);
    text(ctx, `${i + 1}`, r.x + 30, r.y + 24, 26, GOLD, 'center', 900);
    text(ctx, sortie.title.toUpperCase(), r.x + r.w / 2 + 12, r.y + 24, 22, '#ffffff', 'center', 800);
    wrapText(ctx, sortie.blurb, r.x + r.w / 2, r.y + 78, r.w - 36, 24, 16);
    const best = view.bestScores?.[sortie.id];
    text(ctx, best ? `best ${best.score} · medal ${best.medal}` : `par ${sortie.parScore} pts`,
      r.x + r.w / 2, r.y + r.h - 24, 15, GOLD, 'center', 700);
  });

  panel(ctx, w / 2 - 470, h - 64, 940, 46, 12);
  text(ctx, 'Press 1 / 2 / 3 or click a card · Shift throttle · ↓ climb · ← → bank · B drop · C camera · H help',
    w / 2, h - 41, 16, '#ffffff', 'center', 700);
  if (view.weatherLine) {
    text(ctx, view.weatherLine, w / 2, h * 0.56 - 26, 15, '#ffffff', 'center', 700);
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
  text(ctx, 'HOW TO FLY THE DUSTLINE', w / 2, h / 2 - 228, 28, GOLD, 'center', 900);
  CONTROL_HELP.forEach(([key, action], i) => {
    const y = h / 2 - 178 + i * 37;
    text(ctx, key, w / 2 - 300, y, 17, TEAL_LIGHT, 'left', 800);
    text(ctx, action, w / 2 + 300, y, 17, '#ffffff', 'right', 600);
  });
  text(ctx, 'Clean hits chain a combo up to ×2.0. Thermals over the mesas lift',
    w / 2, h / 2 + 196, 16, '#ffffff', 'center', 600);
  text(ctx, 'for free; slow flight stalls; crosswind pushes you off the strip.',
    w / 2, h / 2 + 222, 16, '#ffffff', 'center', 600);
  text(ctx, 'H or Esc to close', w / 2, h / 2 + 252, 15, GOLD, 'center', 700);
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(10, 30, 40, 0.45)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 220, h / 2 - 90, 440, 180, 16);
  text(ctx, 'PAUSED', w / 2, h / 2 - 40, 40, GOLD, 'center', 900);
  text(ctx, 'P / Esc to keep flying · Q back to the notice board',
    w / 2, h / 2 + 22, 16, '#ffffff', 'center', 600);
}

export function drawDebrief(ctx, w, h, view) {
  panel(ctx, w / 2 - 360, h / 2 - 262, 720, 524, 18);
  text(ctx, view.crashed ? 'THE SACK SURVIVED. THE PLANE, LESS SO.' : 'MAIL DELIVERED!',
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
    text(ctx, label, w / 2 - 320, y, 15, '#dff2f5', 'left', 600);
    text(ctx, `+${hit.points}`, w / 2 + 320, y, 15, GOLD, 'right', 800);
  });
  text(ctx, `fuel left ${Math.round(view.fuel)}% · airframe ${Math.round(100 - view.damage)}%`,
    w / 2, h / 2 + 228, 15, TEAL_LIGHT, 'center', 700);
  text(ctx, 'Enter / click — back to the notice board', w / 2, h / 2 + 254, 15, GOLD, 'center', 700);
}
