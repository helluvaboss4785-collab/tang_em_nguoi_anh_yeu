import { describe, expect, it } from 'vitest';
import {
  classifySingleHand,
  detectFingerStates,
  GestureTemporalTracker,
  isTwoHandHeart,
} from '../src/vision/gestureClassifier';
import type { NormalizedLandmark, TrackedHand } from '../src/vision/types';

function makeBaseHand(options: {
  thumbOpen?: boolean;
  indexOpen?: boolean;
  middleOpen?: boolean;
  ringOpen?: boolean;
  pinkyOpen?: boolean;
  pinch?: boolean;
  vSpread?: boolean;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  angleRad?: number;
  mirrorX?: boolean;
}): NormalizedLandmark[] {
  const {
    thumbOpen = false,
    indexOpen = false,
    middleOpen = false,
    ringOpen = false,
    pinkyOpen = false,
    pinch = false,
    vSpread = false,
    scale = 0.25,
    offsetX = 0.5,
    offsetY = 0.6,
    angleRad = 0,
    mirrorX = false,
  } = options;

  const pts: NormalizedLandmark[] = new Array(21);
  // Wrist
  pts[0] = { x: 0, y: 0.55, z: 0 };

  // Thumb
  if (pinch) {
    pts[1] = { x: -0.18, y: 0.4, z: 0 };
    pts[2] = { x: -0.25, y: 0.2, z: 0 };
    pts[3] = { x: -0.22, y: 0.02, z: 0 };
    pts[4] = { x: -0.15, y: -0.14, z: 0 };
  } else if (thumbOpen) {
    pts[1] = { x: -0.22, y: 0.42, z: 0 };
    pts[2] = { x: -0.38, y: 0.25, z: 0 };
    pts[3] = { x: -0.52, y: 0.1, z: 0 };
    pts[4] = { x: -0.64, y: -0.02, z: 0 };
  } else {
    pts[1] = { x: -0.16, y: 0.42, z: 0 };
    pts[2] = { x: -0.14, y: 0.24, z: 0 };
    pts[3] = { x: -0.04, y: 0.14, z: 0 };
    pts[4] = { x: 0.06, y: 0.1, z: 0 };
  }

  const setFinger = (
    mcpIdx: number,
    mcpX: number,
    mcpY: number,
    open: boolean,
    length: number,
    tiltX = 0,
  ) => {
    pts[mcpIdx] = { x: mcpX, y: mcpY, z: 0 };
    if (open) {
      pts[mcpIdx + 1] = { x: mcpX + tiltX * 0.35, y: mcpY - length * 0.4, z: 0 };
      pts[mcpIdx + 2] = { x: mcpX + tiltX * 0.7, y: mcpY - length * 0.72, z: 0 };
      pts[mcpIdx + 3] = { x: mcpX + tiltX, y: mcpY - length, z: 0 };
    } else {
      // Curled down toward palm
      pts[mcpIdx + 1] = { x: mcpX, y: mcpY - 0.1, z: -0.02 };
      pts[mcpIdx + 2] = { x: mcpX, y: mcpY + 0.08, z: -0.06 };
      pts[mcpIdx + 3] = { x: mcpX, y: mcpY + 0.18, z: -0.04 };
    }
  };

  setFinger(5, -0.18, 0.05, indexOpen, 0.68, vSpread ? -0.16 : -0.04);
  if (pinch) {
    pts[5] = { x: -0.18, y: 0.05, z: 0 };
    pts[6] = { x: -0.22, y: -0.14, z: 0 };
    pts[7] = { x: -0.19, y: -0.22, z: 0 };
    pts[8] = { x: -0.15, y: -0.15, z: 0 };
  }

  setFinger(9, 0.0, 0.0, middleOpen, 0.74, vSpread ? 0.14 : 0.0);
  setFinger(13, 0.18, 0.05, ringOpen, 0.67, 0.04);
  setFinger(17, 0.34, 0.14, pinkyOpen, 0.56, 0.08);

  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);

  return pts.map((p) => {
    const mx = mirrorX ? -p.x : p.x;
    const rx = mx * cos - p.y * sin;
    const ry = mx * sin + p.y * cos;
    return {
      x: offsetX + rx * scale,
      y: offsetY + ry * scale,
      z: p.z * scale,
    };
  });
}

function wrapTrackedHand(landmarks: NormalizedLandmark[], handedness: 'Left' | 'Right' = 'Right'): TrackedHand {
  return {
    id: 0,
    handedness,
    landmarks,
    screenLandmarks: landmarks.map((l) => ({ x: l.x * 1000, y: l.y * 800 })),
    fingers: detectFingerStates(landmarks),
    palmCenter: { x: landmarks[9].x * 1000, y: landmarks[9].y * 800 },
    palmSize: 0.15,
    pinchDistanceNorm: 0.8,
    isPinching: false,
  };
}

