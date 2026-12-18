import type { DrumPiece } from '@kodo/shared';

/**
 * Zero-dependency Web Audio API Drum Synthesizer.
 * Produces crisp, punchy electronic/acoustic hybrid percussion for instant
 * score editing feedback & synchronized playback in KODO Studio.
 */
class DrumSynthesizer {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;

      // Subtle soft compressor for punchy mix
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;

      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMasterGain(gain: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, gain)), ctx.currentTime, 0.015);
  }

  public playClick(accent = false, gain = 0.5, when?: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || gain <= 0.001) return;
    const t = when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1560 : 1040, t);
    osc.frequency.exponentialRampToValueAtTime(accent ? 980 : 620, t + 0.032);
    env.gain.setValueAtTime(gain * (accent ? 0.55 : 0.35), t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  public trigger(piece: DrumPiece, velocity = 0.85, mixGain = 1.0, when?: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || mixGain <= 0.001) return;
    const t = when ?? ctx.currentTime;
    const v = Math.max(0.08, Math.min(1.0, velocity)) * Math.max(0, Math.min(1.5, mixGain));

    switch (piece) {
      case 'kick':
        this.synthKick(ctx, t, v);
        break;
      case 'snare':
        this.synthSnare(ctx, t, v);
        break;
      case 'hihat_closed':
        this.synthHiHat(ctx, t, v, 0.055, 8200);
        break;
      case 'hihat_pedal':
        this.synthHiHat(ctx, t, v * 0.8, 0.07, 6800);
        break;
      case 'hihat_open':
        this.synthHiHat(ctx, t, v, 0.32, 7400);
        break;
      case 'crash_1':
        this.synthCrash(ctx, t, v, 1.15, 4200);
        break;
      case 'crash_2':
        this.synthCrash(ctx, t, v, 1.35, 3600);
        break;
      case 'ride':
        this.synthRide(ctx, t, v, false);
        break;
      case 'ride_bell':
        this.synthRide(ctx, t, v, true);
        break;
      case 'tom_high':
        this.synthTom(ctx, t, v, 215, 118, 0.24);
        break;
      case 'tom_mid':
        this.synthTom(ctx, t, v, 158, 86, 0.29);
        break;
      case 'tom_floor':
        this.synthTom(ctx, t, v, 112, 54, 0.38);
        break;
    }
  }

  private synthKick(ctx: AudioContext, t: number, v: number): void {
    const dest = this.masterGain!;
    // Sub punch body
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.075);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.28);

    env.gain.setValueAtTime(v * 1.15, t);
    env.gain.exponentialRampToValueAtTime(v * 0.55, t + 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);

    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + 0.34);

    // Beater click transient
    const click = ctx.createOscillator();
    const clickEnv = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(2400, t);
    click.frequency.exponentialRampToValueAtTime(180, t + 0.014);
    clickEnv.gain.setValueAtTime(v * 0.36, t);
    clickEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
    click.connect(clickEnv);
    clickEnv.connect(dest);
    click.start(t);
    click.stop(t + 0.02);
  }

  private synthSnare(ctx: AudioContext, t: number, v: number): void {
    const dest = this.masterGain!;
    // Drum shell body
    const osc = ctx.createOscillator();
    const bodyEnv = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(250, t);
    osc.frequency.exponentialRampToValueAtTime(142, t + 0.085);
    bodyEnv.gain.setValueAtTime(v * 0.65, t);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(bodyEnv);
    bodyEnv.connect(dest);
    osc.start(t);
    osc.stop(t + 0.15);

    // Snare wire noise crack
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1350, t);
      const bp = ctx.createBiquadFilter();
      bp.type = 'peaking';
      bp.frequency.setValueAtTime(3200, t);
      bp.gain.setValueAtTime(5, t);
      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(v * 0.82, t);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);

      noise.connect(hp);
      hp.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(dest);
      noise.start(t);
      noise.stop(t + 0.23);
    }
  }

  private synthHiHat(ctx: AudioContext, t: number, v: number, decay: number, cutoff: number): void {
    const dest = this.masterGain!;
    if (!this.noiseBuffer) return;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(cutoff, t);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(10200, t);
    bp.Q.setValueAtTime(1.1, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(v * 0.48, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);

    noise.connect(hp);
    hp.connect(bp);
    bp.connect(env);
    env.connect(dest);
    noise.start(t);
    noise.stop(t + decay + 0.02);
  }

  private synthCrash(ctx: AudioContext, t: number, v: number, decay: number, hpFreq: number): void {
    const dest = this.masterGain!;
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(hpFreq, t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(v * 0.62, t);
      env.gain.exponentialRampToValueAtTime(v * 0.22, t + 0.18);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay);

      noise.connect(hp);
      hp.connect(env);
      env.connect(dest);
      noise.start(t);
      noise.stop(t + decay + 0.05);
    }

    // Metallic overtone shimmer
    const ratios = [312, 467, 681];
    for (const freq of ratios) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq * 4, t);
      env.gain.setValueAtTime(v * 0.045, t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay * 0.6);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(5000, t);
      osc.connect(hp);
      hp.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + decay * 0.65);
    }
  }

  private synthRide(ctx: AudioContext, t: number, v: number, isBell: boolean): void {
    const dest = this.masterGain!;
    const freqs = isBell ? [2860, 4240, 5690] : [2140, 3420, 6120];
    const decay = isBell ? 0.55 : 0.65;

    for (const freq of freqs) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = isBell ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(v * (isBell ? 0.15 : 0.08), t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      osc.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + decay + 0.02);
    }

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isBell ? 7800 : 8800, t);
      bp.Q.setValueAtTime(2.4, t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(v * (isBell ? 0.22 : 0.3), t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + (isBell ? 0.22 : 0.42));
      noise.connect(bp);
      bp.connect(env);
      env.connect(dest);
      noise.start(t);
      noise.stop(t + 0.45);
    }
  }

  private synthTom(
    ctx: AudioContext,
    t: number,
    v: number,
    startFreq: number,
    endFreq: number,
    decay: number
  ): void {
    const dest = this.masterGain!;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + decay * 0.75);
    env.gain.setValueAtTime(v * 0.9, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);

    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + decay + 0.02);
  }
}

export const drumSynth = new DrumSynthesizer();
