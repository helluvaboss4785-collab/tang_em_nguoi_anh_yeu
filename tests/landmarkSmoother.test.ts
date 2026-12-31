import { describe, expect, it } from 'vitest';
import { MultiHandLandmarkSmoother } from '../src/vision/landmarkSmoother';
import type { NormalizedLandmark } from '../src/vision/types';

function makeFlatLandmarks(x: number, y: number): NormalizedLandmark[] {
  return Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
}

describe('MultiHandLandmarkSmoother', () => {
  it('reduces high-frequency jitter while remaining bounded', () => {
    const smoother = new MultiHandLandmarkSmoother(1.4, 20.0, 1.0);
    const noisyInputs = [0.5, 0.515, 0.485, 0.518, 0.482, 0.512, 0.488, 0.51, 0.49];
    const outputs: number[] = [];

    noisyInputs.forEach((val, idx) => {
      const res = smoother.smooth('Right_0', makeFlatLandmarks(val, 0.5), idx * 33);
      outputs.push(res[8].x);
    });

    const inputSpread = Math.max(...noisyInputs) - Math.min(...noisyInputs);
    const outputSpread = Math.max(...outputs.slice(2)) - Math.min(...outputs.slice(2));
    expect(outputSpread).toBeLessThan(inputSpread * 0.65);
    expect(outputs.every((v) => Number.isFinite(v))).toBe(true);
  });

  it('tracks large deliberate jumps quickly without lag divergence', () => {
    const smoother = new MultiHandLandmarkSmoother(1.6, 24.0, 1.0);
    smoother.smooth('Right_0', makeFlatLandmarks(0.2, 0.2), 0);
    let last = 0.2;
    for (let i = 1; i <= 10; i++) {
      const res = smoother.smooth('Right_0', makeFlatLandmarks(0.8, 0.2), i * 33);
      last = res[8].x;
    }
    expect(last).toBeGreaterThan(0.75);
  });
});
