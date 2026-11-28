/**
 * Zamanlanmış işin "şimdi bu adımın zamanı mı?" kararları.
 *
 * Ayrı dosyada çünkü saf fonksiyonlar: veritabanına, ağa dokunmuyorlar ve
 * `windows.test.ts` ile doğrudan test ediliyor. `scheduled.ts` içe aktarılınca
 * işi başlatır; testin onu içe aktarması iş çalıştırmak olurdu.
 */

/**
 * İstanbul saatini parçalara ayırır.
 *
 * ⚠️ NEDEN `new Date().getHours()` DEĞİL: Render sunucusunun saat dilimi UTC.
 * `getHours()` sunucunun saatini verir, İstanbul'un değil. `Intl` ile saat
 * dilimini açıkça vermek, kod nerede çalışırsa çalışsın aynı sonucu verir.
 */
export function istanbulParts(now: Date): { day: number; hour: number; minute: number; date: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '0';
  return {
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    date: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

/** Günlük portföy özeti zamanı geldi mi? (eski cron: her gün 23:55 TSİ) */
export function isSnapshotWindow(now: Date): boolean {
  const { hour, minute } = istanbulParts(now);
  return hour === 23 && minute >= 50;
}

/**
 * TÜFE çekme zamanı geldi mi? (eski cron: her ayın 3'ü 10:05 TSİ)
 *
 * TÜİK enflasyonu ayın 3'ünde açıklıyor. Ayın 3'ünden sonra her gün 10:00-10:04
 * arasında bir kez denenir: 3'ünde EVDS geç güncellenirse ertesi gün yakalanır.
 * `fetchAndStoreLatestTufe` upsert yaptığı için tekrar çalışması zararsız.
 */
export function isTufeWindow(now: Date): boolean {
  const { day, hour, minute } = istanbulParts(now);
  return day >= 3 && hour === 10 && minute < 5;
}
