# Render + Neon kurulumu

Canlı ortam üç parçadan oluşuyor. Fiyatlar API'nin açık olmasına bağlı değil.

| Parça | Nerede | Ne yapar | Ücret |
|---|---|---|---|
| Veritabanı | Neon (PostgreSQL) | Tüm veri | Ücretsiz katman |
| API | Render web servis (`portfolio-league-api`) | Mobil uygulamanın isteklerine cevap verir | Ücretsiz (uyuyabilir) |
| Zamanlayıcı | Render cron job (`portfolio-league-scheduler`) | 5 dakikada bir: delik doldurma → canlı fiyat → lig kapanışı → günlük özet → TÜFE | Çalıştığı dakika kadar, aylık 1 USD minimum |

## Neden böyle

Eskiden fiyat çekme, lig kapanışı ve günlük özet API'nin içinde `node-cron` ile çalışıyordu. Ücretsiz sunucu 15 dakika istek almayınca uyuyor; uyuyunca cron'lar da duruyordu. Uygulama uzun süre açılmadığında grafikler boş kalıyordu.

Şimdi bu işler ayrı bir süreçte (`apps/api/src/jobs/scheduled.ts`). Render her 5 dakikada onu başlatıyor, iş bitince süreç kapanıyor. API'de `SCHEDULER=external` olduğu için içerideki cron'lar hiç başlamıyor; yerelde (`npm run dev`) eskisi gibi çalışıyorlar.

## Kurulum adımları

### 1. Neon bağlantı adresi

1. Neon panelinde projeyi aç (yoksa oluştur, bölge olarak **AWS Europe Central (Frankfurt)** seç).
2. **Connection string** bölümünden adresi kopyala.
   - **"Pooled connection" kapalı** olan adresi al (adreste `-pooler` geçmesin). Şemayı kuran `drizzle-kit push` doğrudan bağlantıyla daha sorunsuz çalışıyor.
   - Adresin sonunda `?sslmode=require` olmalı.
3. Bu adresi **hiçbir yere commit'leme**, sohbete de yazma. Sadece Render paneline girilecek.

### 2. Render Blueprint

1. Render'da **New → Blueprint** seç, GitHub'dan `portfolio-league` reposunu bağla.
2. Render, kökteki `render.yaml` dosyasını okuyup iki servisi listeler.
3. `sync: false` olan değişkenleri ister:
   - `DATABASE_URL` → Neon adresi (iki serviste de aynı).
   - `EVDS_API_KEY` → altın ve TÜFE için (yoksa boş bırak; TÜFE adımı atlanır).
   - `GEMINI_API_KEY` → KocAI için.
   - `GOOGLE_CLIENT_IDS` → Google ile giriş için.
4. `JWT_ACCESS_SECRET` otomatik üretilir, bir şey yapma.
5. **Apply** de. Cron job için kart bilgisi istenir (ücretli plan).

### 3. İlk açılış

API ilk açıldığında `db:deploy` çalışır:

- Neon boşsa bütün migration'ları sırayla uygular (0000 → son), sonra yalnızca yenileri.
- Varlık listesini (50 varlık) tohumlar.

Cron job ilk turunda her varlığın **son 30 gününü** günlük fiyatla doldurur. Uygulama ilk günden boş görünmez.

**Daha eski geçmiş** ("2020'de alsaydın" için) bir kez elle doldurulur. Kendi bilgisayarında, `.env` dosyasında `DATABASE_URL` olarak Neon adresi ve `EVDS_API_KEY` varken:

```bash
npx tsx apps/api/src/market/price-backfill.ts
```

### 4. Kontrol

- **Cron job → Logs:** Her turda `[job] ... tamam` satırları görünmeli.
- **Bir adım başarısız olursa** iş 1 koduyla çıkar, Render o çalışmayı kırmızı gösterir. **Settings → Notifications** altından başarısız çalışmalar için e-posta bildirimini aç. Böylece fiyat akışı durursa kullanıcıdan önce sen öğrenirsin.
- **API:** `https://<servis-adresi>/health` → `{"status":"ok"}`.

### 5. Mobil uygulamayı API'ye bağlamak

`apps/mobile` içinde, `.env` dosyasında:

```bash
EXPO_PUBLIC_API_URL=https://<render-api-adresi>
```

## Tuzaklar

1. **Migration zinciri boş veritabanında kırılıyordu, onarıldı.** `0007_crazy_cammi.sql` boştu ("kolonlar zaten var" notuyla), `username`, `is_email_verified`, `verification_code` ve fiyat tablosunun OHLC kolonlarını eklemiyordu; zincir 0008'de duruyordu. 0007, snapshot'ındaki farkla dolduruldu (`IF NOT EXISTS` ile). Boş veritabanında zincirin sonucu `drizzle-kit push`'un ürettiği şemayla aynı (yalnızca kolon sırası farklı), `drizzle-kit generate` de "değişiklik yok" diyor.
2. **Tablolar var ama migration kaydı yoksa** (Neon'a daha önce elle `push` yapıldıysa) `db:deploy` durur ve ne yapılacağını yazar. Bunun sebebi, şemanın hangi sürümde olduğunu bilmeden veri kaybı riskine girmemek. Neon'daki veri önemli değilse en kolayı Neon panelinden veritabanını silip boş olarak yeniden oluşturmak.
3. **Şema değişikliği her zaman migration'la:** `src/db/schema.ts` değişince `npm run db:generate --workspace @portfolio-league/api`, oluşan dosyayı commit'le. Canlıya elle `push` yapma; bu, 0007'deki kırılmanın ta kendisiydi.
4. **API derlenmiş JS ile değil `tsx` ile çalışıyor.** `@portfolio-league/contracts` paketi TypeScript kaynağını dışa aktarıyor (mobil uygulama da aynı kaynağı kullanıyor); `node dist/...` bu paketi açamıyor. Bu yüzden derleme adımında `npm run typecheck` ile tip kontrolü yapılıyor, çalıştırma ise `tsx` ile.
5. **`NODE_ENV=production`** `/demo` uçlarını kapatır (fiyat manipülasyonu canlıda olmamalı) ve çark bekleme süresini 24 saate çıkarır.
6. **Cron sıklığı maliyettir.** `*/5` yerine `* * * * *` yapmak faturayı yaklaşık 5 katına çıkarır. [DOĞRULANMALI: güncel dakika ücreti için Render fiyat sayfası]
