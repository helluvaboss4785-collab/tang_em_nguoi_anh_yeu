import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { detectFingerStates, getPalmSize, getPinchDistanceNorm } from './gestureClassifier';
import { MultiHandLandmarkSmoother } from './landmarkSmoother';
import type { NormalizedLandmark, ScreenPoint, TrackedHand } from './types';

export interface HandTrackerInitOptions {
  onStatus?: (message: string) => void;
  onDelegateFallback?: (next: 'GPU' | 'CPU', reason: string) => void;
  preferredDelegate?: 'GPU' | 'CPU';
}

const LOCAL_WASM_PATH = './wasm';
const LOCAL_MODEL_PATH = './models/hand_landmarker.task';
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const CDN_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const MAX_INPUT_WIDTH = 480;

export function mapLandmarkToCanvas(
  lm: NormalizedLandmark,
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number,
  mirror: boolean,
): ScreenPoint {
  if (videoW <= 0 || videoH <= 0 || canvasW <= 0 || canvasH <= 0) {
    return { x: (mirror ? 1 - lm.x : lm.x) * canvasW, y: lm.y * canvasH };
  }
  // Exact object-fit: cover projection so skeleton matches real fingers on any aspect ratio.
  const videoAspect = videoW / videoH;
  const canvasAspect = canvasW / canvasH;
  let drawW = canvasW;
  let drawH = canvasH;
  let offsetX = 0;
  let offsetY = 0;

  if (videoAspect > canvasAspect) {
    drawH = canvasH;
    drawW = canvasH * videoAspect;
    offsetX = (canvasW - drawW) * 0.5;
  } else {
    drawW = canvasW;
    drawH = canvasW / videoAspect;
    offsetY = (canvasH - drawH) * 0.5;
  }

  const nx = mirror ? 1 - lm.x : lm.x;
  return {
    x: offsetX + nx * drawW,
    y: offsetY + lm.y * drawH,
  };
}

export class HandTrackerService {
  private landmarker: HandLandmarker | null = null;
  private visionFileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
  private resolvedModelUrl: string | null = null;
  private smoother = new MultiHandLandmarkSmoother();
  private delegate: 'GPU' | 'CPU' = 'GPU';
  private lastTimestampMs = 0;
  private lastInferenceMs = 0;
  private lastError: string | null = null;
  private consecutiveRuntimeErrors = 0;
  private switchingDelegate = false;
  private onDelegateFallback?: (next: 'GPU' | 'CPU', reason: string) => void;

  // Reusable 2D offscreen canvas avoids Windows Chrome ANGLE D3D11 <video> texture bugs.
  private inputCanvas: HTMLCanvasElement;
  private inputCtx: CanvasRenderingContext2D | null;

  constructor() {
    this.inputCanvas = document.createElement('canvas');
    this.inputCanvas.width = 480;
    this.inputCanvas.height = 360;
    this.inputCtx = this.inputCanvas.getContext('2d', { alpha: false });
  }

  getDelegate(): 'GPU' | 'CPU' {
    return this.delegate;
  }

