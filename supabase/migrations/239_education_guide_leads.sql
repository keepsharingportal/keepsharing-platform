-- Migration 239: Education Guide advertising leads.
--
-- Follows 236 and 237. Do not apply this to production from an agent.
--
-- A school leaves contact details from the update-form pop-up. The row is
-- not readable by anon. Writes go through the service role, the same way
-- public submissions do. One row per school email; a second submit from
-- the same address is the same lead, not a second one.
--
-- River Region's pitch is the approved wording. The neutral row is for
-- every other brand and does not name River Region. graphicUrl is empty
-- until a publisher pastes the final image.

BEGIN;

CREATE TABLE IF NOT EXISTS public.education_guide_leads (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id    uuid NOT NULL REFERENCES public.guide_listings(id) ON DELETE CASCADE,
  market        text NOT NULL,
  school_name   text NOT NULL,
  contact_name  text NOT NULL,
  title         text,
  email         text NOT NULL,
  phone         text,
  interests     text[] NOT NULL,
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS education_guide_leads_listing_email_idx
  ON public.education_guide_leads (listing_id, lower(email));

CREATE INDEX IF NOT EXISTS education_guide_leads_market_created_idx
  ON public.education_guide_leads (market, created_at DESC);

ALTER TABLE public.education_guide_leads ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.education_guide_leads FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.education_guide_leads TO service_role;

COMMENT ON TABLE public.education_guide_leads IS
  'Advertising leads from the Education Guide update form. Not public.';

-- Approved River Region wording. No placeholder marker.
UPDATE public.guide_type_copy
   SET sales_pitch = jsonb_build_object(
     'graphicUrl', '',
     'headline', 'Make Your School a VIP in the Education Issue and Private School Guide',
     'body', 'Every January, River Region parents start the big decision about where their child will learn next year, and they use our Education Issue to choose which schools to visit. VIP schools stand out with their logo, a photo and open house dates up front, plus the option of a full-page story told in their own words. Leave your info and we''ll reach out with options.',
     'callout', 'VIP schools are seen first when families choose where to visit. Leave your info and we''ll reach out with options.'
   )
 WHERE guide_type_slug = 'education-guide'
   AND market = 'rrp';

UPDATE public.guide_type_copy
   SET sales_pitch = jsonb_build_object(
     'graphicUrl', '',
     'headline', 'Make Your School a VIP in the Education Issue and Private School Guide',
     'body', 'Every January, local parents start the big decision about where their child will learn next year, and they use our Education Issue to choose which schools to visit. VIP schools stand out with their logo, a photo and open house dates up front, plus the option of a full-page story told in their own words. Leave your info and we''ll reach out with options.',
     'callout', 'VIP schools are seen first when families choose where to visit. Leave your info and we''ll reach out with options.'
   )
 WHERE guide_type_slug = 'education-guide'
   AND market = '*';

COMMIT;
