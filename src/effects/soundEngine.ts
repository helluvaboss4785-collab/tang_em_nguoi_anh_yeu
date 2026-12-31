// Synthesized Web Audio sound engine — zero external files, instant startup, safe on iOS.
const BGM_START_SEC = 25;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private bgmEl: HTMLAudioElement | null = null;
  private muted = false;
  private bgmStarted = false;
  private bgmSeekedOnce = false;
  private retryAttached = false;

  attachBgm(el: HTMLAudioElement | null): void {
    this.bgmEl = el;
    if (this.bgmEl) {
      this.bgmEl.volume = 0.68;
      this.bgmEl.loop = false;
      this.bgmEl.muted = this.muted;
      this.bgmEl.addEventListener('loadedmetadata', () => {
        this.seekToStart();
      });
      this.bgmEl.addEventListener('canplay', () => {
        if (this.bgmStarted && !this.muted && this.bgmEl && this.bgmEl.paused) {
          this.seekToStart();
          void this.bgmEl.play().catch(() => {});
        }
      });
      this.bgmEl.addEventListener('ended', () => {
        if (!this.bgmEl) return;
        this.bgmEl.currentTime = BGM_START_SEC;
        if (!this.muted) {
          void this.bgmEl.play().catch(() => {});
        }
      });
    }
  }

  private seekToStart(): void {
    if (!this.bgmEl || this.bgmSeekedOnce) return;
    if (this.bgmEl.readyState >= 1) {
      try {
        if (this.bgmEl.duration > BGM_START_SEC) {
          this.bgmEl.currentTime = BGM_START_SEC;
        }
        this.bgmSeekedOnce = true;
      } catch {
        // Will retry once media is ready.
      }
    }
  }

  private attachGestureRetry(): void {
    if (this.retryAttached || typeof window === 'undefined') return;
    this.retryAttached = true;
    const retry = () => {
      if (this.bgmStarted && !this.muted && this.bgmEl && this.bgmEl.paused) {
        void this.bgmEl.play().catch(() => {});
      }
      if (this.bgmEl && !this.bgmEl.paused) {
        window.removeEventListener('pointerdown', retry);
        window.removeEventListener('touchstart', retry);
        window.removeEventListener('keydown', retry);
        this.retryAttached = false;
      }
    };
    window.addEventListener('pointerdown', retry, { passive: true });
    window.addEventListener('touchstart', retry, { passive: true });
    window.addEventListener('keydown', retry, { passive: true });
  }

  isBgmPlaying(): boolean {
    return Boolean(this.bgmEl && !this.bgmEl.paused && !this.bgmEl.muted);
  }

  startBgm(): void {
    if (!this.bgmEl) return;
    this.bgmStarted = true;
    this.bgmEl.muted = this.muted;
    this.bgmEl.volume = 0.68;
    if (this.bgmEl.networkState === HTMLMediaElement.NETWORK_EMPTY) {
      this.bgmEl.load();
    }
    this.seekToStart();
    if (!this.muted) {
      const p = this.bgmEl.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          this.attachGestureRetry();
        });
      }
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgmEl) {
      this.bgmEl.muted = muted;
      if (muted) {
        this.bgmEl.pause();
      } else {
        this.bgmStarted = true;
        void this.bgmEl.play().catch(() => {
          this.attachGestureRetry();
        });
      }
    }
  }

  toggleMute(): boolean {
    if (!this.muted && !this.isBgmPlaying()) {
      this.startBgm();
      return false;
    }
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  playRocketLaunch(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const duration = 0.42;
    const count = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, count, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < count; i++) {
      const env = Math.sin((i / count) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + duration);
    filter.Q.value = 3.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playCrackle(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const offset = i * 0.045 + Math.random() * 0.025;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1400 + Math.random() * 1100, now + offset);
      osc.frequency.exponentialRampToValueAtTime(420, now + offset + 0.035);
      gain.gain.setValueAtTime(0.028, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    }
  }

  playFirework(big = false): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Warm low-frequency shell boom
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(big ? 115 : 140, now);
    boom.frequency.exponentialRampToValueAtTime(38, now + (big ? 0.36 : 0.24));
    boomGain.gain.setValueAtTime(big ? 0.14 : 0.09, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + (big ? 0.38 : 0.26));
    boom.connect(boomGain);
    boomGain.connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.4);

    // Filtered crackle burst for realistic shell bloom
    const duration = big ? 0.62 : 0.38;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.28));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(big ? 680 : 940, now);
    filter.frequency.exponentialRampToValueAtTime(190, now + duration);
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(big ? 0.17 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    // Shimmering pentatonic harmonic tail
    const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.51] : [659.25, 880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.042);
      g.gain.setValueAtTime(0.001, now + idx * 0.042);
      g.gain.linearRampToValueAtTime(0.032, now + idx * 0.042 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.042 + 0.48);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.042);
      osc.stop(now + idx * 0.042 + 0.5);
    });
  }

  playSparkle(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pentatonic = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.024, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playHeartPop(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playLuckyChime(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.04, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  playTick(step: number): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(step === 1 ? 880 : step === 2 ? 660 : 520, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playLoveLetterFanfare(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Gentle romantic music-box arpeggio (Fmaj9 -> Cmaj7)
    const melody = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
    melody.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0006, t + 1.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }
}
