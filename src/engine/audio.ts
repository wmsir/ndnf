import type { AudioManifest, AudioMode, BgmTrackId } from '../types.ts';

const BGM_TRACK_KEYS: readonly BgmTrackId[] = ['title', 'dungeon', 'boss'];
const SYNTH_SCALE_BOSS = [110, 130.81, 146.83, 155.56, 174.61, 196] as const;
const SYNTH_SCALE_DUNGEON = [130.81, 155.56, 174.61, 196, 233.08] as const;
const SYNTH_SCALE_TITLE = [164.81, 196, 220, 246.94, 293.66] as const;
const PENTATONIC_COIN_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51] as const;

const MAX_ACTIVE_VOICES = 28;
const PRIORITY_VOICE_HEADROOM = 4;

type SfxFamily = 'hit' | 'slash' | 'proc' | 'step' | 'coin' | 'ui' | 'priority';

const SFX_FAMILY_MIN_GAP_SEC: Record<SfxFamily, number> = {
  hit: 0.032,
  slash: 0.04,
  proc: 0.045,
  step: 0.05,
  coin: 0.035,
  ui: 0.025,
  priority: 0.015,
};

function classifySfxFamily(name: string): SfxFamily {
  switch (name) {
    case 'hit_light':
    case 'hit_heavy':
    case 'hit_crit':
    case 'shield_block':
      return 'hit';
    case 'slash_light':
    case 'slash_heavy':
      return 'slash';
    case 'lightning':
    case 'frost_shatter':
    case 'blood_burst':
    case 'void_pull':
    case 'magic_cast':
    case 'impact_heavy':
    case 'barrel_explode':
    case 'chain_cancel':
      return 'proc';
    case 'footstep':
    case 'jump':
    case 'land':
    case 'dash':
      return 'step';
    case 'coin_pickup':
      return 'coin';
    case 'ui_hover':
    case 'ui_click':
    case 'ui_tab':
    case 'ui_equip':
    case 'ui_upgrade_ok':
    case 'ui_upgrade_fail':
    case 'skill_ready':
      return 'ui';
    default:
      return 'priority';
  }
}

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
  /** Reusable 1.0s pre-baked white noise buffer keyed to current AudioContext. */
  private noiseBuffer: AudioBuffer | null = null;
  private noiseBufferCtx: AudioContext | null = null;
  private noiseOffsetCursor = 0;
  /** Shared SFX limiter bus (DynamicsCompressorNode) to prevent clipping during multi-enemy bursts. */
  private sfxOutputNode: AudioNode | null = null;
  private sfxOutputCtx: AudioContext | null = null;
  /** Zero-alloc active voice end-time tracker & per-family throttle timestamps. */
  private readonly voiceEndTimes = new Float64Array(MAX_ACTIVE_VOICES + PRIORITY_VOICE_HEADROOM);
  private readonly lastFamilyPlayTime: Record<SfxFamily, number> = {
    hit: -1,
    slash: -1,
    proc: -1,
    step: -1,
    coin: -1,
    ui: -1,
    priority: -1,
  };
  private lastPriorityName = '';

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
    for (let i = 0; i < BGM_TRACK_KEYS.length; i++) {
      const key = BGM_TRACK_KEYS[i];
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
    } else if (this.duckFactor < 1) {
      this.duckFactor = Math.min(1, this.duckFactor + dt * 3.5);
    }

    const crossfadeSpeed = dt * 1.4;

    if (this.mode === 'flow') {
      for (let i = 0; i < BGM_TRACK_KEYS.length; i++) {
        const key = BGM_TRACK_KEYS[i];
        const target = !this.muted && this.activeTrack === key ? 1 : 0;
        const curr = this.layerGains[key];
        const next =
          curr < target
            ? Math.min(target, curr + crossfadeSpeed)
            : Math.max(target, curr - crossfadeSpeed);
        this.layerGains[key] = next;

        const el = this.layers[key];
        if (el) {
          const shaped = Math.sin(next * Math.PI * 0.5);
          const vol = Math.max(0, Math.min(1, shaped * this.bgmVolume * this.duckFactor));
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
        ? SYNTH_SCALE_BOSS
        : track === 'dungeon'
          ? SYNTH_SCALE_DUNGEON
          : SYNTH_SCALE_TITLE;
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

  private getSfxDestination(ctx: AudioContext): AudioNode {
    if (this.sfxOutputNode && this.sfxOutputCtx === ctx) {
      return this.sfxOutputNode;
    }
    if (typeof ctx.createDynamicsCompressor === 'function') {
      try {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-10, ctx.currentTime);
        comp.knee.setValueAtTime(12, ctx.currentTime);
        comp.ratio.setValueAtTime(6, ctx.currentTime);
        comp.attack.setValueAtTime(0.003, ctx.currentTime);
        comp.release.setValueAtTime(0.12, ctx.currentTime);
        comp.connect(ctx.destination);
        this.sfxOutputNode = comp;
        this.sfxOutputCtx = ctx;
        return comp;
      } catch {
        // Fallback to raw destination
      }
    }
    this.sfxOutputNode = ctx.destination;
    this.sfxOutputCtx = ctx;
    return ctx.destination;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBufferCtx === ctx) {
      return this.noiseBuffer;
    }
    // Pre-bake a single 1.0s reusable white noise buffer per AudioContext (zero per-hit buffer allocs)
    const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
    const buf = ctx.createBuffer(1, sampleRate, sampleRate);
    const data = buf.getChannelData(0);
    // Fast deterministic LCG noise for uniform spectral density without repeated Math.random calls
    let seed = 0x517cc1b7;
    for (let i = 0; i < sampleRate; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648) - 1;
    }
    this.noiseBuffer = buf;
    this.noiseBufferCtx = ctx;
    return buf;
  }

  /** Claims one voice slot in the bounded active-SFX voice pool; returns false when saturated. */
  private claimVoiceSlot(now: number, endTime: number, highPriority: boolean): boolean {
    const limit = highPriority ? this.voiceEndTimes.length : MAX_ACTIVE_VOICES;
    for (let i = 0; i < limit; i++) {
      if (this.voiceEndTimes[i] <= now) {
        this.voiceEndTimes[i] = endTime;
        return true;
      }
    }
    return false;
  }

  /** Per-family micro-throttle so chaotic 10-enemy explosions stay punchy and clip-free. */
  private allowFamilyTrigger(family: SfxFamily, now: number, name: string): boolean {
    const minGap = SFX_FAMILY_MIN_GAP_SEC[family];
    const last = this.lastFamilyPlayTime[family];
    if (family === 'priority') {
      // Only dedupe exact duplicate priority SFX within 15ms; never drop distinct fanfares
      if (this.lastPriorityName === name && last >= 0 && now - last < minGap) {
        return false;
      }
      this.lastPriorityName = name;
      this.lastFamilyPlayTime.priority = now;
      return true;
    }
    if (last >= 0 && now - last < minGap) {
      return false;
    }
    this.lastFamilyPlayTime[family] = now;
    return true;
  }

  playSfx(name: string, opts?: { pitchMult?: number; volume?: number }): void {
    if (this.muted || this.sfxVolume <= 0.01) return;
    if (typeof window === 'undefined') return;
    if (!this.ctx) this.unlock();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const family = classifySfxFamily(name);
    if (!this.allowFamilyTrigger(family, now, name)) return;
    const highPriority = family === 'priority';
    const pm = Math.max(0.75, Math.min(1.5, opts?.pitchMult ?? 1));
    const bassPm = 1 + (pm - 1) * 0.45;
    const volScale = Math.max(0.1, Math.min(1.5, opts?.volume ?? 1));
    const v = this.sfxVolume * volScale;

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
        this.sweepTone(now, 'sine', 160 * bassPm, 62 * bassPm, 0.06, 0.14 * v);
        this.sweepTone(now, 'triangle', 520 * pm, 150 * pm, 0.065, 0.14 * v);
        this.noiseBurst(now, 0.048, 2200 * pm, 0.13 * v);
        break;
      }
      case 'hit_heavy': {
        this.sweepTone(now, 'sine', 135 * bassPm, 44 * bassPm, 0.11, 0.24 * v);
        this.sweepTone(now, 'square', 225 * bassPm, 60 * bassPm, 0.11, 0.18 * v);
        this.sweepTone(now + 0.012, 'triangle', 680 * pm, 210 * pm, 0.08, 0.11 * v);
        this.noiseBurst(now, 0.09, 1050 * pm, 0.17 * v);
        break;
      }
      case 'hit_crit': {
        this.sweepTone(now, 'sine', 128 * bassPm, 38 * bassPm, 0.15, 0.28 * v);
        this.sweepTone(now, 'sawtooth', 1020 * pm, 280 * pm, 0.12, 0.16 * v);
        this.sweepTone(now + 0.015, 'triangle', 1560 * pm, 620 * pm, 0.11, 0.13 * v);
        this.sweepTone(now, 'square', 250 * bassPm, 62 * bassPm, 0.14, 0.2 * v);
        this.noiseBurst(now, 0.11, 3100 * pm, 0.19 * v);
        break;
      }
      case 'combo_finisher': {
        this.sweepTone(now, 'sine', 115 * bassPm, 34 * bassPm, 0.18, 0.3 * v);
        this.sweepTone(now, 'sawtooth', 780 * pm, 145 * pm, 0.16, 0.22 * v);
        this.sweepTone(now + 0.028, 'triangle', 1320 * pm, 440 * pm, 0.15, 0.17 * v);
        this.noiseBurst(now, 0.15, 2600 * pm, 0.22 * v);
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
        for (let idx = 0; idx < notes.length; idx++) {
          const freq = notes[idx];
          this.sweepTone(now + idx * 0.075, 'triangle', freq, freq * 1.01, 0.28, 0.16 * v, highPriority);
        }
        break;
      }
      case 'boon_pick': {
        const chord = [523.25, 659.25, 783.99, 1046.5];
        for (let idx = 0; idx < chord.length; idx++) {
          const freq = chord[idx];
          this.sweepTone(now + idx * 0.045, 'triangle', freq, freq * 1.015, 0.24, 0.15 * v, highPriority);
          this.sweepTone(now + idx * 0.045, 'sine', freq * 2, freq * 2.01, 0.18, 0.06 * v, highPriority);
        }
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
      case 'chain_cancel': {
        this.sweepTone(now, 'triangle', 880 * pm, 1760 * pm, 0.085, 0.15 * v);
        this.sweepTone(now + 0.018, 'sine', 1320 * pm, 2240 * pm, 0.1, 0.12 * v);
        this.noiseBurst(now, 0.038, 3800, 0.07 * v);
        break;
      }
      case 'skill_ready': {
        this.sweepTone(now, 'sine', 784, 1174.66, 0.075, 0.085 * v);
        this.sweepTone(now + 0.045, 'triangle', 1174.66, 1567.98, 0.085, 0.07 * v);
        break;
      }
      case 'awakening_ready': {
        this.sweepTone(now, 'triangle', 440, 659.25, 0.16, 0.14 * v, highPriority);
        this.sweepTone(now + 0.055, 'sine', 659.25, 987.77, 0.19, 0.15 * v, highPriority);
        this.sweepTone(now + 0.11, 'sine', 880, 1318.51, 0.24, 0.16 * v, highPriority);
        break;
      }
      case 'boss_warning': {
        this.duck(0.55, 0.45);
        this.sweepTone(now, 'sawtooth', 116.54, 82.41, 0.26, 0.22 * v, highPriority);
        this.sweepTone(now, 'square', 174.61, 123.47, 0.22, 0.13 * v, highPriority);
        this.sweepTone(now + 0.24, 'sawtooth', 123.47, 73.42, 0.34, 0.24 * v, highPriority);
        this.sweepTone(now + 0.24, 'triangle', 246.94, 146.83, 0.3, 0.14 * v, highPriority);
        break;
      }
      case 'boss_enrage': {
        this.duck(0.62, 0.34);
        this.sweepTone(now, 'sine', 128, 32, 0.36, 0.32 * v, highPriority);
        this.sweepTone(now, 'sawtooth', 240, 64, 0.32, 0.22 * v, highPriority);
        this.sweepTone(now + 0.04, 'sawtooth', 440, 1180, 0.28, 0.16 * v, highPriority);
        this.noiseBurst(now, 0.28, 1200, 0.24 * v, highPriority);
        break;
      }
      case 'ui_hover': {
        this.sweepTone(now, 'sine', 1140, 1460, 0.034, 0.045 * v);
        break;
      }
      case 'ui_click': {
        this.sweepTone(now, 'triangle', 640, 310, 0.045, 0.085 * v);
        this.noiseBurst(now, 0.024, 2800, 0.032 * v);
        break;
      }
      case 'ui_tab': {
        this.sweepTone(now, 'sine', 480, 740, 0.055, 0.075 * v);
        this.sweepTone(now + 0.02, 'triangle', 740, 960, 0.045, 0.045 * v);
        break;
      }
      case 'ui_equip': {
        this.sweepTone(now, 'triangle', 520, 240, 0.075, 0.11 * v);
        this.sweepTone(now + 0.035, 'sine', 1046.5, 1567.98, 0.09, 0.095 * v);
        break;
      }
      case 'ui_upgrade_ok': {
        this.sweepTone(now, 'triangle', 587.33, 880, 0.11, 0.13 * v);
        this.sweepTone(now + 0.055, 'sine', 880, 1174.66, 0.13, 0.14 * v);
        this.sweepTone(now + 0.11, 'sine', 1174.66, 1760, 0.18, 0.15 * v);
        break;
      }
      case 'ui_upgrade_fail': {
        this.sweepTone(now, 'sawtooth', 260, 140, 0.14, 0.13 * v);
        this.sweepTone(now + 0.05, 'triangle', 200, 110, 0.16, 0.12 * v);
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
    if (!this.allowFamilyTrigger('coin', now, 'coin_pickup')) return;
    const v = this.sfxVolume;
    const base =
      PENTATONIC_COIN_NOTES[
        Math.max(0, Math.min(PENTATONIC_COIN_NOTES.length - 1, chainIndex))
      ];
    this.sweepTone(now, 'sine', base, base * 1.5, 0.11, 0.13 * v, false);
    this.sweepTone(now + 0.025, 'triangle', base * 2, base * 2.02, 0.09, 0.06 * v, false);
  }

  private sweepTone(
    startTime: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    peakGain: number,
    highPriority = false,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const stopTime = startTime + dur + 0.02;
    if (!this.claimVoiceSlot(ctx.currentTime, stopTime, highPriority)) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), startTime + dur);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peakGain), startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + dur);

    osc.connect(gain);
    gain.connect(this.getSfxDestination(ctx));
    osc.start(startTime);
    osc.stop(stopTime);
  }

  private noiseBurst(
    startTime: number,
    dur: number,
    cutoffHz: number,
    peakGain: number,
    highPriority = false,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const safeDur = Math.min(0.45, Math.max(0.02, dur));
    const stopTime = startTime + safeDur + 0.01;
    if (!this.claimVoiceSlot(ctx.currentTime, stopTime, highPriority)) return;

    const buf = this.getNoiseBuffer(ctx);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const maxOffset = Math.max(0, buf.duration - safeDur - 0.02);
    const offset = maxOffset > 0 ? this.noiseOffsetCursor % maxOffset : 0;
    this.noiseOffsetCursor = (this.noiseOffsetCursor + 0.137) % 10;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.002, peakGain), startTime);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + safeDur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getSfxDestination(ctx));
    src.start(startTime, offset, safeDur + 0.01);
    src.stop(stopTime);
  }
}
