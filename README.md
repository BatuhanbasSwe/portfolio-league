# Portföy Ligi (Portfolioyun)

Sanal yatırım ligi. Kayıt olan herkes 100.000 TL sanal bakiyeyle başlar, gerçek piyasa fiyatlarıyla kripto, döviz, altın/gümüş ve ABD hissesi alıp satar. Arkadaşlarıyla haftalık ligde **yüzde getiriye (TWR)** göre yarışır. "O gün alsaydım bugün ne olurdu?" sorusunu da geçmiş fiyatlarla cevaplar.

## Ekran görüntüleri

| Karşılama | Giriş | Akış | Piyasa |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/karsilama.png" width="200" alt="Karşılama ekranı"> | <img src="docs/screenshots/giris.png" width="200" alt="Giriş ekranı"> | <img src="docs/screenshots/akis.png" width="200" alt="Arkadaşların paylaşımları"> | <img src="docs/screenshots/piyasa.png" width="200" alt="Piyasa listesi"> |
| Uygulamayı tanıtan ilk ekran | E-posta, Apple ve Google ile giriş | Arkadaşların kâr/zarar paylaşımları | Kripto, döviz, metal ve ABD hisseleri |
| **Varlık detayı** | **Al / Sat** | **Haftalık lig** | **Cüzdan** |
| <img src="docs/screenshots/varlik-detay.png" width="200" alt="Bitcoin fiyat grafiği"> | <img src="docs/screenshots/al-sat.png" width="200" alt="Alım emri"> | <img src="docs/screenshots/haftalik-lig.png" width="200" alt="Haftalık lig podyumu"> | <img src="docs/screenshots/cuzdan.png" width="200" alt="Cüzdan ve haftalık getiri"> |
| Fiyat grafiği (1G–Tümü), 24 saat özeti | Tutar, komisyon ve karar notu | Yüzde getiriye göre sıralama | Bakiye, getiri grafiği, günlük bonus |
| **Ya Alsaydın** | **Ya Alsaydın sonucu** | **KocAI** | **Profil** |
| <img src="docs/screenshots/ya-alsaydin.png" width="200" alt="Ya Alsaydın listesi"> | <img src="docs/screenshots/ya-alsaydin-sonuc.png" width="200" alt="Enflasyona göre gerçek getiri"> | <img src="docs/screenshots/kocai.png" width="200" alt="KocAI asistanı"> | <img src="docs/screenshots/profil.png" width="200" alt="Profil"> |
| Seçilen tarihte alınsaydı bugünkü kat | Enflasyona göre gerçek getiri | İşlem alışkanlıklarını yorumlar, tavsiye vermez | Haftalık TWR, lig sırası, paylaşımlar |

> Görüntüler yerel ortamda demo kullanıcılar ve demo fiyat verisiyle alındı. Fiyatlar gerçek piyasa verisi değildir.

## Özellikler

- **Piyasa:** 10 kripto, 8 döviz, gram altın/gümüş ve 30 ABD hissesi. Fiyatı istemci değil, sunucu belirler.
- **Emirler:** Bakiye kontrolü, komisyon ve isteğe bağlı karar notuyla alım/satım. Para `bigint` kuruş olarak tutulur.
- **Haftalık lig:** Sıralama mutlak bakiyeye göre değil, zaman ağırlıklı getiriye (TWR) göre yapılır. Böylece bonuslar ve geç katılım sonucu bozmaz.
- **Ya Alsaydın:** Geçmiş bir tarihte alınmış olsaydı bugün ne kadar ederdi? Sonuç enflasyona (TÜFE) göre gerçek getiriyle birlikte gösterilir.
- **Sosyal:** Arkadaşlık, akış, kâr/zarar ve lig sonucu paylaşımları.
- **KocAI:** İşlem geçmişinden alışkanlıkları çıkaran asistan. Fiyat tahmini ve yatırım tavsiyesi vermez.

## Teknoloji

| Katman | Teknoloji |
|---|---|
| Mobil | React Native + Expo (web dahil) |
| API | Node.js, Express 5, TypeScript, Zod, kendi JWT kimlik doğrulaması |
| Veritabanı | PostgreSQL + Drizzle ORM |
| Fiyat verisi | Binance (kripto), TCMB (döviz), TCMB EVDS (altın, TÜFE) |
| Test | vitest |

## Çalıştırma

Repo kökünde bir `.env` dosyası gerekir (API onu oradan okur):

```bash
DATABASE_URL=postgresql://postgres:postgrespassword@127.0.0.1:5433/portfolio_league
JWT_ACCESS_SECRET=en-az-32-karakterlik-rastgele-bir-anahtar
EVDS_API_KEY=        # altın ve TÜFE için (TCMB EVDS, ücretsiz)
GEMINI_API_KEY=      # KocAI için
```

```bash
docker compose up -d                 # PostgreSQL (5433 portu)
npm install
cd apps/api
npx drizzle-kit push                 # şemayı veritabanına uygula
npx tsx src/market/seed.ts           # varlıkları ve TÜFE tablosunu tohumla
cd ../..
npm run dev:api                      # API: http://localhost:3000
npm run dev:mobile                   # Expo web
```

## Canlı ortam

API Render'da, veritabanı Neon'da çalışır. Fiyat toplama, lig kapanışı ve günlük özet API'den bağımsız bir Render Cron Job'da 5 dakikada bir çalışır. Böylece API uyusa da fiyatlar güncel kalır. Kurulum: [docs/04-render-neon-kurulum.md](docs/04-render-neon-kurulum.md), yapılandırma: [`render.yaml`](render.yaml).
