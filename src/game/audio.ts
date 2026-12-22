import { WeaponId } from './types';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export type FootstepSurface = 'metal' | 'concrete' | 'wood' | 'grass' | 'water';
export type FootstepGait = 'stand' | 'crouch' | 'prone';

// Per-surface footstep voicing: band-pass centre / Q, decay length and loudness.
const FOOTSTEP_PROFILES: Record<FootstepSurface, { freq: number; q: number; len: number; gain: number; thump: number }> = {
  metal: { freq: 620, q: 3.2, len: 0.075, gain: 1.0, thump: 0.0 },
  concrete: { freq: 950, q: 1.4, len: 0.05, gain: 0.85, thump: 0.35 },
  wood: { freq: 420, q: 2.2, len: 0.07, gain: 1.0, thump: 0.6 },
  grass: { freq: 1800, q: 0.6, len: 0.09, gain: 0.7, thump: 0.15 },
  water: { freq: 1250, q: 0.5, len: 0.17, gain: 1.05, thump: 0.25 },
};

export class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.65;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate white noise buffer for gunshots, footsteps, impacts
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.5;
    this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }


  /**
   * Keep the Web Audio listener on the camera so positioned sounds pan correctly.
   * forward / up are unit vectors in world space.
   */
  public setListener(pos: Vec3Like, forward: Vec3Like, up: Vec3Like): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(pos.x, t);
      l.positionY.setValueAtTime(pos.y, t);
      l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(forward.x, t);
      l.forwardY.setValueAtTime(forward.y, t);
      l.forwardZ.setValueAtTime(forward.z, t);
      l.upX.setValueAtTime(up.x, t);
      l.upY.setValueAtTime(up.y, t);
      l.upZ.setValueAtTime(up.z, t);
    } else {
      // Older Safari / WebKit
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  /**
   * Output node for a one-shot sound. With a world position the sound goes through an HRTF panner
   * that supplies direction only (left/right, front/back, above/below); loudness over distance keeps
   * each sound's own hand-tuned falloff, so the panner applies no distance attenuation.
   * Without a position (the player's own gun, UI cues) it goes straight to the master bus.
   */
  private spatialOut(pos?: Vec3Like): AudioNode {
    if (!pos || !this.ctx) return this.masterGain!;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'linear';
    panner.rolloffFactor = 0;
    if (panner.positionX) {
      panner.positionX.value = pos.x;
      panner.positionY.value = pos.y;
      panner.positionZ.value = pos.z;
    } else {
      panner.setPosition(pos.x, pos.y, pos.z);
    }
    panner.connect(this.masterGain!);
    return panner;
  }

  public playGunshot(weapon: WeaponId, distance = 0, pos?: Vec3Like): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const atten = distance <= 1 ? 1 : Math.max(0.04, 1 / (1 + distance * 0.09));
    if (atten < 0.045) return;
    const out = this.spatialOut(pos);

    const profiles: Record<
      WeaponId,
      { baseFreq: number; q: number; peak: number; tail: number; oscFreq: number; oscPeak: number; oscEnd: number }
    > = {
      carbine: { baseFreq: 1450, q: 0.7, peak: 0.52, tail: 0.14, oscFreq: 165, oscPeak: 0.45, oscEnd: 0.08 },
      smg: { baseFreq: 2150, q: 0.9, peak: 0.40, tail: 0.09, oscFreq: 240, oscPeak: 0.34, oscEnd: 0.055 },
      dmr: { baseFreq: 1180, q: 0.55, peak: 0.68, tail: 0.23, oscFreq: 118, oscPeak: 0.60, oscEnd: 0.12 },
      shotgun: { baseFreq: 760, q: 0.45, peak: 0.74, tail: 0.25, oscFreq: 88, oscPeak: 0.68, oscEnd: 0.14 },
      lmg: { baseFreq: 1250, q: 0.6, peak: 0.6, tail: 0.18, oscFreq: 132, oscPeak: 0.55, oscEnd: 0.1 },
      pistol: { baseFreq: 1850, q: 0.75, peak: 0.40, tail: 0.10, oscFreq: 210, oscPeak: 0.30, oscEnd: 0.07 },
    };
    const p = profiles[weapon];

    // 1. High-energy ballistic crack (filtered noise burst)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.max(320, p.baseFreq - distance * 18), now);
    filter.Q.value = p.q;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(p.peak * atten, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + p.tail);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(out);
    noise.start(now);
    noise.stop(now + p.tail + 0.02);

    // 2. Chamber punch (low-end transient)
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(p.oscFreq, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + p.oscEnd);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(p.oscPeak * atten, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + p.oscEnd + 0.01);

    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(now);
    osc.stop(now + p.oscEnd + 0.02);
  }

  public playDryFire(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Sharp metallic striker snap
    const snap = this.ctx.createOscillator();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(2400, now);
    snap.frequency.exponentialRampToValueAtTime(520, now + 0.018);

    const snapGain = this.ctx.createGain();
    snapGain.gain.setValueAtTime(0.32, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

    snap.connect(snapGain);
    snapGain.connect(this.masterGain);
    snap.start(now);
    snap.stop(now + 0.025);

    // Secondary mechanical hammer/latch click ("カチッ")
    const latch = this.ctx.createOscillator();
    latch.type = 'square';
    latch.frequency.setValueAtTime(1450, now + 0.014);
    latch.frequency.exponentialRampToValueAtTime(340, now + 0.036);

    const latchGain = this.ctx.createGain();
    latchGain.gain.setValueAtTime(0.001, now);
    latchGain.gain.setValueAtTime(0.22, now + 0.014);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    latch.connect(latchGain);
    latchGain.connect(this.masterGain);
    latch.start(now + 0.014);
    latch.stop(now + 0.044);
  }

  private scheduleMetallicTick(
    offsetSec: number,
    startFreq: number,
    endFreq: number,
    durSec: number,
    gainPeak: number,
    type: OscillatorType = 'triangle'
  ,
    dest?: AudioNode
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime + offsetSec;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + durSec);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0008, t + durSec);

    osc.connect(g);
    g.connect(dest ?? this.masterGain);
    osc.start(t);
    osc.stop(t + durSec + 0.008);
  }

  private scheduleNoiseRasp(
    offsetSec: number,
    freqStart: number,
    freqEnd: number,
    q: number,
    durSec: number,
    gainPeak: number,
    filterType: BiquadFilterType = 'bandpass'
  ,
    dest?: AudioNode
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + offsetSec;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, t);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), t + durSec);
    }
    filter.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + Math.min(0.008, durSec * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + durSec);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest ?? this.masterGain);
    src.start(t, Math.random() * 0.4);
    src.stop(t + durSec + 0.015);
  }

  /** Reload sounds. With a position (another soldier), they come from there and fade with distance. */
  public playReloadStep(step: 'out' | 'in' | 'rack' | 'shell', distance = 0, pos?: Vec3Like): void {
    if (!this.ctx || !this.masterGain) return;
    const a = pos ? Math.max(0, 1 / (1 + distance * 0.22)) : 1;
    const out = pos ? this.spatialOut(pos) : undefined;

    if (step === 'out') {
      // Crisp magazine release latch click ("カチャ")
      this.scheduleMetallicTick(0.0, 2750, 820, 0.017, 0.25 * a, 'triangle', out);
      this.scheduleMetallicTick(0.022, 1650, 520, 0.016, 0.16 * a, 'square', out);
      this.scheduleNoiseRasp(0.004, 2400, 1400, 2.0, 0.028, 0.13 * a, 'bandpass', out);
    } else if (step === 'in') {
      // Firm magazine insertion & lock click ("カチャ")
      this.scheduleMetallicTick(0.0, 2200, 680, 0.018, 0.26 * a, 'triangle', out);
      this.scheduleMetallicTick(0.028, 1380, 410, 0.020, 0.22 * a, 'square', out);
      this.scheduleMetallicTick(0.030, 190, 64, 0.036, 0.20 * a, 'triangle', out);
      this.scheduleNoiseRasp(0.002, 3100, 1900, 2.2, 0.024, 0.16 * a, 'bandpass', out);
    } else if (step === 'shell') {
      // Shotgun shell push + follower/carrier latch snap ("カチャカチャ")
      this.scheduleMetallicTick(0.0, 2550, 920, 0.015, 0.24 * a, 'triangle', out);
      this.scheduleNoiseRasp(0.004, 2600, 1600, 2.1, 0.022, 0.14 * a, 'bandpass', out);
      this.scheduleMetallicTick(0.068, 1950, 620, 0.017, 0.24 * a, 'square', out);
      this.scheduleMetallicTick(0.070, 240, 82, 0.028, 0.16 * a, 'triangle', out);
    } else {
      // Bolt/charging handle snap
      this.scheduleNoiseRasp(0.0, 2800, 1400, 2.4, 0.036, 0.22 * a, 'bandpass', out);
      this.scheduleMetallicTick(0.014, 2650, 640, 0.020, 0.24 * a, 'triangle', out);
      this.scheduleMetallicTick(0.020, 240, 68, 0.040, 0.20 * a, 'triangle', out);
    }
  }

  public playGrenadePinAndThrow(distance = 0, pos?: Vec3Like): void {
    if (!this.ctx || !this.masterGain) return;
    if (distance > 28) return;
    const atten = distance <= 1 ? 1 : Math.max(0.06, 1 / (1 + distance * 0.14));
    const out = this.spatialOut(pos);
    // Metallic safety pin ring pull ("チリン・カチッ") + throwing arm whoosh
    this.scheduleMetallicTick(0.0, 3400, 1650, 0.026, 0.22 * atten, 'triangle', out);
    this.scheduleMetallicTick(0.035, 2250, 920, 0.018, 0.16 * atten, 'square', out);
    this.scheduleNoiseRasp(0.06, 950, 420, 0.85, 0.14, 0.18 * atten, 'bandpass', out);
  }

  public playGrenadeBounce(distance = 0, pos?: Vec3Like): void {
    if (!this.ctx || !this.masterGain) return;
    if (distance > 34) return;
    const atten = distance <= 1 ? 1 : Math.max(0.08, 1 / (1 + distance * 0.14));
    const out = this.spatialOut(pos);
    this.scheduleMetallicTick(0.0, 2100, 880, 0.022, 0.20 * atten, 'triangle', out);
    this.scheduleNoiseRasp(0.003, 1800, 900, 2.0, 0.026, 0.14 * atten, 'bandpass', out);
  }

  public playExplosion(distance = 0, pos?: Vec3Like): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const atten = distance <= 2 ? 1 : Math.max(0.08, 1 / (1 + distance * 0.045));
    if (atten < 0.085) return;
    const out = this.spatialOut(pos);

    // 1. Sub-bass concussion shockwave
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.42);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.82 * atten, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.5);

    // 2. Blast crack & rolling debris roar
    const blast = this.ctx.createBufferSource();
    blast.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.max(480, 2400 - distance * 22), now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.85);

    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.75 * atten, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);

    blast.connect(lp);
    lp.connect(bGain);
    bGain.connect(out);
    blast.start(now);
    blast.stop(now + 0.96);
  }

  public playSmokeHiss(distance = 0, pos?: Vec3Like): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 42) return;
    const atten = distance <= 2 ? 1 : Math.max(0.08, 1 / (1 + distance * 0.08));
    const out = this.spatialOut(pos);
    // Initial fuse pop + sustained pressurized smoke canister hiss
    this.scheduleMetallicTick(0.0, 1650, 420, 0.025, 0.18 * atten, 'triangle', out);
    this.scheduleNoiseRasp(0.02, 3600, 2200, 1.3, 1.15, 0.24 * atten, 'bandpass', out);
  }

  public playBodyImpact(distance = 0, isKill = false, pos?: Vec3Like): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (distance > 28) return;
    const now = this.ctx.currentTime;
    const atten = distance <= 1 ? 1 : Math.max(0.05, 1 / (1 + distance * 0.15));
    const out = this.spatialOut(pos);

    // Subtle dull flesh/gear impact thump (no electronic beep)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime((isKill ? 0.22 : 0.14) * atten, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.075);

    // Delayed body-collapse thud onto ground when soldier goes down
    if (isKill && distance < 22) {
      const thudTime = now + 0.38;
      const thud = this.ctx.createOscillator();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(92, thudTime);
      thud.frequency.exponentialRampToValueAtTime(34, thudTime + 0.11);
      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(0.001, now);
      tGain.gain.setValueAtTime(0.24 * atten, thudTime);
      tGain.gain.exponentialRampToValueAtTime(0.001, thudTime + 0.12);
      thud.connect(tGain);
      tGain.connect(out);
      thud.start(thudTime);
      thud.stop(thudTime + 0.13);
    }
  }

  public playPlayerDowned(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.24);

    const oscGain = this.ctx.createGain();
    osc.connect(oscGain);
    oscGain.gain.setValueAtTime(0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);

    // Secondary ground impact as player hits the floor (~0.52s)
    const impactTime = now + 0.52;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.setValueAtTime(0.32, impactTime);
    nGain.gain.exponentialRampToValueAtTime(0.001, impactTime + 0.18);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(impactTime);
    noise.stop(impactTime + 0.2);
  }

  public playFootstep(
    surface: FootstepSurface,
    gait: FootstepGait,
    pos?: Vec3Like,
    volumeScale = 1,
    distance = 0,
    falloff = 0.12
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const prof = FOOTSTEP_PROFILES[surface];
    const atten = distance <= 1 ? 1 : 1 / (1 + distance * falloff);
    const vol = (gait === 'prone' ? 0.05 : gait === 'crouch' ? 0.09 : 0.15) * prof.gain * volumeScale * atten;
    if (vol < 0.004) return;
    const out = this.spatialOut(pos);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    // distant steps lose their high end
    filter.frequency.value = Math.max(180, prof.freq - distance * 12);
    filter.Q.value = prof.q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + prof.len);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now, Math.random() * 1.2);
    noise.stop(now + prof.len + 0.01);

    if (prof.thump > 0) {
      // heel strike body: short low triangle drop
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.05);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(vol * prof.thump, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(og);
      og.connect(out);
      osc.start(now);
      osc.stop(now + 0.07);
    }
  }

  public playVault(kind: 'vault' | 'mantle'): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. Hand grab / brace thump
    const palm = this.ctx.createOscillator();
    palm.type = 'triangle';
    palm.frequency.setValueAtTime(kind === 'mantle' ? 145 : 175, now);
    palm.frequency.exponentialRampToValueAtTime(52, now + 0.075);

    const palmGain = this.ctx.createGain();
    palmGain.gain.setValueAtTime(0.24, now);
    palmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    palm.connect(palmGain);
    palmGain.connect(this.masterGain);
    palm.start(now);
    palm.stop(now + 0.09);

    // 2. Tactical gear / BDU cloth brush
    const brush = this.ctx.createBufferSource();
    brush.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(820, now + 0.02);
    filter.Q.value = 0.85;

    const brushGain = this.ctx.createGain();
    brushGain.gain.setValueAtTime(0.001, now);
    brushGain.gain.linearRampToValueAtTime(0.16, now + 0.05);
    brushGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    brush.connect(filter);
    filter.connect(brushGain);
    brushGain.connect(this.masterGain);
    brush.start(now);
    brush.stop(now + 0.25);
  }

  public playPlayerHurt(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playObjectiveCue(kind: 'capture' | 'pickup' | 'alert'): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const gain = this.ctx.createGain();

    if (kind === 'capture') {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.09);
      osc.frequency.setValueAtTime(783.99, now + 0.18);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (kind === 'pickup') {
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.setValueAtTime(880, now + 0.07);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      osc.frequency.setValueAtTime(410, now);
      osc.frequency.setValueAtTime(320, now + 0.1);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  public playCountdownBeep(isGo: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';

    if (isGo) {
      osc.frequency.setValueAtTime(987.77, now);
      osc.frequency.setValueAtTime(1318.51, now + 0.08);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.30);
    } else {
      osc.frequency.setValueAtTime(740, now);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  }
}
