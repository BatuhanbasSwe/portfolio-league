/**
 * CANLIYA ÇIKARKEN VERİTABANINI HAZIRLAR — Render her açılışta API'den önce çalıştırır.
 *
 *   npm run db:deploy --workspace @portfolio-league/api
 *
 * İki durum:
 *
 *   1. BOŞ YA DA MIGRATION KAYDI OLAN VERİTABANI:
 *      Henüz uygulanmamış migration'lar sırayla çalışır. Boş Neon'da 0000'dan
 *      sona kadar hepsi, dolu veritabanında sadece yeniler. Değişiklik yoksa
 *      hiçbir şey yapmaz — her açılışta çalışması güvenli.
 *
 *      (Zincir eskiden boş veritabanında 0008'de kırılıyordu: 0007 boştu,
 *      kolonları hiç eklemiyordu. 0007 onarıldı; boş veritabanında zincirin
 *      sonucu koddaki şemayla birebir aynı — kolon sırası dışında.)
 *
 *   2. TABLOLARI OLAN AMA MIGRATION KAYDI OLMAYAN VERİTABANI
 *      (örneğin daha önce elle `drizzle-kit push` yapılmış):
 *      Şemanın hangi sürümde olduğunu bilemeyiz. Migration'ları baştan
 *      çalıştırmak "tablo zaten var" diye patlar; tahmin edip veri kaybı riskine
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

  if (hasSchema && applied === 0) {
    console.error(
      '[db:deploy] Tablolar var ama migration kaydı yok — şemanın sürümü bilinmiyor.\n' +
        '  Veritabanı boşaltılabiliyorsa tabloları silip yeniden dağıt. Doluysa önce\n' +
        '  yedek al, şemayı koddaki tanımla karşılaştır ve elle eşitle.',
    );
    process.exit(1);
  }

  console.log(
    hasSchema
      ? `[db:deploy] ${applied} migration kayıtlı, yenileri uygulanıyor...`
      : '[db:deploy] Boş veritabanı: bütün migration\'lar uygulanıyor...',
  );
  await migrate(drizzle(sql), { migrationsFolder });
  console.log(`[db:deploy] Migration'lar güncel (${await appliedMigrationCount()} kayıt).`);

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
