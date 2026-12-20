// audio.js — procedural WebAudio for Lagoon Bomber: a puttering radial engine
// (two detuned saws through a lowpass), slipstream wind (filtered noise),
// and bright chimes for rings, drops and medals. Everything is synthesised;
// the context only starts after the player's first interaction.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  /** Create/resume the context. Call from a key or pointer handler. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: saw + sub-sine through a throttle-tracking lowpass.
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 28;
    this.subOsc = sub;
    this.engineFilter = engineFilter;
    this.engineOsc.connect(engineFilter);
    sub.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();

    // Wind: looping white-noise buffer through a bandpass.
    const noiseLength = ctx.sampleRate * 2;
    const noise = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    source.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();
  }

  /** Per-frame: engine pitch/gain from throttle, wind from airspeed. */
  update(throttle, speed, airborne) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 52 + throttle * 118;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.subOsc.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 950, t, 0.1);
    this.engineGain.gain.setTargetAtTime(airborne || throttle > 0.02 ? 0.05 + throttle * 0.075 : 0.012, t, 0.12);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 16, t, 0.15);
    this.windGain.gain.setTargetAtTime(airborne ? Math.min(0.16, speed * 0.0026) : 0, t, 0.2);
  }

  tone(freq, startOffset, duration, gain = 0.16, type = 'sine') {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const start = ctx.currentTime + startOffset;
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  ringChime(combo) { // brighter as the chain grows
    const base = 880 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0, 0.34, 0.15, 'triangle');
    this.tone(base * 1.5, 0.07, 0.4, 0.12, 'triangle');
  }
  dropThump() { this.tone(96, 0, 0.3, 0.22, 'sine'); this.tone(587, 0.05, 0.3, 0.1, 'triangle'); }
  photoClick() { this.tone(1560, 0, 0.07, 0.1, 'square'); this.tone(1040, 0.09, 0.12, 0.08, 'square'); }
  stallWarning() { this.tone(392, 0, 0.16, 0.09, 'square'); }
  hardLanding() { this.tone(64, 0, 0.45, 0.3, 'sine'); }
  medalFanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.13, 0.55, 0.14, 'triangle'));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
