import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20260503090000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`delete from "homepage_banner" where "promotion_id" is null and "deleted_at" is null;`)
    this.addSql(`alter table if exists "homepage_banner" alter column "promotion_id" set not null;`)
    this.addSql(`alter table if exists "homepage_banner" drop column if exists "title";`)
    this.addSql(`alter table if exists "homepage_banner" drop column if exists "description";`)
    this.addSql(`alter table if exists "homepage_banner" drop column if exists "starts_at";`)
    this.addSql(`alter table if exists "homepage_banner" drop column if exists "ends_at";`)
    this.addSql(`alter table if exists "homepage_banner" drop column if exists "campaign_id";`)
    this.addSql(`drop index if exists "IDX_homepage_banner_promotion_id";`)
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_homepage_banner_promotion_id_unique" ON "homepage_banner" ("promotion_id") WHERE deleted_at IS NULL;`)
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_homepage_banner_promotion_id_unique";`)
    this.addSql(`alter table if exists "homepage_banner" add column if not exists "title" text not null default '';`)
    this.addSql(`alter table if exists "homepage_banner" add column if not exists "description" text null;`)
    this.addSql(`alter table if exists "homepage_banner" add column if not exists "starts_at" timestamptz null;`)
    this.addSql(`alter table if exists "homepage_banner" add column if not exists "ends_at" timestamptz null;`)
    this.addSql(`alter table if exists "homepage_banner" add column if not exists "campaign_id" text null;`)
    this.addSql(`alter table if exists "homepage_banner" alter column "promotion_id" drop not null;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_homepage_banner_promotion_id" ON "homepage_banner" ("promotion_id") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_homepage_banner_campaign_id" ON "homepage_banner" ("campaign_id") WHERE deleted_at IS NULL;`)
  }
}
