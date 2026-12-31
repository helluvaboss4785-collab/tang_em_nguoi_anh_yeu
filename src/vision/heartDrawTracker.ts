import type { ScreenPoint } from './types';

export type HeartDrawPhase = 'idle' | 'draw' | 'center' | 'ready_pinch' | 'done';

export interface HeartDrawSnapshot {
  phase: HeartDrawPhase;
  center: ScreenPoint;
  radius: number;
  guidePoints: ScreenPoint[];
  hitFlags: boolean[];
  drawProgress: number; // 0..1 based on hit checkpoints
  userPath: ScreenPoint[];
  centerHoldProgress: number; // 0..1 while holding hand inside the heart center
  enteredCenterNow: boolean;
  justFinishedDraw: boolean;
  completedNow: boolean;
}

const CHECKPOINT_COUNT = 18;
const DRAW_COMPLETE_RATIO = 0.72; // 13 / 18 checkpoints around the outline
const CENTER_HOLD_MS = 380;
const MAX_PATH_POINTS = 220;

export function sampleHeartPoint(cx: number, cy: number, radius: number, t: number): ScreenPoint {
  const sinT = Math.sin(t);
  const hx = sinT * sinT * sinT; // normalized [-1..1]
  const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 15;
  return {
    x: cx + hx * radius,
    y: cy + hy * radius,
  };
}

export class HeartDrawTracker {
  private phase: HeartDrawPhase = 'idle';
  private center: ScreenPoint = { x: 640, y: 340 };
  private radius = 130;
  private guidePoints: ScreenPoint[] = [];
  private hitFlags: boolean[] = new Array(CHECKPOINT_COUNT).fill(false);
  private userPath: ScreenPoint[] = [];
  private centerHoldMs = 0;
  private lastTickMs = 0;

  constructor(width = 1280, height = 720) {
    this.resize(width, height);
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(200, width);
    const safeH = Math.max(200, height);
    this.center = {
      x: safeW * 0.5,
      y: Math.max(150, Math.min(safeH * 0.45, safeH - 220)),
    };
    this.radius = Math.max(82, Math.min(safeW * 0.3, safeH * 0.22, 165));
    this.rebuildGuide();
  }

  private rebuildGuide(): void {
    this.guidePoints = [];
    for (let i = 0; i < CHECKPOINT_COUNT; i++) {
      const t = (Math.PI * 2 * i) / CHECKPOINT_COUNT;
      this.guidePoints.push(sampleHeartPoint(this.center.x, this.center.y, this.radius, t));
    }
  }

  start(): void {
    this.rebuildGuide();
    // Skip tracing: show the complete glowing heart immediately and ask the user to place their hand inside.
    this.phase = 'center';
    this.hitFlags = new Array(CHECKPOINT_COUNT).fill(true);
    this.userPath = [...this.guidePoints, this.guidePoints[0]];
    this.centerHoldMs = 0;
    this.lastTickMs = 0;
  }

  clearStrokeOnly(): void {
    if (this.phase !== 'draw') return;
    this.hitFlags = new Array(CHECKPOINT_COUNT).fill(false);
    this.userPath = [];
  }

  reset(): void {
    this.phase = 'idle';
    this.hitFlags = new Array(CHECKPOINT_COUNT).fill(false);
    this.userPath = [];
    this.centerHoldMs = 0;
    this.lastTickMs = 0;
  }

  getPhase(): HeartDrawPhase {
    return this.phase;
  }

  getCenter(): ScreenPoint {
    return { ...this.center };
  }

  getDrawProgress(): number {
    let hits = 0;
    for (let i = 0; i < this.hitFlags.length; i++) {
      if (this.hitFlags[i]) hits++;
    }
    return Math.min(1, hits / Math.ceil(CHECKPOINT_COUNT * DRAW_COMPLETE_RATIO));
  }

