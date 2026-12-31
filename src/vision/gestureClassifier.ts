import { GESTURE_MAP } from '../config/gestures';
import type {
  FingerStates,
  GestureId,
  GestureSnapshot,
  NormalizedLandmark,
  ScreenPoint,
  TrackedHand,
} from './types';

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark, aspectRatio = 1): number {
  const dx = (a.x - b.x) * aspectRatio;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function jointAngleDeg(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark,
  aspectRatio = 1,
): number {
  const abx = (a.x - b.x) * aspectRatio;
  const aby = a.y - b.y;
  const cbx = (c.x - b.x) * aspectRatio;
  const cby = c.y - b.y;
  const denom = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (denom < 1e-6) return 0;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / denom));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function getPalmSize(landmarks: NormalizedLandmark[], aspectRatio = 1): number {
  if (landmarks.length < 21) return 0.1;
  const wristToMid = dist2D(landmarks[0], landmarks[9], aspectRatio);
  const palmWidth = dist2D(landmarks[5], landmarks[17], aspectRatio);
  return Math.max(0.02, Math.max(wristToMid, palmWidth * 1.15));
}

export function detectFingerStates(landmarks: NormalizedLandmark[], aspectRatio = 1): FingerStates {
  const wrist = landmarks[0];
  const palmSize = getPalmSize(landmarks, aspectRatio);

  const isExtended = (mcpIdx: number, pipIdx: number, dipIdx: number, tipIdx: number): boolean => {
    const tipWrist = dist2D(landmarks[tipIdx], wrist, aspectRatio);
    const pipWrist = dist2D(landmarks[pipIdx], wrist, aspectRatio);
    const dipWrist = dist2D(landmarks[dipIdx], wrist, aspectRatio);
    const pipAngle = jointAngleDeg(landmarks[mcpIdx], landmarks[pipIdx], landmarks[dipIdx], aspectRatio);
    const dipAngle = jointAngleDeg(landmarks[pipIdx], landmarks[dipIdx], landmarks[tipIdx], aspectRatio);

    const ratioOk = tipWrist > pipWrist * 1.14 && tipWrist > dipWrist * 1.03;
    const angleOk = pipAngle > 136 && dipAngle > 128;
    const strongRatio = tipWrist > pipWrist * 1.24 && tipWrist - pipWrist > palmSize * 0.18;
    return (ratioOk && angleOk) || strongRatio;
  };

  // Rotation-, aspect-ratio-, and handedness-invariant thumb test using pinky MCP (17) and index MCP (5).
  const thumbTip = landmarks[4];
  const thumbIp = landmarks[3];
  const thumbMcp = landmarks[2];
  const thumbCmc = landmarks[1];
  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];

  const tipToPinky = dist2D(thumbTip, pinkyMcp, aspectRatio) / palmSize;
  const ipToPinky = dist2D(thumbIp, pinkyMcp, aspectRatio) / palmSize;
  const tipToIndexMcp = dist2D(thumbTip, indexMcp, aspectRatio) / palmSize;
  const thumbAngle = jointAngleDeg(thumbCmc, thumbMcp, thumbTip, aspectRatio);
  const ipAngle = jointAngleDeg(thumbMcp, thumbIp, thumbTip, aspectRatio);

  const thumb =
    (tipToPinky > ipToPinky + 0.06 && tipToPinky > 0.96 && thumbAngle > 125) ||
    (tipToIndexMcp > 0.56 && tipToPinky > 1.08 && ipAngle > 132);

  return {
    thumb,
    index: isExtended(5, 6, 7, 8),
    middle: isExtended(9, 10, 11, 12),
    ring: isExtended(13, 14, 15, 16),
    pinky: isExtended(17, 18, 19, 20),
  };
}

export function getPinchDistanceNorm(landmarks: NormalizedLandmark[], aspectRatio = 1): number {
  const palmSize = getPalmSize(landmarks, aspectRatio);
  return dist2D(landmarks[4], landmarks[8], aspectRatio) / palmSize;
}