describe('gestureClassifier', () => {
  it('recognizes all 6 single-hand gestures accurately', () => {
    const openPalm = makeBaseHand({
      thumbOpen: true,
      indexOpen: true,
      middleOpen: true,
      ringOpen: true,
      pinkyOpen: true,
    });
    expect(classifySingleHand(openPalm, detectFingerStates(openPalm))).toBe('open_palm');

    const peace = makeBaseHand({
      indexOpen: true,
      middleOpen: true,
      vSpread: true,
    });
    expect(classifySingleHand(peace, detectFingerStates(peace))).toBe('peace');

    const point = makeBaseHand({ indexOpen: true });
    expect(classifySingleHand(point, detectFingerStates(point))).toBe('index_point');

    const okPinch = makeBaseHand({
      pinch: true,
      middleOpen: true,
      ringOpen: true,
      pinkyOpen: true,
    });
    expect(classifySingleHand(okPinch, detectFingerStates(okPinch))).toBe('pinch_heart');

    const ily = makeBaseHand({
      thumbOpen: true,
      indexOpen: true,
      pinkyOpen: true,
    });
    expect(classifySingleHand(ily, detectFingerStates(ily))).toBe('iloveyou');

    const fist = makeBaseHand({});
    expect(classifySingleHand(fist, detectFingerStates(fist))).toBe('fist_charge');
  });

  it('is invariant to scale, rotation, and left/right mirroring', () => {
    const rotatedMirroredPeace = makeBaseHand({
      indexOpen: true,
      middleOpen: true,
      vSpread: true,
      scale: 0.42,
      angleRad: 0.45,
      mirrorX: true,
      offsetX: 0.35,
      offsetY: 0.48,
    });
    expect(classifySingleHand(rotatedMirroredPeace, detectFingerStates(rotatedMirroredPeace))).toBe('peace');

    const smallIly = makeBaseHand({
      thumbOpen: true,
      indexOpen: true,
      pinkyOpen: true,
      scale: 0.14,
      mirrorX: true,
    });
    expect(classifySingleHand(smallIly, detectFingerStates(smallIly))).toBe('iloveyou');
  });

  it('handles non-square webcam aspect ratios (4:3 and 16:9) accurately', () => {
    for (const ar of [4 / 3, 16 / 9]) {
      // Simulate landmarks already compressed horizontally by normalized aspect ratio ar.
      const openPalm = makeBaseHand({
        thumbOpen: true,
        indexOpen: true,
        middleOpen: true,
        ringOpen: true,
        pinkyOpen: true,
      }).map((p) => ({ x: 0.5 + (p.x - 0.5) / ar, y: p.y, z: p.z }));
      const openStates = detectFingerStates(openPalm, ar);
      expect(openStates).toEqual({
        thumb: true,
        index: true,
        middle: true,
        ring: true,
        pinky: true,
      });
      expect(classifySingleHand(openPalm, openStates, ar)).toBe('open_palm');

      const fist = makeBaseHand({}).map((p) => ({ x: 0.5 + (p.x - 0.5) / ar, y: p.y, z: p.z }));
      const fistStates = detectFingerStates(fist, ar);
      expect(fistStates.thumb).toBe(false);
      expect(classifySingleHand(fist, fistStates, ar)).toBe('fist_charge');
    }
  });

  it('detects two-hand heart gesture when index tips and thumb tips meet', () => {
    const leftHand = makeBaseHand({
      thumbOpen: true,
      indexOpen: true,
      middleOpen: true,
      ringOpen: true,
      pinkyOpen: true,
      offsetX: 0.4,
      offsetY: 0.5,
      scale: 0.25,
    });
    const rightHand = makeBaseHand({
      thumbOpen: true,
      indexOpen: true,
      middleOpen: true,
      ringOpen: true,
      pinkyOpen: true,
      mirrorX: true,
      offsetX: 0.6,
      offsetY: 0.5,
      scale: 0.25,
    });

    // Bring both index tips together at top center and both thumb tips together lower center.
    leftHand[8] = { x: 0.49, y: 0.36, z: 0 };
    rightHand[8] = { x: 0.51, y: 0.36, z: 0 };
    leftHand[4] = { x: 0.49, y: 0.52, z: 0 };
    rightHand[4] = { x: 0.51, y: 0.52, z: 0 };

    expect(isTwoHandHeart(leftHand, rightHand)).toBe(true);
  });

  it('enforces hold duration and cooldown in temporal tracker', () => {
    const tracker = new GestureTemporalTracker();
    const hand = wrapTrackedHand(
      makeBaseHand({
        thumbOpen: true,
        indexOpen: true,
        middleOpen: true,
        ringOpen: true,
        pinkyOpen: true,
      }),
    );

    const s0 = tracker.update([hand], 1000);
    expect(s0.candidate).toBe('open_palm');
    expect(s0.triggered).toBeNull();
    expect(s0.holdProgress).toBe(0);

    const s1 = tracker.update([hand], 1250);
    expect(s1.triggered).toBeNull();
    expect(s1.holdProgress).toBeGreaterThan(0.5);

    const s2 = tracker.update([hand], 1500);
    expect(s2.triggered).toBe('open_palm');

    // Immediate next frame must respect cooldown
    const s3 = tracker.update([hand], 1700);
    expect(s3.triggered).toBeNull();

    // After cooldown (>1600ms) it can trigger again
    const s4 = tracker.update([hand], 3200);
    expect(s4.triggered).toBe('open_palm');
  });

  it('blocks out-of-order gestures when allowedGesture is enforced', () => {
    const tracker = new GestureTemporalTracker();
    const openPalm = wrapTrackedHand(
      makeBaseHand({
        thumbOpen: true,
        indexOpen: true,
        middleOpen: true,
        ringOpen: true,
        pinkyOpen: true,
      }),
    );

    // Require 'peace' while user holds 'open_palm' -> must NOT trigger
    const blocked1 = tracker.update([openPalm], 1000, 'peace');
    expect(blocked1.candidate).toBe('open_palm');
    expect(blocked1.holdProgress).toBe(0);
    expect(blocked1.triggered).toBeNull();

    const blocked2 = tracker.update([openPalm], 1600, 'peace');
    expect(blocked2.triggered).toBeNull();
    expect(blocked2.holdProgress).toBe(0);

    // Once allowedGesture matches 'open_palm', hold completes and triggers normally
    tracker.update([openPalm], 2000, 'open_palm');
    const ok = tracker.update([openPalm], 2500, 'open_palm');
    expect(ok.triggered).toBe('open_palm');
  });
});
