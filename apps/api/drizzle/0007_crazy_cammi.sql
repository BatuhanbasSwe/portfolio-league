-- ⚠️ ONARIM (2026-11): Bu dosya önceden boştu ("columns already exist in the
-- database, skipping alter tables"). Kolonlar geliştirme veritabanına elle/push
-- ile eklenmişti, migration'a hiç yazılmamıştı. Sonuç: boş bir veritabanında
-- zincir 0008'de "username kolonu yok" diye kırılıyordu.
--
-- Aşağıdaki satırlar 0007 snapshot'ındaki farkın birebir karşılığı.
-- `IF NOT EXISTS` sayesinde bu migration'ı zaten uygulamış veritabanlarında
-- tekrar çalışsa bile zarar vermez (drizzle uygulanmış migration'ı yeniden
-- çalıştırmaz, bu yalnızca ek güvence).
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_email_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "verification_code" text;--> statement-breakpoint
ALTER TABLE "price_history" ADD COLUMN IF NOT EXISTS "open_usd" numeric(24, 8);--> statement-breakpoint
ALTER TABLE "price_history" ADD COLUMN IF NOT EXISTS "high_usd" numeric(24, 8);--> statement-breakpoint
ALTER TABLE "price_history" ADD COLUMN IF NOT EXISTS "low_usd" numeric(24, 8);--> statement-breakpoint
ALTER TABLE "price_history" ADD COLUMN IF NOT EXISTS "granularity" text;
