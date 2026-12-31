import type { OpenCvStatus } from './types';

export interface OpenCvMetrics {
  status: OpenCvStatus;
  brightness: number;
  isLowLight: boolean;
  motionEnergy: number;
  edgeCanvas: HTMLCanvasElement | null;
}

const ROI_W = 160;
const ROI_H = 120;

// Runs OpenCV.js inside a classic Web Worker so 10MB WASM compilation never blocks
// the main UI thread or collides with MediaPipe's WebGL/WASM context.
const OPENCV_WORKER_SOURCE = `
  var cvRef = null;
  var matSrc = null, matGray = null, matPrevGray = null, matDiff = null;
  var matThresh = null, matBlur = null, matEdges = null, matMean = null, matStd = null;
  var hasPrev = false;
  var ready = false;
  var W = ${ROI_W};
  var H = ${ROI_H};

  function cleanupMats() {
    var list = [matSrc, matGray, matPrevGray, matDiff, matThresh, matBlur, matEdges, matMean, matStd];
    for (var i = 0; i < list.length; i++) {
      try { if (list[i]) list[i].delete(); } catch (e) {}
    }
    matSrc = matGray = matPrevGray = matDiff = matThresh = matBlur = matEdges = matMean = matStd = null;
    hasPrev = false;
  }

  function initMats(cv) {
    try {
      cvRef = cv;
      matSrc = new cv.Mat(H, W, cv.CV_8UC4);
      matGray = new cv.Mat(H, W, cv.CV_8UC1);
      matPrevGray = new cv.Mat(H, W, cv.CV_8UC1);
      matDiff = new cv.Mat(H, W, cv.CV_8UC1);
      matThresh = new cv.Mat(H, W, cv.CV_8UC1);
      matBlur = new cv.Mat(H, W, cv.CV_8UC1);
      matEdges = new cv.Mat(H, W, cv.CV_8UC1);
      matMean = new cv.Mat();
      matStd = new cv.Mat();
      ready = true;
      self.postMessage({ type: 'ready' });
    } catch (err) {
      cleanupMats();
      self.postMessage({ type: 'fallback', reason: String(err) });
    }
  }

  function loadOpenCv() {
    try {
      self.importScripts('https://docs.opencv.org/4.10.0/opencv.js');
      var c = self.cv;
      if (!c) {
        self.postMessage({ type: 'fallback', reason: 'cv global missing' });
        return;
      }
      if (typeof c.Mat === 'function') {
        initMats(c);
      } else if (typeof c.then === 'function') {
        c.then(initMats).catch(function(e) {
          self.postMessage({ type: 'fallback', reason: String(e) });
        });
      } else {
        c.onRuntimeInitialized = function() { initMats(c); };
      }
    } catch (err) {
      self.postMessage({ type: 'fallback', reason: String(err) });
    }
  }

  self.onmessage = function(ev) {
    var msg = ev.data;
    if (!msg) return;
    if (msg.type === 'init') {
      loadOpenCv();
      return;
    }
    if (msg.type === 'dispose') {
      cleanupMats();
      ready = false;
      return;
    }
    if (msg.type === 'frame' && ready && cvRef) {
      try {
        var bytes = new Uint8ClampedArray(msg.buffer);
        matSrc.data.set(bytes);
        cvRef.cvtColor(matSrc, matGray, cvRef.COLOR_RGBA2GRAY);
        cvRef.meanStdDev(matGray, matMean, matStd);
        var brightness = matMean.doubleAt(0, 0);

        var motionEnergy = 0;
        if (hasPrev) {
          cvRef.absdiff(matGray, matPrevGray, matDiff);
          cvRef.threshold(matDiff, matThresh, 24, 255, cvRef.THRESH_BINARY);
          var nonZero = cvRef.countNonZero(matThresh);
          motionEnergy = Math.min(1, nonZero / (W * H * 0.25));
        }
        matGray.copyTo(matPrevGray);
        hasPrev = true;

        var edgeBuffer = null;
        if (msg.edges) {
          cvRef.GaussianBlur(matGray, matBlur, new cvRef.Size(3, 3), 0);
          cvRef.Canny(matBlur, matEdges, 55, 130);
          var out = new Uint8ClampedArray(W * H * 4);
          var src = matEdges.data;
          for (var i = 0; i < src.length; i++) {
            if (src[i] > 128) {
              var p = i * 4;
              out[p] = 245;
              out[p + 1] = 208;
              out[p + 2] = 138;
              out[p + 3] = 155;
            }
          }
          edgeBuffer = out.buffer;
        }

        if (edgeBuffer) {
          self.postMessage(
            { type: 'result', brightness: Math.round(brightness), motionEnergy: motionEnergy, edgeBuffer: edgeBuffer },
            [edgeBuffer]
          );
        } else {
          self.postMessage({ type: 'result', brightness: Math.round(brightness), motionEnergy: motionEnergy, edgeBuffer: null });
        }
      } catch (err) {
        self.postMessage({ type: 'error', reason: String(err) });
      }
    }
  };
`;

