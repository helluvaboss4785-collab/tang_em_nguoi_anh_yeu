import { describe, expect, it } from 'vitest';
import { HeartDrawTracker, sampleHeartPoint } from '../src/vision/heartDrawTracker';

describe('HeartDrawTracker', () => {
  it('transitions draw -> center -> done only after tracing the heart and holding hand inside center', () => {
    const tracker = new HeartDrawTracker(1280, 720);
    tracker.start();
    expect(tracker.getPhase()).toBe('draw');

    const center = tracker.getCenter();
    const radius = tracker.snapshot().radius;

    // Merely holding inside center during draw phase must NOT complete step 3
    tracker.update(center, 100);
    tracker.update(center, 600);
    expect(tracker.getPhase()).toBe('draw');

    // Trace around the heart outline
    let finishedDraw = false;
    for (let i = 0; i < 18; i++) {
      const t = (Math.PI * 2 * i) / 18;
      const pt = sampleHeartPoint(center.x, center.y, radius, t);
      const snap = tracker.update(pt, 700 + i * 30);
      if (snap.justFinishedDraw) finishedDraw = true;
    }
    expect(finishedDraw).toBe(true);
    expect(tracker.getPhase()).toBe('center');

    // Outside the center must NOT complete center phase
    const farAway = { x: center.x + radius * 1.4, y: center.y };
    const outsideSnap = tracker.update(farAway, 1500);
    expect(outsideSnap.completedNow).toBe(false);
    expect(tracker.getPhase()).toBe('center');

    // Holding hand inside the center completes step 3 and keeps heart alive in 'ready_pinch'
    let completed = false;
    for (let step = 0; step < 12; step++) {
      const snap = tracker.update(center, 1600 + step * 60);
      if (snap.completedNow) completed = true;
    }
    expect(completed).toBe(true);
    expect(tracker.getPhase()).toBe('ready_pinch');

    // Only pinch_heart marks the heart done/dismissed
    tracker.markPinchCompleted();
    expect(tracker.getPhase()).toBe('done');
  });

  it('supports demo quick-complete helpers', () => {
    const tracker = new HeartDrawTracker(1000, 600);
    tracker.start();
    const afterDraw = tracker.completeDrawOutline();
    expect(afterDraw.phase).toBe('center');
    expect(afterDraw.justFinishedDraw).toBe(true);
    const afterCenter = tracker.completeCenterHold();
    expect(afterCenter.phase).toBe('ready_pinch');
    expect(afterCenter.completedNow).toBe(true);
    tracker.markPinchCompleted();
    expect(tracker.getPhase()).toBe('done');
  });
});
