/**
 * ZAMANLANMIŞ İŞ — Render Cron Job her 5 dakikada bu dosyayı çalıştırır.
 *
 * NEDEN API'NİN İÇİNDE DEĞİL:
 *
 *   Önceden fiyat çekme, lig kapanışı ve günlük portföy özeti `server.ts`
 *   içinde `node-cron` ile çalışıyordu. API uyuduğunda (ücretsiz sunucu 15 dk
 *   istek almayınca duruyor) bu zamanlayıcılar da uyuyordu: fiyat yazılmıyor,
 *   grafikler boş kalıyor, Pazar gecesi lig kapanmıyordu.
 *
 *   Şimdi bu işler API'den bağımsız: Render her 5 dakikada bu script'i
 *   başlatır, script işini yapar ve ÇIKAR. API kapalı da olsa veri akar.
 *
 * NEDEN TEK SCRIPT, DÖRT AYRI CRON DEĞİL:
 *
 *   Render her cron servisi için ayrı ücret alıyor. Ayrıca "Pazar 23:59'da
 *   çalış" gibi tek atışlık zamanlama, o dakikada bir aksilik olursa işi bir
 *   hafta kaçırır. Burada her adım "yapılması gereken bir şey var mı?" diye
 *   KONTROL edip ona göre çalışıyor (lig süresi dolmuş mu, bugünün özeti alınmış
 *   mı). 23:59'u kaçıran iş 5 dakika sonra yakalar.
 *
 * ⚠️ ADIM SIRASI ÖNEMLİ:
 *
 *   Önce delikler doldurulur, SONRA canlı fiyat yazılır. Tersi olsaydı canlı
 *   fiyat "son kayıt" olur, kesinti deliği sondan ortaya kayardı ve catch-up
 *   onu kısa bakış penceresinde göremezdi.
 *
 * ⚠️ HER ADIM KENDİ try/catch'İNDE: Binance düşerse lig yine kapanmalı.
 *    Herhangi bir adım hata verirse süreç 1 koduyla çıkar; Render o çalışmayı
 *    "başarısız" gösterir ve e-posta bildirimi gönderir. İzleme bedavaya gelir.
 */
import '../lib/env.js';
import { and, eq, gte } from 'drizzle-orm';
import { db } from '../db/client.js';
import { portfolioSnapshots } from '../db/schema.js';
import { fillLongGaps } from '../market/gap-fill.js';
import { catchUpPrices } from '../market/catch-up.js';
import { BinanceAdapter } from '../market/binance.js';
import { fetchAndStorePrices } from '../market/price-cron.js';
import { fetchAndStoreLatestTufe } from '../market/tufe-cron.js';
import { checkAndCloseExpiredLeagues } from '../leagues/cron.js';
import { takeDailySnapshots } from '../portfolio/cron.js';
import { istanbulParts, isSnapshotWindow, isTufeWindow } from './windows.js';

/** Bugün (İstanbul günü) 'daily' özeti alınmış mı? Alınmışsa ikinci kez alınmaz. */
async function dailySnapshotTakenToday(now: Date): Promise<boolean> {
  const { date } = istanbulParts(now);
  // İstanbul gece yarısı = UTC 21:00 (bir önceki gün). Türkiye 2016'dan beri
  // yaz saati uygulamıyor, fark sabit +3.
  const startOfDay = new Date(`${date}T00:00:00+03:00`);
  const [row] = await db
    .select({ id: portfolioSnapshots.id })
    .from(portfolioSnapshots)
    .where(and(eq(portfolioSnapshots.reason, 'daily'), gte(portfolioSnapshots.ts, startOfDay)))
    .limit(1);
  return row !== undefined;
}

async function step(name: string, fn: () => Promise<string | void>): Promise<boolean> {
  const started = Date.now();
  try {
    const note = await fn();
    console.log(`[job] ${name}: tamam (${Date.now() - started} ms)${note ? ` — ${note}` : ''}`);
    return true;
  } catch (error) {
    console.error(`[job] ${name}: BAŞARISIZ —`, error instanceof Error ? error.message : error);
    return false;
  }
}

async function main(): Promise<number> {
  const now = new Date();
  const results: boolean[] = [];

  // 1. Uzun kesintileri günlük fiyatla doldur (her tür, 30 günden eski kripto dahil)
  results.push(
    await step('uzun delik doldurma', async () => {
      const r = await fillLongGaps(now);
      if (r.failed.length > 0) throw new Error(`başarısız: ${r.failed.join(', ')}`);
      return r.written > 0 ? `${r.written} satır: ${r.filled.join('; ')}` : undefined;
    }),
  );

  // 2. Kriptonun son 30 gününü ince mumlarla doldur.
  //    1 günlük bakış penceresi yeterli: sondaki delik pencereden bağımsız bulunuyor
  //    (catch-up.ts -> findGaps), ortadaki delikler zaten önceki turlarda kapandı.
  results.push(
    await step('kripto catch-up', async () => {
      const r = await catchUpPrices(new BinanceAdapter(), 1);
      if (r.failed.length > 0) throw new Error(`başarısız: ${r.failed.join(', ')}`);
      return r.written > 0 ? `${r.written} satır` : undefined;
    }),
  );

  // 3. Canlı fiyatlar
  results.push(
    await step('canlı fiyat', async () => {
      const r = await fetchAndStorePrices();
      if (r.written === 0 && r.failed.length > 0) throw new Error('hiçbir fiyat yazılamadı');
      return `${r.written} yazıldı` + (r.failed.length > 0 ? `, alınamayan: ${r.failed.join(', ')}` : '');
    }),
  );

  // 4. Süresi dolmuş ligi kapat (kendi içinde "süresi doldu mu?" kontrol ediyor)
  results.push(await step('lig kapanışı', () => checkAndCloseExpiredLeagues()));

  // 5. Günlük portföy özeti
  if (isSnapshotWindow(now)) {
    results.push(
      await step('günlük portföy özeti', async () => {
        if (await dailySnapshotTakenToday(now)) return 'bugün zaten alınmış';
        await takeDailySnapshots();
      }),
    );
  }

  // 6. Aylık TÜFE (EVDS anahtarı yoksa fonksiyon sessizce false döner)
  if (isTufeWindow(now)) {
    results.push(await step('TÜFE', async () => ((await fetchAndStoreLatestTufe()) ? 'güncellendi' : 'yeni veri yok')));
  }

  return results.every(Boolean) ? 0 : 1;
}

/*
  ⚠️ process.exit ŞART: veritabanı bağlantı havuzu açık kaldıkça Node süreci
  kapanmaz. Render cron'u süreç bitene kadar çalışıyor sayar ve dakika başına
  ücret yazar. İş bitince süreci açıkça sonlandırıyoruz.
*/
main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error('[job] beklenmeyen hata:', error);
    process.exit(1);
  });
