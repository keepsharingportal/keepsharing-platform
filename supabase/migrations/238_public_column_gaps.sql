-- Migration 238: columns the live site already selects, missing in production
--
-- Postgres logs a missing-column error about once a minute for three
-- columns the application queries by name. None of migrations 001–235
-- add them (monthly_columns is created in 040 without hero_image_url;
-- guide_articles and ad_placements never gain dek / placement_context).
--
-- Each change is additive and metadata-only on Postgres 11+:
--   * ADD COLUMN IF NOT EXISTS
--   * type text, NULL, no DEFAULT (a default would rewrite the table)
--   * no UPDATE, no DELETE, no DROP, no new constraint, no index
-- Existing rows stay as they are. Queries that name the column start
-- returning NULL instead of erroring. Safe to run more than once.
--
-- Rollback, if ever needed (not part of this migration):
--   ALTER TABLE monthly_columns DROP COLUMN IF EXISTS hero_image_url;
--   ALTER TABLE guide_articles   DROP COLUMN IF EXISTS dek;
--   ALTER TABLE ad_placements    DROP COLUMN IF EXISTS placement_context;

-- Column landing pages select this for the share image
-- (src/app/columns/[column]/page.tsx). Nullable: most columns have no hero.
ALTER TABLE monthly_columns
  ADD COLUMN IF NOT EXISTS hero_image_url text;

COMMENT ON COLUMN monthly_columns.hero_image_url IS
  'Optional share/hero image for the column landing page. Null when the column has no dedicated image.';

-- Feeds, search, author pages, and the news sitemap select dek as the
-- standfirst, falling back from excerpt. Nullable on purpose.
ALTER TABLE guide_articles
  ADD COLUMN IF NOT EXISTS dek text;

COMMENT ON COLUMN guide_articles.dek IS
  'Optional standfirst / deck. Readers see excerpt when dek is null.';

-- Guide, school-zone, and vertical pages filter ads with
-- placement_context ILIKE. Distinct from context_type / context_slug.
-- Nullable so existing placements keep serving; nothing is backfilled.
ALTER TABLE ad_placements
  ADD COLUMN IF NOT EXISTS placement_context text;

COMMENT ON COLUMN ad_placements.placement_context IS
  'Optional free-text context used by public pages (ILIKE). Null until an editor sets it. Not a replacement for context_type / context_slug.';