export class OpenCvAnalyzer {
  private roiCanvas: HTMLCanvasElement;
  private roiCtx: CanvasRenderingContext2D | null;
  private edgeCanvas: HTMLCanvasElement;
  private edgeCtx: CanvasRenderingContext2D | null;
  private prevGrayData: Uint8Array | null = null;
  private hasPrevJs = false;

  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private workerReady = false;
  private workerInFlight = false;
  private workerInitTimer: number | null = null;

  private status: OpenCvStatus = 'idle';
  private enabled = true;
  private edgesEnabled = false;
  private loadStarted = false;
  private lastProcessMs = 0;

  private metrics: OpenCvMetrics = {
    status: 'idle',
    brightness: 128,
    isLowLight: false,
    motionEnergy: 0,
    edgeCanvas: null,
  };

  constructor() {
    this.roiCanvas = document.createElement('canvas');
    this.roiCanvas.width = ROI_W;
    this.roiCanvas.height = ROI_H;
    this.roiCtx = this.roiCanvas.getContext('2d', { willReadFrequently: true });

    this.edgeCanvas = document.createElement('canvas');
    this.edgeCanvas.width = ROI_W;
    this.edgeCanvas.height = ROI_H;
    this.edgeCtx = this.edgeCanvas.getContext('2d');
  }

  getStatus(): OpenCvStatus {
    return this.status;
  }