  /** Helper for demo mode quick-step: auto-traces the full heart outline into center phase. */
  completeDrawOutline(): HeartDrawSnapshot {
    this.hitFlags = new Array(CHECKPOINT_COUNT).fill(true);
    this.userPath = [...this.guidePoints, this.guidePoints[0]];
    this.phase = 'center';
    this.centerHoldMs = 0;
    return this.snapshot(false, true, false);
  }

  /** Helper for demo mode quick-step: completes the center hold and keeps heart alive awaiting pinch_heart. */
  completeCenterHold(): HeartDrawSnapshot {
    this.hitFlags = new Array(CHECKPOINT_COUNT).fill(true);
    if (this.userPath.length === 0) {
      this.userPath = [...this.guidePoints, this.guidePoints[0]];
    }
    this.centerHoldMs = CENTER_HOLD_MS;
    this.phase = 'ready_pinch';
    return this.snapshot(true, false, true);
  }

  /** Called only when the user actually performs pinch_heart so the drawn heart bursts & disappears. */
  markPinchCompleted(): void {
    this.phase = 'done';
  }

  update(
    pointer: ScreenPoint | null,
    nowMs: number,
    options: { isDrawingAllowed?: boolean } = {},
  ): HeartDrawSnapshot {
    const dtMs = this.lastTickMs > 0 ? Math.max(0, Math.min(120, nowMs - this.lastTickMs)) : 16;
    this.lastTickMs = nowMs;

    if (this.phase === 'idle' || this.phase === 'done' || this.phase === 'ready_pinch') {
      return this.snapshot(false, false, false);
    }

    if (this.phase === 'draw') {
      if (pointer && (options.isDrawingAllowed ?? true)) {
        // Append smooth path point (skip tiny jitter)
        const last = this.userPath[this.userPath.length - 1];
        if (!last || Math.hypot(pointer.x - last.x, pointer.y - last.y) >= 5) {
          this.userPath.push({ x: pointer.x, y: pointer.y });
          if (this.userPath.length > MAX_PATH_POINTS) {
            this.userPath.shift();
          }
        }

        // Generous checkpoint radius so webcam hand tracing feels effortless & reliable
        const hitRadius = this.radius * 0.44;
        for (let i = 0; i < this.guidePoints.length; i++) {
          if (this.hitFlags[i]) continue;
          const gp = this.guidePoints[i];
          if (Math.hypot(pointer.x - gp.x, pointer.y - gp.y) <= hitRadius) {
            this.hitFlags[i] = true;
          }
        }

        if (this.getDrawProgress() >= 1) {
          this.phase = 'center';
          this.centerHoldMs = 0;
          return this.snapshot(false, true, false);
        }
      }
      return this.snapshot(false, false, false);
    }

    // phase === 'center': hand must enter the center of the drawn heart
    const insideRadius = this.radius * 0.58;
    const isInside =
      pointer !== null && Math.hypot(pointer.x - this.center.x, pointer.y - this.center.y) <= insideRadius;

    if (isInside) {
      const wasZero = this.centerHoldMs === 0;
      this.centerHoldMs = Math.min(CENTER_HOLD_MS, this.centerHoldMs + dtMs);
      if (this.centerHoldMs >= CENTER_HOLD_MS) {
        this.phase = 'ready_pinch';
        return this.snapshot(wasZero, false, true);
      }
      return this.snapshot(wasZero, false, false);
    }

    // Gently decay if hand drifts outside center before completing hold
    this.centerHoldMs = Math.max(0, this.centerHoldMs - dtMs * 0.8);
    return this.snapshot(false, false, false);
  }

  snapshot(
    enteredCenterNow = false,
    justFinishedDraw = false,
    completedNow = false,
  ): HeartDrawSnapshot {
    return {
      phase: this.phase,
      center: { ...this.center },
      radius: this.radius,
      guidePoints: this.guidePoints,
      hitFlags: [...this.hitFlags],
      drawProgress: this.getDrawProgress(),
      userPath: this.userPath,
      centerHoldProgress: Math.min(1, this.centerHoldMs / CENTER_HOLD_MS),
      enteredCenterNow,
      justFinishedDraw,
      completedNow,
    };
  }
}