  getLastInferenceMs(): number {
    return this.lastInferenceMs;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  isReady(): boolean {
    return this.landmarker !== null && !this.switchingDelegate;
  }

  async init(options: HandTrackerInitOptions = {}): Promise<'GPU' | 'CPU'> {
    if (options.onDelegateFallback) {
      this.onDelegateFallback = options.onDelegateFallback;
    }
    if (this.landmarker && (!options.preferredDelegate || options.preferredDelegate === this.delegate)) {
      return this.delegate;
    }
    options.onStatus?.('Đang tải bộ nhận diện bàn tay MediaPipe...');

    if (!this.visionFileset) {
      this.visionFileset = await this.loadVisionFileset();
    }
    if (!this.resolvedModelUrl) {
      this.resolvedModelUrl = await this.resolveModelPath();
    }

    const wantCpu = options.preferredDelegate === 'CPU';
    if (wantCpu) {
      await this.createLandmarker('CPU');
      return this.delegate;
    }

    try {
      await this.createLandmarker('GPU');
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      options.onStatus?.('Đang chuyển sang chế độ CPU tương thích mọi thiết bị...');
      await this.createLandmarker('CPU');
    }

    return this.delegate;
  }

  private async createLandmarker(delegate: 'GPU' | 'CPU'): Promise<void> {
    if (!this.visionFileset || !this.resolvedModelUrl) {
      throw new Error('MediaPipe fileset not loaded');
    }
    const prev = this.landmarker;
    this.landmarker = null;
    if (prev) {
      try {
        prev.close();
      } catch {
        // ignore close errors
      }
    }

    this.landmarker = await HandLandmarker.createFromOptions(this.visionFileset, {
      baseOptions: {
        modelAssetPath: this.resolvedModelUrl,
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.42,
      minHandPresenceConfidence: 0.42,
      minTrackingConfidence: 0.42,
    });
    this.delegate = delegate;
    this.lastTimestampMs = 0;
    this.consecutiveRuntimeErrors = 0;
    this.lastError = null;
  }

  async switchDelegate(target: 'GPU' | 'CPU'): Promise<'GPU' | 'CPU'> {
    if (this.switchingDelegate) return this.delegate;
    if (this.landmarker && this.delegate === target) return this.delegate;

    this.switchingDelegate = true;
    try {
      if (!this.visionFileset) {
        this.visionFileset = await this.loadVisionFileset();
      }
      if (!this.resolvedModelUrl) {
        this.resolvedModelUrl = await this.resolveModelPath();
      }
      await this.createLandmarker(target);
      this.smoother.reset();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      if (target === 'GPU') {
        await this.createLandmarker('CPU');
      }
    } finally {
      this.switchingDelegate = false;
    }
    return this.delegate;
  }

  private async loadVisionFileset() {
    try {
      const check = await fetch(`${LOCAL_WASM_PATH}/vision_wasm_internal.js`, { method: 'HEAD' });
      if (check.ok) {
        return await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);
      }
    } catch {
      // Fallback to CDN below.
    }
    return FilesetResolver.forVisionTasks(CDN_WASM_PATH);
  }

  private async resolveModelPath(): Promise<string> {
    try {
      const check = await fetch(LOCAL_MODEL_PATH, { method: 'HEAD' });
      if (check.ok) return LOCAL_MODEL_PATH;
    } catch {
      // Fallback to CDN below.
    }
    return CDN_MODEL_PATH;
  }

  detect(
    video: HTMLVideoElement,
    nowMs: number,
    canvasW: number,
    canvasH: number,
    mirror = true,
  ): TrackedHand[] {
    if (
      !this.landmarker ||
      this.switchingDelegate ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0 ||
      video.paused
    ) {
      return [];
    }

    const videoW = video.videoWidth;
    const videoH = video.videoHeight;
    const aspectRatio = videoW / videoH;

    // Copy current video frame into a compact 2D canvas to avoid ANGLE D3D11 WebGL video texture crashes.
    const targetW = Math.min(MAX_INPUT_WIDTH, videoW);
    const targetH = Math.max(1, Math.round(targetW / aspectRatio));
    if (this.inputCanvas.width !== targetW || this.inputCanvas.height !== targetH) {
      this.inputCanvas.width = targetW;
      this.inputCanvas.height = targetH;
    }

    let source: HTMLCanvasElement | HTMLVideoElement = video;
    if (this.inputCtx) {
      this.inputCtx.drawImage(video, 0, 0, targetW, targetH);
      source = this.inputCanvas;
    }

    // Strictly monotonic integer timestamp required by MediaPipe Tasks Vision VIDEO mode.
    const ts = Math.max(this.lastTimestampMs + 1, Math.floor(nowMs));
    this.lastTimestampMs = ts;

    const t0 = performance.now();
    let result: ReturnType<HandLandmarker['detectForVideo']>;
    try {
      result = this.landmarker.detectForVideo(source, ts);
      this.consecutiveRuntimeErrors = 0;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      this.consecutiveRuntimeErrors++;
      if (this.delegate === 'GPU' && !this.switchingDelegate) {
        void this.switchDelegate('CPU').then((next) => {
          this.onDelegateFallback?.(next, msg);
        });
      }
      return [];
    }
    this.lastInferenceMs = performance.now() - t0;

    if (!result.landmarks || result.landmarks.length === 0) {
      this.smoother.prune(ts, 260);
      return [];
    }

    const hands: TrackedHand[] = [];
    for (let i = 0; i < result.landmarks.length; i++) {
      const raw = result.landmarks[i] as NormalizedLandmark[];
      const rawLabel = result.handednesses?.[i]?.[0]?.categoryName;
      const handedness: 'Left' | 'Right' = rawLabel === 'Left' ? 'Left' : 'Right';
      const handKey = `${handedness}_${i}`;
      const smoothed = this.smoother.smooth(handKey, raw, ts);

      const screenLandmarks = smoothed.map((lm) =>
        mapLandmarkToCanvas(lm, videoW, videoH, canvasW, canvasH, mirror),
      );
      const palmCenter: ScreenPoint = {
        x:
          (screenLandmarks[0].x +
            screenLandmarks[5].x +
            screenLandmarks[9].x +
            screenLandmarks[13].x +
            screenLandmarks[17].x) /
          5,
        y:
          (screenLandmarks[0].y +
            screenLandmarks[5].y +
            screenLandmarks[9].y +
            screenLandmarks[13].y +
            screenLandmarks[17].y) /
          5,
      };
      const fingers = detectFingerStates(smoothed, aspectRatio);
      const pinchDistanceNorm = getPinchDistanceNorm(smoothed, aspectRatio);

      hands.push({
        id: i,
        handedness,
        landmarks: smoothed,
        screenLandmarks,
        fingers,
        palmCenter,
        palmSize: getPalmSize(smoothed, aspectRatio),
        aspectRatio,
        pinchDistanceNorm,
        isPinching: pinchDistanceNorm < 0.36,
      });
    }

    this.smoother.prune(ts, 450);
    return hands;
  }

  getRuntimeErrorCount(): number {
    return this.consecutiveRuntimeErrors;
  }

  reset(): void {
    this.smoother.reset();
    this.lastTimestampMs = 0;
  }

  dispose(): void {
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // ignore close errors
      }
      this.landmarker = null;
    }
    this.reset();
  }
}
