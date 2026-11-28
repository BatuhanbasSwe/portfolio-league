import { describe, expect, it } from 'vitest';
import { istanbulParts, isSnapshotWindow, isTufeWindow } from './windows.js';

describe('istanbulParts', () => {
  it('UTC 21:30 İstanbul\'da ertesi günün 00:30\'u', () => {
    expect(istanbulParts(new Date('2026-11-28T21:30:00Z'))).toEqual({
      day: 29,
      hour: 0,
      minute: 30,
      date: '2026-11-29',
    });
  });
});

describe('isSnapshotWindow', () => {
  it('23:52 TSİ (20:52 UTC) pencerede', () => {
    expect(isSnapshotWindow(new Date('2026-11-29T20:52:00Z'))).toBe(true);
  });

  it('23:52 UTC (02:52 TSİ) pencerede DEĞİL — sunucu saatine bakmıyoruz', () => {
    expect(isSnapshotWindow(new Date('2026-11-29T23:52:00Z'))).toBe(false);
  });
});

describe('isTufeWindow', () => {
  it('ayın 3\'ü 10:02 TSİ', () => {
    expect(isTufeWindow(new Date('2026-12-03T07:02:00Z'))).toBe(true);
  });

  it('ayın 2\'si açıklanmadan önce çalışmaz', () => {
    expect(isTufeWindow(new Date('2026-12-02T07:02:00Z'))).toBe(false);
  });
});
