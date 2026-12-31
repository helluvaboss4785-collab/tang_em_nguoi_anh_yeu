import './style.css';
import {
  FINGER_LABELS,
  GESTURE_MAP,
  GESTURES,
} from './config/gestures';
import { loadGiftConfigFromLocation } from './config/giftConfig';
import { ParticleEngine, type HandVisualStyle } from './effects/particleEngine';
import { SoundEngine } from './effects/soundEngine';
import { GESTURE_SVGS } from './ui/guideIcons';
import { LoveLetterModal } from './ui/loveLetterModal';
import { ShareStudioModal } from './ui/shareStudio';
import { GestureTemporalTracker } from './vision/gestureClassifier';
import { HandTrackerService } from './vision/handTracker';
import { HeartDrawTracker, type HeartDrawSnapshot } from './vision/heartDrawTracker';
import { OpenCvAnalyzer } from './vision/opencvAnalyzer';
import { PerfManager } from './vision/perfManager';
import type {
  FingerName,
  GestureId,
  GiftConfig,
  TierOverride,
  TrackedHand,
} from './vision/types';

type AppMode = 'welcome' | 'camera' | 'demo';

const { config: initialGift, isPersonalized } = loadGiftConfigFromLocation();
let giftConfig: GiftConfig = initialGift;
let mode: AppMode = 'welcome';
let running = false;
let rafId = 0;
let lastFrameMs = 0;
let lastInferenceMs = 0;
let lastTelemetryUpdateMs = 0;
let lastCountdownSpoken: number | null = null;
let stream: MediaStream | null = null;
let showSkeleton = true;
let lowLightBoostEnabled = true;
let showFpsPill = false;
let selectedGuideGesture: GestureId = GESTURES[0].id;
let currentStepIndex = 0;
let wrongGestureToastMs = 0;
let toastTimer = 0;
let isPointerDrawing = false;
let lastSparkleSoundMs = 0;
let cachedHands: TrackedHand[] = [];
const unlockedGestures = new Set<GestureId>();

// DOM refs
const videoEl = document.getElementById('camera-video') as HTMLVideoElement;
const canvasEl = document.getElementById('fx-canvas') as HTMLCanvasElement;
const ctx = canvasEl.getContext('2d')!;
const welcomeScreen = document.getElementById('welcome-screen') as HTMLElement;
const hudTop = document.getElementById('hud-top') as HTMLElement;
const hudBottom = document.getElementById('hud-bottom') as HTMLElement;
const hudTitle = document.getElementById('hud-title') as HTMLElement;
const hudSubtitle = document.getElementById('hud-subtitle') as HTMLElement;
const welcomeTitle = document.getElementById('welcome-title') as HTMLElement;
const welcomeYear = document.getElementById('welcome-year') as HTMLElement;
const welcomeTo = document.getElementById('welcome-to') as HTMLElement;
const welcomeBadge = document.getElementById('welcome-badge-text') as HTMLElement;
const cameraErrorEl = document.getElementById('camera-error') as HTMLElement;
const loadingStatusEl = document.getElementById('loading-status') as HTMLElement;
const progressBtn = document.getElementById('btn-open-letter') as HTMLButtonElement;
const progressText = document.getElementById('progress-text') as HTMLElement;
const demoBar = document.getElementById('demo-bar') as HTMLElement;
const demoButtons = document.getElementById('demo-buttons') as HTMLElement;
const missionIcon = document.getElementById('mission-icon') as HTMLElement;
const missionStep = document.getElementById('mission-step') as HTMLElement;
const missionName = document.getElementById('mission-name') as HTMLElement;
const missionInstruction = document.getElementById('mission-instruction') as HTMLElement;
const fingerChips = Array.from(document.querySelectorAll('.finger-chip')) as HTMLElement[];
const guideDrawer = document.getElementById('guide-drawer') as HTMLElement;
const guideList = document.getElementById('guide-list') as HTMLElement;
const settingsPanel = document.getElementById('settings-panel') as HTMLElement;
const lowLightPill = document.getElementById('low-light-pill') as HTMLElement;
const fpsMiniPill = document.getElementById('fps-mini-pill') as HTMLElement;
const handStatusPill = document.getElementById('hand-status-pill') as HTMLElement;
const handStatusText = document.getElementById('hand-status-text') as HTMLElement;
const delegateSelect = document.getElementById('delegate-select') as HTMLSelectElement;
const handStyleSelect = document.getElementById('hand-style-select') as HTMLSelectElement;
const toastEl = document.getElementById('toast') as HTMLElement;
const btnStartCamera = document.getElementById('btn-start-camera') as HTMLButtonElement;
const btnStartDemo = document.getElementById('btn-start-demo') as HTMLButtonElement;
const btnShareWelcome = document.getElementById('btn-share-welcome') as HTMLButtonElement;
const btnSoundOn = document.getElementById('icon-sound-on') as unknown as SVGElement;
const btnSoundOff = document.getElementById('icon-sound-off') as unknown as SVGElement;

