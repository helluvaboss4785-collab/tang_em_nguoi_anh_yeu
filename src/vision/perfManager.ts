import type { PerformanceTier, TierOverride } from './types';

export interface TierConfig {
  tier: PerformanceTier;
  label: string;
  videoWidth: number;
  videoHeight: number;
  maxParticles: number;
  dprCap: number;
  inferenceIntervalMs: number;
  opencvIntervalMs: number;
  sparklerPoints: number;
}

export const TIER_CONFIGS: Record<PerformanceTier, TierConfig> = {
  low: {
    tier: 'low',
    label: 'Nhẹ (Tiết kiệm pin)',
    videoWidth: 480,
    videoHeight: 360,
    maxParticles: 260,
    dprCap: 1.25,
    inferenceIntervalMs: 55,
    opencvIntervalMs: 260,
    sparklerPoints: 30,
  },
  medium: {
    tier: 'medium',
    label: 'Trung bình (Cân bằng)',
    videoWidth: 480,
    videoHeight: 360,
    maxParticles: 520,
    dprCap: 1.5,
    inferenceIntervalMs: 38,
    opencvIntervalMs: 180,
    sparklerPoints: 46,
  },
  high: {
    tier: 'high',
    label: 'Cao (Sắc nét)',
    videoWidth: 640,
    videoHeight: 480,
    maxParticles: 900,
    dprCap: 2,
    inferenceIntervalMs: 25,
    opencvIntervalMs: 140,
    sparklerPoints: 64,
  },
};

export function detectInitialTier(): PerformanceTier {
  if (typeof navigator === 'undefined') return 'medium';
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? (isMobile ? 4 : 8);
  const shortSide = typeof window !== 'undefined' ? Math.min(window.innerWidth, window.innerHeight) : 900;

  if (mem <= 3 || cores <= 4 || (isMobile && shortSide < 420 && mem <= 4)) {
    return 'low';
  }
  if (isMobile || cores <= 6 || mem < 8 || shortSide < 640) {
    return 'medium';
  }
  return 'high';
}

export class PerfManager {
  private autoTier: PerformanceTier;
  private override: TierOverride = 'auto';
  private frameTimes: number[] = [];
  private lowFpsDurationMs = 0;
  private lastTickMs = 0;
  private fps = 60;
  private onTierChange?: (cfg: TierConfig) => void;

  constructor(onTierChange?: (cfg: TierConfig) => void) {
    this.autoTier = detectInitialTier();
    this.onTierChange = onTierChange;
  }

  getTier(): PerformanceTier {
    return this.override === 'auto' ? this.autoTier : this.override;
  }

  getOverride(): TierOverride {
    return this.override;
  }

  getConfig(): TierConfig {
    return TIER_CONFIGS[this.getTier()];
  }

  getFps(): number {
    return Math.round(this.fps);
  }

  setOverride(next: TierOverride): void {
    const prevTier = this.getTier();
    this.override = next;
    this.lowFpsDurationMs = 0;
    if (next === 'auto') {
      this.autoTier = detectInitialTier();
    }
    const newTier = this.getTier();
    if (newTier !== prevTier && this.onTierChange) {
      this.onTierChange(TIER_CONFIGS[newTier]);
    }
  }

  recordFrame(nowMs: number): void {
    if (this.lastTickMs === 0) {
      this.lastTickMs = nowMs;
      return;
    }
    const dt = nowMs - this.lastTickMs;
    this.lastTickMs = nowMs;
    if (dt <= 0 || dt > 500) return;

    this.frameTimes.push(dt);
    if (this.frameTimes.length > 30) {
      this.frameTimes.shift();
    }
    let sum = 0;
    for (let i = 0; i < this.frameTimes.length; i++) sum += this.frameTimes[i];
    const avgDt = sum / this.frameTimes.length;
    this.fps = Math.min(120, Math.max(1, 1000 / avgDt));

    if (this.override === 'auto' && this.frameTimes.length >= 20) {
      if (this.fps < 24) {
        this.lowFpsDurationMs += dt;
        if (this.lowFpsDurationMs >= 2500) {
          this.lowFpsDurationMs = 0;
          this.stepDown();
        }
      } else {
        this.lowFpsDurationMs = Math.max(0, this.lowFpsDurationMs - dt * 0.5);
      }
    }
  }

  private stepDown(): void {
    const prev = this.autoTier;
    if (this.autoTier === 'high') this.autoTier = 'medium';
    else if (this.autoTier === 'medium') this.autoTier = 'low';
    if (this.autoTier !== prev && this.onTierChange) {
      this.onTierChange(TIER_CONFIGS[this.autoTier]);
    }
  }
}
