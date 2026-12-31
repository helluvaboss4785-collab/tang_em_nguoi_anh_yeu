import type { GiftConfig } from '../vision/types';

export const DEFAULT_GIFT_CONFIG: GiftConfig = {
  toName: 'Ngô Khánh Quỳnh',
  fromName: 'Anh',
  year: 2027,
  startDate: '',
  headline: 'Chúc Mừng Năm Mới 2027',
  letterTitle: 'Chúc Quỳnh năm 2027 thật vui',
  letterBody:
    'Năm cũ đã qua, anh làm trang nhỏ này với mong muốn đc gửi một vài lời chúc đến cho em vào thời điểm chuyển mình của thời gian này.\n\nSang 2027, anh mong em luôn được khỏe mạnh, luôn ngủ đủ giấc, giảm bớt được áp lực trong chuyện học hành và lúc nào cũng được thấy em được thoải mái và hạnh phúc với những gì mình làm. Mong sang năm, dù chuyện vui hay chuyện buồn đi chăng nữa, nếu vui thì để anh vui chung, nếu buồn thì hãy san sẻ bớt với anh nhé!\n\nCảm ơn em đã đi cùng anh suốt thời gian qua. Mong năm mới hai đứa lại có nhiều kỉ niệm vui với nhau nhé! Anh yêu em và chỉ riêng mình em thôi đó! 💓🐮',
  wishes: [
    'Chúc em năm 2027 sức khỏe tốt, ngủ ngon và gặp nhiều chuyện vui.',
    'Mong mọi kế hoạch em đặt ra đều làm được thuận lợi.',
    'Cần người đi ăn hay nghe kể chuyện thì lúc nào anh cũng sẵn sàng.',
  ],
};

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  let normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  while (normalized.length % 4 !== 0) {
    normalized += '=';
  }
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sanitizeText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : fallback;
}

function sanitizeDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function sanitizeYear(value: unknown): number {
  const n = typeof value === 'number' ? Math.round(value) : Number.parseInt(String(value), 10);
  if (Number.isFinite(n) && n >= 2024 && n <= 2100) return n;
  return DEFAULT_GIFT_CONFIG.year;
}

export function normalizeGiftConfig(input: Partial<GiftConfig>): GiftConfig {
  const rawWishes = Array.isArray(input.wishes) ? input.wishes : [];
  const wishes: [string, string, string] = [
    sanitizeText(rawWishes[0], DEFAULT_GIFT_CONFIG.wishes[0], 260),
    sanitizeText(rawWishes[1], DEFAULT_GIFT_CONFIG.wishes[1], 260),
    sanitizeText(rawWishes[2], DEFAULT_GIFT_CONFIG.wishes[2], 260),
  ];

  return {
    toName: sanitizeText(input.toName, DEFAULT_GIFT_CONFIG.toName, 60),
    fromName: sanitizeText(input.fromName, DEFAULT_GIFT_CONFIG.fromName, 60),
    year: sanitizeYear(input.year),
    startDate: sanitizeDate(input.startDate),
    headline: sanitizeText(input.headline, DEFAULT_GIFT_CONFIG.headline, 90),
    letterTitle: sanitizeText(input.letterTitle, DEFAULT_GIFT_CONFIG.letterTitle, 110),
    letterBody: sanitizeText(input.letterBody, DEFAULT_GIFT_CONFIG.letterBody, 1800),
    wishes,
  };
}

