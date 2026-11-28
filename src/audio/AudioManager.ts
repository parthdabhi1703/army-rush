import { GameSettings, WeaponId } from '../types/game';

/**
 * Zero-asset procedural Web Audio API sound & tactical music synthesizer.
 * Never plays audio prior to user interaction.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicPlaying = false;
  private lastShootTime = 0;
  private lastCoinTime = 0;
  private settings: GameSettings;

  constructor(settings: GameSettings) {
    this.settings = settings;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.syncVolumes();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public syncVolumes(): void {
    if (!this.ctx || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxEnabled ? this.settings.sfxVolume : 0, now, 0.02);
    this.musicGain.gain.setTargetAtTime(this.settings.musicEnabled ? this.settings.musicVolume * 0.35 : 0, now, 0.04);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 0.6;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public startMusic(): void {
    if (this.musicPlaying) return;
    this.unlock();
    if (!this.ctx) return;
    this.musicPlaying = true;
    const tempoMs = 155; // ~96 BPM sixteenth pulse
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || !this.settings.musicEnabled || this.ctx.state !== 'running') return;
      this.playMusicStep(this.musicStep++);
    }, tempoMs);
  }

  public stopMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playMusicStep(step: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const barStep = step % 16;

    // Kick drum on 0, 4, 8, 12
    if (barStep % 4 === 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);
      g.gain.setValueAtTime(0.45, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    // Snare/hat pulse on 2, 6, 10, 14
    if (barStep % 4 === 2 && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1800;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      src.start(now);
      src.stop(now + 0.09);
    }

    // Driving military minor bassline
    const bassNotes = [55, 55, 65.41, 55, 73.42, 55, 82.41, 65.41];
    if (barStep % 2 === 0) {
      const note = bassNotes[(step >> 1) % bassNotes.length];
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(note, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(380, now);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.15);
    }

    // Subtle heroic synth lead every 4 bars
    const leadPattern = [220, 0, 261.63, 293.66, 329.63, 0, 293.66, 261.63];
    if (step % 32 < 16 && barStep % 2 === 0) {
      const freq = leadPattern[(barStep >> 1) % leadPattern.length];
      if (freq > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(0.08, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.15);
      }
    }
  }

  public playShoot(weaponId: WeaponId): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastShootTime < 0.045) return; // Rate limit for huge squads
    this.lastShootTime = now;

    if (weaponId === 'laser_rifle') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.09);
      return;
    }

    if (weaponId === 'rocket_launcher' || weaponId === 'grenade_launcher') {
      this.playTone(150, 52, 0.16, 'triangle', 0.22);
      return;
    }

    if (weaponId === 'flamethrower') {
      this.playNoise(0.06, 700, 0.09);
      return;
    }

    if (weaponId === 'sniper_rifle' || weaponId === 'barrett_sniper') {
      this.playNoise(0.12, 1200, 0.22);
      this.playTone(260, 70, 0.11, 'square', 0.14);
      return;
    }

    if (weaponId === 'shotgun') {
      this.playNoise(0.11, 900, 0.2);
      this.playTone(170, 60, 0.09, 'sawtooth', 0.12);
      return;
    }

    // Standard ballistic pop
    this.playNoise(0.045, 1600, 0.11);
    this.playTone(220, 95, 0.045, 'square', 0.07);
  }

  public playExplosion(intensity = 1): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    this.playNoise(0.28 * intensity, 420, 0.28 * Math.min(1.2, intensity));
    this.playTone(120, 34, 0.26, 'sawtooth', 0.25);
  }

  public playEnemyDeath(): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    this.playTone(240, 85, 0.08, 'triangle', 0.1);
  }

  public playCoin(): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastCoinTime < 0.05) return;
    this.lastCoinTime = now;
    this.playTone(980, 1480, 0.07, 'sine', 0.12);
  }

  public playGate(kind: 'positive' | 'negative' | 'bonus'): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    if (kind === 'positive') {
      this.playTone(440, 660, 0.12, 'triangle', 0.18);
      setTimeout(() => this.playTone(660, 880, 0.12, 'triangle', 0.16), 70);
    } else if (kind === 'bonus') {
      this.playTone(523, 1046, 0.18, 'sine', 0.2);
    } else {
      this.playTone(280, 120, 0.2, 'sawtooth', 0.18);
    }
  }

  public playWeaponUnlock(): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    const notes = [440, 554, 659, 880];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 1.03, 0.13, 'triangle', 0.18), idx * 70);
    });
  }

  public playBossIntro(): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    this.playTone(110, 55, 0.55, 'sawtooth', 0.25);
    setTimeout(() => this.playTone(146, 73, 0.45, 'sawtooth', 0.22), 200);
  }

  public playVictory(): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, n, 0.22, 'triangle', 0.22), i * 110);
    });
  }

  public playDefeat(): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    const notes = [330, 293, 246, 196];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, n * 0.92, 0.24, 'sawtooth', 0.18), i * 130);
    });
  }

  public playClick(): void {
    if (!this.ctx || !this.sfxGain || !this.settings.sfxEnabled || this.ctx.state !== 'running') return;
    this.playTone(540, 680, 0.04, 'sine', 0.1);
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private playNoise(duration: number, filterFreq: number, volume: number): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration + 0.01);
  }
}
