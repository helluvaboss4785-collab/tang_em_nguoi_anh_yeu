import QRCode from 'qrcode';
import { buildGiftShareUrl, normalizeGiftConfig } from '../config/giftConfig';
import type { GiftConfig } from '../vision/types';

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export class ShareStudioModal {
  private root: HTMLElement;
  private isOpen = false;
  private onApply: (cfg: GiftConfig, shareUrl: string) => void;
  private onToast: (msg: string) => void;

  constructor(
    container: HTMLElement,
    options: {
      onApply: (cfg: GiftConfig, shareUrl: string) => void;
      onToast: (msg: string) => void;
    },
  ) {
    this.onApply = options.onApply;
    this.onToast = options.onToast;

    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop studio-backdrop hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Tạo link chúc mừng năm mới gửi người yêu');
    container.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  open(currentGift: GiftConfig): void {
    this.isOpen = true;
    const isFile = window.location.protocol === 'file:';

    this.root.innerHTML = `
      <div class="studio-card">
        <button class="modal-close" type="button" id="studio-close" aria-label="Đóng">×</button>
        <div class="studio-eyebrow">CÁ NHÂN HÓA QUÀ TẶNG</div>
        <h2 class="studio-title">Tạo Link Gửi Người Yêu</h2>
        <p class="studio-sub">
          Mọi lời chúc được mã hóa gọn ngay trong đường link <code>#gift=...</code> — không cần máy chủ, không lưu dữ liệu lên mạng. Mở link là dùng được ngay trên điện thoại hoặc laptop.
        </p>

        ${
          isFile
            ? `<div class="studio-warning">Bạn đang mở file trực tiếp. Khi đưa web lên Netlify/Vercel/GitHub Pages (xem file DEPLOY.md), link tạo ra sẽ gửi được qua Messenger hoặc Zalo ngay lập tức.</div>`
            : ''
        }

        <div class="studio-grid">
          <div class="studio-form">
            <div class="field-row">
              <label class="field">
                <span>Tên người nhận</span>
                <input id="gift-to" type="text" maxlength="60" value="${escapeAttr(currentGift.toName)}" placeholder="VD: Ngô Khánh Quỳnh" />
              </label>
              <label class="field">
                <span>Tên của bạn</span>
                <input id="gift-from" type="text" maxlength="60" value="${escapeAttr(currentGift.fromName)}" placeholder="VD: Anh" />
              </label>
            </div>

            <div class="field-row">
              <label class="field">
                <span>Ngày bắt đầu yêu (tùy chọn)</span>
                <input id="gift-date" type="date" value="${escapeAttr(currentGift.startDate ?? '')}" />
              </label>
              <label class="field">
                <span>Tiêu đề đầu trang</span>
                <input id="gift-headline" type="text" maxlength="90" value="${escapeAttr(currentGift.headline)}" />
              </label>
            </div>

            <label class="field">
              <span>Tiêu đề bức thư tình</span>
              <input id="gift-letter-title" type="text" maxlength="110" value="${escapeAttr(currentGift.letterTitle)}" />
            </label>

            <label class="field">
              <span>Nội dung thư chúc mừng năm mới</span>
              <textarea id="gift-letter-body" rows="5" maxlength="1800">${escapeAttr(currentGift.letterBody)}</textarea>
            </label>

            <label class="field">
              <span>Lời chúc bao lì xì 1</span>
              <input id="gift-wish-0" type="text" maxlength="260" value="${escapeAttr(currentGift.wishes[0])}" />
            </label>
            <label class="field">
              <span>Lời chúc bao lì xì 2</span>
              <input id="gift-wish-1" type="text" maxlength="260" value="${escapeAttr(currentGift.wishes[1])}" />
            </label>
            <label class="field">
              <span>Lời chúc bao lì xì 3</span>
              <input id="gift-wish-2" type="text" maxlength="260" value="${escapeAttr(currentGift.wishes[2])}" />
            </label>
          </div>

          <div class="studio-preview">
            <div class="qr-box">
              <canvas id="studio-qr-canvas" width="200" height="200" aria-label="Mã QR mở quà năm mới"></canvas>
              <span>Quét bằng camera điện thoại</span>
            </div>

            <label class="field">
              <span>Đường link gửi người yêu</span>
              <textarea id="studio-url-out" rows="4" readonly></textarea>
            </label>

            <div class="studio-actions">
              <button type="button" class="btn-primary" id="studio-copy">Sao Chép Link</button>
              <button type="button" class="btn-secondary" id="studio-apply">Áp Dụng &amp; Xem Thử</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.classList.remove('hidden');
    requestAnimationFrame(() => this.root.classList.add('is-visible'));

    const readForm = (): GiftConfig => {
      const val = (id: string) =>
        (this.root.querySelector(`#${id}`) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? '';
      return normalizeGiftConfig({
        toName: val('gift-to'),
        fromName: val('gift-from'),
        year: currentGift.year,
        startDate: val('gift-date'),
        headline: val('gift-headline'),
        letterTitle: val('gift-letter-title'),
        letterBody: val('gift-letter-body'),
        wishes: [val('gift-wish-0'), val('gift-wish-1'), val('gift-wish-2')],
      });
    };

    const urlOut = this.root.querySelector('#studio-url-out') as HTMLTextAreaElement;
    const qrCanvas = this.root.querySelector('#studio-qr-canvas') as HTMLCanvasElement;

    const refreshPreview = () => {
      const cfg = readForm();
      const url = buildGiftShareUrl(cfg);
      urlOut.value = url;
      if (qrCanvas) {
        void QRCode.toCanvas(qrCanvas, url, {
          width: 196,
          margin: 1,
          errorCorrectionLevel: 'L',
          color: {
            dark: '#1D0E18',
            light: '#FFF7EC',
          },
        }).catch(() => {
          // Extremely long URLs may exceed QR capacity gracefully.
        });
      }
    };

    refreshPreview();

    const inputs = this.root.querySelectorAll('input, textarea:not([readonly])');
    inputs.forEach((el) => el.addEventListener('input', refreshPreview));

    this.root.querySelector('#studio-close')?.addEventListener('click', () => this.close());
    this.root.querySelector('#studio-copy')?.addEventListener('click', async () => {
      const url = urlOut.value;
      try {
        await navigator.clipboard.writeText(url);
        this.onToast('Đã sao chép link! Gửi ngay cho người thương nhé.');
      } catch {
        urlOut.select();
        document.execCommand('copy');
        this.onToast('Đã sao chép link!');
      }
    });

    this.root.querySelector('#studio-apply')?.addEventListener('click', () => {
      const cfg = readForm();
      const url = buildGiftShareUrl(cfg);
      window.history.replaceState(null, '', url.includes('#') ? `#${url.split('#')[1]}` : url);
      this.onApply(cfg, url);
      this.close();
      this.onToast(`Đã áp dụng lời chúc gửi riêng ${cfg.toName}.`);
    });
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('is-visible');
    window.setTimeout(() => this.root.classList.add('hidden'), 220);
  }
}
