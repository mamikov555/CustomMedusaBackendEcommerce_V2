import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20260503084300 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table if not exists "homepage_banner" ("id" text not null, "promotion_id" text not null, "image_url" text not null, "mobile_image_url" text null, "alt" text null, "href" text null, "position" integer not null default 0, "enabled" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "homepage_banner_pkey" primary key ("id"));`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_homepage_banner_deleted_at" ON "homepage_banner" ("deleted_at") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_homepage_banner_enabled" ON "homepage_banner" ("enabled") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_homepage_banner_position" ON "homepage_banner" ("position") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_homepage_banner_promotion_id_unique" ON "homepage_banner" ("promotion_id") WHERE deleted_at IS NULL;`)
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "homepage_banner" cascade;`)
  }
}
