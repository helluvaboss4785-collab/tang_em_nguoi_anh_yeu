export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

export type FingerStates = Record<FingerName, boolean>;

export type GestureId =
  | 'open_palm'
  | 'peace'
  | 'index_point'
  | 'pinch_heart'
  | 'iloveyou'
  | 'fist_charge'
  | 'two_hand_heart';

export type PerformanceTier = 'low' | 'medium' | 'high';

export type TierOverride = 'auto' | PerformanceTier;

export type OpenCvStatus = 'idle' | 'loading' | 'ready' | 'fallback' | 'disabled';

export interface TrackedHand {
  id: number;
  handedness: 'Left' | 'Right';
  landmarks: NormalizedLandmark[];
  screenLandmarks: ScreenPoint[];
  fingers: FingerStates;
  palmCenter: ScreenPoint;
  palmSize: number;
  aspectRatio?: number;
  pinchDistanceNorm: number;
  isPinching: boolean;
}

export interface GestureSnapshot {
  candidate: GestureId | null;
  active: GestureId | null;
  holdProgress: number;
  triggered: GestureId | null;
  triggerHandCenter: ScreenPoint | null;
  countdownValue: number | null;
}

export interface GestureDefinition {
  id: GestureId;
  order: number;
  name: string;
  shortName: string;
  effectTitle: string;
  instruction: string;
  tip: string;
  holdMs: number;
  cooldownMs: number;
  requiresTwoHands?: boolean;
  accent: string;
  emoji: string;
  demoButtonLabel: string;
}

export interface VisionMetrics {
  fps: number;
  inferenceMs: number;
  delegate: 'GPU' | 'CPU' | 'DEMO';
  tier: PerformanceTier;
  opencvStatus: OpenCvStatus;
  brightness: number;
  isLowLight: boolean;
  motionEnergy: number;
  handsCount: number;
}

export interface GiftConfig {
  toName: string;
  fromName: string;
  year: number;
  startDate?: string;
  headline: string;
  letterTitle: string;
  letterBody: string;
  wishes: [string, string, string];
}