const teleFps = document.getElementById('tele-fps') as HTMLElement;
const teleDelegate = document.getElementById('tele-delegate') as HTMLElement;
const teleOpencv = document.getElementById('tele-opencv') as HTMLElement;
const teleBright = document.getElementById('tele-bright') as HTMLElement;

// Services
const sound = new SoundEngine();
sound.attachBgm(document.getElementById('bgm-audio') as HTMLAudioElement | null);
const perf = new PerfManager((tierCfg) => {
  particles.setCapacity(tierCfg.maxParticles, tierCfg.sparklerPoints);
  resizeCanvas();
  showToast(`Tự điều chỉnh hiệu năng: ${tierCfg.label}`);
});
const particles = new ParticleEngine(
  perf.getConfig().maxParticles,
  perf.getConfig().sparklerPoints,
  (kind) => {
    if (kind === 'launch') sound.playRocketLaunch();
    else if (kind === 'crackle') sound.playCrackle();
    else if (kind === 'big') sound.playFirework(true);
    else sound.playFirework(false);
  },
);
const tracker = new HandTrackerService();
const classifier = new GestureTemporalTracker();
const heartDraw = new HeartDrawTracker(window.innerWidth, window.innerHeight);
const opencv = new OpenCvAnalyzer();

const letterModal = new LoveLetterModal(document.getElementById('app')!, {
  onSavePhoto: saveKeepsakePhoto,
  onExplode: () => {
    sound.playFirework(true);
    sound.playCrackle();
  },
  onClose: () => {
    particles.spawnFireworkBurst(viewWidth * 0.5, viewHeight * 0.28, 0.9);
  },
});

const shareStudio = new ShareStudioModal(document.getElementById('app')!, {
  onApply: (nextCfg) => {
    giftConfig = nextCfg;
    applyGiftCopy();
  },
  onToast: (msg) => showToast(msg),
});

let viewWidth = window.innerWidth;
let viewHeight = window.innerHeight;

function showToast(message: string, durationMs = 2800): void {
  if (letterModal.getOpenState()) return;
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.add('hidden');
  }, durationMs);
}

