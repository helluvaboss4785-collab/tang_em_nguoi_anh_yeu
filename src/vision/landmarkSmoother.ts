import type { NormalizedLandmark } from './types';

function smoothingFactor(teSec: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * teSec;
  return r / (r + 1);
}

function exponentialSmoothing(alpha: number, current: number, prev: number): number {
  return alpha * current + (1 - alpha) * prev;
}

class OneEuroFilter1D {
  private prevX: number | null = null;
  private prevDX = 0;
  private prevTimeSec: number | null = null;

  constructor(
    private minCutoff: number,
    private beta: number,
    private dCutoff: number,
  ) {}

  filter(value: number, timeSec: number): number {
    if (this.prevX === null || this.prevTimeSec === null) {
      this.prevX = value;
      this.prevDX = 0;
      this.prevTimeSec = timeSec;
      return value;
    }

    const te = timeSec - this.prevTimeSec;
    if (te <= 0) return this.prevX;

    // Reset if stream paused briefly so landmarks snap immediately to new position.
    if (te > 0.35) {
      this.prevX = value;
      this.prevDX = 0;
      this.prevTimeSec = timeSec;
      return value;
    }

    const aD = smoothingFactor(te, this.dCutoff);
    const dx = (value - this.prevX) / te;
    const dxHat = exponentialSmoothing(aD, dx, this.prevDX);

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = smoothingFactor(te, cutoff);
    const xHat = exponentialSmoothing(a, value, this.prevX);

    this.prevX = xHat;
    this.prevDX = dxHat;
    this.prevTimeSec = timeSec;
    return xHat;
  }

  reset(): void {
    this.prevX = null;
    this.prevDX = 0;
    this.prevTimeSec = null;
  }
}

class HandFilterBank {
  private filters: Array<[OneEuroFilter1D, OneEuroFilter1D, OneEuroFilter1D]> = [];

  constructor(minCutoff: number, beta: number, dCutoff: number) {
    for (let i = 0; i < 21; i++) {
      this.filters.push([
        new OneEuroFilter1D(minCutoff, beta, dCutoff),
        new OneEuroFilter1D(minCutoff, beta, dCutoff),
        new OneEuroFilter1D(minCutoff, beta, dCutoff),
      ]);
    }
  }

  smooth(landmarks: NormalizedLandmark[], timeSec: number): NormalizedLandmark[] {
    const out: NormalizedLandmark[] = new Array(landmarks.length);
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const bank = this.filters[i];
      if (!bank) {
        out[i] = { ...lm };
        continue;
      }
      out[i] = {
        x: bank[0].filter(lm.x, timeSec),
        y: bank[1].filter(lm.y, timeSec),
        z: bank[2].filter(lm.z, timeSec),
      };
    }
    return out;
  }

  reset(): void {
    for (let i = 0; i < this.filters.length; i++) {
      this.filters[i][0].reset();
      this.filters[i][1].reset();
      this.filters[i][2].reset();
    }
  }
}

export class MultiHandLandmarkSmoother {
  private banks: Map<string, HandFilterBank> = new Map();
  private lastSeenMs: Map<string, number> = new Map();

  constructor(
    private minCutoff = 1.6,
    private beta = 24.0,
    private dCutoff = 1.0,
  ) {}

  smooth(handKey: string, landmarks: NormalizedLandmark[], timestampMs: number): NormalizedLandmark[] {
    let bank = this.banks.get(handKey);
    if (!bank) {
      bank = new HandFilterBank(this.minCutoff, this.beta, this.dCutoff);
      this.banks.set(handKey, bank);
    }
    this.lastSeenMs.set(handKey, timestampMs);
    return bank.smooth(landmarks, timestampMs / 1000);
  }

  prune(nowMs: number, maxAgeMs = 450): void {
    for (const [key, lastMs] of this.lastSeenMs.entries()) {
      if (nowMs - lastMs > maxAgeMs) {
        this.banks.get(key)?.reset();
        this.lastSeenMs.delete(key);
        this.banks.delete(key);
      }
    }
  }

  reset(): void {
    this.banks.clear();
    this.lastSeenMs.clear();
  }
}
