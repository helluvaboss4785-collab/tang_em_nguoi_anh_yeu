import { computeDaysTogether } from '../config/giftConfig';
import type { GiftConfig } from '../vision/types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface BurstParticle {
  kind: 'spark' | 'heart' | 'blossom' | 'confetti' | 'ring';
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
}

const CORNER_ORNAMENT_SVG = `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
  <path d="M2 34V10a8 8 0 0 1 8-8h24"/>
  <path d="M7 28V14a7 7 0 0 1 7-7h14" opacity="0.6"/>
  <circle cx="9" cy="9" r="2.2" fill="currentColor" stroke="none"/>
</svg>`;

export class LoveLetterModal {
  private root: HTMLElement;
  private isOpen = false;
  private onSavePhoto: () => void;
  private onClose?: () => void;
  private onExplode?: () => void;
  private burstCanvas: HTMLCanvasElement | null = null;
  private burstCtx: CanvasRenderingContext2D | null = null;
  private particles: BurstParticle[] = [];
  private rafId = 0;
  private lastTickMs = 0;
  private flashAlpha = 0;
  private timers: number[] = [];

  constructor(
    container: HTMLElement,
    options: { onSavePhoto: () => void; onClose?: () => void; onExplode?: () => void },
  ) {
    this.onSavePhoto = options.onSavePhoto;
    this.onClose = options.onClose;
    this.onExplode = options.onExplode;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop letter-backdrop hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Thư chúc mừng năm mới 2027');
    container.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  private clearTimers(): void {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers = [];
  }

  private resizeBurstCanvas(): void {
    if (!this.burstCanvas || !this.burstCtx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.burstCanvas.width = Math.max(1, Math.round(w * dpr));
    this.burstCanvas.height = Math.max(1, Math.round(h * dpr));
    this.burstCanvas.style.width = `${w}px`;
    this.burstCanvas.style.height = `${h}px`;
    this.burstCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private spawnExplosion(cx: number, cy: number): void {
    const colors = ['#FFE7A3', '#F5D08A', '#FF6B8A', '#FFB7C5', '#E02849', '#FFFDF5', '#FF9E64'];
    this.flashAlpha = 0.72;

    // Double shockwave rings
    this.particles.push(
      {
        kind: 'ring',
        x: cx,
        y: cy,
        px: cx,
        py: cy,
        vx: 0,
        vy: 0,
        size: 24,
        color: '#FFE7A3',
        rotation: 0,
        vRot: 0,
        life: 0,
        maxLife: 0.56,
        gravity: 0,
        drag: 1,
      },
      {
        kind: 'ring',
        x: cx,
        y: cy,
        px: cx,
        py: cy,
        vx: 0,
        vy: 0,
        size: 14,
        color: '#FF6B8A',
        rotation: 0,
        vRot: 0,
        life: 0,
        maxLife: 0.72,
        gravity: 0,
        drag: 1,
      },
    );

    // Trailing sparks
    for (let i = 0; i < 48; i++) {
      const a = (Math.PI * 2 * i) / 48 + (Math.random() - 0.5) * 0.14;
      const spd = 190 + Math.random() * 290;
      this.particles.push({
        kind: 'spark',
        x: cx,
        y: cy,
        px: cx,
        py: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        size: 3 + Math.random() * 3.5,
        color: colors[i % colors.length],
        rotation: a,
        vRot: 0,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.55,
        gravity: 240,
        drag: 0.94,
      });
    }

    // Hearts bursting out of the envelope
    for (let i = 0; i < 18; i++) {
      const a = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.25;
      const spd = 120 + Math.random() * 220;
      this.particles.push({
        kind: 'heart',
        x: cx,
        y: cy,
        px: cx,
        py: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 95,
        size: 10 + Math.random() * 11,
        color: i % 3 === 0 ? '#E02849' : i % 3 === 1 ? '#FF6B8A' : '#FFB7C5',
        rotation: (Math.random() - 0.5) * 0.7,
        vRot: (Math.random() - 0.5) * 2.2,
        life: 0,
        maxLife: 1.45 + Math.random() * 0.75,
        gravity: 95,
        drag: 0.96,
      });
    }

    // 5-petal peach blossoms
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 100 + Math.random() * 210;
      this.particles.push({
        kind: 'blossom',
        x: cx,
        y: cy,
        px: cx,
        py: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 70,
        size: 7 + Math.random() * 6,
        color: i % 3 === 0 ? '#FFE7A3' : '#FFB7C5',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 3.8,
        life: 0,
        maxLife: 2.0 + Math.random() * 0.85,
        gravity: 58,
        drag: 0.968,
      });
    }

    // Metallic confetti ribbons
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 135 + Math.random() * 260;
      this.particles.push({
        kind: 'confetti',
        x: cx,
        y: cy,
        px: cx,
        py: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 110,
        size: 6 + Math.random() * 5,
        color: i % 2 === 0 ? '#F5D08A' : i % 3 === 0 ? '#E02849' : '#FFFDF5',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 8,
        life: 0,
        maxLife: 1.85 + Math.random() * 0.9,
        gravity: 165,
        drag: 0.965,
      });
    }

    this.onExplode?.();
    this.startBurstLoop();
  }

  private startBurstLoop(): void {
    if (this.rafId) return;
    this.lastTickMs = performance.now();
    const tick = (nowMs: number) => {
      if (!this.burstCanvas || !this.burstCtx) {
        this.rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTickMs) / 1000));
      this.lastTickMs = nowMs;

      const ctx = this.burstCtx;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      if (this.flashAlpha > 0.01) {
        const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.55);
        g.addColorStop(0, `rgba(255, 245, 210, ${this.flashAlpha})`);
        g.addColorStop(0.45, `rgba(255, 140, 165, ${this.flashAlpha * 0.35})`);
        g.addColorStop(1, 'rgba(255, 140, 165, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.9);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        const t = p.life / p.maxLife;
        const alpha = t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / 0.88);

        p.px = p.x;
        p.py = p.y;
        const dragPow = Math.pow(p.drag, dt * 60);
        p.vx *= dragPow;
        p.vy = p.vy * dragPow + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vRot * dt;

        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.kind === 'ring') {
          const r = p.size + t * 340;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1.5, (1 - t) * 7);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'spark') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1.5, p.size * (1 - t * 0.45));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.px, p.py);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();

          ctx.fillStyle = '#FFFDF5';
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.4, p.size * 0.55), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'heart') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          const s = p.size;
          ctx.beginPath();
          ctx.moveTo(0, s * 0.35);
          ctx.bezierCurveTo(-s * 0.55, -s * 0.35, -s, s * 0.15, 0, s);
          ctx.bezierCurveTo(s, s * 0.15, s * 0.55, -s * 0.35, 0, s * 0.35);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,250,236,0.7)';
          ctx.lineWidth = 1;
          ctx.stroke();
        } else if (p.kind === 'blossom') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          for (let k = 0; k < 5; k++) {
            ctx.save();
            ctx.rotate((Math.PI * 2 * k) / 5);
            ctx.beginPath();
            ctx.ellipse(0, -p.size * 0.55, p.size * 0.36, p.size * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = '#FFE7A3';
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.24, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'confetti') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size, -p.size * 0.42, p.size * 2, p.size * 0.84);
        }
        ctx.restore();
      }

      if (this.particles.length > 0 || this.flashAlpha > 0.01) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = 0;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  open(gift: GiftConfig): void {
    this.clearTimers();
    this.particles = [];
    this.flashAlpha = 0;
    this.isOpen = true;

    const days = computeDaysTogether(gift.startDate);
    const paragraphs = gift.letterBody
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join('');

    const daysBadge =
      days !== null
        ? `<div class="days-badge">Quen nhau <strong>${days}</strong> ngày rồi</div>`
        : `<div class="days-badge">Thư đầu năm <strong>${gift.year}</strong></div>`;

    const wishCards = gift.wishes
      .map(
        (w, i) => `
          <div class="wish-ticket">
            <span class="wish-num">0${i + 1}</span>
            <p>${escapeHtml(w)}</p>
          </div>
        `,
      )
      .join('');

    this.root.innerHTML = `
      <canvas class="letter-burst-canvas" id="letter-burst-canvas" aria-hidden="true"></canvas>
      <div class="envelope-stage">
        <div class="envelope-shell is-charging" id="envelope-shell">
          <div class="envelope-body-trim"></div>
          <div class="envelope-fold envelope-left"></div>
          <div class="envelope-fold envelope-right"></div>
          <div class="envelope-fold envelope-bottom"></div>
          <div class="envelope-flap"></div>
          <div class="wax-seal">
            <span class="wax-year">${gift.year}</span>
          </div>
          <div class="envelope-caption">Gửi ${escapeHtml(gift.toName)}</div>
        </div>

        <article class="letter-card" id="letter-card">
          <div class="letter-frame">
            <span class="letter-corner lc-tl">${CORNER_ORNAMENT_SVG}</span>
            <span class="letter-corner lc-tr">${CORNER_ORNAMENT_SVG}</span>
            <span class="letter-corner lc-bl">${CORNER_ORNAMENT_SVG}</span>
            <span class="letter-corner lc-br">${CORNER_ORNAMENT_SVG}</span>

            <button class="modal-close" type="button" id="letter-close" aria-label="Đóng thư">×</button>

            <div class="letter-top-row">
              <div>
                <div class="letter-eyebrow">CHÚC MỪNG NĂM MỚI</div>
                <div class="letter-year-hero">${gift.year}</div>
              </div>
              <div class="letter-stamp" aria-hidden="true">
                <span class="stamp-tag">XUÂN</span>
                <strong class="stamp-year">${gift.year}</strong>
                <span class="stamp-sub">VN • ĐINH MÙI</span>
              </div>
            </div>

            <h2 class="letter-title">${escapeHtml(gift.letterTitle)}</h2>
            ${daysBadge}

            <div class="letter-divider" aria-hidden="true">
              <span></span><i>✦</i><span></span>
            </div>

            <div class="letter-salutation">${gift.toName === 'Ngô Khánh Quỳnh' ? 'Gửi Bắp yêu của anh,' : `Gửi ${escapeHtml(gift.toName)},`}</div>
            <div class="letter-body">${paragraphs}</div>

            <div class="letter-divider" aria-hidden="true">
              <span></span><i>✦</i><span></span>
            </div>

            <div class="letter-wishes">
              <div class="wishes-heading">3 lời chúc đầu năm ${gift.year}</div>
              <div class="wish-ticket-list">${wishCards}</div>
            </div>

            <div class="letter-footer-row">
              <div class="letter-postmark" aria-hidden="true">
                <span>ĐÃ GỬI</span>
                <strong>${gift.year}</strong>
              </div>
              <div class="letter-signature">
                <span>Từ,</span>
                <strong>${escapeHtml(gift.fromName)}</strong>
              </div>
            </div>

            <div class="letter-actions">
              <button type="button" class="btn-primary" id="letter-save-photo">Lưu ảnh kỉ niệm</button>
              <button type="button" class="btn-secondary" id="letter-reburst">Nổ pháo lại</button>
              <button type="button" class="btn-secondary" id="letter-keep-playing">Đóng &amp; bắn tiếp</button>
            </div>
          </div>
        </article>
      </div>
    `;

    this.burstCanvas = this.root.querySelector('#letter-burst-canvas') as HTMLCanvasElement | null;
    this.burstCtx = this.burstCanvas?.getContext('2d') ?? null;
    this.resizeBurstCanvas();

    this.root.classList.remove('hidden');
    requestAnimationFrame(() => {
      this.root.classList.add('is-visible');
      const shell = this.root.querySelector('#envelope-shell');

      // Stage 1 -> 2: Envelope shakes briefly then EXPLODES!
      this.timers.push(
        window.setTimeout(() => {
          shell?.classList.remove('is-charging');
          shell?.classList.add('is-exploding');
          this.spawnExplosion(window.innerWidth * 0.5, window.innerHeight * 0.5);
        }, 320),
      );

      // Stage 3: Detailed letter springs out of the burst
      this.timers.push(
        window.setTimeout(() => {
          this.root.querySelector('#letter-card')?.classList.add('is-revealed');
        }, 480),
      );

      this.timers.push(
        window.setTimeout(() => {
          shell?.classList.add('hidden');
        }, 820),
      );
    });

    this.root.querySelector('#letter-close')?.addEventListener('click', () => this.close());
    this.root.querySelector('#letter-keep-playing')?.addEventListener('click', () => this.close());
    this.root.querySelector('#letter-save-photo')?.addEventListener('click', () => this.onSavePhoto());
    this.root.querySelector('#letter-reburst')?.addEventListener('click', () => {
      this.spawnExplosion(window.innerWidth * 0.5, window.innerHeight * 0.48);
    });
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.clearTimers();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.root.classList.remove('is-visible');
    window.setTimeout(() => {
      this.root.classList.add('hidden');
      this.particles = [];
      this.onClose?.();
    }, 240);
  }

  getOpenState(): boolean {
    return this.isOpen;
  }
}