function escapeText(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function applyGiftCopy(): void {
  const headlineWithoutYear = giftConfig.headline.replace(/\s*20\d{2}\s*/g, ' ').replace(/\s+/g, ' ').trim();
  document.title = `${giftConfig.headline} • Gửi ${giftConfig.toName}`;
  welcomeBadge.textContent = isPersonalized
    ? `Quà từ ${giftConfig.fromName}`
    : `Quà đầu năm`;
  welcomeTitle.textContent = headlineWithoutYear || 'Chúc Mừng Năm Mới';
  welcomeYear.textContent = String(giftConfig.year);
  welcomeTo.innerHTML = `Gửi <strong>${escapeText(giftConfig.toName)}</strong> từ <strong>${escapeText(giftConfig.fromName)}</strong>`;
  hudTitle.innerHTML = `Năm Mới <span class="hud-year-badge">${giftConfig.year}</span>`;
  hudSubtitle.textContent = `Gửi ${giftConfig.toName}`;
  if (isPersonalized) {
    btnShareWelcome.textContent = 'Tạo lại link khác để gửi tiếp';
  }
}

function resizeCanvas(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, perf.getConfig().dprCap);
  viewWidth = window.innerWidth;
  viewHeight = window.innerHeight;
  canvasEl.width = Math.max(1, Math.round(viewWidth * dpr));
  canvasEl.height = Math.max(1, Math.round(viewHeight * dpr));
  canvasEl.style.width = `${viewWidth}px`;
  canvasEl.style.height = `${viewHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  particles.resize(viewWidth, viewHeight);
  heartDraw.resize(viewWidth, viewHeight);
}

function renderMissionCard(gestureId: GestureId): void {
  const g = GESTURE_MAP[gestureId];
  missionIcon.innerHTML = GESTURE_SVGS[gestureId];
  if (currentStepIndex >= GESTURES.length) {
    missionStep.textContent = 'Hoàn thành 7/7';
    missionName.textContent = 'Chơi tự do';
    missionInstruction.textContent = 'Bạn đã mở hết 7 bước. Giờ có thể làm bất kỳ cử chỉ nào để bắn pháo hoa lại nhé.';
    return;
  }
  missionStep.textContent = `Bước ${g.order}/7`;
  missionName.textContent = g.name;
  missionInstruction.textContent = g.instruction;
}

function getRequiredGesture(): GestureId | null {
  return currentStepIndex < GESTURES.length ? GESTURES[currentStepIndex].id : null;
}

function isStepUnlocked(index: number): boolean {
  return index <= currentStepIndex;
}

function resetSequence(): void {
  currentStepIndex = 0;
  unlockedGestures.clear();
  classifier.reset();
  heartDraw.reset();
  selectedGuideGesture = GESTURES[0].id;
  renderMissionCard(selectedGuideGesture);
  updateProgressUI();
  showToast('Đã đặt lại về Bước 1/7. Bắt đầu bằng xòe 5 ngón tay nhé.');
}

function updateProgressUI(): void {
  const doneCount = unlockedGestures.size;
  progressText.textContent = `${doneCount}/7`;

  const letterUnlocked = currentStepIndex >= GESTURES.length - 1 || unlockedGestures.has('two_hand_heart');
  progressBtn.classList.toggle('is-unlocked', letterUnlocked);
  progressBtn.title = letterUnlocked
    ? 'Đã mở khóa thư năm mới! Chạm để đọc.'
    : `Hoàn thành lần lượt 7 bước để mở thư (đang ở bước ${Math.min(currentStepIndex + 1, 7)}/7).`;

  renderGuideList();
  renderDemoButtons();
}

function renderGuideList(): void {
  guideList.innerHTML = GESTURES.map((g, idx) => {
    const isDone = unlockedGestures.has(g.id);
    const isCurrent = idx === currentStepIndex;
    const isLocked = !isStepUnlocked(idx);
    const statusLabel = isDone ? '✓' : isCurrent ? 'Đang mở' : '🔒';
    return `
      <button
        type="button"
        class="guide-item ${isCurrent ? 'is-active' : ''} ${isDone ? 'is-done' : ''} ${isLocked ? 'is-locked' : ''}"
        data-gesture="${g.id}"
        data-step-idx="${idx}"
      >
        <div class="guide-item-icon">${GESTURE_SVGS[g.id]}</div>
        <div>
          <div class="guide-item-title">${g.order}. ${g.name}</div>
          <div class="guide-item-effect">${g.effectTitle}</div>
          <div class="guide-item-desc">${g.instruction}</div>
        </div>
        <div class="guide-status">${statusLabel}</div>
      </button>
    `;
  }).join('');

  guideList.querySelectorAll('.guide-item').forEach((el) => {
    el.addEventListener('click', () => {
      const target = el as HTMLElement;
      const id = target.dataset.gesture as GestureId;
      const idx = Number.parseInt(target.dataset.stepIdx ?? '0', 10);
      if (!isStepUnlocked(idx)) {
        const req = getRequiredGesture();
        if (req) {
          showToast(`Làm xong Bước ${GESTURE_MAP[req].order}: ${GESTURE_MAP[req].name} trước đã nhé.`);
        }
        return;
      }
      selectedGuideGesture = id;
      renderMissionCard(id);
      if (mode === 'demo') {
        executeGesture(id, { x: viewWidth * 0.5, y: viewHeight * 0.44 });
      }
      renderGuideList();
    });
  });
}

function renderDemoButtons(): void {
  demoButtons.innerHTML = GESTURES.map((g, idx) => {
    const isDone = unlockedGestures.has(g.id);
    const isCurrent = idx === currentStepIndex;
    const isLocked = !isStepUnlocked(idx);
    return `
      <button
        type="button"
        class="demo-chip ${isDone ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''} ${isLocked ? 'is-locked' : ''}"
        data-demo-gesture="${g.id}"
        ${isLocked ? 'disabled aria-disabled="true"' : ''}
      >
        ${isLocked ? '🔒 ' : ''}${g.demoButtonLabel}${isDone ? ' ✓' : ''}
      </button>
    `;
  }).join('');

  demoButtons.querySelectorAll('[data-demo-gesture]').forEach((el) => {
    el.addEventListener('click', () => {
      const btn = el as HTMLButtonElement;
      if (btn.disabled) return;
      const id = btn.dataset.demoGesture as GestureId;
      sound.unlock();
      selectedGuideGesture = id;
      if (id === 'index_point' && getRequiredGesture() === 'index_point') {
        if (heartDraw.getPhase() === 'draw') {
          const snap = heartDraw.completeDrawOutline();
          sound.playLuckyChime();
          particles.spawnHeartBurst(snap.center.x, snap.center.y, 14, 'Giờ đưa tay vào giữa trái tim nhé!');
          missionName.textContent = 'Đưa tay vào giữa trái tim';
          missionInstruction.textContent = 'Chạm / giữ chuột vào vòng tròn giữa trái tim (hoặc bấm nút 3 thêm lần nữa) để mở bước Bắn tim.';
        } else {
          const snap = heartDraw.completeCenterHold();
          executeGesture('index_point', snap.center);
        }
        return;
      }
      executeGesture(id, { x: viewWidth * 0.5, y: viewHeight * 0.42 });
    });
  });
}

function updateFingerChips(hand: TrackedHand | null): void {
  for (const chip of fingerChips) {
    const key = chip.dataset.finger as FingerName;
    const isUp = hand ? hand.fingers[key] : false;
    chip.classList.toggle('is-up', isUp);
    chip.title = `${FINGER_LABELS[key]}: ${isUp ? 'Đang mở' : 'Đang gập'}`;
  }
}

function executeGesture(id: GestureId, center: { x: number; y: number } | null): void {
  particles.triggerGestureEffect(id, center, giftConfig);

  switch (id) {
    case 'open_palm':
      sound.playFirework(false);
      break;
    case 'peace':
      sound.playLuckyChime();
      break;
    case 'index_point':
      if (performance.now() - lastSparkleSoundMs > 220) {
        lastSparkleSoundMs = performance.now();
        sound.playSparkle();
      }
      break;
    case 'pinch_heart':
      sound.playHeartPop();
      break;
    case 'iloveyou':
      sound.playHeartPop();
      sound.playLuckyChime();
      break;
    case 'fist_charge':
      sound.playFirework(true);
      break;
    case 'two_hand_heart':
      sound.playLoveLetterFanfare();
      window.setTimeout(() => {
        if (!letterModal.getOpenState()) {
          toastEl.classList.add('hidden');
          letterModal.open(giftConfig);
        }
      }, 420);
      break;
  }

  const requiredGesture = getRequiredGesture();
  if (requiredGesture && id === requiredGesture) {
    unlockedGestures.add(id);
    currentStepIndex = Math.min(GESTURES.length, currentStepIndex + 1);
    const nextGesture = getRequiredGesture();
    if (nextGesture === 'index_point') {
      heartDraw.start();
    } else if (id === 'pinch_heart') {
      // Only dismiss/explode the drawn heart AFTER the user actually performs pinch_heart!
      if (heartDraw.getPhase() === 'ready_pinch') {
        const c = heartDraw.getCenter();
        particles.spawnShell('heart', c.x, c.y, 1.25, true);
        particles.spawnHeartBurst(c.x, c.y, 32, 'Bắn tim thành công!');
      }
      heartDraw.markPinchCompleted();
      heartDraw.reset();
    }
    if (nextGesture) {
      selectedGuideGesture = nextGesture;
      if (nextGesture === 'index_point') {
        showToast('Xong bước 2! Giờ vẽ theo viền trái tim bằng 1 ngón trỏ nhé.');
      } else if (nextGesture === 'pinch_heart') {
        showToast('Tuyệt! Giờ mới được Bắn tim — chụm ngón cái và ngón trỏ nhé.');
      } else if (nextGesture === 'two_hand_heart') {
        showToast('Xong bước 6! Giờ ghép tim hai tay để mở thư năm mới 2027 nhé.');
      } else {
        showToast(`Xong bước ${GESTURE_MAP[id].order}! Tiếp theo: ${GESTURE_MAP[nextGesture].name}`);
      }
    } else {
      showToast('Bạn đã hoàn thành đủ 7 bước! Giờ có thể làm tự do nhé.');
    }
    renderMissionCard(selectedGuideGesture);
    updateProgressUI();
  }
}

function saveKeepsakePhoto(): void {
  const dataUrl = particles.captureKeepsake(
    mode === 'camera' ? videoEl : null,
    canvasEl,
    giftConfig,
    mode !== 'camera',
  );
  if (!dataUrl) {
    showToast('Chưa chụp được ảnh, thử lại nhé!');
    return;
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `chuc-mung-nam-moi-${giftConfig.year}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast('Đã lưu ảnh kỷ niệm Năm Mới!');
}

