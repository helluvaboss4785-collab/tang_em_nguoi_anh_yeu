import { computeDaysTogether } from '../config/giftConfig';
import type { GiftConfig } from '../vision/types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class LoveLetterModal {
  private root: HTMLElement;
  private isOpen = false;
  private onSavePhoto: () => void;
  private onClose?: () => void;

  constructor(container: HTMLElement, options: { onSavePhoto: () => void; onClose?: () => void }) {
    this.onSavePhoto = options.onSavePhoto;
    this.onClose = options.onClose;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop letter-backdrop hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Bức thư tình năm mới');
    container.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  open(gift: GiftConfig): void {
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
        : `<div class="days-badge">Chào năm mới <strong>${gift.year}</strong></div>`;

    this.root.innerHTML = `
      <div class="envelope-stage">
        <div class="envelope-shell" id="envelope-shell">
          <div class="envelope-pocket"></div>
          <div class="envelope-flap"></div>
          <div class="wax-seal">${gift.year}</div>
          <div class="envelope-caption">Gửi ${escapeHtml(gift.toName)}</div>
        </div>
        <article class="letter-card" id="letter-card">
          <button class="modal-close" type="button" id="letter-close" aria-label="Đóng thư">×</button>
          <div class="letter-eyebrow">CHÚC MỪNG NĂM MỚI</div>
          <div class="letter-year-hero">${gift.year}</div>
          <h2 class="letter-title">${escapeHtml(gift.letterTitle)}</h2>
          ${daysBadge}
          <div class="letter-salutation">Chào ${escapeHtml(gift.toName)},</div>
          <div class="letter-body">${paragraphs}</div>
          <div class="letter-wishes">
            <div class="wishes-heading">3 lời chúc đầu năm</div>
            <ul>
              ${gift.wishes.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}
            </ul>
          </div>
          <div class="letter-signature">
            <span>Từ,</span>
            <strong>${escapeHtml(gift.fromName)}</strong>
          </div>
          <div class="letter-actions">
            <button type="button" class="btn-primary" id="letter-save-photo">Lưu ảnh kỉ niệm</button>
            <button type="button" class="btn-secondary" id="letter-keep-playing">Đóng &amp; bắn pháo tiếp</button>
          </div>
        </article>
      </div>
    `;

    this.root.classList.remove('hidden');
    requestAnimationFrame(() => {
      this.root.classList.add('is-visible');
      const shell = this.root.querySelector('#envelope-shell');
      shell?.classList.add('is-opening');
      window.setTimeout(() => {
        shell?.classList.add('is-gone');
        this.root.querySelector('#letter-card')?.classList.add('is-revealed');
      }, 360);
      window.setTimeout(() => {
        shell?.classList.add('hidden');
      }, 660);
    });

    this.root.querySelector('#letter-close')?.addEventListener('click', () => this.close());
    this.root.querySelector('#letter-keep-playing')?.addEventListener('click', () => this.close());
    this.root.querySelector('#letter-save-photo')?.addEventListener('click', () => this.onSavePhoto());
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('is-visible');
    window.setTimeout(() => {
      this.root.classList.add('hidden');
      this.onClose?.();
    }, 240);
  }

  getOpenState(): boolean {
    return this.isOpen;
  }
}
