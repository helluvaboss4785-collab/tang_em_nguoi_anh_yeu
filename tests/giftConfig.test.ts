import { describe, expect, it } from 'vitest';
import {
  buildGiftShareUrl,
  computeDaysTogether,
  decodeGiftConfig,
  DEFAULT_GIFT_CONFIG,
  encodeGiftConfig,
} from '../src/config/giftConfig';

describe('giftConfig', () => {
  it('roundtrips Vietnamese diacritics cleanly through Base64URL hash codec', () => {
    const custom = {
      toName: 'Ngô Khánh Quỳnh',
      fromName: 'Anh',
      year: 2027,
      startDate: '2025-02-14',
      headline: 'Chúc Mừng Năm Mới 2027 — Thương Em',
      letterTitle: 'Gửi người thương mùa xuân Đinh Mùi',
      letterBody: 'Cảm ơn em đã đi cùng anh suốt một năm rực rỡ.\nChúc em năm mới thật bình an!',
      wishes: [
        'Luôn ngủ ngon và cười thật tươi nhé!',
        'Mọi dự định đều suôn sẻ như ý.',
        'Mãi thương nhau như ngày đầu tiên.',
      ] as [string, string, string],
    };

    const token = encodeGiftConfig(custom);
    expect(token).not.toMatch(/[+/=]/);

    const decoded = decodeGiftConfig(`#gift=${token}`);
    expect(decoded).toEqual(custom);

    const url = buildGiftShareUrl(custom, 'https://example.com/nam-moi/');
    expect(url.startsWith('https://example.com/nam-moi/#gift=')).toBe(true);
    expect(decodeGiftConfig(url.slice(url.indexOf('#')))).toEqual(custom);
  });

  it('falls back gracefully on empty or corrupted tokens', () => {
    expect(decodeGiftConfig('')).toEqual(DEFAULT_GIFT_CONFIG);
    expect(decodeGiftConfig('#gift=%%%not-valid-base64%%%')).toEqual(DEFAULT_GIFT_CONFIG);
  });

  it('elides unchanged default fields to keep #gift= URLs compact for QR scanning', () => {
    const minimal = {
      ...DEFAULT_GIFT_CONFIG,
      toName: 'Khánh Quỳnh',
      fromName: 'Người thương',
      startDate: '2025-02-14',
    };
    const token = encodeGiftConfig(minimal);
    expect(token.length).toBeLessThan(160);
    expect(decodeGiftConfig(`#gift=${token}`)).toEqual(minimal);
  });

  it('computes days together accurately', () => {
    expect(computeDaysTogether('2026-12-31', new Date(2026, 11, 31))).toBe(1);
    expect(computeDaysTogether('2026-12-01', new Date(2026, 11, 31))).toBe(31);
    expect(computeDaysTogether('2028-01-01', new Date(2026, 11, 31))).toBeNull();
    expect(computeDaysTogether('', new Date(2026, 11, 31))).toBeNull();
  });
});
