-- Migration 236: Education Guide
--
-- One school record per brand, built on the guide system that already
-- exists (guide_types, guide_configs, guide_listings) rather than a
-- second directory. The listing row is the identity the rest of the
-- platform already knows how to scope by market. Everything a school
-- should not be able to read through the Data API — the update token,
-- the private admissions contact, the not-yet-approved text, and the
-- submission history — lives in two new tables with no anon policies.
--
-- guide_listings is publicly readable (migration 012, USING true). Putting
-- a token or a private phone number on that table would publish it.
-- Draft copy therefore stays on education_guide_profiles until a staff
-- member approves it, at which point the public columns and guide_data
-- are updated and is_published flips on.
--
-- The public page stays dark: guide_configs.is_active is false, so Local
-- Guides, the sitemap and guideIsLive all hide it. ?preview=1 still
-- renders. This migration does not add a navigation item.
--
-- Requires migrations 232 (guide_configs.market) and 233 (guide_type_copy).
-- Do not apply this file to production from an agent. Run it in the
-- Supabase SQL editor when you are ready.

BEGIN;

-- ── Catalog row ──────────────────────────────────────────────────────────────
-- url_slug matches the real path so the sitemap's "dark guide" filter
-- (origin + url_slug) covers /school-zone/education-guide while inactive.
-- Copy on guide_types is brand-neutral. River Region's own wording is in
-- guide_type_copy below and is never served to another brand.

INSERT INTO guide_types (
  slug, url_slug, display_name, short_description, hub_intro_paragraph,
  primary_filter_field, publishes_annually, display_order,
  pitch, editorial_intro
) VALUES (
  'education-guide',
  'school-zone/education-guide',
  'Education Guide',
  'Private, independent, faith-based, homeschool, and learning-support schools.',
  'A directory of private, independent, faith-based, homeschool, and learning-support schools, grouped the way the print guide is.',
  'category',
  true,
  11,
  'Schools families can compare side by side: grades, leadership, mission, and how to visit.',
  'Use this guide to narrow a school list before spending a Saturday on tours. Each listing is the school''s own information, reviewed by the magazine before it is published.'
)
ON CONFLICT (slug) DO UPDATE SET
  url_slug             = EXCLUDED.url_slug,
  display_name         = EXCLUDED.display_name,
  short_description    = EXCLUDED.short_description,
  hub_intro_paragraph  = EXCLUDED.hub_intro_paragraph,
  primary_filter_field = EXCLUDED.primary_filter_field,
  publishes_annually   = EXCLUDED.publishes_annually,
  display_order        = EXCLUDED.display_order,
  pitch                = EXCLUDED.pitch,
  editorial_intro      = EXCLUDED.editorial_intro;

-- River Region's page copy. Other brands use the neutral '*' row until
-- a publisher writes their own. Neither row names another brand's city.
INSERT INTO guide_type_copy (
  market, guide_type_slug, display_name, short_description, hub_intro_paragraph, pitch, editorial_intro
) VALUES (
  'rrp',
  'education-guide',
  'Education Guide',
  'Private, independent, faith-based, homeschool, and unique-learning-needs schools in the River Region.',
  'The River Region''s private, independent, Protestant, Catholic, homeschool, and unique-learning-needs schools — the same sections as the print Education Guide.',
  'Compare River Region schools side by side before you spend a Saturday touring.',
  'Choosing a school shapes a childhood. This guide puts grades, leadership, mission, and how to visit in one place so a family can narrow the list first. Listings are updated by the schools and published only after the magazine reviews them.'
),
(
  '*',
  'education-guide',
  'Education Guide',
  'Private, independent, faith-based, homeschool, and learning-support schools.',
  'Private, independent, faith-based, homeschool, and learning-support schools, grouped the way the print guide is.',
  'Compare schools side by side before you spend a Saturday touring.',
  'Use this guide to narrow a school list before spending a Saturday on tours. Each listing is the school''s own information, reviewed before it is published.'
)
ON CONFLICT (market, guide_type_slug) DO UPDATE SET
  display_name        = EXCLUDED.display_name,
  short_description   = EXCLUDED.short_description,
  hub_intro_paragraph = EXCLUDED.hub_intro_paragraph,
  pitch               = EXCLUDED.pitch,
  editorial_intro     = EXCLUDED.editorial_intro;

