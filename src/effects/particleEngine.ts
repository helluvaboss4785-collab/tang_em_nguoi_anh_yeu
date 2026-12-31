import { LOVE_PHRASES } from '../config/gestures';
import type { HeartDrawSnapshot } from '../vision/heartDrawTracker';
import type { FingerName, GestureId, GiftConfig, ScreenPoint, TrackedHand } from '../vision/types';

export type HandVisualStyle = 'celestial' | 'blossom' | 'minimal';

export type FireworkShellType =
  | 'chrysanthemum'
  | 'willow'
  | 'heart'
  | 'crackle'
  | 'saturn'
  | 'spiral';

export type BurstSoundEvent = 'launch' | 'burst' | 'big' | 'crackle';

type ParticleKind =
  | 'spark'
  | 'trailSpark'
  | 'crackleStar'
  | 'willow'
  | 'heart'
  | 'petal'
  | 'envelope'
  | 'lantern'
  | 'dust'
  | 'yearDot'
  | 'charge';

interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx0: number;
  ty0: number;
  tx1: number;
  ty1: number;
  tx2: number;
  ty2: number;
  tx3: number;
  ty3: number;
  life: number;
  maxLife: number;
  size: number;
  colorIdx: number;
  secondaryColorIdx: number;
  rotation: number;
  vRot: number;
  gravity: number;
  drag: number;
  swayPhase: number;
  strobeFreq: number;
  splitsRemaining: number;
  targetX: number;
  targetY: number;
}

interface FireworkRocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  shell: FireworkShellType;
  scale: number;
  colorIdx: number;
  life: number;
  maxLife: number;
  trailAccum: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface QueuedBurst {
  delay: number;
  shell: FireworkShellType;
  cx: number;
  cy: number;
  scale: number;
  launchRocket: boolean;
}

interface FloatingBanner {
  text: string;
  subtext: string;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
  scale: number;
}

interface SparklerPoint {
  x: number;
  y: number;
  life: number;
}

const PALETTE = [
  '#F5D08A', // 0 champagne gold
  '#FFE7A3', // 1 bright gold
  '#E02849', // 2 lacquer crimson
  '#FF6B8A', // 3 rose ruby
  '#FFB7C5', // 4 peach blossom
  '#FFFDF5', // 5 incandescent pearl white
  '#FF9E64', // 6 lantern amber
  '#C084FC', // 7 twilight orchid
  '#7DD3FC', // 8 starlight ice
];

const FINGER_CHAINS: Array<{ key: FingerName; indices: [number, number, number, number, number] }> = [
  { key: 'thumb', indices: [0, 1, 2, 3, 4] },
  { key: 'index', indices: [0, 5, 6, 7, 8] },
  { key: 'middle', indices: [0, 9, 10, 11, 12] },
  { key: 'ring', indices: [0, 13, 14, 15, 16] },
  { key: 'pinky', indices: [0, 17, 18, 19, 20] },
];

const PALM_ARCH: Array<[number, number]> = [
  [0, 1], [1, 5], [5, 9], [9, 13], [13, 17], [17, 0],
];

const KNUCKLE_ANCHORS = [1, 5, 9, 13, 17];
const FINGERTIP_INDICES = [4, 8, 12, 16, 20];
const FINGER_KEYS: FingerName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

// Compact 5x7 bitmap digits to form crisp particle "2027" fireworks.
const DIGIT_PATTERNS: Record<string, string[]> = {
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
};

export class ParticleEngine {
  private particles: Particle[] = [];
  private maxParticles = 520;
  private rockets: FireworkRocket[] = [];
  private shockwaves: ShockwaveRing[] = [];
  private queuedBursts: QueuedBurst[] = [];
  private banners: FloatingBanner[] = [];
  private sparklerTrail: SparklerPoint[] = [];
  private maxSparklerPoints = 46;
  private glowSprites: HTMLCanvasElement[] = [];
  private starSprite: HTMLCanvasElement;
  private handStyle: HandVisualStyle = 'celestial';
  private auroraLife = 0;
  private auroraMaxLife = 3.8;
  private flashLife = 0;
  private flashX = 640;
  private flashY = 260;
  private ambientSpawnAccum = 0;
  private chargeSpawnAccum = 0;
  private wishIndex = 0;
  private loveIndex = 0;
  private width = 1280;
  private height = 720;
  private onBurstSound?: (kind: BurstSoundEvent) => void;

  constructor(
    maxParticles = 520,
    maxSparklerPoints = 46,
    onBurstSound?: (kind: BurstSoundEvent) => void,
  ) {
    this.maxParticles = maxParticles;
    this.maxSparklerPoints = maxSparklerPoints;
    this.onBurstSound = onBurstSound;
    this.allocatePool(maxParticles);
    this.buildGlowSprites();
    this.starSprite = this.buildStarSprite();
  }

  setBurstSoundHandler(handler: (kind: BurstSoundEvent) => void): void {
    this.onBurstSound = handler;
  }

  setHandStyle(style: HandVisualStyle): void {
    this.handStyle = style;
  }

  getHandStyle(): HandVisualStyle {
    return this.handStyle;
  }