export function encodeGiftConfig(cfg: GiftConfig): string {
  const clean = normalizeGiftConfig(cfg);
  const compact: Record<string, unknown> = {};
  if (clean.toName !== DEFAULT_GIFT_CONFIG.toName) compact.t = clean.toName;
  if (clean.fromName !== DEFAULT_GIFT_CONFIG.fromName) compact.f = clean.fromName;
  if (clean.year !== DEFAULT_GIFT_CONFIG.year) compact.y = clean.year;
  if ((clean.startDate || '') !== (DEFAULT_GIFT_CONFIG.startDate || '')) compact.d = clean.startDate || '';
  if (clean.headline !== DEFAULT_GIFT_CONFIG.headline) compact.h = clean.headline;
  if (clean.letterTitle !== DEFAULT_GIFT_CONFIG.letterTitle) compact.lt = clean.letterTitle;
  if (clean.letterBody !== DEFAULT_GIFT_CONFIG.letterBody) compact.lb = clean.letterBody;
  if (
    clean.wishes[0] !== DEFAULT_GIFT_CONFIG.wishes[0] ||
    clean.wishes[1] !== DEFAULT_GIFT_CONFIG.wishes[1] ||
    clean.wishes[2] !== DEFAULT_GIFT_CONFIG.wishes[2]
  ) {
    compact.w = clean.wishes;
  }
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export function extractGiftToken(hashOrSearch: string): string | null {
  if (!hashOrSearch) return null;
  const cleaned = hashOrSearch.replace(/^[#?]+/, '');
  const parts = cleaned.split('&');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx);
    const val = part.slice(idx + 1);
    if (key === 'gift' && val.length > 0) {
      try {
        return decodeURIComponent(val);
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function decodeGiftConfig(hashOrSearch: string): GiftConfig {
  const token = extractGiftToken(hashOrSearch);
  if (!token) return { ...DEFAULT_GIFT_CONFIG, wishes: [...DEFAULT_GIFT_CONFIG.wishes] as [string, string, string] };

  try {
    const bytes = base64UrlToBytes(token);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_GIFT_CONFIG, wishes: [...DEFAULT_GIFT_CONFIG.wishes] as [string, string, string] };
    }

    return normalizeGiftConfig({
      toName: (parsed.t ?? parsed.toName) as string,
      fromName: (parsed.f ?? parsed.fromName) as string,
      year: (parsed.y ?? parsed.year) as number,
      startDate: (parsed.d ?? parsed.startDate) as string,
      headline: (parsed.h ?? parsed.headline) as string,
      letterTitle: (parsed.lt ?? parsed.letterTitle) as string,
      letterBody: (parsed.lb ?? parsed.letterBody) as string,
      wishes: (parsed.w ?? parsed.wishes) as [string, string, string],
    });
  } catch {
    return { ...DEFAULT_GIFT_CONFIG, wishes: [...DEFAULT_GIFT_CONFIG.wishes] as [string, string, string] };
  }
}

export function isPersonalizedGiftUrl(hash = window.location.hash, search = window.location.search): boolean {
  return Boolean(extractGiftToken(hash) || extractGiftToken(search));
}

export function loadGiftConfigFromLocation(): { config: GiftConfig; isPersonalized: boolean } {
  const hashToken = extractGiftToken(window.location.hash);
  const searchToken = extractGiftToken(window.location.search);
  const raw = hashToken ? `#gift=${hashToken}` : searchToken ? `?gift=${searchToken}` : '';
  return {
    config: decodeGiftConfig(raw),
    isPersonalized: Boolean(hashToken || searchToken),
  };
}

export function buildGiftShareUrl(cfg: GiftConfig, baseUrl?: string): string {
  const base = baseUrl ?? `${window.location.origin}${window.location.pathname}`;
  const cleanBase = base.split('#')[0].split('?')[0];
  return `${cleanBase}#gift=${encodeGiftConfig(cfg)}`;
}

export function computeDaysTogether(startDate?: string, referenceDate: Date = new Date()): number | null {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const [y, m, d] = startDate.split('-').map((n) => Number.parseInt(n, 10));
  const start = new Date(y, m - 1, d);
  if (Number.isNaN(start.getTime())) return null;
  const ref = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const diffMs = ref.getTime() - start.getTime();
  if (diffMs < 0) return null;
  return Math.floor(diffMs / 86_400_000) + 1;
}
