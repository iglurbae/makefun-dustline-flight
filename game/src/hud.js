// hud.js — the instrument panel and flight overlay, drawn on a 2D canvas
// above the WebGL lagoon: compass tape with numeric heading, speed and
// altitude tapes, artificial horizon, airspeed/altimeter readouts, fuel and
// throttle bars, a route minimap with the target marker, the objective
// banner with distance, combo/score, and stall/thermal warnings. Everything
// is big, high-contrast and readable in a small screenshot.

import { clamp, headingDegrees, compassPoint } from './rng.js';
import { terrainHeight, PLACES, ISLANDS } from './world.js';
import { COMPONENTS, COMPONENT_LABELS, componentEffects } from './physics.js';

const PANEL = 'rgba(12, 34, 44, 0.78)';
const PANEL_EDGE = 'rgba(255, 214, 110, 0.9)';
const INK = '#ffffff';
const GOLD = '#ffd66e';
const TEAL_LIGHT = '#5fe3e0';

export function panel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
}
export function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, 'Segoe UI', sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(str, x + 1.5, y + 1.5);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function compassTape(ctx, cx, y, heading) {
  const w = 430, h = 46;
  panel(ctx, cx - w / 2, y, w, h);
  const pxPerDeg = 3.4;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2 + 6, y + 3, w - 12, h - 6);
  ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(heading / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (deg - heading + (Math.abs(deg - heading) > 180 ? (deg > heading ? -360 : 360) : 0)) * pxPerDeg;
    if (deg % 45 === 0) {
      text(ctx, compassPoint(deg), x, y + 17, 19, deg === 0 ? GOLD : INK, 'center', 800);
      ctx.fillStyle = GOLD;
      ctx.fillRect(x - 1, y + 29, 2, 10);
    } else if (deg % 30 === 0) {
      text(ctx, String(deg / 10), x, y + 17, 14, '#cfe8ef', 'center');
      ctx.fillStyle = '#cfe8ef';
      ctx.fillRect(x - 1, y + 30, 2, 8);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(x - 1, y + 33, 2, 6);
    }
  }
  ctx.restore();
  // Centre caret + numeric heading readout.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(cx - 9, y + h - 2); ctx.lineTo(cx + 9, y + h - 2); ctx.lineTo(cx, y + h - 13);
  ctx.closePath(); ctx.fill();
  panel(ctx, cx - 52, y + h + 4, 104, 34, 9);
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}° ${compassPoint(heading)}`,
    cx, y + h + 22, 20, GOLD, 'center', 800);
}

function verticalTape(ctx, x, y, w, h, value, step, label, unit, dangerBelow = null) {
  panel(ctx, x, y, w, h);
  text(ctx, label, x + w / 2, y + 16, 13, TEAL_LIGHT, 'center', 800);
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y + 26, w - 8, h - 58);
  ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 - (v - value) * pxPerUnit;
    ctx.fillStyle = dangerBelow !== null && v < dangerBelow ? '#ff7a5c' : 'rgba(255,255,255,0.75)';
    ctx.fillRect(x + w - 18, ty - 1, 12, 2);
    text(ctx, String(v), x + w - 24, ty, 14, dangerBelow !== null && v < dangerBelow ? '#ff9a7a' : INK, 'right');
  }
  ctx.restore();
  // Current value box.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.roundRect(x + 5, y + h - 30, w - 10, 25, 6);
  ctx.fill();
  text(ctx, `${Math.round(value)} ${unit}`, x + w / 2, y + h - 17, 16, '#17323c', 'center', 800);
}

function artificialHorizon(ctx, cx, cy, r, pitch, bank) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(bank);
  const pitchPx = pitch * r * 1.5;
  ctx.fillStyle = '#3f9fd8'; // sky half
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#2e9e4f'; // island-green ground half
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.6, pitchPx - 1.5, r * 3.2, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const deg of [-20, -10, 10, 20]) {
    const yy = pitchPx - deg * r * 0.026;
    ctx.fillRect(-r * 0.32, yy - 1, r * 0.64, 2);
  }
  ctx.restore();
  // Fixed aircraft symbol + bezel.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

function bar(ctx, x, y, w, label, frac, color, valueText) {
  text(ctx, label, x, y, 13, TEAL_LIGHT, 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(x, y + 9, w, 13, 6); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y + 9, Math.max(8, w * clamp(frac, 0, 1)), 13, 6); ctx.fill();
  text(ctx, valueText, x + w, y, 13, INK, 'right', 800);
}

function minimap(ctx, x, y, size, state, objective, sortie, stormCentre) {
  panel(ctx, x, y, size, size + 24);
  text(ctx, 'LAGOON CHART', x + size / 2, y + 13, 12, TEAL_LIGHT, 'center', 800);
  const mapY = y + 24, scale = size / 2700;
  const px = (wx) => x + size / 2 + wx * scale;
  const pz = (wz) => mapY + size / 2 + wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 4, mapY + 2, size - 8, size - 6); ctx.clip();
  ctx.fillStyle = '#12a8c4'; // turquoise sea
  ctx.fillRect(x, mapY, size, size);
  // Reef shallows glow around each island, then the green island itself.
  for (const isl of ISLANDS) {
    ctx.fillStyle = 'rgba(120, 235, 220, 0.75)';
    ctx.beginPath(); ctx.arc(px(isl.x), pz(isl.z), isl.r * 0.92 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isl.volcano ? '#7a5a48' : '#2e9e4f';
    ctx.beginPath(); ctx.arc(px(isl.x), pz(isl.z), isl.r * 0.72 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isl.volcano ? '#e05a1e' : '#57c46a';
    ctx.beginPath(); ctx.arc(px(isl.x), pz(isl.z), isl.r * 0.34 * scale, 0, Math.PI * 2); ctx.fill();
  }
  // The storm cell: a bruised disc drifting across the chart.
  if (stormCentre) {
    const sx = px(stormCentre.x), sy = pz(stormCentre.z), sr = stormCentre.radius * scale;
    ctx.fillStyle = 'rgba(52, 64, 92, 0.55)';
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(30, 38, 64, 0.65)';
    ctx.beginPath(); ctx.arc(sx, sy, sr * 0.55, 0, Math.PI * 2); ctx.fill();
    text(ctx, 'STORM', sx, sy, 10, '#cfe0ff', 'center', 800);
  }
  // Route dots for remaining objectives.
  if (sortie) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = sortie.index; i < sortie.objectives.length; i++) {
      const o = sortie.objectives[i];
      if (o.x === undefined) continue;
      ctx.beginPath(); ctx.arc(px(o.x), pz(o.z), 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Home strip.
  ctx.fillStyle = '#26313a';
  ctx.fillRect(px(PLACES.runway.x) - 3, pz(PLACES.runway.z) - 13, 6, 26);
  text(ctx, 'HOME', px(PLACES.runway.x) + 8, pz(PLACES.runway.z), 10, '#ffffff', 'left', 800);
  // Target marker: pulsing gold star.
  if (objective && objective.x !== undefined) {
    const tx = px(objective.x), ty = pz(objective.z);
    ctx.fillStyle = '#e23b2e';
    ctx.beginPath(); ctx.arc(tx, ty, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(tx, ty, 5, 0, Math.PI * 2); ctx.fill();
  }
  // Aircraft arrow.
  ctx.save();
  ctx.translate(px(state.x), pz(state.z));
  ctx.rotate(-state.yaw);
  ctx.fillStyle = '#e02318';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  ctx.restore();
  // North arrow.
  text(ctx, 'N ↑', x + size - 22, y + 13, 12, GOLD, 'center', 800);
}

/** Five component bars: the systems that change how she flies when hurt. */
function componentPanel(ctx, x, y, state) {
  panel(ctx, x, y, 196, 114);
  text(ctx, 'SYSTEMS', x + 12, y + 14, 12, TEAL_LIGHT, 'left', 800);
  text(ctx, `spares ${state.spares ?? 0} · R repair`, x + 184, y + 14, 11, GOLD, 'right', 700);
  COMPONENTS.forEach((name, i) => {
    const health = state.components?.[name] ?? 100;
    const by = y + 33 + i * 16;
    text(ctx, COMPONENT_LABELS[name], x + 12, by, 11, INK, 'left', 700);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.roundRect(x + 72, by - 5, 82, 10, 5); ctx.fill();
    ctx.fillStyle = health > 66 ? '#8fe388' : health > 33 ? '#ffb35c' : '#ff7a5c';
    ctx.beginPath(); ctx.roundRect(x + 72, by - 5, Math.max(5, 82 * health / 100), 10, 5); ctx.fill();
    text(ctx, String(Math.round(health)), x + 184, by, 11, INK, 'right', 800);
  });
}

/** Rain streaks + grey veil scaled by how deep in the cell you are. */
function rainOverlay(ctx, w, h, rain, time) {
  if (rain <= 0.03) return;
  ctx.fillStyle = `rgba(70, 88, 110, ${(rain * 0.34).toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = `rgba(220, 240, 255, ${(0.25 + rain * 0.5).toFixed(3)})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const drops = Math.floor(rain * 130);
  for (let i = 0; i < drops; i++) {
    // Deterministic pseudo-random streaks, scrolling with time.
    const seed = i * 2654435761 % 1000 / 1000;
    const rx = ((seed * w + time * 260) % w);
    const ry = ((seed * 7919 % h) + time * 900) % h;
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 7, ry + 22);
  }
  ctx.stroke();
}

/**
 * Draw the full flight HUD.
 * view: { state, objective, objectiveDist, sortie, score, combo, message,
 *         messageTimer, cameraName, muted, photoProgress }
 */
export function drawFlightHud(ctx, w, h, view) {
  const s = view.state;
  const heading = headingDegrees(s.yaw);
  const altitudeFt = Math.max(0, (s.y - terrainHeight(s.x, s.z))) * 3.281;
  const speedKt = s.speed * 1.944;

  rainOverlay(ctx, w, h, s.rain ?? 0, view.time ?? 0);
  compassTape(ctx, w / 2, 14, heading);
  verticalTape(ctx, 16, h * 0.3, 104, 250, speedKt, 10, 'SPEED', 'kt', 37);
  verticalTape(ctx, w - 120, h * 0.3, 104, 250, altitudeFt, 100, 'ALT AGL', 'ft');

  // Bottom-left instrument cluster: horizon + fuel/throttle/damage.
  // (Cockpit view has its own lit gauge row instead.)
  if (view.cameraName !== 'cockpit') {
  panel(ctx, 16, h - 196, 308, 180);
  artificialHorizon(ctx, 92, h - 106, 62, s.pitch, s.bank);
  text(ctx, 'HORIZON', 92, h - 30, 11, TEAL_LIGHT, 'center', 800);
  bar(ctx, 172, h - 172, 136, 'FUEL', s.fuel / (s.fuelCapacity ?? 100),
    s.fuel < 20 ? '#ff7a5c' : '#ffd66e', `${Math.round(s.fuel)}%`);
  bar(ctx, 172, h - 128, 136, 'THROTTLE', s.throttle, '#5fe3e0', `${Math.round(s.throttle * 100)}%`);
  bar(ctx, 172, h - 84, 136, 'AIRFRAME', 1 - s.damage / 100, s.damage > 40 ? '#ff7a5c' : '#8fe388',
    s.damage === 0 ? 'SOUND' : `${Math.round(100 - s.damage)}%`);
  const vs = Math.round(s.verticalSpeed * 196.85);
  text(ctx, `V/S ${vs >= 0 ? '+' : ''}${vs} fpm`, 240, h - 34, 14, INK, 'center', 800);
  }

  if (view.cameraName !== 'cockpit') {
    minimap(ctx, w - 212, h - 240, 196, s, view.objective, view.sortie, view.stormCentre);
    componentPanel(ctx, 16, 100, s);
  }

  // Objective banner, top-left under the compass.
  if (view.objective) {
    panel(ctx, 16, 14, 392, 76);
    text(ctx, `OBJECTIVE ${view.sortie.index + 1}/${view.sortie.objectives.length}`,
      32, 34, 13, TEAL_LIGHT, 'left', 800);
    const label = view.objective.label;
    text(ctx, label.length > 46 ? `${label.slice(0, 45)}…` : label, 32, 58, 17, INK, 'left', 800);
    // A hurt radio makes the range readout vague: rounded, with a ~.
    const radioError = componentEffects(s).radioErrorM;
    const distText = radioError > 60
      ? `~${Math.round(view.objectiveDist / 100) * 100} m`
      : `${Math.round(view.objectiveDist)} m`;
    text(ctx, distText, 392, 34, 17, radioError > 60 ? '#ffb35c' : GOLD, 'right', 800);
    if (view.objective.kind === 'photo' || view.objective.kind === 'rescue') {
      const progress = view.objective.kind === 'photo' ? view.photoProgress : (view.rescueProgress ?? 0);
      const frac = clamp(progress / view.objective.holdSeconds, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.roundRect(32, 74, 360, 8, 4); ctx.fill();
      ctx.fillStyle = TEAL_LIGHT;
      ctx.beginPath(); ctx.roundRect(32, 74, 360 * frac, 8, 4); ctx.fill();
    }
  }

  // Score + combo, top-right.
  panel(ctx, w - 268, 14, 252, 76);
  text(ctx, 'SCORE', w - 252, 34, 13, TEAL_LIGHT, 'left', 800);
  text(ctx, String(view.score), w - 32, 42, 30, GOLD, 'right', 800);
  text(ctx, view.combo > 0 ? `COMBO ×${(1 + Math.min(view.combo, 5) * 0.2).toFixed(1)}  chain ${view.combo}` : 'combo — fly clean hits',
    w - 252, 70, 14, view.combo > 0 ? '#ffb35c' : '#cfe8ef', 'left', 700);

  // Warnings + transient message, centre.
  if (s.stalled) {
    panel(ctx, w / 2 - 130, h * 0.24, 260, 44);
    text(ctx, '⚠ STALL — nose down, add power', w / 2, h * 0.24 + 22, 17, '#ff9a7a', 'center', 800);
  } else if ((s.storm ?? 0) > 0.35) {
    panel(ctx, w / 2 - 170, h * 0.24, 340, 44);
    text(ctx, `⛈ STORM CELL — turbulence, rain drag, no thermals`, w / 2, h * 0.24 + 22, 16, '#cfe0ff', 'center', 800);
  } else if (s.thermalLift > 1.2) {
    text(ctx, `▲ THERMAL +${s.thermalLift.toFixed(1)} m/s`, w / 2, h * 0.24 + 22, 18, GOLD, 'center', 800);
  }
  if (view.message && view.messageTimer > 0) {
    const my = view.cameraName === 'cockpit' ? h - 238 : h - 108;
    panel(ctx, w / 2 - 300, my, 600, 48);
    text(ctx, view.message, w / 2, my + 24, 19, INK, 'center', 800);
  }
  text(ctx, `${view.cameraName} cam · C camera · H help${view.muted ? ' · MUTED' : ''}`,
    w / 2, h - 18, 13, 'rgba(255,255,255,0.92)', 'center', 700);

  // Cockpit frame: glareshield + pillars, instruments stay lit above it.
  if (view.cameraName === 'cockpit') {
    ctx.fillStyle = 'rgba(16, 42, 50, 0.96)';
    ctx.beginPath();
    ctx.moveTo(0, h); ctx.lineTo(0, h - 128);
    ctx.quadraticCurveTo(w / 2, h - 196, w, h - 128);
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = 'rgba(16, 42, 50, 0.92)';
    ctx.fillRect(0, 0, 34, h);
    ctx.fillRect(w - 34, 0, 34, h);
    // Lit gauge row on the glareshield.
    const gauges = [
      ['KT', String(Math.round(speedKt))],
      ['ALT', String(Math.round(altitudeFt))],
      ['HDG', `${String(Math.round(heading)).padStart(3, '0')}°`],
      ['FUEL', `${Math.round(s.fuel)}%`],
    ];
    gauges.forEach(([label, value], i) => {
      const gx = w / 2 - 270 + i * 180;
      ctx.beginPath(); ctx.arc(gx, h - 74, 52, 0, Math.PI * 2);
      ctx.fillStyle = '#0d2733'; ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
      text(ctx, label, gx, h - 96, 13, TEAL_LIGHT, 'center', 800);
      text(ctx, value, gx, h - 66, 27, INK, 'center', 800);
    });
  }
}