-- One config row, for River Region, switched off. A second brand adopts
-- the guide by inserting its own (market, guide_type_slug) row. Re-running
-- this file does not turn a guide back off once an editor has enabled it.
INSERT INTO guide_configs (
  guide_type_slug, market, title, subtitle,
  primary_cta_label, primary_cta_url, is_active, category_order
) VALUES (
  'education-guide',
  'rrp',
  'Education Guide',
  'Private, independent, faith-based, homeschool, and unique-learning-needs schools.',
  'Browse schools',
  '/school-zone/education-guide',
  false,
  '["Independent","Protestant","Roman Catholic","Homeschools","Unique Learning Needs"]'::jsonb
)
ON CONFLICT (market, guide_type_slug) DO UPDATE SET
  title             = EXCLUDED.title,
  subtitle          = EXCLUDED.subtitle,
  primary_cta_label = EXCLUDED.primary_cta_label,
  primary_cta_url   = EXCLUDED.primary_cta_url,
  category_order    = EXCLUDED.category_order;

-- ── Per-school private record ────────────────────────────────────────────────
-- 1:1 with guide_listings. public_data is the canonical school text the
-- update form prefills and the InData export reads. It is not visible to
-- anon. Approving a submission copies it onto the listing and publishes.

CREATE TABLE IF NOT EXISTS public.education_guide_profiles (
  listing_id        uuid PRIMARY KEY REFERENCES public.guide_listings(id) ON DELETE CASCADE,
  market            text NOT NULL,
  update_token      text NOT NULL,
  outreach_status   text NOT NULL DEFAULT 'not_contacted'
    CHECK (outreach_status IN ('not_contacted', 'link_sent', 'submitted', 'approved')),
  link_sent_at      timestamptz,
  duplicate_note    text,
  public_data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  admissions_name   text,
  admissions_email  text,
  admissions_phone  text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT education_guide_profiles_token_len CHECK (char_length(update_token) >= 32)
);

CREATE UNIQUE INDEX IF NOT EXISTS education_guide_profiles_token_idx
  ON public.education_guide_profiles (update_token);

CREATE INDEX IF NOT EXISTS education_guide_profiles_market_idx
  ON public.education_guide_profiles (market, outreach_status);

DROP TRIGGER IF EXISTS education_guide_profiles_updated_at ON public.education_guide_profiles;
CREATE TRIGGER education_guide_profiles_updated_at
  BEFORE UPDATE ON public.education_guide_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ── Submissions ──────────────────────────────────────────────────────────────
-- A school edit lands here and stays here until staff approve it. Approving
-- one does not delete the row; it is the audit of who sent what, and when.

CREATE TABLE IF NOT EXISTS public.education_guide_submissions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id          uuid NOT NULL REFERENCES public.guide_listings(id) ON DELETE CASCADE,
  market              text NOT NULL,
  status              text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  payload             jsonb NOT NULL,
  submitted_by_name   text NOT NULL,
  submitted_by_email  text NOT NULL,
  submitted_at        timestamptz NOT NULL DEFAULT now(),
  reviewed_at         timestamptz,
  reviewed_by         text,
  review_note         text
);

CREATE INDEX IF NOT EXISTS education_guide_submissions_listing_idx
  ON public.education_guide_submissions (listing_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS education_guide_submissions_pending_idx
  ON public.education_guide_submissions (market, status)
  WHERE status = 'pending';

-- The directory query for one brand's education listings.
CREATE INDEX IF NOT EXISTS idx_guide_listings_education
  ON public.guide_listings (market, is_published, display_order)
  WHERE guide_type_slug = 'education-guide';

-- ── RLS ──────────────────────────────────────────────────────────────────────
-- No policies. anon and authenticated cannot read tokens, private contacts,
-- or unpublished copy. The service role (admin pages and the server-rendered
-- public page) bypasses RLS. Do not add a SELECT policy for anon.

ALTER TABLE public.education_guide_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_guide_submissions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.education_guide_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.education_guide_submissions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.education_guide_profiles TO service_role;
GRANT ALL ON TABLE public.education_guide_submissions TO service_role;

-- ── Images ───────────────────────────────────────────────────────────────────
-- Public read so an approved logo has a URL. Writes happen only through
-- /api/education-guide/upload, which uses the service role after it has
-- checked the school token, the file type, and the size.

INSERT INTO storage.buckets (id, name, public)
VALUES ('education-guide', 'education-guide', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects'
       AND policyname = 'education-guide-public-read'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "education-guide-public-read"
        ON storage.objects FOR SELECT
        USING (bucket_id = 'education-guide')
    $policy$;
  END IF;
END $$;

COMMIT;

-- Verify:
--   SELECT slug, url_slug FROM guide_types WHERE slug = 'education-guide';
--   SELECT market, is_active FROM guide_configs WHERE guide_type_slug = 'education-guide';
--   SELECT relrowsecurity FROM pg_class WHERE relname = 'education_guide_profiles';
