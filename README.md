# Portföy Ligi (Portfolioyun)

Sanal yatırım ligi. Kayıt olan herkes 100.000 TL sanal bakiyeyle başlar, gerçek piyasa fiyatlarıyla kripto, döviz, altın/gümüş ve ABD hissesi alıp satar. Arkadaşlarıyla haftalık ligde **yüzde getiriye (TWR)** göre yarışır. "O gün alsaydım bugün ne olurdu?" sorusunu da geçmiş fiyatlarla cevaplar.

## Ekran görüntüleri

| Piyasa | Varlık detayı | Haftalık lig | Cüzdan | Ya Alsaydın |
|:---:|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/piyasa.png" width="150" alt="Piyasa listesi"> | <img src="docs/screenshots/varlik-detay.png" width="150" alt="Bitcoin fiyat grafiği"> | <img src="docs/screenshots/haftalik-lig.png" width="150" alt="Haftalık lig podyumu"> | <img src="docs/screenshots/cuzdan.png" width="150" alt="Cüzdan ve haftalık getiri"> | <img src="docs/screenshots/ya-alsaydin-sonuc.png" width="150" alt="Enflasyona göre gerçek getiri"> |

<sub>Görüntüler demo kullanıcılar ve demo fiyat verisiyle alındı.</sub>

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

```bash
docker compose up -d                 # PostgreSQL (5433 portu)
npm install
cp .env.example .env                 # API, .env dosyasını repo kökünden okur
npm run db:deploy --workspace @portfolio-league/api   # migration'lar + varlık listesi
npm run dev:api                      # API: http://localhost:3000
npm run dev:mobile                   # Expo web
```

Fiyat geçmişini 2017'ye kadar doldurmak için (bir kez, `EVDS_API_KEY` ile):

```bash
npx tsx apps/api/src/market/price-backfill.ts
```

## Canlı ortam

API Render'da, veritabanı Neon'da çalışır. Fiyat toplama, lig kapanışı ve günlük özet API'den bağımsız bir Render Cron Job'da 5 dakikada bir çalışır. Böylece API uyusa da fiyatlar güncel kalır. Kurulum: [docs/04-render-neon-kurulum.md](docs/04-render-neon-kurulum.md), yapılandırma: [`render.yaml`](render.yaml).