  private allocatePool(count: number): void {
    this.particles = [];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        active: false,
        kind: 'spark',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        tx0: 0,
        ty0: 0,
        tx1: 0,
        ty1: 0,
        tx2: 0,
        ty2: 0,
        tx3: 0,
        ty3: 0,
        life: 0,
        maxLife: 1,
        size: 4,
        colorIdx: 0,
        secondaryColorIdx: 5,
        rotation: 0,
        vRot: 0,
        gravity: 0,
        drag: 0.98,
        swayPhase: 0,
        strobeFreq: 0,
        splitsRemaining: 0,
        targetX: 0,
        targetY: 0,
      });
    }
  }

  private buildGlowSprites(): void {
    this.glowSprites = PALETTE.map((hex) => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      if (ctx) {
        const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.2, hex);
        grad.addColorStop(0.54, `${hex}70`);
        grad.addColorStop(1, `${hex}00`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 64, 64);
      }
      return c;
    });
  }

  private buildStarSprite(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.translate(24, 24);
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 22);
      glow.addColorStop(0, 'rgba(255,253,245,0.95)');
      glow.addColorStop(0.32, 'rgba(245,208,138,0.55)');
      glow.addColorStop(1, 'rgba(245,208,138,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? 18 : 3.2;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    }
    return c;
  }

  setCapacity(maxParticles: number, maxSparklerPoints: number): void {
    this.maxSparklerPoints = maxSparklerPoints;
    if (Math.abs(maxParticles - this.maxParticles) < 25) return;
    this.maxParticles = maxParticles;
    const active = this.particles.filter((p) => p.active);
    this.allocatePool(maxParticles);
    for (let i = 0; i < Math.min(active.length, maxParticles); i++) {
      this.particles[i] = active[i];
    }
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  private acquire(): Particle | null {
    for (let i = 0; i < this.particles.length; i++) {
      if (!this.particles[i].active) return this.particles[i];
    }
    return null;
  }

  private seedTrail(p: Particle, x: number, y: number): void {
    p.x = x;
    p.y = y;
    p.tx0 = x;
    p.ty0 = y;
    p.tx1 = x;
    p.ty1 = y;
    p.tx2 = x;
    p.ty2 = y;
    p.tx3 = x;
    p.ty3 = y;
  }

  private pushShockwave(x: number, y: number, maxRadius: number, color: string): void {
    this.shockwaves.push({
      x,
      y,
      radius: 8,
      maxRadius,
      life: 0,
      maxLife: 0.52,
      color,
    });
    if (this.shockwaves.length > 8) this.shockwaves.shift();
  }

  launchRocket(
    targetX: number,
    targetY: number,
    shell: FireworkShellType,
    scale = 1,
    colorIdx = 1,
  ): void {
    const startX = targetX + (Math.random() - 0.5) * 90;
    const startY = this.height + 18;
    const clampedTargetY = Math.max(85, Math.min(this.height * 0.56, targetY));
    const maxLife = 0.48 + Math.random() * 0.22;
    this.rockets.push({
      x: startX,
      y: startY,
      vx: (targetX - startX) / maxLife,
      vy: (clampedTargetY - startY) / maxLife,
      targetY: clampedTargetY,
      shell,
      scale,
      colorIdx,
      life: 0,
      maxLife,
      trailAccum: 0,
    });
    this.onBurstSound?.('launch');
  }

  spawnShell(
    shell: FireworkShellType,
    cx: number,
    cy: number,
    scale = 1,
    playSound = true,
  ): void {
    const budget = this.maxParticles < 320 ? 0.58 : this.maxParticles < 620 ? 0.85 : 1.15;

    if (shell === 'chrysanthemum') {
      const outer = Math.round(52 * budget * scale);
      const inner = Math.round(24 * budget * scale);
      const coreColors = [0, 1, 2, 3, 4, 5];
      const baseColor = coreColors[Math.floor(Math.random() * 4)];
      for (let i = 0; i < outer; i++) {
        const p = this.acquire();
        if (!p) break;
        const angle = (Math.PI * 2 * i) / outer + (Math.random() - 0.5) * 0.08;
        const speed = (175 + Math.random() * 115) * scale;
        p.active = true;
        p.kind = 'trailSpark';
        this.seedTrail(p, cx, cy);
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed;
        p.life = 0;
        p.maxLife = 1.25 + Math.random() * 0.55;
        p.size = (3.4 + Math.random() * 2.8) * scale;
        p.colorIdx = i % 3 === 0 ? 5 : baseColor;
        p.secondaryColorIdx = i % 2 === 0 ? 1 : 3;
        p.gravity = 148;
        p.drag = 0.948;
        p.swayPhase = Math.random() * Math.PI * 2;
        p.strobeFreq = i % 4 === 0 ? 18 : 0;
        p.splitsRemaining = 0;
      }
      for (let i = 0; i < inner; i++) {
        const p = this.acquire();
        if (!p) break;
        const angle = (Math.PI * 2 * i) / inner + Math.random() * 0.14;
        const speed = (85 + Math.random() * 58) * scale;
        p.active = true;
        p.kind = 'trailSpark';
        this.seedTrail(p, cx, cy);
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed;
        p.life = 0;
        p.maxLife = 0.9 + Math.random() * 0.4;
        p.size = (3 + Math.random() * 2.2) * scale;
        p.colorIdx = 5;
        p.secondaryColorIdx = 4;
        p.gravity = 132;
        p.drag = 0.945;
        p.swayPhase = Math.random() * Math.PI * 2;
        p.strobeFreq = 22;
        p.splitsRemaining = 0;
      }
      this.pushShockwave(cx, cy, 155 * scale, PALETTE[baseColor]);
    } else if (shell === 'willow') {
      const count = Math.round(54 * budget * scale);
      for (let i = 0; i < count; i++) {
        const p = this.acquire();
        if (!p) break;
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
        const speed = (78 + Math.random() * 145) * scale;
        p.active = true;
        p.kind = 'willow';
        this.seedTrail(p, cx, cy);
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed * 0.78 - 30;
        p.life = 0;
        p.maxLife = 1.9 + Math.random() * 0.9;
        p.size = (2.8 + Math.random() * 2.2) * scale;
        p.colorIdx = i % 3 === 0 ? 1 : 0;
        p.secondaryColorIdx = 6;
        p.gravity = 112;
        p.drag = 0.962;
        p.swayPhase = Math.random() * Math.PI * 2;
        p.strobeFreq = 12 + Math.random() * 10;
        p.splitsRemaining = 0;
      }
      this.pushShockwave(cx, cy, 130 * scale, PALETTE[1]);
    } else if (shell === 'heart') {
      const count = Math.round(44 * budget * scale);
      for (let i = 0; i < count; i++) {
        const p = this.acquire();
        if (!p) break;
        const t = (Math.PI * 2 * i) / count;
        const hx = 16 * Math.sin(t) ** 3;
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const speedScale = (11.5 + Math.random() * 2.2) * scale;
        p.active = true;
        p.kind = 'trailSpark';
        this.seedTrail(p, cx, cy);
        p.vx = hx * speedScale;
        p.vy = hy * speedScale;
        p.life = 0;
        p.maxLife = 1.55 + Math.random() * 0.45;
        p.size = (3.8 + Math.random() * 2.4) * scale;
        p.colorIdx = i % 3 === 0 ? 4 : i % 3 === 1 ? 3 : 2;
        p.secondaryColorIdx = 1;
        p.gravity = 48;
        p.drag = 0.946;
        p.swayPhase = Math.random() * Math.PI * 2;
        p.strobeFreq = i % 2 === 0 ? 14 : 0;
        p.splitsRemaining = 0;
      }
      this.pushShockwave(cx, cy, 145 * scale, PALETTE[3]);
    } else if (shell === 'crackle') {
      const count = Math.round(24 * budget * scale);
      for (let i = 0; i < count; i++) {
        const p = this.acquire();
        if (!p) break;
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16;
        const speed = (145 + Math.random() * 110) * scale;
        p.active = true;
        p.kind = 'crackleStar';
        this.seedTrail(p, cx, cy);
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed;
        p.life = 0;
        p.maxLife = 0.72 + Math.random() * 0.35;
        p.size = (4.2 + Math.random() * 2.2) * scale;
        p.colorIdx = i % 3 === 0 ? 8 : i % 3 === 1 ? 1 : 7;
        p.secondaryColorIdx = 5;
        p.gravity = 135;
        p.drag = 0.955;
        p.swayPhase = Math.random() * Math.PI * 2;
        p.strobeFreq = 20;
        p.splitsRemaining = 1;
      }
      this.pushShockwave(cx, cy, 135 * scale, PALETTE[8]);
    } else if (shell === 'saturn') {
      const ringCount = Math.round(36 * budget * scale);
      const coreCount = Math.round(22 * budget * scale);
      const tilt = -0.35 + Math.random() * 0.7;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      for (let i = 0; i < ringCount; i++) {
        const p = this.acquire();
        if (!p) break;
        const a = (Math.PI * 2 * i) / ringCount;
        const rx = Math.cos(a) * 245 * scale;
        const ry = Math.sin(a) * 68 * scale;
        p.active = true;
        p.kind = 'trailSpark';
        this.seedTrail(p, cx, cy);
        p.vx = rx * cosT - ry * sinT;
        p.vy = rx * sinT + ry * cosT;
        p.life = 0;
        p.maxLife = 1.4 + Math.random() * 0.4;
        p.size = (3.4 + Math.random() * 2) * scale;
        p.colorIdx = i % 2 === 0 ? 1 : 0;
        p.secondaryColorIdx = 5;
        p.gravity = 62;
        p.drag = 0.952;
        p.swayPhase = Math.random() * Math.PI * 2;
        p.strobeFreq = 16;
        p.splitsRemaining = 0;
      }
      for (let i = 0; i < coreCount; i++) {
        const p = this.acquire();
        if (!p) break;
        const a = (Math.PI * 2 * i) / coreCount;
        const spd = (75 + Math.random() * 55) * scale;
        p.active = true;
        p.kind = 'trailSpark';
        this.seedTrail(p, cx, cy);
        p.vx = Math.cos(a) * spd;
        p.vy = Math.sin(a) * spd;
        p.life = 0;
        p.maxLife = 1.15 + Math.random() * 0.35;
        p.size = (3.5 + Math.random() * 2) * scale;
        p.colorIdx = i % 2 === 0 ? 2 : 3;
        p.secondaryColorIdx = 4;
        p.gravity = 115;
        p.drag = 0.945;
        p.swayPhase = Math.random() * Math.PI * 2;
        p.strobeFreq = 0;
        p.splitsRemaining = 0;
      }
      this.pushShockwave(cx, cy, 165 * scale, PALETTE[0]);
    } else if (shell === 'spiral') {
      const arms = 4;
      const perArm = Math.round(11 * budget * scale);
      for (let arm = 0; arm < arms; arm++) {
        for (let i = 0; i < perArm; i++) {
          const p = this.acquire();
          if (!p) break;
          const baseA = (Math.PI * 2 * arm) / arms + i * 0.24;
          const spd = (95 + i * 20) * scale;
          p.active = true;
          p.kind = 'trailSpark';
          this.seedTrail(p, cx, cy);
          p.vx = Math.cos(baseA) * spd;
          p.vy = Math.sin(baseA) * spd;
          p.life = 0;
          p.maxLife = 1.2 + i * 0.05;
          p.size = (3.2 + (i / perArm) * 2.4) * scale;
          p.colorIdx = arm % 2 === 0 ? 1 : 4;
          p.secondaryColorIdx = arm % 2 === 0 ? 2 : 7;
          p.gravity = 92;
          p.drag = 0.952;
          p.swayPhase = Math.random() * Math.PI * 2;
          p.strobeFreq = 14;
          p.splitsRemaining = 0;
        }
      }
      this.pushShockwave(cx, cy, 140 * scale, PALETTE[4]);
    }

    this.flashLife = Math.max(this.flashLife, Math.min(0.42, 0.26 * scale));
    this.flashX = cx;
    this.flashY = cy;
    if (playSound) {
      this.onBurstSound?.(scale >= 1.15 ? 'big' : 'burst');
    }
  }

  private spawnCrackleSubBurst(x: number, y: number, colorIdx: number): void {
    const miniCount = 5;
    for (let i = 0; i < miniCount; i++) {
      const p = this.acquire();
      if (!p) break;
      const a = (Math.PI * 2 * i) / miniCount + Math.random() * 0.4;
      const spd = 48 + Math.random() * 44;
      p.active = true;
      p.kind = 'trailSpark';
      this.seedTrail(p, x, y);
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.life = 0;
      p.maxLife = 0.42 + Math.random() * 0.22;
      p.size = 2.6 + Math.random() * 1.4;
      p.colorIdx = i % 2 === 0 ? 5 : colorIdx;
      p.secondaryColorIdx = 1;
      p.gravity = 165;
      p.drag = 0.92;
      p.swayPhase = Math.random() * Math.PI * 2;
      p.strobeFreq = 26;
      p.splitsRemaining = 0;
    }
    this.onBurstSound?.('crackle');
  }

  spawnFireworkBurst(cx: number, cy: number, scale = 1): void {
    const shells: FireworkShellType[] = ['chrysanthemum', 'saturn', 'crackle', 'spiral', 'willow'];
    const shell = shells[Math.floor(Math.random() * shells.length)];
    this.spawnShell(shell, cx, cy, scale, false);
  }

  spawnAmbientDust(dt: number, motionEnergy = 0): void {
    const rate = 3.2 + motionEnergy * 20;
    this.ambientSpawnAccum += dt * rate;
    while (this.ambientSpawnAccum >= 1) {
      this.ambientSpawnAccum -= 1;
      const p = this.acquire();
      if (!p) break;
      p.active = true;
      p.kind = 'dust';
      this.seedTrail(p, Math.random() * this.width, this.height * (0.18 + Math.random() * 0.82));
      p.vx = (Math.random() - 0.5) * 18;
      p.vy = -12 - Math.random() * (24 + motionEnergy * 38);
      p.life = 0;
      p.maxLife = 3.2 + Math.random() * 2.4;
      p.size = 2 + Math.random() * 3.8;
      p.colorIdx = Math.random() > 0.4 ? 0 : 4;
      p.secondaryColorIdx = 5;
      p.rotation = 0;
      p.vRot = 0;
      p.gravity = -4;
      p.drag = 0.99;
      p.swayPhase = Math.random() * Math.PI * 2;
      p.strobeFreq = 3 + Math.random() * 4;
      p.splitsRemaining = 0;
    }
  }

  spawnChargeStreams(cx: number, cy: number, progress: number, dt: number): void {
    this.chargeSpawnAccum += dt * (28 + progress * 48);
    while (this.chargeSpawnAccum >= 1) {
      this.chargeSpawnAccum -= 1;
      const p = this.acquire();
      if (!p) break;
      const angle = Math.random() * Math.PI * 2;
      const radius = 95 + Math.random() * 75;
      const sx = cx + Math.cos(angle) * radius;
      const sy = cy + Math.sin(angle) * radius;
      p.active = true;
      p.kind = 'charge';
      this.seedTrail(p, sx, sy);
      p.targetX = cx;
      p.targetY = cy;
      p.vx = -Math.cos(angle) * (160 + progress * 140);
      p.vy = -Math.sin(angle) * (160 + progress * 140);
      p.life = 0;
      p.maxLife = 0.42;
      p.size = 3.5 + progress * 3;
      p.colorIdx = Math.random() > 0.3 ? 1 : 4;
      p.secondaryColorIdx = 5;
      p.gravity = 0;
      p.drag = 0.98;
      p.swayPhase = 0;
      p.strobeFreq = 0;
      p.splitsRemaining = 0;
    }
  }

  spawnYearTextFirework(year: number): void {
    const text = String(year);
    const cell = Math.max(12, Math.min(24, Math.floor(this.width / 38)));
    const charW = 5 * cell;
    const gap = Math.round(cell * 1.55);
    const totalW = text.length * charW + (text.length - 1) * gap;
    const startX = (this.width - totalW) * 0.5;
    const startY = Math.max(82, this.height * 0.19);

    for (let cIdx = 0; cIdx < text.length; cIdx++) {
      const ch = text[cIdx];
      const pattern = DIGIT_PATTERNS[ch] ?? DIGIT_PATTERNS['0'];
      for (let r = 0; r < pattern.length; r++) {
        for (let c = 0; c < pattern[r].length; c++) {
          if (pattern[r][c] !== '1') continue;
          const p = this.acquire();
          if (!p) return;
          p.active = true;
          p.kind = 'yearDot';
          this.seedTrail(p, startX + cIdx * (charW + gap) + c * cell, startY + r * cell);
          p.vx = (Math.random() - 0.5) * 9;
          p.vy = -8 + (Math.random() - 0.5) * 6;
          p.life = 0;
          p.maxLife = 3.2 + Math.random() * 0.7;
          p.size = Math.max(9, cell * 1.02);
          p.colorIdx = r % 2 === 0 ? 1 : 0;
          p.secondaryColorIdx = 5;
          p.gravity = 10;
          p.drag = 0.976;
          p.swayPhase = Math.random() * Math.PI * 2;
          p.strobeFreq = 7 + Math.random() * 6;
          p.splitsRemaining = 0;
        }
      }
    }
  }

  spawnLuckyRain(wishes: string[]): void {
    const envelopes = this.maxParticles < 320 ? 9 : 15;
    for (let i = 0; i < envelopes; i++) {
      const p = this.acquire();
      if (!p) break;
      p.active = true;
      p.kind = 'envelope';
      this.seedTrail(p, 30 + Math.random() * (this.width - 60), -30 - Math.random() * 200);
      p.vx = (Math.random() - 0.5) * 45;
      p.vy = 92 + Math.random() * 75;
      p.life = 0;
      p.maxLife = 4.6 + Math.random() * 1.4;
      p.size = 18 + Math.random() * 9;
      p.colorIdx = 2;
      p.rotation = (Math.random() - 0.5) * 0.7;
      p.vRot = (Math.random() - 0.5) * 1.7;
      p.gravity = 30;
      p.drag = 0.992;
      p.swayPhase = Math.random() * Math.PI * 2;
      p.splitsRemaining = 0;
    }

    const petals = this.maxParticles < 320 ? 22 : 40;
    for (let i = 0; i < petals; i++) {
      const p = this.acquire();
      if (!p) break;
      p.active = true;
      p.kind = 'petal';
      this.seedTrail(p, Math.random() * this.width, -20 - Math.random() * 160);
      p.vx = (Math.random() - 0.5) * 58;
      p.vy = 58 + Math.random() * 68;
      p.life = 0;
      p.maxLife = 4.4 + Math.random() * 1.6;
      p.size = 7 + Math.random() * 5;
      p.colorIdx = i % 3 === 0 ? 1 : 4;
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 2.8;
      p.gravity = 16;
      p.drag = 0.992;
      p.swayPhase = Math.random() * Math.PI * 2;
      p.splitsRemaining = 0;
    }

    this.launchRocket(this.width * 0.22, this.height * 0.24, 'willow', 0.9, 1);
    this.launchRocket(this.width * 0.78, this.height * 0.24, 'willow', 0.9, 0);

    const wish = wishes[this.wishIndex % wishes.length] ?? 'Chúc em năm 2027 khỏe mạnh và gặp nhiều chuyện vui.';
    this.wishIndex++;
    this.pushBanner('Lì xì đầu năm 2027', wish, this.width * 0.5, this.height * 0.36, '#FFE7A3', 3.4);
  }

  spawnHeartBurst(cx: number, cy: number, count = 24, phrase?: string): void {
    const actual = Math.min(count, this.maxParticles < 320 ? 18 : count);
    for (let i = 0; i < actual; i++) {
      const p = this.acquire();
      if (!p) break;
      const spread = (Math.random() - 0.5) * Math.PI * 1.2;
      const speed = 78 + Math.random() * 145;
      p.active = true;
      p.kind = 'heart';
      this.seedTrail(p, cx + (Math.random() - 0.5) * 32, cy + (Math.random() - 0.5) * 22);
      p.vx = Math.sin(spread) * speed;
      p.vy = -85 - Math.abs(Math.cos(spread)) * speed;
      p.life = 0;
      p.maxLife = 2.0 + Math.random() * 0.9;
      p.size = 11 + Math.random() * 12;
      p.colorIdx = i % 3 === 0 ? 4 : i % 3 === 1 ? 3 : 2;
      p.rotation = (Math.random() - 0.5) * 0.45;
      p.vRot = (Math.random() - 0.5) * 1.1;
      p.gravity = -36;
      p.drag = 0.976;
      p.swayPhase = Math.random() * Math.PI * 2;
      p.splitsRemaining = 0;
    }

    const msg = phrase ?? LOVE_PHRASES[this.loveIndex % LOVE_PHRASES.length];
    this.loveIndex++;
    this.pushBanner(msg, '', cx, Math.max(115, cy - 55), '#FFB7C5', 2.5);
  }

  spawnILoveYouAurora(cx: number, cy: number, toName: string): void {
    this.auroraLife = this.auroraMaxLife;
    this.spawnShell('heart', this.width * 0.3, this.height * 0.28, 0.95, true);
    this.queuedBursts.push({
      delay: 0.28,
      shell: 'heart',
      cx: this.width * 0.7,
      cy: this.height * 0.28,
      scale: 0.95,
      launchRocket: false,
    });
    this.spawnHeartBurst(cx, cy, 32, `Cảm ơn ${toName} nhiều nhé`);
  }

  spawnGrandFinale(year: number): void {
    this.auroraLife = Math.max(this.auroraLife, 3.0);
    // Staggered 8-shell midnight fireworks show
    const salvo: QueuedBurst[] = [
      { delay: 0.0, shell: 'chrysanthemum', cx: this.width * 0.5, cy: this.height * 0.26, scale: 1.25, launchRocket: false },
      { delay: 0.22, shell: 'saturn', cx: this.width * 0.22, cy: this.height * 0.3, scale: 1.0, launchRocket: true },
      { delay: 0.4, shell: 'heart', cx: this.width * 0.78, cy: this.height * 0.28, scale: 1.0, launchRocket: true },
      { delay: 0.65, shell: 'crackle', cx: this.width * 0.36, cy: this.height * 0.22, scale: 1.05, launchRocket: true },
      { delay: 0.85, shell: 'spiral', cx: this.width * 0.64, cy: this.height * 0.23, scale: 1.05, launchRocket: true },
      { delay: 1.15, shell: 'willow', cx: this.width * 0.5, cy: this.height * 0.24, scale: 1.2, launchRocket: true },
      { delay: 1.45, shell: 'heart', cx: this.width * 0.26, cy: this.height * 0.34, scale: 0.95, launchRocket: true },
      { delay: 1.65, shell: 'chrysanthemum', cx: this.width * 0.74, cy: this.height * 0.34, scale: 1.1, launchRocket: true },
    ];
    for (const s of salvo) this.queuedBursts.push(s);

    this.spawnYearTextFirework(year);

    const lanterns = this.maxParticles < 320 ? 6 : 11;
    for (let i = 0; i < lanterns; i++) {
      const p = this.acquire();
      if (!p) break;
      p.active = true;
      p.kind = 'lantern';
      this.seedTrail(p, 50 + Math.random() * (this.width - 100), this.height + 20 + Math.random() * 140);
      p.vx = (Math.random() - 0.5) * 18;
      p.vy = -52 - Math.random() * 34;
      p.life = 0;
      p.maxLife = 7.5 + Math.random() * 3;
      p.size = 18 + Math.random() * 10;
      p.colorIdx = 6;
      p.rotation = 0;
      p.vRot = 0;
      p.gravity = -4;
      p.drag = 0.996;
      p.swayPhase = Math.random() * Math.PI * 2;
      p.splitsRemaining = 0;
    }

    this.pushBanner(
      `Chúc Mừng Năm Mới ${year}!`,
      'Chúc một năm mới khỏe mạnh và nhiều chuyện vui',
      this.width * 0.5,
      this.height * 0.48,
      '#FFE7A3',
      3.5,
    );
  }

  addSparklerPoint(x: number, y: number): void {
    this.sparklerTrail.push({ x, y, life: 1.0 });
    if (this.sparklerTrail.length > this.maxSparklerPoints) {
      this.sparklerTrail.shift();
    }
    for (let i = 0; i < 3; i++) {
      const p = this.acquire();
      if (!p) break;
      p.active = true;
      p.kind = 'trailSpark';
      this.seedTrail(p, x, y);
      p.vx = (Math.random() - 0.5) * 110;
      p.vy = (Math.random() - 0.5) * 105 - 24;
      p.life = 0;
      p.maxLife = 0.46 + Math.random() * 0.28;
      p.size = 2.6 + Math.random() * 2.2;
      p.colorIdx = i === 0 ? 5 : i === 1 ? 1 : 4;
      p.secondaryColorIdx = 6;
      p.gravity = 138;
      p.drag = 0.935;
      p.swayPhase = Math.random() * Math.PI * 2;
      p.strobeFreq = 20;
      p.splitsRemaining = 0;
    }
  }

  triggerGestureEffect(
    gesture: GestureId,
    center: ScreenPoint | null,
    gift: GiftConfig,
  ): void {
    const cx = center ? Math.max(80, Math.min(this.width - 80, center.x)) : this.width * 0.5;
    const cy = center ? Math.max(100, Math.min(this.height - 120, center.y)) : this.height * 0.42;

    switch (gesture) {
      case 'open_palm':
        this.spawnShell('chrysanthemum', cx, Math.max(115, cy - 60), 1.15, true);
        this.queuedBursts.push({
          delay: 0.25,
          shell: 'saturn',
          cx: Math.max(110, this.width * 0.24),
          cy: this.height * 0.28,
          scale: 0.9,
          launchRocket: true,
        });
        this.queuedBursts.push({
          delay: 0.45,
          shell: 'willow',
          cx: Math.min(this.width - 110, this.width * 0.76),
          cy: this.height * 0.28,
          scale: 0.9,
          launchRocket: true,
        });
        this.spawnYearTextFirework(gift.year);
        this.pushBanner(
          `Chúc Mừng Năm Mới ${gift.year}`,
          `Gửi ${gift.toName} từ ${gift.fromName}`,
          this.width * 0.5,
          this.height * 0.46,
          '#F5D08A',
          2.8,
        );
        break;
      case 'peace':
        this.spawnLuckyRain(gift.wishes);
        break;
      case 'index_point':
        this.addSparklerPoint(cx, cy);
        break;
      case 'pinch_heart':
        this.spawnShell('heart', cx, Math.max(125, cy - 65), 0.92, true);
        this.spawnHeartBurst(cx, cy, 24);
        break;
      case 'iloveyou':
        this.spawnILoveYouAurora(cx, cy, gift.toName);
        break;
      case 'fist_charge':
        this.spawnGrandFinale(gift.year);
        break;
      case 'two_hand_heart':
        this.auroraLife = this.auroraMaxLife;
        this.spawnShell('heart', this.width * 0.5, this.height * 0.34, 1.15, true);
        this.spawnHeartBurst(this.width * 0.5, this.height * 0.45, 36, `Mở bức thư gửi ${gift.toName}`);
        break;
    }
  }

  private pushBanner(
    text: string,
    subtext: string,
    x: number,
    y: number,
    color: string,
    maxLife: number,
  ): void {
    const clampedX = Math.max(140, Math.min(this.width - 140, x));
    const clampedY = Math.max(110, Math.min(this.height - 170, y));
    this.banners = [{ text, subtext, x: clampedX, y: clampedY, life: 0, maxLife, color, scale: 0.72 }];
  }

  update(dt: number, motionEnergy = 0): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.spawnAmbientDust(safeDt, motionEnergy);

    if (this.auroraLife > 0) this.auroraLife = Math.max(0, this.auroraLife - safeDt);
    if (this.flashLife > 0) this.flashLife = Math.max(0, this.flashLife - safeDt);

    // Update staggered finale salvo queue
    for (let i = this.queuedBursts.length - 1; i >= 0; i--) {
      const q = this.queuedBursts[i];
      q.delay -= safeDt;
      if (q.delay <= 0) {
        this.queuedBursts.splice(i, 1);
        if (q.launchRocket) {
          this.launchRocket(q.cx, q.cy, q.shell, q.scale, 1);
        } else {
          this.spawnShell(q.shell, q.cx, q.cy, q.scale, true);
        }
      }
    }

    // Update rising rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life += safeDt;
      r.x += r.vx * safeDt;
      r.y += r.vy * safeDt;
      r.trailAccum += safeDt * 55;
      while (r.trailAccum >= 1) {
        r.trailAccum -= 1;
        const sp = this.acquire();
        if (!sp) break;
        sp.active = true;
        sp.kind = 'spark';
        this.seedTrail(sp, r.x + (Math.random() - 0.5) * 4, r.y);
        sp.vx = (Math.random() - 0.5) * 28;
        sp.vy = 25 + Math.random() * 45;
        sp.life = 0;
        sp.maxLife = 0.28 + Math.random() * 0.16;
        sp.size = 3.2 + Math.random() * 2;
        sp.colorIdx = Math.random() > 0.35 ? 1 : 5;
        sp.secondaryColorIdx = 6;
        sp.gravity = 90;
        sp.drag = 0.94;
        sp.swayPhase = 0;
        sp.strobeFreq = 0;
        sp.splitsRemaining = 0;
      }
      if (r.life >= r.maxLife || r.y <= r.targetY) {
        this.rockets.splice(i, 1);
        this.spawnShell(r.shell, r.x, r.y, r.scale, true);
      }
    }

    // Update shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life += safeDt;
      const t = s.life / s.maxLife;
      s.radius = s.maxRadius * (1 - (1 - t) * (1 - t));
      if (s.life >= s.maxLife) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Update sparkler trail
    for (let i = this.sparklerTrail.length - 1; i >= 0; i--) {
      this.sparklerTrail[i].life -= safeDt * 1.45;
      if (this.sparklerTrail[i].life <= 0) {
        this.sparklerTrail.splice(i, 1);
      }
    }

    // Update pooled particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        if (p.splitsRemaining > 0) {
          this.spawnCrackleSubBurst(p.x, p.y, p.colorIdx);
        }
        continue;
      }

      // Shift trail ring buffer (zero GC!)
      p.tx3 = p.tx2;
      p.ty3 = p.ty2;
      p.tx2 = p.tx1;
      p.ty2 = p.ty1;
      p.tx1 = p.tx0;
      p.ty1 = p.ty0;
      p.tx0 = p.x;
      p.ty0 = p.y;

      if (p.kind === 'charge') {
        const dx = p.targetX - p.x;
        const dy = p.targetY - p.y;
        const dist = Math.hypot(dx, dy) + 1;
        p.vx += (dx / dist) * 520 * safeDt;
        p.vy += (dy / dist) * 520 * safeDt;
      }

      const dragFactor = Math.pow(p.drag, safeDt * 60);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.vy += p.gravity * safeDt;
      if (p.kind === 'petal' || p.kind === 'envelope' || p.kind === 'lantern' || p.kind === 'dust') {
        p.swayPhase += safeDt * 2.4;
        p.vx += Math.sin(p.swayPhase) * 18 * safeDt;
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.rotation += p.vRot * safeDt;
    }

    // Update banners
    for (let i = this.banners.length - 1; i >= 0; i--) {
      const b = this.banners[i];
      b.life += safeDt;
      b.y -= 9 * safeDt;
      b.scale += (1 - b.scale) * Math.min(1, safeDt * 9);
      if (b.life >= b.maxLife) {
        this.banners.splice(i, 1);
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    hands: TrackedHand[],
    options: {
      showSkeleton: boolean;
      edgeCanvas: HTMLCanvasElement | null;
      holdProgress: number;
      holdCenter: ScreenPoint | null;
      holdLabel: string | null;
      countdownValue: number | null;
      isDemoMode: boolean;
      timeSec: number;
      heartChallenge?: HeartDrawSnapshot | null;
    },
  ): void {
    ctx.clearRect(0, 0, this.width, this.height);

    // Optional OpenCV Canny golden contour overlay.
    if (options.edgeCanvas) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.52;
      ctx.drawImage(options.edgeCanvas, 0, 0, this.width, this.height);
      ctx.restore();
    }

    // Multi-band Aurora Silk Curtains on I Love You / Grand Finale.
    if (this.auroraLife > 0) {
      this.renderAuroraCurtains(ctx, options.timeSec);
    }

    // Localized radial sky-bloom flash at firework detonation apex.
    if (this.flashLife > 0) {
      const r = Math.max(this.width, this.height) * 0.42;
      const g = ctx.createRadialGradient(this.flashX, this.flashY, 10, this.flashX, this.flashY, r);
      const a = Math.min(0.28, this.flashLife * 0.65);
      g.addColorStop(0, `rgba(255, 244, 214, ${a})`);
      g.addColorStop(0.5, `rgba(245, 208, 138, ${a * 0.35})`);
      g.addColorStop(1, 'rgba(245, 208, 138, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Expanding shockwave rings behind sparks
    for (let i = 0; i < this.shockwaves.length; i++) {
      const s = this.shockwaves[i];
      const t = s.life / s.maxLife;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - t) * 0.45;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1, (1 - t) * 4.5);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Rising rocket heads
    for (let i = 0; i < this.rockets.length; i++) {
      const r = this.rockets[i];
      const sprite = this.glowSprites[5];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(sprite, r.x - 16, r.y - 16, 32, 32);
      ctx.drawImage(this.starSprite, r.x - 12, r.y - 12, 24, 24);
      ctx.restore();
    }

    // Dual-layer sparkler ribbon trail
    if (this.sparklerTrail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < this.sparklerTrail.length; i++) {
        const a = this.sparklerTrail[i - 1];
        const b = this.sparklerTrail[i];
        const t = Math.max(0, b.life);
        ctx.strokeStyle = `rgba(255, 130, 165, ${t * 0.48})`;
        ctx.lineWidth = 4 + t * 13;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 235, 175, ${t * 0.92})`;
        ctx.lineWidth = 1.6 + t * 5.8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      const tip = this.sparklerTrail[this.sparklerTrail.length - 1];
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.starSprite, tip.x - 20, tip.y - 20, 40, 40);
      ctx.restore();
    }

    // Pooled particles with glowing streak trails!
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const t = p.life / p.maxLife;
      const fade = t < 0.1 ? t / 0.1 : Math.max(0, 1 - (t - 0.1) / 0.9);
      const strobe = p.strobeFreq > 0 ? 0.62 + 0.38 * Math.sin(p.life * p.strobeFreq + p.swayPhase) : 1;
      const alpha = fade * strobe;

      if (p.kind === 'trailSpark' || p.kind === 'willow' || p.kind === 'crackleStar' || p.kind === 'charge') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Velocity streak tail
        ctx.lineCap = 'round';
        const tailColor = p.kind === 'willow' ? PALETTE[0] : PALETTE[t > 0.45 ? p.secondaryColorIdx : p.colorIdx];
        ctx.strokeStyle = tailColor;
        ctx.globalAlpha = alpha * (p.kind === 'willow' ? 0.72 : 0.64);
        ctx.lineWidth = Math.max(1.1, p.size * (p.kind === 'willow' ? 0.6 : 0.72) * (1 - t * 0.45));
        ctx.beginPath();
        ctx.moveTo(p.tx3, p.ty3);
        ctx.lineTo(p.tx1, p.ty1);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        // Luminous spark head (crisper radius prevents washed-out white blobs)
        const sprite = this.glowSprites[t < 0.16 ? 5 : p.colorIdx] ?? this.glowSprites[0];
        const r = p.size * (2.05 - t * 0.85);
        ctx.globalAlpha = alpha * 0.9;
        ctx.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2);

        if (p.kind === 'crackleStar' || (p.strobeFreq > 15 && strobe > 0.9)) {
          const sr = p.size * 1.7;
          ctx.drawImage(this.starSprite, p.x - sr, p.y - sr, sr * 2, sr * 2);
        }
        ctx.restore();
      } else if (p.kind === 'spark' || p.kind === 'dust' || p.kind === 'yearDot') {
        const sprite = this.glowSprites[p.colorIdx] ?? this.glowSprites[0];
        const radius =
          p.kind === 'yearDot'
            ? p.size * (1.2 + Math.sin(p.life * 8 + p.swayPhase) * 0.2)
            : p.size * (1.9 - t * 0.7);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = p.kind === 'dust' ? alpha * 0.52 : alpha;
        ctx.drawImage(sprite, p.x - radius, p.y - radius, radius * 2, radius * 2);
        if (p.kind === 'yearDot' && strobe > 0.86) {
          ctx.drawImage(this.starSprite, p.x - radius * 0.9, p.y - radius * 0.9, radius * 1.8, radius * 1.8);
        }
        ctx.restore();
      } else if (p.kind === 'heart') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        const sz = p.size * (0.85 + (1 - t) * 0.32);
        this.drawHeartPath(ctx, sz);
        ctx.fillStyle = PALETTE[p.colorIdx];
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 250, 236, 0.78)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // Inner specular highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.beginPath();
        ctx.ellipse(-sz * 0.24, sz * 0.14, sz * 0.14, sz * 0.08, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'petal') {
        this.drawBlossom(ctx, p.x, p.y, p.size, p.rotation, alpha, PALETTE[p.colorIdx]);
      } else if (p.kind === 'envelope') {
        this.drawEnvelope(ctx, p.x, p.y, p.size, p.rotation, alpha);
      } else if (p.kind === 'lantern') {
        this.drawLantern(ctx, p.x, p.y, p.size, alpha, options.timeSec + p.swayPhase);
      }
    }

    // Interactive Step 3 -> Step 4 heart-drawing outline, center target, and ready-to-pinch hold
    if (
      options.heartChallenge &&
      (options.heartChallenge.phase === 'draw' ||
        options.heartChallenge.phase === 'center' ||
        options.heartChallenge.phase === 'ready_pinch')
    ) {
      this.renderHeartChallenge(ctx, options.heartChallenge, options.timeSec);
    }

    // Upgraded AR Hand Tracking Interface
    if (options.showSkeleton && hands.length > 0 && !options.isDemoMode) {
      this.renderHandHUD(ctx, hands, options.timeSec);
    }

    // Integrated hold-to-trigger gauge & countdown orb
    if (options.holdCenter && options.holdProgress > 0.08 && options.holdProgress < 1) {
      this.renderHoldRing(
        ctx,
        options.holdCenter,
        options.holdProgress,
        options.holdLabel,
        options.countdownValue,
        options.timeSec,
      );
    }

    // Crisp single Vietnamese floating banner
    for (let i = 0; i < this.banners.length; i++) {
      const b = this.banners[i];
      const t = b.life / b.maxLife;
      const alpha = t < 0.14 ? t / 0.14 : t > 0.78 ? Math.max(0, (1 - t) / 0.22) : 1;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(b.scale, b.scale);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const mainSize = Math.max(24, Math.min(40, Math.round(this.width * 0.034)));
      ctx.font = `700 ${mainSize}px "Mali", "Be Vietnam Pro", system-ui, sans-serif`;
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(11, 9, 20, 0.85)';
      ctx.strokeText(b.text, 0, 0, this.width - 36);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, 0, 0, this.width - 36);

      if (b.subtext) {
        let subSize = Math.max(15, Math.min(22, Math.round(this.width * 0.018)));
        ctx.font = `600 ${subSize}px "Mali", "Be Vietnam Pro", system-ui, sans-serif`;
        const maxSubW = this.width - 40;
        const measured = ctx.measureText(b.subtext).width;
        if (measured > maxSubW && measured > 0) {
          subSize = Math.max(12, Math.floor((subSize * maxSubW) / measured));
          ctx.font = `600 ${subSize}px "Mali", "Be Vietnam Pro", system-ui, sans-serif`;
        }
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(11, 9, 20, 0.8)';
        ctx.strokeText(b.subtext, 0, mainSize * 0.98, maxSubW);
        ctx.fillStyle = '#FFFDF5';
        ctx.fillText(b.subtext, 0, mainSize * 0.98, maxSubW);
      }
      ctx.restore();
    }
  }

  private renderAuroraCurtains(ctx: CanvasRenderingContext2D, timeSec: number): void {
    const env = Math.sin((this.auroraLife / this.auroraMaxLife) * Math.PI);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const bands = [
      { yBase: 0.22, amp: 28, color: '255, 107, 138', alpha: 0.22 * env },
      { yBase: 0.34, amp: 36, color: '245, 208, 138', alpha: 0.18 * env },
      { yBase: 0.18, amp: 22, color: '192, 132, 252', alpha: 0.14 * env },
    ];
    for (let b = 0; b < bands.length; b++) {
      const band = bands[b];
      ctx.beginPath();
      const baseY = this.height * band.yBase;
      ctx.moveTo(0, baseY);
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const x = (this.width * i) / steps;
        const wave = Math.sin(i * 0.55 + timeSec * (1.4 + b * 0.3) + b * 2.1) * band.amp;
        ctx.lineTo(x, baseY + wave);
      }
      ctx.lineTo(this.width, baseY + 180);
      ctx.lineTo(0, baseY + 180);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, baseY - band.amp, 0, baseY + 180);
      grad.addColorStop(0, `rgba(${band.color}, 0)`);
      grad.addColorStop(0.32, `rgba(${band.color}, ${band.alpha})`);
      grad.addColorStop(1, `rgba(${band.color}, 0)`);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  private renderHeartChallenge(
    ctx: CanvasRenderingContext2D,
    snap: HeartDrawSnapshot,
    timeSec: number,
  ): void {
    const pts = snap.guidePoints;
    if (pts.length < 3) return;
    const isCenterPhase = snap.phase === 'center';
    const isPinchPhase = snap.phase === 'ready_pinch';
    const isSolidHeart = isCenterPhase || isPinchPhase;
    const pulse = 1 + Math.sin(timeSec * 5.2) * 0.08;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Soft dark backing glow so heart outline reads clearly on bright webcams
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    if (isSolidHeart) {
      ctx.fillStyle = isPinchPhase ? 'rgba(255, 79, 121, 0.2)' : 'rgba(255, 107, 138, 0.14)';
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(11, 9, 20, 0.48)';
    ctx.lineWidth = isSolidHeart ? 9 : 7;
    ctx.stroke();

    // 2. Guide heart outline (dashed rose-gold while drawing, solid bright ruby-gold once drawn)
    ctx.strokeStyle = isPinchPhase ? '#FF6B8A' : isCenterPhase ? '#FFB7C5' : 'rgba(245, 208, 138, 0.72)';
    ctx.lineWidth = isSolidHeart ? 4.5 : 3;
    if (!isSolidHeart) ctx.setLineDash([10, 9]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Checkpoints around the heart outline
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const lit = snap.hitFlags[i];
      if (lit) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(this.glowSprites[3], p.x - 14, p.y - 14, 28, 28);
        ctx.drawImage(this.starSprite, p.x - 8, p.y - 8, 16, 16);
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(255, 247, 236, 0.52)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. User's drawn stroke path
    if (snap.userPath.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 107, 138, 0.52)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      snap.userPath.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      ctx.strokeStyle = '#FFF7EC';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      snap.userPath.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }

    // 5. Center target zone during 'center' or 'ready_pinch' phase
    const cx = snap.center.x;
    const cy = snap.center.y;
    if (isCenterPhase || isPinchPhase) {
      const tr = snap.radius * 0.42;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.glowSprites[3], -tr * 1.3 * pulse, -tr * 1.3 * pulse, tr * 2.6 * pulse, tr * 2.6 * pulse);
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.arc(0, 0, tr * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = isPinchPhase ? '#FF6B8A' : '#FFE7A3';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Hold progress arc inside the target ring
      if (isCenterPhase && snap.centerHoldProgress > 0.02) {
        ctx.beginPath();
        ctx.arc(0, 0, tr - 6, -Math.PI * 0.5, -Math.PI * 0.5 + snap.centerHoldProgress * Math.PI * 2);
        ctx.strokeStyle = '#FF6B8A';
        ctx.lineWidth = 6;
        ctx.stroke();
      }

      ctx.font = '700 15px "Mali", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(11, 9, 20, 0.85)';
      ctx.lineWidth = 4;
      const innerText = isPinchPhase ? 'Bắn tim ngay!' : 'Chạm vào đây';
      ctx.strokeText(innerText, 0, 0);
      ctx.fillStyle = '#FFFDF5';
      ctx.fillText(innerText, 0, 0);
      ctx.restore();
    }

    // 6. Crisp prompt above the heart
    const promptY = Math.max(92, cy - snap.radius - 26);
    const pct = Math.round(snap.drawProgress * 100);
    const label = isPinchPhase
      ? 'Bắn tim để làm trái tim bung nổ!'
      : isCenterPhase
        ? 'Đưa tay vào vòng tròn giữa trái tim'
        : `Chỉ giơ 1 ngón trỏ vẽ viền tim: ${pct}%`;
    ctx.font = '700 18px "Mali", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(11, 9, 20, 0.88)';
    ctx.lineWidth = 4.5;
    ctx.strokeText(label, cx, promptY);
    ctx.fillStyle = isCenterPhase ? '#FFB7C5' : '#FFE7A3';
    ctx.fillText(label, cx, promptY);

    ctx.restore();
  }

  private renderHandHUD(
    ctx: CanvasRenderingContext2D,
    hands: TrackedHand[],
    timeSec: number,
  ): void {
    const style = this.handStyle;
    const isLowTier = this.maxParticles < 320;
    const primaryHex = style === 'blossom' ? '#FFB7C5' : '#F5D08A';
    const accentHex = style === 'blossom' ? '#FF6B8A' : '#FFE7A3';
    const auraRgba = style === 'blossom' ? 'rgba(255, 107, 138, 0.38)' : 'rgba(245, 208, 138, 0.36)';
    const dimRgba = style === 'blossom' ? 'rgba(255, 183, 197, 0.28)' : 'rgba(192, 132, 252, 0.3)';

    for (const hand of hands) {
      const pts = hand.screenLandmarks;
      if (pts.length < 21) continue;

      const pc = hand.palmCenter;
      const palmRadiusPx = Math.max(
        22,
        Math.min(
          68,
          Math.hypot(pts[9].x - pts[0].x, pts[9].y - pts[0].y) * 0.42,
        ),
      );

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (style === 'minimal') {
        ctx.strokeStyle = 'rgba(245, 208, 138, 0.65)';
        ctx.lineWidth = 2;
        for (const chain of FINGER_CHAINS) {
          ctx.beginPath();
          chain.indices.forEach((idx, pos) => {
            if (pos === 0) ctx.moveTo(pts[idx].x, pts[idx].y);
            else ctx.lineTo(pts[idx].x, pts[idx].y);
          });
          ctx.stroke();
        }
        for (const [a, b] of PALM_ARCH) {
          ctx.beginPath();
          ctx.moveTo(pts[a].x, pts[a].y);
          ctx.lineTo(pts[b].x, pts[b].y);
          ctx.stroke();
        }
        for (const tipIdx of FINGERTIP_INDICES) {
          ctx.fillStyle = '#FFFDF5';
          ctx.beginPath();
          ctx.arc(pts[tipIdx].x, pts[tipIdx].y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }

      // 1. Translucent palm sacred-geometry energy lens
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const idx of KNUCKLE_ANCHORS) {
        ctx.lineTo(pts[idx].x, pts[idx].y);
      }
      ctx.closePath();
        const palmGrad = ctx.createRadialGradient(pc.x, pc.y, 4, pc.x, pc.y, palmRadiusPx * 1.45);
      if (style === 'blossom') {
        palmGrad.addColorStop(0, 'rgba(200, 29, 58, 0.28)');
        palmGrad.addColorStop(1, 'rgba(255, 183, 197, 0.06)');
      } else {
        palmGrad.addColorStop(0, 'rgba(18, 12, 28, 0.42)');
        palmGrad.addColorStop(0.65, 'rgba(245, 208, 138, 0.16)');
        palmGrad.addColorStop(1, 'rgba(200, 29, 58, 0.05)');
      }
      ctx.fillStyle = palmGrad;
      ctx.fill();
      ctx.strokeStyle = style === 'blossom' ? 'rgba(255, 107, 138, 0.7)' : 'rgba(245, 208, 138, 0.72)';
      ctx.lineWidth = 1.9;
      ctx.stroke();
      ctx.restore();

      // 2. Energy spokes from palm core to 5 knuckles
      ctx.save();
      ctx.strokeStyle = style === 'blossom' ? 'rgba(255, 183, 197, 0.28)' : 'rgba(245, 208, 138, 0.25)';
      ctx.lineWidth = 1.2;
      for (const idx of KNUCKLE_ANCHORS) {
        ctx.beginPath();
        ctx.moveTo(pc.x, pc.y);
        ctx.lineTo(pts[idx].x, pts[idx].y);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Multi-layer luminous finger conduits + traveling pulse particles
      for (let fIdx = 0; fIdx < FINGER_CHAINS.length; fIdx++) {
        const chain = FINGER_CHAINS[fIdx];
        const isOpen = hand.fingers[chain.key];

        // Outer soft aura
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = isOpen ? auraRgba : dimRgba;
        ctx.lineWidth = isOpen ? 6.5 : 3;
        ctx.beginPath();
        chain.indices.forEach((idx, pos) => {
          if (pos === 0) ctx.moveTo(pts[idx].x, pts[idx].y);
          else ctx.lineTo(pts[idx].x, pts[idx].y);
        });
        ctx.stroke();
        ctx.restore();

        // Crisp core conduit
        ctx.strokeStyle = isOpen ? accentHex : 'rgba(255, 247, 236, 0.45)';
        ctx.lineWidth = isOpen ? 2.1 : 1.3;
        ctx.beginPath();
        chain.indices.forEach((idx, pos) => {
          if (pos === 0) ctx.moveTo(pts[idx].x, pts[idx].y);
          else ctx.lineTo(pts[idx].x, pts[idx].y);
        });
        ctx.stroke();

        // Traveling luminous pulse gliding from wrist to fingertip on open fingers
        if (isOpen) {
          const u = (timeSec * 1.15 + fIdx * 0.21) % 1;
          const seg = Math.min(3, Math.floor(u * 4));
          const localT = u * 4 - seg;
          const pA = pts[chain.indices[seg]];
          const pB = pts[chain.indices[seg + 1]];
          const px = pA.x + (pB.x - pA.x) * localT;
          const py = pA.y + (pB.y - pA.y) * localT;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(this.glowSprites[5], px - 10, py - 10, 20, 20);
          ctx.restore();
        }
      }

      // 4. Dual counter-rotating Celestial / Blossom palm rings (high-contrast on bright walls)
      ctx.save();
      ctx.translate(pc.x, pc.y);
      ctx.rotate(timeSec * 0.65);
      ctx.strokeStyle = 'rgba(11, 9, 20, 0.45)';
      ctx.lineWidth = 4;
      ctx.setLineDash([palmRadiusPx * 0.36, palmRadiusPx * 0.22]);
      ctx.beginPath();
      ctx.arc(0, 0, palmRadiusPx * 0.88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = primaryHex;
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, palmRadiusPx * 0.88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!isLowTier) {
        ctx.rotate(-timeSec * 1.6);
        ctx.strokeStyle = style === 'blossom' ? '#FF6B8A' : '#FFE7A3';
        ctx.globalAlpha = 0.82;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, palmRadiusPx * 0.6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Center emblem
      if (style === 'blossom') {
        this.drawBlossom(ctx, 0, 0, palmRadiusPx * 0.26, timeSec * 0.8, 0.9, '#FFB7C5');
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(this.starSprite, -13, -13, 26, 26);
      }
      ctx.restore();

      // 5. Precision double-ring knuckle joints
      for (let i = 1; i < pts.length; i++) {
        if (FINGERTIP_INDICES.includes(i)) continue;
        const pt = pts[i];
        ctx.fillStyle = 'rgba(11, 9, 20, 0.85)';
        ctx.strokeStyle = primaryHex;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 6. Fingertip star reticles
      for (let tIdx = 0; tIdx < FINGERTIP_INDICES.length; tIdx++) {
        const pt = pts[FINGERTIP_INDICES[tIdx]];
        const isOpen = hand.fingers[FINGER_KEYS[tIdx]];
        const pulse = isOpen ? 1 + Math.sin(timeSec * 6.5 + tIdx) * 0.14 : 0.82;

        if (isOpen) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const halo = (style === 'blossom' ? 20 : 22) * pulse;
          ctx.drawImage(this.glowSprites[style === 'blossom' ? 3 : 1], pt.x - halo, pt.y - halo, halo * 2, halo * 2);
          ctx.translate(pt.x, pt.y);
          ctx.rotate(timeSec * 1.4 + tIdx);
          ctx.drawImage(this.starSprite, -12 * pulse, -12 * pulse, 24 * pulse, 24 * pulse);
          ctx.restore();

          ctx.strokeStyle = accentHex;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 9.5 * pulse, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = style === 'blossom' ? '#FF6B8A' : 'rgba(255, 183, 197, 0.85)';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 7. Pinch magnetic energy arc between thumb [4] & index [8]
      if (hand.pinchDistanceNorm < 0.55) {
        const a = pts[4];
        const b = pts[8];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#FF6B8A';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(
          mx + Math.sin(timeSec * 22) * 8,
          my - 10 + Math.cos(timeSec * 19) * 8,
          b.x,
          b.y,
        );
        ctx.stroke();
        ctx.drawImage(this.glowSprites[3], mx - 18, my - 18, 36, 36);
        ctx.restore();
      }

      ctx.restore();
    }

    // 8. Two-hand synergy energy bridge when both hands are visible
    if (hands.length >= 2 && style !== 'minimal') {
      const a = hands[0].screenLandmarks;
      const b = hands[1].screenLandmarks;
      if (a.length >= 21 && b.length >= 21) {
        const dIdx = Math.hypot(a[8].x - b[8].x, a[8].y - b[8].y);
        if (dIdx < 240) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = '#FF6B8A';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(a[8].x, a[8].y);
          ctx.lineTo(b[8].x, b[8].y);
          ctx.moveTo(a[4].x, a[4].y);
          ctx.lineTo(b[4].x, b[4].y);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  private renderHoldRing(
    ctx: CanvasRenderingContext2D,
    center: ScreenPoint,
    progress: number,
    label: string | null,
    countdownValue: number | null,
    timeSec: number,
  ): void {
    const r = countdownValue !== null ? 48 : 38;
    ctx.save();
    ctx.translate(center.x, center.y);

    // Charging golden aura for fist countdown
    if (countdownValue !== null) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const aura = 68 + progress * 42;
      ctx.globalAlpha = 0.55 + progress * 0.35;
      ctx.drawImage(this.glowSprites[1], -aura, -aura, aura * 2, aura * 2);
      ctx.rotate(timeSec * 3.2);
      ctx.drawImage(this.starSprite, -34, -34, 68, 68);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(245, 208, 138, 0.25)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 247, 236, 0.24)';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.5, -Math.PI * 0.5 + progress * Math.PI * 2);
    ctx.strokeStyle = '#FFE7A3';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (countdownValue !== null) {
      ctx.font = '700 40px "Mali", system-ui, sans-serif';
      ctx.strokeStyle = 'rgba(11, 9, 20, 0.8)';
      ctx.lineWidth = 4;
      ctx.strokeText(String(countdownValue), 0, 1);
      ctx.fillStyle = '#FFFDF5';
      ctx.fillText(String(countdownValue), 0, 1);
    } else if (label) {
      ctx.font = '700 14px "Mali", system-ui, sans-serif';
      ctx.fillStyle = '#FFFDF5';
      ctx.strokeStyle = 'rgba(11, 9, 20, 0.84)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(label, 0, -r - 16);
      ctx.fillText(label, 0, -r - 16);
    }
    ctx.restore();
  }

  private drawHeartPath(ctx: CanvasRenderingContext2D, size: number): void {
    ctx.beginPath();
    ctx.moveTo(0, size * 0.35);
    ctx.bezierCurveTo(-size * 0.55, -size * 0.35, -size, size * 0.15, 0, size);
    ctx.bezierCurveTo(size, size * 0.15, size * 0.55, -size * 0.35, 0, size * 0.35);
    ctx.closePath();
  }

  private drawBlossom(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    rot: number,
    alpha: number,
    color: string,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha * 0.94;
    ctx.fillStyle = color;
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((Math.PI * 2 * i) / 5);
      ctx.beginPath();
      ctx.ellipse(0, -size * 0.56, size * 0.38, size * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#FFE7A3';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawEnvelope(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    rot: number,
    alpha: number,
  ): void {
    const w = size * 0.72;
    const h = size * 1.1;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#C81D3A';
    ctx.strokeStyle = '#F5D08A';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 3);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.22);
    ctx.quadraticCurveTo(0, h * 0.04, w * 0.5, -h * 0.22);
    ctx.stroke();

    // Golden diamond seal
    ctx.fillStyle = '#FFE7A3';
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.22);
    ctx.lineTo(w * 0.19, -h * 0.08);
    ctx.lineTo(0, h * 0.06);
    ctx.lineTo(-w * 0.19, -h * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawLantern(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    alpha: number,
    phase: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    const flicker = 0.92 + Math.sin(phase * 7) * 0.08;
    const sprite = this.glowSprites[6];
    ctx.globalAlpha = alpha * 0.72 * flicker;
    ctx.drawImage(sprite, -size * 1.8, -size * 1.8, size * 3.6, size * 3.6);

    ctx.globalAlpha = alpha * 0.94;
    ctx.fillStyle = '#E8733A';
    ctx.strokeStyle = '#F5D08A';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-size * 0.45, -size * 0.62, size * 0.9, size * 1.15, size * 0.35);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFF7D6';
    ctx.beginPath();
    ctx.arc(0, size * 0.08, size * 0.24 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  captureKeepsake(
    video: HTMLVideoElement | null,
    effectsCanvas: HTMLCanvasElement,
    gift: GiftConfig,
    isDemoMode: boolean,
  ): string {
    const out = document.createElement('canvas');
    const outW = 1280;
    const outH = 720;
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext('2d');
    if (!ctx) return '';

    const bg = ctx.createRadialGradient(outW * 0.5, outH * 0.35, 80, outW * 0.5, outH * 0.5, outW * 0.7);
    bg.addColorStop(0, '#2B0E20');
    bg.addColorStop(1, '#0B0914');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, outW, outH);

    if (!isDemoMode && video && video.readyState >= 2 && video.videoWidth > 0) {
      const va = video.videoWidth / video.videoHeight;
      const ca = outW / outH;
      let dw = outW;
      let dh = outH;
      let ox = 0;
      let oy = 0;
      if (va > ca) {
        dw = outH * va;
        ox = (outW - dw) * 0.5;
      } else {
        dh = outW / va;
        oy = (outH - dh) * 0.5;
      }
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(video, -(ox + dw), oy, dw, dh);
      ctx.restore();
    }

    ctx.drawImage(effectsCanvas, 0, 0, outW, outH);

    ctx.strokeStyle = 'rgba(245, 208, 138, 0.78)';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, outW - 40, outH - 40);

    const barGrad = ctx.createLinearGradient(0, outH - 120, 0, outH);
    barGrad.addColorStop(0, 'rgba(11, 9, 20, 0)');
    barGrad.addColorStop(1, 'rgba(11, 9, 20, 0.8)');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, outH - 120, outW, 120);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#F5D08A';
    ctx.font = '700 34px "Mali", system-ui, sans-serif';
    ctx.fillText(`${gift.headline}`, outW * 0.5, outH - 66);
    ctx.fillStyle = '#FFFDF5';
    ctx.font = '600 20px "Mali", system-ui, sans-serif';
    ctx.fillText(`Gửi ${gift.toName} • Từ ${gift.fromName}`, outW * 0.5, outH - 34);

    return out.toDataURL('image/png');
  }
}
