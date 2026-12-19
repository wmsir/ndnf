import type { AudioManifest, AudioMode, BgmTrackId } from '../types.ts';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private manifest: AudioManifest | null = null;
  private mode: AudioMode = 'flow';
  private bgmVolume = 0.55;
  private sfxVolume = 0.7;
  private muted = false;

  private activeTrack: BgmTrackId | null = null;
  private layers: Partial<Record<BgmTrackId, HTMLAudioElement>> = {};
  private layerGains: Record<BgmTrackId, number> = {
    title: 0,
    dungeon: 0,
    boss: 0,
  };
  private duckTimer = 0;
  private duckFactor = 1;
  private unlocked = false;
  private synthBgmTimer = 0;
  private synthStep = 0;
  private manifestLoaded = false;
  /** Web Audio gain nodes for BGM. iOS Safari ignores HTMLAudioElement.volume, so once an
   *  AudioContext exists the music is routed through these nodes for fades and the slider. */
  private layerNodes: Partial<Record<BgmTrackId, GainNode>> = {};
  private suspendedByVisibility = false;

  async init(manifestUrl = './assets/audio/manifest.json'): Promise<void> {
    if (typeof window === 'undefined') return;
    if (!this.manifestLoaded) {
      this.manifestLoaded = true;
      try {
        const res = await fetch(manifestUrl);
        if (res.ok) {
          this.manifest = (await res.json()) as AudioManifest;
          this.preloadTracks();
        }
      } catch {
        // Offline / test fallback: Web Audio synth remains available
      }
    }
  }

  private preloadTracks(): void {
    if (!this.manifest || typeof Audio === 'undefined') return;
    const keys: BgmTrackId[] = ['title', 'dungeon', 'boss'];
    for (const key of keys) {
      const entry = this.manifest.tracks[key];
      if (!entry?.path || this.layers[key]) continue;
      const el = new Audio(`./${entry.path.replace(/^\.\//, '')}`);
      el.loop = true;
      // Only the title track downloads up front; dungeon/boss tracks stream in when first
      // played so slow mobile networks reach the title screen faster.
      el.preload = key === 'title' ? 'auto' : 'none';
      el.volume = 0;
      this.layers[key] = el;
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    this.unlocked = true;
    this.routeLayersThroughWebAudio();
    if (this.mode === 'flow' && this.activeTrack) {
      const el = this.layers[this.activeTrack];
      if (el && el.paused) {
        void el.play().catch(() => undefined);
      }
    }
  }

  private routeLayersThroughWebAudio(): void {
    const ctx = this.ctx;
    if (!ctx || typeof ctx.createMediaElementSource !== 'function') return;
    for (const key of Object.keys(this.layers) as BgmTrackId[]) {
      const el = this.layers[key];
      if (!el || this.layerNodes[key]) continue;
      try {
        const src = ctx.createMediaElementSource(el);
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(gain);
        gain.connect(ctx.destination);
        el.volume = 1;
        this.layerNodes[key] = gain;
      } catch {
        // Already routed or unsupported: keep HTMLAudioElement.volume control
      }
    }
  }

  /** Called when the tab/app goes to background: silence everything and save battery. */
  suspendForBackground(): void {
    if (typeof window === 'undefined') return;
    this.suspendedByVisibility = true;
    for (const el of Object.values(this.layers)) {
      if (el && !el.paused) el.pause();
    }
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => undefined);
    }
  }

  resumeFromBackground(): void {
    if (!this.suspendedByVisibility) return;
    this.suspendedByVisibility = false;
    if (this.ctx && this.ctx.state === 'suspended' && this.unlocked) {
      void this.ctx.resume().catch(() => undefined);
    }
    if (this.mode === 'flow' && this.activeTrack && this.unlocked && !this.muted) {
      const el = this.layers[this.activeTrack];
      if (el && el.paused) void el.play().catch(() => undefined);
    }
  }

  getVolumes(): { bgm: number; sfx: number } {
    return { bgm: this.bgmVolume, sfx: this.sfxVolume };
  }

  setMode(mode: AudioMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'synth') {
      for (const el of Object.values(this.layers)) {
        if (el && !el.paused) el.pause();
      }
    } else if (this.activeTrack && this.unlocked) {
      const el = this.layers[this.activeTrack];
      if (el) void el.play().catch(() => undefined);
    }
  }

  getMode(): AudioMode {
    return this.mode;
  }

  hasFlowManifest(): boolean {
    return this.manifest !== null;
  }

  setVolumes(bgmVolume: number, sfxVolume: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, bgmVolume));
    this.sfxVolume = Math.max(0, Math.min(1, sfxVolume));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      for (const key of Object.keys(this.layers) as BgmTrackId[]) {
        const el = this.layers[key];
        if (el && !this.layerNodes[key]) el.volume = 0;
      }
      for (const node of Object.values(this.layerNodes)) {
        if (node) node.gain.value = 0;
      }
    }
  }

  playBgm(track: BgmTrackId): void {
    this.activeTrack = track;
    const pending = this.layers[track];
    if (pending && pending.preload === 'none' && this.mode === 'flow') {
      pending.preload = 'auto';
    }
    if (this.mode === 'flow' && this.unlocked) {
      const el = this.layers[track];
      if (el && el.paused) {
        void el.play().catch(() => undefined);
      }
    }
  }

  duck(durationSec = 0.65, factor = 0.35): void {
    this.duckTimer = Math.max(this.duckTimer, durationSec);
    this.duckFactor = Math.min(this.duckFactor, factor);
  }

  update(dt: number): void {
    if (typeof window === 'undefined') return;

    if (this.duckTimer > 0) {
      this.duckTimer = Math.max(0, this.duckTimer - dt);
      if (this.duckTimer === 0) this.duckFactor = 1;
    }

    const keys: BgmTrackId[] = ['title', 'dungeon', 'boss'];
    const crossfadeSpeed = dt * 1.4;

    if (this.mode === 'flow') {
      for (const key of keys) {
        const target = !this.muted && this.activeTrack === key ? 1 : 0;
        const curr = this.layerGains[key];
        const next =
          curr < target
            ? Math.min(target, curr + crossfadeSpeed)
            : Math.max(target, curr - crossfadeSpeed);
        this.layerGains[key] = next;

        const el = this.layers[key];
        if (el) {
          const vol = Math.max(0, Math.min(1, next * this.bgmVolume * this.duckFactor));
          const node = this.layerNodes[key];
          if (node) node.gain.value = vol;
          else el.volume = vol;
          if (this.suspendedByVisibility) continue;
          if (vol > 0.01 && el.paused && this.unlocked) {
            void el.play().catch(() => undefined);
          } else if (vol <= 0.005 && !el.paused && target === 0) {
            el.pause();
          }
        }
      }
    } else if (this.unlocked && !this.muted && this.activeTrack && this.bgmVolume > 0.02) {
      this.synthBgmTimer -= dt;
      if (this.synthBgmTimer <= 0) {
        this.synthBgmTimer = this.activeTrack === 'boss' ? 0.36 : 0.62;
        this.playSynthBgmPulse(this.activeTrack);
      }
    }
  }

  private playSynthBgmPulse(track: BgmTrackId): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const scale =
      track === 'boss'
        ? [110, 130.81, 146.83, 155.56, 174.61, 196]
        : track === 'dungeon'
          ? [130.81, 155.56, 174.61, 196, 233.08]
          : [164.81, 196, 220, 246.94, 293.66];
    const freq = scale[this.synthStep % scale.length] ?? 146.83;
    this.synthStep++;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = track === 'boss' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    const vol = this.bgmVolume * this.duckFactor * 0.07;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, vol), now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  playSfx(name: string): void {
    if (this.muted || this.sfxVolume <= 0.01) return;
    if (typeof window === 'undefined') return;
    if (!this.ctx) this.unlock();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const v = this.sfxVolume;

    switch (name) {
      case 'footstep': {
        this.noiseBurst(now, 0.045, 220, 0.08 * v);
        break;
      }
      case 'jump': {
        this.sweepTone(now, 'sine', 220, 520, 0.11, 0.12 * v);
        this.noiseBurst(now, 0.07, 1100, 0.06 * v);
        break;
      }
      case 'land': {
        this.sweepTone(now, 'triangle', 125, 52, 0.09, 0.14 * v);
        this.noiseBurst(now, 0.08, 320, 0.1 * v);
        break;
      }
      case 'dash': {
        this.sweepTone(now, 'sine', 420, 140, 0.14, 0.14 * v);
        this.noiseBurst(now, 0.1, 900, 0.09 * v);
        break;
      }
      case 'slash_light': {
        this.sweepTone(now, 'triangle', 760, 220, 0.11, 0.15 * v);
        this.noiseBurst(now, 0.08, 1800, 0.1 * v);
        break;
      }
      case 'slash_heavy': {
        this.sweepTone(now, 'sawtooth', 420, 95, 0.18, 0.2 * v);
        this.noiseBurst(now, 0.14, 1100, 0.14 * v);
        break;
      }
      case 'hit_light': {
        this.sweepTone(now, 'sine', 160, 62, 0.06, 0.14 * v);
        this.sweepTone(now, 'triangle', 520, 150, 0.065, 0.14 * v);
        this.noiseBurst(now, 0.048, 2200, 0.13 * v);
        break;
      }
      case 'hit_heavy': {
        this.sweepTone(now, 'sine', 135, 44, 0.11, 0.24 * v);
        this.sweepTone(now, 'square', 225, 60, 0.11, 0.18 * v);
        this.sweepTone(now + 0.012, 'triangle', 680, 210, 0.08, 0.11 * v);
        this.noiseBurst(now, 0.09, 1050, 0.17 * v);
        break;
      }
      case 'hit_crit': {
        this.sweepTone(now, 'sine', 128, 38, 0.15, 0.28 * v);
        this.sweepTone(now, 'sawtooth', 1020, 280, 0.12, 0.16 * v);
        this.sweepTone(now + 0.015, 'triangle', 1560, 620, 0.11, 0.13 * v);
        this.sweepTone(now, 'square', 250, 62, 0.14, 0.2 * v);
        this.noiseBurst(now, 0.11, 3100, 0.19 * v);
        break;
      }
      case 'combo_finisher': {
        this.sweepTone(now, 'sine', 115, 34, 0.18, 0.3 * v);
        this.sweepTone(now, 'sawtooth', 780, 145, 0.16, 0.22 * v);
        this.sweepTone(now + 0.028, 'triangle', 1320, 440, 0.15, 0.17 * v);
        this.noiseBurst(now, 0.15, 2600, 0.22 * v);
        break;
      }
      case 'shield_block': {
        this.sweepTone(now, 'triangle', 1680, 880, 0.13, 0.22 * v);
        this.sweepTone(now + 0.01, 'sine', 2460, 1780, 0.16, 0.16 * v);
        this.sweepTone(now, 'square', 420, 165, 0.09, 0.15 * v);
        this.noiseBurst(now, 0.07, 4200, 0.16 * v);
        break;
      }
      case 'skill_charge': {
        this.sweepTone(now, 'sine', 320, 740, 0.14, 0.1 * v);
        break;
      }
      case 'impact_heavy': {
        this.sweepTone(now, 'square', 170, 48, 0.22, 0.24 * v);
        this.noiseBurst(now, 0.16, 480, 0.18 * v);
        break;
      }
      case 'lightning': {
        this.sweepTone(now, 'sawtooth', 1480, 260, 0.19, 0.16 * v);
        this.noiseBurst(now, 0.16, 3200, 0.18 * v);
        break;
      }
      case 'frost_shatter': {
        this.sweepTone(now, 'sine', 1650, 720, 0.18, 0.16 * v);
        this.sweepTone(now + 0.04, 'triangle', 1200, 2100, 0.14, 0.12 * v);
        this.noiseBurst(now, 0.14, 4200, 0.15 * v);
        break;
      }
      case 'void_pull':
      case 'magic_cast': {
        this.sweepTone(now, 'sine', 240, 520, 0.24, 0.16 * v);
        this.sweepTone(now + 0.03, 'triangle', 160, 88, 0.26, 0.13 * v);
        break;
      }
      case 'blood_burst': {
        this.sweepTone(now, 'sawtooth', 260, 62, 0.24, 0.22 * v);
        this.noiseBurst(now, 0.18, 650, 0.16 * v);
        break;
      }
      case 'forge_hammer': {
        this.sweepTone(now, 'triangle', 980, 320, 0.25, 0.22 * v);
        this.sweepTone(now, 'square', 1480, 960, 0.14, 0.12 * v);
        break;
      }
      case 'epic_fanfare':
      case 'awakening': {
        this.duck(0.95, 0.3);
        const notes = name === 'epic_fanfare' ? [440, 554.37, 659.25, 880] : [220, 329.63, 440, 659.25];
        notes.forEach((freq, idx) => {
          this.sweepTone(now + idx * 0.075, 'triangle', freq, freq * 1.01, 0.28, 0.16 * v);
        });
        break;
      }
      case 'boon_pick': {
        const chord = [523.25, 659.25, 783.99, 1046.5];
        chord.forEach((freq, idx) => {
          this.sweepTone(now + idx * 0.045, 'triangle', freq, freq * 1.015, 0.24, 0.15 * v);
          this.sweepTone(now + idx * 0.045, 'sine', freq * 2, freq * 2.01, 0.18, 0.06 * v);
        });
        break;
      }
      case 'perfect_dodge': {
        this.duck(0.28, 0.5);
        this.sweepTone(now, 'sine', 1320, 2640, 0.16, 0.2 * v);
        this.sweepTone(now + 0.025, 'triangle', 1975.5, 1318.5, 0.22, 0.18 * v);
        this.sweepTone(now, 'sine', 190, 75, 0.14, 0.16 * v);
        this.noiseBurst(now, 0.09, 3400, 0.12 * v);
        break;
      }
      case 'stagger_break': {
        this.duck(0.4, 0.45);
        this.sweepTone(now, 'sine', 115, 34, 0.28, 0.3 * v);
        this.sweepTone(now, 'sawtooth', 1520, 380, 0.22, 0.2 * v);
        this.sweepTone(now + 0.04, 'triangle', 587.33, 880, 0.28, 0.18 * v);
        this.noiseBurst(now, 0.18, 3200, 0.24 * v);
        break;
      }
      case 'barrel_explode': {
        this.sweepTone(now, 'sine', 135, 30, 0.3, 0.32 * v);
        this.sweepTone(now, 'square', 220, 44, 0.24, 0.22 * v);
        this.noiseBurst(now, 0.28, 680, 0.28 * v);
        this.noiseBurst(now + 0.02, 0.14, 2400, 0.16 * v);
        break;
      }
      case 'execute_finish': {
        this.duck(0.45, 0.38);
        this.sweepTone(now, 'sine', 150, 32, 0.32, 0.34 * v);
        this.sweepTone(now, 'sawtooth', 1680, 260, 0.22, 0.22 * v);
        this.sweepTone(now + 0.04, 'triangle', 587.33, 1174.66, 0.24, 0.22 * v);
        this.sweepTone(now + 0.09, 'sine', 880, 1760, 0.26, 0.18 * v);
        this.noiseBurst(now, 0.16, 4200, 0.22 * v);
        break;
      }
      case 'combo_fever': {
        this.sweepTone(now, 'triangle', 523.25, 783.99, 0.16, 0.16 * v);
        this.sweepTone(now + 0.07, 'sine', 783.99, 1046.5, 0.22, 0.18 * v);
        break;
      }
      case 'multikill_3': {
        this.sweepTone(now, 'triangle', 587.33, 880, 0.14, 0.18 * v);
        this.sweepTone(now + 0.06, 'sine', 880, 1174.66, 0.18, 0.16 * v);
        break;
      }
      case 'multikill_5': {
        this.duck(0.32, 0.55);
        this.sweepTone(now, 'triangle', 523.25, 659.25, 0.12, 0.18 * v);
        this.sweepTone(now + 0.06, 'triangle', 659.25, 783.99, 0.14, 0.18 * v);
        this.sweepTone(now + 0.12, 'sine', 1046.5, 1567.98, 0.26, 0.22 * v);
        break;
      }
      case 'chest_open':
      case 'bounty_claim': {
        this.sweepTone(now, 'triangle', 523.25, 587.33, 0.1, 0.16 * v);
        this.sweepTone(now + 0.06, 'triangle', 659.25, 783.99, 0.12, 0.17 * v);
        this.sweepTone(now + 0.13, 'sine', 1046.5, 1318.51, 0.24, 0.2 * v);
        break;
      }
      case 'coin_pickup':
      case 'potion': {
        this.sweepTone(now, 'sine', 960, 1440, 0.11, 0.12 * v);
        break;
      }
      default: {
        this.sweepTone(now, 'triangle', 380, 180, 0.1, 0.12 * v);
      }
    }
  }

  /** Ascending pentatonic coin/currency chime for satisfying rapid loot pickup chains. */
  playCoinPickup(chainIndex = 0): void {
    if (this.muted || this.sfxVolume <= 0.01) return;
    if (typeof window === 'undefined') return;
    if (!this.ctx) this.unlock();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const v = this.sfxVolume;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const base = pentatonic[Math.max(0, Math.min(pentatonic.length - 1, chainIndex))];
    this.sweepTone(now, 'sine', base, base * 1.5, 0.11, 0.13 * v);
    this.sweepTone(now + 0.025, 'triangle', base * 2, base * 2.02, 0.09, 0.06 * v);
  }

  private sweepTone(
    startTime: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    peakGain: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), startTime + dur);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peakGain), startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private noiseBurst(
    startTime: number,
    dur: number,
    cutoffHz: number,
    peakGain: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const len = Math.max(256, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.002, peakGain), startTime);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + dur + 0.01);
  }
}