function stopCamera(): void {
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  videoEl.srcObject = null;
  videoEl.classList.add('hidden');
}

function enterHud(nextMode: 'camera' | 'demo'): void {
  mode = nextMode;
  welcomeScreen.classList.add('hidden');
  hudTop.classList.remove('hidden');
  hudBottom.classList.remove('hidden');
  demoBar.classList.toggle('hidden', nextMode !== 'demo');
  renderMissionCard(selectedGuideGesture);
  updateProgressUI();
  startLoop();

  // Gentle opening firework greeting.
  particles.spawnFireworkBurst(viewWidth * 0.5, viewHeight * 0.32, 0.9);
}

async function startCameraMode(): Promise<void> {
  sound.unlock();
  sound.startBgm();
  cameraErrorEl.classList.add('hidden');
  loadingStatusEl.classList.remove('hidden');
  loadingStatusEl.textContent = 'Đang xin quyền truy cập camera...';
  btnStartCamera.disabled = true;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    loadingStatusEl.classList.add('hidden');
    btnStartCamera.disabled = false;
    cameraErrorEl.classList.remove('hidden');
    cameraErrorEl.textContent =
      'Trình duyệt này chưa hỗ trợ camera (hoặc trang chưa chạy qua HTTPS). Bạn có thể bấm "Thử Trước Không Cần Camera" để trải nghiệm ngay.';
    return;
  }

  try {
    const cfg = perf.getConfig();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: cfg.videoWidth },
        height: { ideal: cfg.videoHeight },
      },
    });
    videoEl.srcObject = stream;
    videoEl.playsInline = true;
    videoEl.muted = true;
    videoEl.setAttribute('playsinline', '');
    await videoEl.play();
    videoEl.classList.remove('hidden');

    const usedDelegate = await tracker.init({
      onStatus: (msg) => {
        loadingStatusEl.textContent = msg;
      },
      onDelegateFallback: (next) => {
        delegateSelect.value = next;
        showToast('Đã tự chuyển sang chế độ CPU để nhận diện bàn tay ổn định hơn.');
      },
      preferredDelegate: delegateSelect.value === 'CPU' ? 'CPU' : 'GPU',
    });
    delegateSelect.value = usedDelegate;

    // Load OpenCV.js asynchronously after camera & MediaPipe are already live.
    opencv.startLoading();

    loadingStatusEl.classList.add('hidden');
    btnStartCamera.disabled = false;
    enterHud('camera');
    showToast('Camera đã sẵn sàng! Đưa tay lên trước ống kính nhé.');
  } catch (err) {
    stopCamera();
    loadingStatusEl.classList.add('hidden');
    btnStartCamera.disabled = false;
    cameraErrorEl.classList.remove('hidden');

    const msg = err instanceof Error ? err.message : String(err);
    if (/Permission|NotAllowed|denied/i.test(msg)) {
      cameraErrorEl.textContent =
        'Bạn đã từ chối quyền camera. Hãy chạm vào biểu tượng ổ khóa trên thanh địa chỉ → Cho phép Camera rồi thử lại, hoặc chọn "Thử Trước Không Cần Camera".';
    } else if (/NotFound|DevicesNotFound/i.test(msg)) {
      cameraErrorEl.textContent =
        'Không tìm thấy camera trên thiết bị này. Hãy thử cắm webcam hoặc chọn "Thử Trước Không Cần Camera".';
    } else {
      cameraErrorEl.textContent = `Không khởi động được camera (${msg}). Bạn vẫn có thể chọn "Thử Trước Không Cần Camera" để xem đầy đủ hiệu ứng.`;
    }
  }
}

