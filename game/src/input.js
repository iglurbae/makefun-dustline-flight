// input.js — keyboard + mouse controls for Lagoon Bomber. Held keys steer,
// one-frame key presses queue as actions for main.js (camera, drop, pause…),
// mouse drag steers like a stick, and the wheel works the throttle.

export class Input {
  constructor(canvas, onFirstInteraction) {
    this.keys = new Set();
    this.actions = [];
    this.dragPitch = 0;
    this.dragBank = 0;
    this.wheelThrottle = 0;
    this.onFirstInteraction = onFirstInteraction;
    this.interacted = false;

    const interact = () => {
      if (!this.interacted) { this.interacted = true; this.onFirstInteraction?.(); }
    };
    window.addEventListener('keydown', (e) => {
      interact();
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      if (!e.repeat) this.actions.push(key);
      this.keys.add(key);
      if (e.key === 'Shift') this.keys.add('shift');
      if (e.key === 'Control') this.keys.add('control');
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
      if (e.key === 'Shift') this.keys.delete('shift');
      if (e.key === 'Control') this.keys.delete('control');
    });
    window.addEventListener('blur', () => this.keys.clear());

    let dragging = false, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', (e) => {
      interact();
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      this.actions.push('pointer');
      this.pointerX = e.clientX; this.pointerY = e.clientY;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this.dragBank = clampDrag((e.clientX - lastX) / 90);
      this.dragPitch = clampDrag((lastY - e.clientY) / 90); // drag up = climb
    });
    const endDrag = () => { dragging = false; this.dragPitch = 0; this.dragBank = 0; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', (e) => {
      interact();
      e.preventDefault();
      this.wheelThrottle += e.deltaY < 0 ? 0.09 : -0.09;
    }, { passive: false });
  }

  /** Stick + throttle snapshot for one physics step. */
  readControls(dt) {
    const k = this.keys;
    let pitchInput = 0, bankInput = 0;
    if (k.has('arrowdown') || k.has('s')) pitchInput += 1; // pull back: climb
    if (k.has('arrowup') || k.has('w')) pitchInput -= 1; // push: descend
    if (k.has('arrowleft') || k.has('a')) bankInput -= 1;
    if (k.has('arrowright') || k.has('d')) bankInput += 1;
    pitchInput = clampDrag(pitchInput + this.dragPitch);
    bankInput = clampDrag(bankInput + this.dragBank);
    let throttleDelta = this.wheelThrottle;
    this.wheelThrottle = 0;
    if (k.has('shift')) throttleDelta += dt * 0.55;
    if (k.has('control')) throttleDelta -= dt * 0.55;
    return { pitchInput, bankInput, throttleDelta, brake: k.has('x') };
  }

  /** Drain queued one-frame actions (key names, lower-cased). */
  drainActions() {
    const out = this.actions;
    this.actions = [];
    return out;
  }
}

function clampDrag(v) { return Math.max(-1, Math.min(1, v)); }

export const CONTROL_HELP = [
  ['Shift / Ctrl · wheel', 'Throttle up / down'],
  ['↓ S · ↑ W', 'Pull back to climb · push to descend'],
  ['← → · A D · mouse drag', 'Bank and turn'],
  ['B', 'Drop the water / supply load'],
  ['R', 'Repair worst system on the strip (1 spare, −150 pts)'],
  ['F', 'Cycle loadout in the menu (scoop / tanks / survey)'],
  ['C', 'Camera: chase → cockpit → orbit'],
  ['X', 'Wheel brakes'],
  ['P / Esc', 'Pause'],
  ['M', 'Mute'],
  ['H', 'How to fly'],
  ['1 – 5', 'Pick a sortie in the menu'],
];