  getMetrics(): OpenCvMetrics {
    return this.metrics;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.status = 'disabled';
      this.metrics.status = 'disabled';
      this.metrics.edgeCanvas = null;
    } else if (this.workerReady) {
      this.status = 'ready';
      this.metrics.status = 'ready';
    } else {
      this.startLoading();
    }
  }

  setEdgesEnabled(enabled: boolean): void {
    this.edgesEnabled = enabled;
    if (!enabled) {
      this.metrics.edgeCanvas = null;
    }
  }

  startLoading(): void {
    if (this.loadStarted || !this.enabled || typeof Worker === 'undefined') return;
    this.loadStarted = true;
    this.status = 'loading';
    this.metrics.status = 'loading';

    try {
      const blob = new Blob([OPENCV_WORKER_SOURCE], { type: 'text/javascript' });
      this.workerUrl = URL.createObjectURL(blob);
      this.worker = new Worker(this.workerUrl, { type: 'classic' });

      this.workerInitTimer = window.setTimeout(() => {
        if (!this.workerReady) {
          this.status = 'fallback';
          this.metrics.status = 'fallback';
        }
      }, 15000);

      this.worker.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as {
          type: string;
          brightness?: number;
          motionEnergy?: number;
          edgeBuffer?: ArrayBuffer | null;
        };
        if (!msg) return;
        if (msg.type === 'ready') {
          this.workerReady = true;
          if (this.workerInitTimer !== null) {
            window.clearTimeout(this.workerInitTimer);
            this.workerInitTimer = null;
          }
          if (this.enabled) {
            this.status = 'ready';
            this.metrics.status = 'ready';
          }
        } else if (msg.type === 'fallback') {
          this.workerReady = false;
          if (this.workerInitTimer !== null) {
            window.clearTimeout(this.workerInitTimer);
            this.workerInitTimer = null;
          }
          if (this.enabled) {
            this.status = 'fallback';
            this.metrics.status = 'fallback';
          }
        } else if (msg.type === 'error') {
          this.workerInFlight = false;
        } else if (msg.type === 'result') {
          this.workerInFlight = false;
          const brightness = msg.brightness ?? this.metrics.brightness;
          const motionEnergy = msg.motionEnergy ?? this.metrics.motionEnergy;

          if (this.edgesEnabled && msg.edgeBuffer && this.edgeCtx) {
            const arr = new Uint8ClampedArray(msg.edgeBuffer);
            const imgData = new ImageData(arr, ROI_W, ROI_H);
            this.edgeCtx.putImageData(imgData, 0, 0);
          }

          this.metrics = {
            status: this.enabled ? 'ready' : 'disabled',
            brightness,
            isLowLight: brightness < 66,
            motionEnergy,
            edgeCanvas: this.edgesEnabled && msg.edgeBuffer ? this.edgeCanvas : null,
          };
        }
      };

      this.worker.onerror = () => {
        this.workerReady = false;
        this.workerInFlight = false;
        if (this.enabled) {
          this.status = 'fallback';
          this.metrics.status = 'fallback';
        }
      };

      this.worker.postMessage({ type: 'init' });
    } catch {
      this.status = 'fallback';
      this.metrics.status = 'fallback';
    }
  }

  analyze(video: HTMLVideoElement, nowMs: number, intervalMs: number): OpenCvMetrics {
    if (!this.enabled || video.readyState < 2 || video.videoWidth === 0 || !this.roiCtx) {
      return this.metrics;
    }
    if (nowMs - this.lastProcessMs < intervalMs) {
      return this.metrics;
    }
    this.lastProcessMs = nowMs;

    // Draw mirrored tiny frame so edge overlay aligns naturally with mirrored camera.
    this.roiCtx.save();
    this.roiCtx.scale(-1, 1);
    this.roiCtx.drawImage(video, -ROI_W, 0, ROI_W, ROI_H);
    this.roiCtx.restore();

    const imageData = this.roiCtx.getImageData(0, 0, ROI_W, ROI_H);

    if (this.worker && this.workerReady && this.status === 'ready') {
      if (!this.workerInFlight) {
        this.workerInFlight = true;
        const copy = new Uint8ClampedArray(imageData.data);
        try {
          this.worker.postMessage(
            { type: 'frame', buffer: copy.buffer, edges: this.edgesEnabled },
            [copy.buffer],
          );
        } catch {
          this.workerInFlight = false;
          this.runJsFallback(imageData);
        }
      }
    } else {
      this.runJsFallback(imageData);
    }

    return this.metrics;
  }

  private runJsFallback(imageData: ImageData): void {
    const data = imageData.data;
    const pixelCount = ROI_W * ROI_H;
    if (!this.prevGrayData || this.prevGrayData.length !== pixelCount) {
      this.prevGrayData = new Uint8Array(pixelCount);
    }

    let lumSum = 0;
    let changed = 0;
    const hasPrev = this.hasPrevJs;
    for (let i = 0; i < pixelCount; i++) {
      const p = i * 4;
      const g = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      lumSum += g;
      if (hasPrev && Math.abs(g - this.prevGrayData[i]) > 24) {
        changed++;
      }
      this.prevGrayData[i] = g;
    }
    this.hasPrevJs = true;

    const brightness = lumSum / pixelCount;
    const motionEnergy = Math.min(1, changed / (pixelCount * 0.25));

    if (this.edgesEnabled && this.edgeCtx) {
      const out = this.edgeCtx.createImageData(ROI_W, ROI_H);
      const dst = out.data;
      const gArr = this.prevGrayData;
      for (let y = 1; y < ROI_H - 1; y++) {
        for (let x = 1; x < ROI_W - 1; x++) {
          const idx = y * ROI_W + x;
          const gx = Math.abs(gArr[idx + 1] - gArr[idx - 1]);
          const gy = Math.abs(gArr[idx + ROI_W] - gArr[idx - ROI_W]);
          if (gx + gy > 46) {
            const p = idx * 4;
            dst[p] = 245;
            dst[p + 1] = 208;
            dst[p + 2] = 138;
            dst[p + 3] = 125;
          }
        }
      }
      this.edgeCtx.putImageData(out, 0, 0);
      this.metrics.edgeCanvas = this.edgeCanvas;
    } else {
      this.metrics.edgeCanvas = null;
    }

    this.metrics = {
      status: this.status === 'loading' ? 'loading' : 'fallback',
      brightness: Math.round(brightness),
      isLowLight: brightness < 66,
      motionEnergy,
      edgeCanvas: this.edgesEnabled ? this.edgeCanvas : null,
    };
  }

  dispose(): void {
    if (this.workerInitTimer !== null) {
      window.clearTimeout(this.workerInitTimer);
      this.workerInitTimer = null;
    }
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'dispose' });
      } catch {
        // ignore
      }
      this.worker.terminate();
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    this.workerReady = false;
    this.workerInFlight = false;
    this.prevGrayData = null;
    this.hasPrevJs = false;
  }
}