export function classifySingleHand(
  landmarks: NormalizedLandmark[],
  fingers: FingerStates,
  aspectRatio = 1,
): GestureId | null {
  if (landmarks.length < 21) return null;
  const palmSize = getPalmSize(landmarks, aspectRatio);
  const pinchNorm = dist2D(landmarks[4], landmarks[8], aspectRatio) / palmSize;
  const indexPipToThumb = dist2D(landmarks[4], landmarks[6], aspectRatio) / palmSize;

  const { thumb, index, middle, ring, pinky } = fingers;

  // 1. I Love You (🤟): thumb + index + pinky extended; middle + ring folded.
  if (thumb && index && pinky && !middle && !ring) {
    return 'iloveyou';
  }

  // 2. Pinch / Finger Heart (Korean mini heart or OK sign).
  const isOkSign = pinchNorm < 0.38 && middle && ring && pinky;
  const isKoreanHeart =
    (pinchNorm < 0.34 || (pinchNorm < 0.44 && indexPipToThumb < 0.42)) &&
    !middle &&
    !ring &&
    !pinky &&
    dist2D(landmarks[8], landmarks[0], aspectRatio) / palmSize > 0.86;
  if (isOkSign || isKoreanHeart) {
    return 'pinch_heart';
  }

  // 3. Fist Charge: all four fingers folded and thumb tucked close to palm/index.
  const allFourFolded = !index && !middle && !ring && !pinky;
  const thumbTucked = dist2D(landmarks[4], landmarks[9], aspectRatio) / palmSize < 0.72 || !thumb;
  if (allFourFolded && thumbTucked) {
    return 'fist_charge';
  }

  // 4. Index Point: only index extended (middle, ring, pinky folded).
  if (index && !middle && !ring && !pinky) {
    return 'index_point';
  }

  // 5. Peace / Victory (✌️): index + middle extended and slightly separated; ring + pinky folded.
  if (index && middle && !ring && !pinky) {
    const spread = dist2D(landmarks[8], landmarks[12], aspectRatio) / palmSize;
    if (spread > 0.24) {
      return 'peace';
    }
  }

  // 6. Open Palm (✋): all 4 main fingers extended, and thumb open (or wide spread).
  if (index && middle && ring && pinky) {
    const fingerSpread = dist2D(landmarks[8], landmarks[20], aspectRatio) / palmSize;
    if (thumb || fingerSpread > 0.9) {
      return 'open_palm';
    }
  }

  return null;
}

export function isTwoHandHeart(
  handA: NormalizedLandmark[],
  handB: NormalizedLandmark[],
  aspectRatio = 1,
): boolean {
  if (handA.length < 21 || handB.length < 21) return false;
  const avgPalm = (getPalmSize(handA, aspectRatio) + getPalmSize(handB, aspectRatio)) * 0.5;
  if (avgPalm < 0.02) return false;

  const indexTipDist = dist2D(handA[8], handB[8], aspectRatio) / avgPalm;
  const thumbTipDist = dist2D(handA[4], handB[4], aspectRatio) / avgPalm;
  const wristDist = dist2D(handA[0], handB[0], aspectRatio) / avgPalm;

  // Tips should meet symmetrically with thumbs generally lower on screen (larger y) than index tips.
  const avgIndexY = (handA[8].y + handB[8].y) * 0.5;
  const avgThumbY = (handA[4].y + handB[4].y) * 0.5;
  const verticalSpan = (avgThumbY - avgIndexY) / avgPalm;

  const tipsTouch = indexTipDist < 0.62 && thumbTipDist < 0.62;
  const thumbsBelow = verticalSpan > 0.12 && verticalSpan < 1.9;
  const handsDistinct = wristDist > 0.45 && wristDist < 4.2;
  return tipsTouch && thumbsBelow && handsDistinct;
}

