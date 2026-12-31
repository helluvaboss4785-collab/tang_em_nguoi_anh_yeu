import { describe, expect, it } from 'vitest';
import { HeartDrawTracker } from '../src/vision/heartDrawTracker';

describe('HeartDrawTracker', () => {
  it('starts directly in center phase with complete heart and transitions to ready_pinch -> done', () => {
    const tracker = new HeartDrawTracker(1280, 720);
    tracker.start();
    expect(tracker.getPhase()).toBe('center');

    const center = tracker.getCenter();
    const radius = tracker.snapshot().radius;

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

  it('supports demo quick-complete helper', () => {
    const tracker = new HeartDrawTracker(1000, 600);
    tracker.start();
    const afterCenter = tracker.completeCenterHold();
    expect(afterCenter.phase).toBe('ready_pinch');
    expect(afterCenter.completedNow).toBe(true);
    tracker.markPinchCompleted();
    expect(tracker.getPhase()).toBe('done');
  });
});
