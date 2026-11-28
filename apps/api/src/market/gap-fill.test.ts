import { describe, expect, it } from 'vitest';
import { EMPTY_ASSET_DAYS, MAX_FILL_DAYS, eachDay, gapRange } from './gap-fill.js';

const now = new Date('2026-11-29T12:00:00Z');

describe('gapRange', () => {
  it('döviz: son kayıt 1 günden yeniyse delik yok', () => {
    expect(gapRange(new Date('2026-11-28T20:00:00Z'), now, 'fx')).toBeNull();
  });

  it('döviz: 10 gün kesinti -> son kaydın ertesi gününden düne kadar', () => {
    expect(gapRange(new Date('2026-11-19T09:30:00Z'), now, 'fx')).toEqual({
      from: '2026-11-20',
      to: '2026-11-28',
    });
  });

  it('hisse: hafta sonu (2,5 gün) delik sayılmaz', () => {
    expect(gapRange(new Date('2026-11-27T20:59:00Z'), now, 'stock')).toBeNull();
  });

  it('kripto: 30 günden kısa kesinti catch-up.ts\'in işi', () => {
    expect(gapRange(new Date('2026-11-10T00:00:00Z'), now, 'crypto')).toBeNull();
  });

  it('kripto: 60 gün kesinti -> son 30 güne kadar günlük doldurulur', () => {
    expect(gapRange(new Date('2026-09-30T10:00:00Z'), now, 'crypto')).toEqual({
      from: '2026-10-01',
      to: '2026-10-30',
    });
  });

  it('hiç fiyatı olmayan varlık son EMPTY_ASSET_DAYS günle başlar', () => {
    const r = gapRange(null, now, 'metal');
    expect(r?.from).toBe('2026-10-30');
    expect(eachDay(r!.from, r!.to)).toHaveLength(EMPTY_ASSET_DAYS);
  });

  it('çok uzun kesinti MAX_FILL_DAYS ile sınırlanır', () => {
    const r = gapRange(new Date('2020-01-01T00:00:00Z'), now, 'fx');
    expect(eachDay(r!.from, r!.to).length).toBe(MAX_FILL_DAYS);
  });
});

describe('eachDay', () => {
  it('ay sonunu doğru geçer, iki uç dahil', () => {
    expect(eachDay('2026-11-29', '2026-12-02')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });
});