export function detectFrameGesture(hands: TrackedHand[]): {
  gesture: GestureId | null;
  center: ScreenPoint | null;
} {
  if (hands.length === 0) {
    return { gesture: null, center: null };
  }

  if (hands.length >= 2) {
    const ar = hands[0].aspectRatio ?? hands[1].aspectRatio ?? 1;
    if (isTwoHandHeart(hands[0].landmarks, hands[1].landmarks, ar)) {
      return {
        gesture: 'two_hand_heart',
        center: {
          x: (hands[0].palmCenter.x + hands[1].palmCenter.x) * 0.5,
          y: (hands[0].palmCenter.y + hands[1].palmCenter.y) * 0.5,
        },
      };
    }
  }

  const priority: GestureId[] = [
    'iloveyou',
    'pinch_heart',
    'fist_charge',
    'index_point',
    'peace',
    'open_palm',
  ];

  let bestGesture: GestureId | null = null;
  let bestRank = priority.length + 1;
  let bestCenter: ScreenPoint | null = null;

  for (const hand of hands) {
    const g = classifySingleHand(hand.landmarks, hand.fingers, hand.aspectRatio ?? 1);
    if (!g) continue;
    const rank = priority.indexOf(g);
    if (rank !== -1 && rank < bestRank) {
      bestRank = rank;
      bestGesture = g;
      bestCenter = hand.palmCenter;
    }
  }

  return { gesture: bestGesture, center: bestCenter };
}

export class GestureTemporalTracker {
  private candidate: GestureId | null = null;
  private candidateSinceMs = 0;
  private lastSeenCandidateMs = 0;
  private active: GestureId | null = null;
  private lastTriggeredMs: Partial<Record<GestureId, number>> = {};

  update(
    hands: TrackedHand[],
    nowMs: number,
    allowedGesture: GestureId | null = null,
  ): GestureSnapshot {
    const { gesture, center } = detectFrameGesture(hands);

    if (!gesture) {
      // Allow brief 140ms tracking dropout without losing hold progress.
      if (this.candidate && nowMs - this.lastSeenCandidateMs > 140) {
        this.candidate = null;
        this.active = null;
      }
      return {
        candidate: this.candidate,
        active: null,
        holdProgress: 0,
        triggered: null,
        triggerHandCenter: null,
        countdownValue: null,
      };
    }

    // Strict sequential order lock: ignore gestures other than the current required step.
    if (allowedGesture && gesture !== allowedGesture) {
      this.candidate = gesture;
      this.candidateSinceMs = nowMs;
      this.lastSeenCandidateMs = nowMs;
      this.active = null;
      return {
        candidate: gesture,
        active: null,
        holdProgress: 0,
        triggered: null,
        triggerHandCenter: null,
        countdownValue: null,
      };
    }

    this.lastSeenCandidateMs = nowMs;

    if (gesture !== this.candidate) {
      this.candidate = gesture;
      this.candidateSinceMs = nowMs;
      this.active = null;
    }

    const def = GESTURE_MAP[gesture];
    const elapsed = Math.max(0, nowMs - this.candidateSinceMs);
    const holdProgress = Math.min(1, elapsed / def.holdMs);
    const lastTrigger = this.lastTriggeredMs[gesture] ?? -Infinity;
    const cooldownReady = nowMs - lastTrigger >= def.cooldownMs;

    let countdownValue: number | null = null;
    if (gesture === 'fist_charge' && holdProgress < 1 && cooldownReady) {
      countdownValue = Math.max(1, Math.min(3, Math.ceil((1 - holdProgress) * 3)));
    }

    let triggered: GestureId | null = null;
    if (holdProgress >= 1) {
      this.active = gesture;
      if (cooldownReady) {
        this.lastTriggeredMs[gesture] = nowMs;
        triggered = gesture;
      }
    }

    return {
      candidate: this.candidate,
      active: this.active,
      holdProgress: cooldownReady ? holdProgress : 1,
      triggered,
      triggerHandCenter: center,
      countdownValue,
    };
  }

  reset(): void {
    this.candidate = null;
    this.candidateSinceMs = 0;
    this.lastSeenCandidateMs = 0;
    this.active = null;
    this.lastTriggeredMs = {};
  }
}
