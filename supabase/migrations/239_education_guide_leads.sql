-- Migration 239: Education Guide advertising leads.
--
-- Follows 236 and 237. Do not apply this to production from an agent.
--
-- A school leaves contact details from the update-form pop-up. The row is
-- not readable by anon. Writes go through the service role, the same way
-- public submissions do. One row per school email; a second submit from
-- the same address is the same lead, not a second one.
--
-- River Region's pitch is the approved wording and points at the photo
-- in the repo. Another brand overrides graphicUrl, headline, and body
-- on its own guide_type_copy row. The neutral row does not name River Region.

BEGIN;

CREATE TABLE IF NOT EXISTS public.education_guide_leads (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id    uuid NOT NULL REFERENCES public.guide_listings(id) ON DELETE CASCADE,
  market        text NOT NULL,
  school_name   text NOT NULL,
  contact_name  text NOT NULL,
  email         text NOT NULL,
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
     'graphicUrl', '/images/education-guide/vip-popup.jpg',
     'headline', 'Make Your School a VIP in the Education Issue and Private School Guide',
     'body', 'Advertise in the January issue and make sure your school gets the attention of families. Fill out the form and we''ll send you the details.',
     'callout', 'Advertise in the January issue and make sure your school gets the attention of families. Fill out the form and we''ll send you the details.'
   )
 WHERE guide_type_slug = 'education-guide'
   AND market = 'rrp';

UPDATE public.guide_type_copy
   SET sales_pitch = jsonb_build_object(
     'graphicUrl', '',
     'headline', 'Make Your School a VIP in the Education Issue and Private School Guide',
     'body', 'Advertise in the January issue and make sure your school gets the attention of families. Fill out the form and we''ll send you the details.',
     'callout', 'Advertise in the January issue and make sure your school gets the attention of families. Fill out the form and we''ll send you the details.'
   )
 WHERE guide_type_slug = 'education-guide'
   AND market = '*';

COMMIT;