function startDemoMode(): void {
  sound.unlock();
  sound.startBgm();
  stopCamera();
  classifier.reset();
  cachedHands = [];
  updateFingerChips(null);
  enterHud('demo');
  showToast('Chế độ Demo: bấm nút cử chỉ hoặc kéo chuột/ngón tay để vẽ sao!');
}

function startLoop(): void {
  if (running) return;
  running = true;
  lastFrameMs = performance.now();
  const loop = (nowMs: number) => {
    if (!running) return;
    rafId = requestAnimationFrame(loop);

    const dt = (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;
    perf.recordFrame(nowMs);

    const tierCfg = perf.getConfig();
    let holdProgress = 0;
    let holdCenter = null;
    let holdLabel: string | null = null;
    let countdownValue: number | null = null;
    let motionEnergy = 0;
    let edgeCanvas: HTMLCanvasElement | null = null;

    if (mode === 'camera' && videoEl.readyState >= 2) {
      if (nowMs - lastInferenceMs >= tierCfg.inferenceIntervalMs) {
        lastInferenceMs = nowMs;
        try {
          cachedHands = tracker.detect(videoEl, nowMs, viewWidth, viewHeight, true);
        } catch {
          cachedHands = [];
        }
      }

      try {
        const cvMetrics = opencv.analyze(videoEl, nowMs, tierCfg.opencvIntervalMs);
        motionEnergy = cvMetrics.motionEnergy;
        edgeCanvas = cvMetrics.edgeCanvas;
        videoEl.classList.toggle('lowlight-boost', lowLightBoostEnabled && cvMetrics.isLowLight);
        lowLightPill.classList.toggle('hidden', !cvMetrics.isLowLight);
      } catch {
        lowLightPill.classList.add('hidden');
      }

      handStatusPill.classList.remove('hidden');
      handStatusPill.classList.toggle('is-detected', cachedHands.length > 0);
      handStatusText.textContent =
        cachedHands.length === 0
          ? 'Đang tìm bàn tay...'
          : `Đã nhận ${cachedHands.length} bàn tay`;

      const required = getRequiredGesture();
      let heartChallenge: HeartDrawSnapshot | null = null;

      if (required === 'index_point') {
        if (heartDraw.getPhase() === 'idle' || heartDraw.getPhase() === 'done') {
          heartDraw.start();
        }
        const firstHand = cachedHands[0] ?? null;
        const phase = heartDraw.getPhase();
        let trackerPoint = null;
        let isDrawingAllowed = false;

        if (firstHand) {
          if (phase === 'draw') {
            // Strictly require ONLY the single index finger (no jumping to middle/ring/pinky)
            const f = firstHand.fingers;
            isDrawingAllowed = f.index && !f.middle && !f.ring && !f.pinky;
            trackerPoint = isDrawingAllowed ? (firstHand.screenLandmarks[8] ?? null) : null;
            if (isDrawingAllowed && trackerPoint) {
              particles.addSparklerPoint(trackerPoint.x, trackerPoint.y);
              if (nowMs - lastSparkleSoundMs > 260) {
                lastSparkleSoundMs = nowMs;
                sound.playSparkle();
              }
            } else if ((f.middle || f.ring || f.pinky) && nowMs - wrongGestureToastMs > 2600) {
              wrongGestureToastMs = nowMs;
              showToast('Chỉ giơ 1 ngón trỏ để vẽ thôi nhé (gập các ngón còn lại).');
            }
          } else if (phase === 'center') {
            // Hand palm center (or index tip) enters the glowing center circle
            const palm = firstHand.palmCenter;
            const tip = firstHand.screenLandmarks[8];
            const c = heartDraw.getCenter();
            if (tip && Math.hypot(tip.x - c.x, tip.y - c.y) < Math.hypot(palm.x - c.x, palm.y - c.y)) {
              trackerPoint = tip;
            } else {
              trackerPoint = palm;
            }
          }
        }

        heartChallenge = heartDraw.update(trackerPoint, nowMs, { isDrawingAllowed });

        if (heartChallenge.justFinishedDraw) {
          sound.playLuckyChime();
          particles.spawnHeartBurst(heartChallenge.center.x, heartChallenge.center.y, 16, 'Giờ đưa tay vào giữa trái tim!');
          missionName.textContent = 'Đưa tay vào giữa trái tim';
          missionInstruction.textContent = 'Di chuyển bàn tay vào đúng vòng tròn ở giữa trái tim vừa vẽ và giữ một chút.';
        } else if (heartChallenge.completedNow) {
          executeGesture('index_point', heartChallenge.center);
          // Keep the drawn heart visible during Step 4 (pinch_heart)!
          heartChallenge = heartDraw.snapshot();
        }
        updateFingerChips(firstHand);
      } else {
        // Keep the drawn heart on screen while waiting for pinch_heart (Step 4)
        if (required === 'pinch_heart' && heartDraw.getPhase() === 'ready_pinch') {
          heartChallenge = heartDraw.snapshot();
        }
        const snapshot = classifier.update(cachedHands, nowMs, required);
        holdProgress = snapshot.holdProgress;
        holdCenter = snapshot.triggerHandCenter;
        holdLabel = snapshot.candidate && (!required || snapshot.candidate === required)
          ? GESTURE_MAP[snapshot.candidate].shortName
          : null;
        countdownValue = snapshot.countdownValue;

        if (required && snapshot.candidate && snapshot.candidate !== required) {
          if (nowMs - wrongGestureToastMs > 2800) {
            wrongGestureToastMs = nowMs;
            showToast(`Hiện đang ở Bước ${GESTURE_MAP[required].order}/7: ${GESTURE_MAP[required].name}`);
          }
        }

        if (countdownValue !== null && countdownValue !== lastCountdownSpoken) {
          lastCountdownSpoken = countdownValue;
          sound.playTick(countdownValue);
        } else if (countdownValue === null) {
          lastCountdownSpoken = null;
        }

        if (countdownValue !== null && holdCenter) {
          particles.spawnChargeStreams(holdCenter.x, holdCenter.y, holdProgress, dt);
        }

        // Free-play sparkler trail after all 7 steps are completed
        if (snapshot.active === 'index_point' && cachedHands.length > 0 && !required) {
          const idxHand = cachedHands.find((h) => h.fingers.index && !h.fingers.middle) ?? cachedHands[0];
          const tip = idxHand.screenLandmarks[8];
          if (tip) {
            particles.addSparklerPoint(tip.x, tip.y);
            if (nowMs - lastSparkleSoundMs > 260) {
              lastSparkleSoundMs = nowMs;
              sound.playSparkle();
            }
          }
        }

        if (snapshot.triggered) {
          executeGesture(snapshot.triggered, snapshot.triggerHandCenter);
        }

        updateFingerChips(cachedHands[0] ?? null);
      }

      particles.update(dt, motionEnergy);
      particles.render(ctx, cachedHands, {
        showSkeleton,
        edgeCanvas,
        holdProgress,
        holdCenter,
        holdLabel,
        countdownValue,
        isDemoMode: false,
        timeSec: nowMs / 1000,
        heartChallenge,
      });
    } else {
      lowLightPill.classList.add('hidden');
      handStatusPill.classList.add('hidden');

      let demoHeartChallenge: HeartDrawSnapshot | null = null;
      if (mode === 'demo' && getRequiredGesture() === 'index_point') {
        if (heartDraw.getPhase() === 'idle') heartDraw.start();
        demoHeartChallenge = heartDraw.update(
          isPointerDrawing ? lastPointerPos : null,
          nowMs,
          { isDrawingAllowed: isPointerDrawing },
        );
        if (demoHeartChallenge.justFinishedDraw) {
          sound.playLuckyChime();
          particles.spawnHeartBurst(demoHeartChallenge.center.x, demoHeartChallenge.center.y, 16, 'Giờ chạm vào giữa trái tim!');
          missionName.textContent = 'Đưa tay vào giữa trái tim';
          missionInstruction.textContent = 'Di chuyển / giữ chuột vào vòng tròn giữa trái tim (hoặc bấm lại nút 3) để mở bước Bắn tim.';
        } else if (demoHeartChallenge.completedNow) {
          executeGesture('index_point', demoHeartChallenge.center);
          demoHeartChallenge = heartDraw.snapshot();
        }
      } else if (mode === 'demo' && getRequiredGesture() === 'pinch_heart' && heartDraw.getPhase() === 'ready_pinch') {
        demoHeartChallenge = heartDraw.snapshot();
      }

      particles.update(dt, motionEnergy);
      particles.render(ctx, cachedHands, {
        showSkeleton,
        edgeCanvas,
        holdProgress,
        holdCenter,
        holdLabel,
        countdownValue,
        isDemoMode: true,
        timeSec: nowMs / 1000,
        heartChallenge: demoHeartChallenge,
      });
    }

    if (nowMs - lastTelemetryUpdateMs >= 450) {
      lastTelemetryUpdateMs = nowMs;
      const fps = perf.getFps();
      const cvMetrics = opencv.getMetrics();
      teleFps.textContent = `${fps} FPS (${tierCfg.tier.toUpperCase()})`;
      teleDelegate.textContent = mode === 'camera' ? tracker.getDelegate() : 'DEMO';
      teleOpencv.textContent =
        cvMetrics.status === 'ready'
          ? 'OpenCV WASM'
          : cvMetrics.status === 'loading'
            ? 'Đang tải...'
            : cvMetrics.status === 'disabled'
              ? 'Đã tắt'
              : 'Nhẹ (JS)';
      teleBright.textContent = mode === 'camera' ? `${cvMetrics.brightness}/255` : 'Demo';
      fpsMiniPill.textContent = `${fps} FPS • ${mode === 'camera' ? tracker.getDelegate() : 'Demo'} • ${tierCfg.tier}`;
    }
  };
  rafId = requestAnimationFrame(loop);
}

let lastPointerPos: { x: number; y: number } | null = null;

// Pointer sparkler trail on canvas (supports tracing & touching the heart center in Demo mode).
canvasEl.addEventListener('pointerdown', (e) => {
  if (mode === 'welcome') return;
  sound.unlock();
  isPointerDrawing = true;
  lastPointerPos = { x: e.clientX, y: e.clientY };
  particles.addSparklerPoint(e.clientX, e.clientY);
});

canvasEl.addEventListener('pointermove', (e) => {
  if (!isPointerDrawing || mode === 'welcome') return;
  lastPointerPos = { x: e.clientX, y: e.clientY };
  particles.addSparklerPoint(e.clientX, e.clientY);
  if (performance.now() - lastSparkleSoundMs > 240) {
    lastSparkleSoundMs = performance.now();
    sound.playSparkle();
  }
});

window.addEventListener('pointerup', () => {
  isPointerDrawing = false;
  lastPointerPos = null;
});

// UI Wiring
btnStartCamera.addEventListener('click', () => void startCameraMode());
btnStartDemo.addEventListener('click', () => startDemoMode());
btnShareWelcome.addEventListener('click', () => shareStudio.open(giftConfig));
document.getElementById('btn-share-top')?.addEventListener('click', () => shareStudio.open(giftConfig));
document.getElementById('btn-share-settings')?.addEventListener('click', () => {
  settingsPanel.classList.add('hidden');
  shareStudio.open(giftConfig);
});

document.getElementById('btn-guide')?.addEventListener('click', () => {
  settingsPanel.classList.add('hidden');
  guideDrawer.classList.toggle('hidden');
});
document.getElementById('guide-close')?.addEventListener('click', () => guideDrawer.classList.add('hidden'));

document.getElementById('btn-settings')?.addEventListener('click', () => {
  guideDrawer.classList.add('hidden');
  settingsPanel.classList.toggle('hidden');
});
document.getElementById('settings-close')?.addEventListener('click', () => settingsPanel.classList.add('hidden'));

document.getElementById('btn-photo')?.addEventListener('click', saveKeepsakePhoto);

document.getElementById('btn-sound')?.addEventListener('click', () => {
  const muted = sound.toggleMute();
  btnSoundOn.classList.toggle('hidden', muted);
  btnSoundOff.classList.toggle('hidden', !muted);
  showToast(muted ? 'Đã tắt âm thanh' : 'Đã bật âm thanh');
});

progressBtn.addEventListener('click', () => {
  const letterUnlocked = currentStepIndex >= GESTURES.length - 1 || unlockedGestures.has('two_hand_heart');
  if (!letterUnlocked) {
    const req = getRequiredGesture();
    showToast(
      req
        ? `Hoàn thành lần lượt 7 bước để mở thư nhé (đang ở Bước ${GESTURE_MAP[req].order}/7: ${GESTURE_MAP[req].name}).`
        : 'Hoàn thành các bước trước để mở thư nhé.',
    );
    return;
  }
  sound.unlock();
  toastEl.classList.add('hidden');
  sound.playLoveLetterFanfare();
  letterModal.open(giftConfig);
});

document.getElementById('tier-select')?.addEventListener('change', (e) => {
  const val = (e.target as HTMLSelectElement).value as TierOverride;
  perf.setOverride(val);
  const cfg = perf.getConfig();
  particles.setCapacity(cfg.maxParticles, cfg.sparklerPoints);
  resizeCanvas();
  showToast(`Đã chọn chế độ hiệu năng: ${cfg.label}`);
});

delegateSelect.addEventListener('change', async () => {
  const desired = delegateSelect.value === 'CPU' ? 'CPU' : 'GPU';
  if (mode !== 'camera') return;
  showToast(`Đang chuyển MediaPipe sang chế độ ${desired}...`);
  const actual = await tracker.switchDelegate(desired);
  delegateSelect.value = actual;
  showToast(`MediaPipe đang chạy bằng ${actual}.`);
});

handStyleSelect.addEventListener('change', () => {
  const style = (handStyleSelect.value as HandVisualStyle) || 'celestial';
  particles.setHandStyle(style);
  const label =
    style === 'blossom'
      ? 'Hoa Đào Ánh Sáng'
      : style === 'minimal'
        ? 'Tối Giản'
        : 'Thiên Hà Ánh Kim';
  showToast(`Đã đổi khung tay: ${label}`);
});

document.getElementById('toggle-skeleton')?.addEventListener('change', (e) => {
  showSkeleton = (e.target as HTMLInputElement).checked;
});

document.getElementById('toggle-opencv-edges')?.addEventListener('change', (e) => {
  const enabled = (e.target as HTMLInputElement).checked;
  opencv.setEdgesEnabled(enabled);
  if (enabled) {
    opencv.startLoading();
    showToast('Đã bật lớp viền vàng OpenCV Canny');
  }
});

document.getElementById('toggle-lowlight-boost')?.addEventListener('change', (e) => {
  lowLightBoostEnabled = (e.target as HTMLInputElement).checked;
});

document.getElementById('toggle-fps-pill')?.addEventListener('change', (e) => {
  showFpsPill = (e.target as HTMLInputElement).checked;
  fpsMiniPill.classList.toggle('hidden', !showFpsPill);
});

document.getElementById('btn-reset-steps')?.addEventListener('click', () => {
  settingsPanel.classList.add('hidden');
  resetSequence();
});

document.getElementById('btn-switch-mode')?.addEventListener('click', () => {
  settingsPanel.classList.add('hidden');
  if (mode === 'camera') {
    startDemoMode();
  } else {
    void startCameraMode();
  }
});

window.addEventListener('resize', resizeCanvas);
window.addEventListener('beforeunload', () => {
  running = false;
  cancelAnimationFrame(rafId);
  stopCamera();
  tracker.dispose();
  opencv.dispose();
});

// Keyboard shortcuts for desktop presenters
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (mode === 'welcome') return;
  const key = e.key.toLowerCase();
  if (key === 'g') {
    guideDrawer.classList.toggle('hidden');
  } else if (key === 'h') {
    sound.playLoveLetterFanfare();
    letterModal.open(giftConfig);
  } else if (key === 'escape') {
    guideDrawer.classList.add('hidden');
    settingsPanel.classList.add('hidden');
  }
});

// Boot
applyGiftCopy();
resizeCanvas();
renderGuideList();
renderDemoButtons();
renderMissionCard(selectedGuideGesture);
