/**
 * UZUN KESİNTİ SONRASI FİYAT DOLDURMA — her varlık türü için, günlük çözünürlükte.
 *
 * NEDEN VAR:
 *
 *   `catch-up.ts` iki sınırla çalışıyor:
 *     1. Yalnızca kripto dolduruyor (döviz, metal, hisse hiç dolmuyor).
 *     2. 30 günden uzun delikleri atlıyor.
 *
 *   Sunucu bir ay kapalı kalırsa (ücretsiz katman uyudu, kimse açmadı) grafikler
 *   o ay boyunca boş görünüyordu. Bu dosya o boşluğu GÜNLÜK fiyatla kapatır.
 *   Kriptonun son 30 günü yine `catch-up.ts`'in işi — orada saatlik ve 5 dakikalık
 *   mum var, burası onu ezmez, sadece daha eskisini doldurur.
 *
 * NE ZAMAN "DELİK" SAYILIR (türe göre eşik):
 *
 *   Fiyat işi her turda döviz ve metal için de satır yazıyor (TCMB hafta sonu
 *   yayımlamasa bile son iş gününün kuru yazılıyor). Yani normal çalışmada bu
 *   türlerde 1 günden uzun boşluk OLUŞMAZ; oluştuysa iş çalışmamıştır.
 *
 *   Hisse farklı: borsa kapalıyken hiç satır yazılmıyor. Cuma akşamından
 *   Pazartesi öğlene ~2,5 gün, bayramla 4 güne çıkabilir. Eşik bu yüzden 4 gün;
 *   daha kısası her hafta sonu Yahoo'ya boşuna istek attırırdı.
 *
 * ⚠️ TS ADLANDIRMASI: Günlük satırlar `YYYY-MM-DDT00:00:00Z` anına yazılıyor —
 *    `price-backfill.ts` ile aynı kural. Aynı gün için ikinci satır gelirse
 *    `insertPrices` içindeki `onConflictDoNothing` onu sessizce atlar; yani bu
 *    dosya kaç kez çalışırsa çalışsın aynı sonucu üretir (idempotent).
 */
import { formatScaled, PRICE_SCALE, type Price } from '../lib/money.js';
import { usdToTry } from '../lib/fx.js';
import { db } from '../db/client.js';
import { priceHistory } from '../db/schema.js';
import { eq, max } from 'drizzle-orm';
import { BinanceAdapter } from './binance.js';
import { LbmaAdapter } from './lbma.js';
import { TcmbAdapter, type FxRateProvider } from './tcmb.js';
import { YahooAdapter } from './yahoo.js';
import type { MarketDataProvider } from './provider.js';
import { insertPrices, listActiveAssets, type AssetRow } from './repository.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Türe göre "bundan eskiyse delik var" eşiği (gün) — gerekçesi dosyanın başında. */
export const GAP_THRESHOLD_DAYS: Record<string, number> = {
  fx: 1,
  metal: 1,
  stock: 4,
  // Kripto 30 güne kadar `catch-up.ts`'te daha ince mumlarla doluyor.
  crypto: 30,
};

/**
 * Tek turda en fazla kaç gün geriye gidilir.
 *
 * ⚠️ NEDEN SINIR: TCMB'de her gün ayrı bir XML dosyası. 400 günlük delik
 * 400 istek demek (~1-2 dakika). Daha eskisi `price-backfill.ts` ile bir kez
 * elle doldurulur; zamanlanmış işin her 5 dakikada yıllarca geriye gitmesi
 * gereksiz yük olurdu.
 */
export const MAX_FILL_DAYS = 400;

/** Hiç fiyatı olmayan (yeni eklenmiş) varlık için ne kadar geriye gidilsin. */
export const EMPTY_ASSET_DAYS = 30;

export type GapFillResult = {
  written: number;
  filled: string[];
  failed: string[];
};

/** "2026-11-29" biçiminde UTC günü */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Doldurulacak gün aralığını hesaplar (saf fonksiyon — testi var).
 *
 * @param lastTs   varlığın veritabanındaki son fiyat anı (yoksa null)
 * @param now      şimdiki an
 * @param kind     varlık türü (eşik buna göre seçilir)
 * @returns        doldurulacak ilk ve son gün (ikisi dahil), delik yoksa null
 *
 * Kurallar:
 *   - Son kayıt eşikten yeniyse delik yok -> null.
 *   - Aralık son kaydın ERTESİ GÜNÜNDEN başlar (o gün zaten var).
 *   - Aralık DÜNDE biter: bugünün fiyatını canlı fiyat adımı yazıyor.
 *   - Kriptoda aralık "bugün - 30 gün"de biter: sonrası catch-up'ın işi.
 *   - En fazla MAX_FILL_DAYS geriye gidilir.
 */
