/**
 * CANLIYA ÇIKARKEN VERİTABANINI HAZIRLAR — Render her açılışta API'den önce çalıştırır.
 *
 *   npm run db:deploy --workspace @portfolio-league/api
 *
 * Üç durum var:
 *
 *   1. BOŞ VERİTABANI (yeni Neon projesi):
 *      Şema `drizzle-kit push` ile koddaki tanımdan kurulur, sonra bütün
 *      migration'lar "uygulandı" diye işaretlenir (baseline).
 *
 *      ⚠️ NEDEN `migrate` DEĞİL: Migration zinciri boş bir veritabanında
 *      baştan sona çalışmıyor. `0008_user_refactor.sql`, `username` kolonunun
 *      zaten var olduğunu varsayıyor ama o kolonu ekleyen migration yok
 *      (geliştirme veritabanına elle/push ile eklenmiş). Eski migration'ları
 *      düzenlemek, onları zaten uygulamış veritabanlarıyla tutarsızlık yaratır;
 *      migration'ların sahibi de Zeynep. O yüzden zincire dokunmuyoruz:
 *      boş veritabanını koddaki şemadan kuruyor, geçmişi "uygulandı" sayıyoruz.
 *      Bundan sonraki yeni migration'lar normal yoldan uygulanır.
 *
 *   2. ŞEMASI VE MIGRATION KAYDI OLAN VERİTABANI (normal açılış):
 *      Yalnızca henüz uygulanmamış yeni migration'lar çalışır. Değişiklik
 *      yoksa hiçbir şey yapmaz — her açılışta çalışması güvenli.
 *
 *   3. TABLOLARI OLAN AMA MIGRATION KAYDI OLMAYAN VERİTABANI:
 *      Şemanın hangi sürümde olduğunu bilemeyiz. Tahmin edip veri kaybı riskine
 *      girmek yerine durur ve ne yapılacağını yazar.
 *
 * Son adım: varlık listesi tohumlanır (`seed.ts`). O dosya `onConflictDoNothing`
 * kullanıyor, her açılışta tekrar çalışması zararsız.
 */
import '../lib/env.js';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';

// npm, workspace script'lerini o workspace'in klasöründe (apps/api) çalıştırır.
const apiDir = process.cwd();
const migrationsFolder = path.join(apiDir, 'drizzle');
const thisDir = path.dirname(fileURLToPath(import.meta.url));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('[db:deploy] DATABASE_URL tanımlı değil.');
  process.exit(1);
}

// `onnotice` susturuluyor: TRUNCATE ... CASCADE gibi bildirimler log'u boğuyor.
const sql = postgres(databaseUrl, { onnotice: () => {}, max: 1 });

async function tableExists(schema: string, table: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = ${schema} AND table_name = ${table}
  `;
  return rows.length > 0;
}

async function appliedMigrationCount(): Promise<number> {
  if (!(await tableExists('drizzle', '__drizzle_migrations'))) return 0;
  const [row] = await sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`;
  return row?.n ?? 0;
}

/**
 * Bütün migration dosyalarını "uygulandı" diye işaretler.
 *
 * Tablo yapısı drizzle'ın kendi migrator'ının kullandığıyla aynı (id, hash,
 * created_at). `created_at` = dosyanın journal'daki zamanı: drizzle bir sonraki
 * `migrate`'te "son uygulanan bu, ondan yenilerini çalıştır" kararını buna
 * bakarak veriyor.
 */
async function baselineMigrations(): Promise<number> {
  const migrations = readMigrationFiles({ migrationsFolder });
  await sql`CREATE SCHEMA IF NOT EXISTS drizzle`;
  await sql`
    CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `;
  for (const m of migrations) {
    await sql`
      INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
      VALUES (${m.hash}, ${m.folderMillis})
    `;
  }
  return migrations.length;
}

function runSeed(): void {
  // Derlenmiş hâlde dist/src/db -> dist/src/market, tsx ile src/db -> src/market.
  const ext = path.extname(fileURLToPath(import.meta.url));
  const seedFile = path.join(thisDir, '..', 'market', `seed${ext}`);
  const runner = ext === '.ts' ? ['npx', ['tsx', seedFile]] as const : ['node', [seedFile]] as const;
  execFileSync(runner[0], [...runner[1]], { stdio: 'inherit', cwd: apiDir });
}

async function main(): Promise<void> {
  const hasSchema = await tableExists('public', 'users');
  const applied = await appliedMigrationCount();

  if (!hasSchema) {
    console.log('[db:deploy] Boş veritabanı: şema koddan kuruluyor (drizzle-kit push)...');
    execFileSync('npx', ['drizzle-kit', 'push', '--force'], { stdio: 'inherit', cwd: apiDir });
    const n = await baselineMigrations();
    console.log(`[db:deploy] ${n} migration "uygulandı" olarak işaretlendi.`);
  } else if (applied > 0) {
    console.log(`[db:deploy] ${applied} migration kayıtlı, yenileri uygulanıyor...`);
    await migrate(drizzle(sql), { migrationsFolder });
    console.log('[db:deploy] Migration\'lar güncel.');
  } else {
    console.error(
      '[db:deploy] Tablolar var ama migration kaydı yok — şemanın sürümü bilinmiyor.\n' +
        '  Veritabanı boşsa tabloları silip yeniden dağıt; doluysa şemayı koddaki\n' +
        '  tanımla karşılaştırıp (drizzle-kit push, önce yedek al) elle eşitle.',
    );
    process.exit(1);
  }

  runSeed();
}

main()
  .then(async () => {
    await sql.end();
    process.exit(0);
  })
  .catch(async (error: unknown) => {
    console.error('[db:deploy] başarısız:', error);
    await sql.end();
    process.exit(1);
  });