export function gapRange(
  lastTs: Date | null,
  now: Date,
  kind: string,
): { from: string; to: string } | null {
  const threshold = GAP_THRESHOLD_DAYS[kind] ?? 1;
  const today = Date.parse(`${isoDay(now)}T00:00:00Z`);

  let fromMs: number;
  if (lastTs === null) {
    fromMs = today - EMPTY_ASSET_DAYS * DAY_MS;
  } else {
    if (now.getTime() - lastTs.getTime() <= threshold * DAY_MS) return null;
    fromMs = Date.parse(`${isoDay(lastTs)}T00:00:00Z`) + DAY_MS;
  }

  fromMs = Math.max(fromMs, today - MAX_FILL_DAYS * DAY_MS);

  const toMs = kind === 'crypto'
    ? today - GAP_THRESHOLD_DAYS.crypto! * DAY_MS
    : today - DAY_MS;

  if (fromMs > toMs) return null;
  return { from: isoDay(new Date(fromMs)), to: isoDay(new Date(toMs)) };
}

/** [from, to] aralığındaki her günü sırayla verir (ikisi dahil). */
export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (
    let t = Date.parse(`${from}T00:00:00Z`);
    t <= Date.parse(`${to}T00:00:00Z`);
    t += DAY_MS
  ) {
    days.push(isoDay(new Date(t)));
  }
  return days;
}

async function lastPriceTs(assetId: string): Promise<Date | null> {
  const [row] = await db
    .select({ ts: max(priceHistory.ts) })
    .from(priceHistory)
    .where(eq(priceHistory.assetId, assetId));
  return row?.ts ?? null;
}

type Row = { assetId: string; ts: Date; priceTry: string; granularity: string };

function dailyRow(asset: AssetRow, day: string, price: Price): Row {
  return {
    assetId: asset.id,
    ts: new Date(`${day}T00:00:00Z`),
    priceTry: formatScaled(price, PRICE_SCALE),
    granularity: '1d',
  };
}

/**
 * USD fiyatlı bir kaynaktan (Binance / LBMA / Yahoo) günlük satırlar üretir.
 * Her gün o günün TCMB USD kuruyla TL'ye çevrilir — sunucu fiyatı belirler kuralı.
 */
async function usdSeriesRows(
  asset: AssetRow,
  source: MarketDataProvider,
  range: { from: string; to: string },
  fx: FxRateProvider,
): Promise<Row[]> {
  // `to` günü de dahil olsun diye bir sonraki günün başına kadar istenir.
  const end = isoDay(new Date(Date.parse(`${range.to}T00:00:00Z`) + DAY_MS));
  const points = await source.getHistory(asset.symbol, range.from, end);

  const rows: Row[] = [];
  for (const point of points) {
    if (point.date < range.from || point.date > range.to) continue;
    // TcmbAdapter hafta sonu/tatilde 10 güne kadar geriye bakıp son kuru buluyor
    // ve her günün XML'ini önbelleğe alıyor: aynı gün ikinci kez indirilmez.
    const usd = await fx.getUsdTry(point.date);
    rows.push(dailyRow(asset, point.date, usdToTry(point.price, usd.rate)));
  }
  return rows;
}

async function fxRows(
  asset: AssetRow,
  range: { from: string; to: string },
  fx: FxRateProvider,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (const day of eachDay(range.from, range.to)) {
    const rate = await fx.getRate(asset.symbol, day);
    rows.push(dailyRow(asset, day, rate.rate));
  }
  return rows;
}

/**
 * Bütün aktif varlıklarda delik arar ve günlük fiyatla doldurur.
 *
 * Kaynaklar parametre: testte sahteleri verilebilsin (price-cron.ts ile aynı desen).
 *
 * ⚠️ try/catch DÖNGÜNÜN İÇİNDE: Yahoo düşerse döviz yine dolmalı.
 */
export async function fillLongGaps(
  now: Date = new Date(),
  sources: {
    crypto?: MarketDataProvider;
    metal?: MarketDataProvider;
    stock?: MarketDataProvider;
    fx?: FxRateProvider;
  } = {},
): Promise<GapFillResult> {
  const crypto = sources.crypto ?? new BinanceAdapter();
  const metal = sources.metal ?? new LbmaAdapter();
  const stock = sources.stock ?? new YahooAdapter();
  const fx = sources.fx ?? new TcmbAdapter();

  const result: GapFillResult = { written: 0, filled: [], failed: [] };

  for (const asset of await listActiveAssets()) {
    try {
      const range = gapRange(await lastPriceTs(asset.id), now, asset.kind);
      if (range === null) continue;

      let rows: Row[];
      if (asset.kind === 'fx') rows = await fxRows(asset, range, fx);
      else if (asset.kind === 'metal') rows = await usdSeriesRows(asset, metal, range, fx);
      else if (asset.kind === 'stock') rows = await usdSeriesRows(asset, stock, range, fx);
      else rows = await usdSeriesRows(asset, crypto, range, fx);

      await insertPrices(rows);
      result.written += rows.length;
      result.filled.push(`${asset.symbol} (${range.from} -> ${range.to}, ${rows.length} gün)`);
    } catch (error) {
      result.failed.push(asset.symbol);
      console.error(
        `[gap-fill] ${asset.symbol} doldurulamadı:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  return result;
}
