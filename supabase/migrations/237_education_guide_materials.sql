-- Migration 237: Education Guide ads, advertorial files, and sales-pitch copy.
--
-- Follows 236. Do not apply this to production from an agent.
--
-- Current print ads and full-page advertorial files are private. The
-- bucket has no public read policy. The school sees them only through
-- /api/education-guide/file, which checks the update token, and staff
-- see them through the admin route. A web URL for an advertorial that
-- is already a public article stays a URL, not a file.
--
-- Sales pitch wording lives on guide_type_copy.sales_pitch so each brand
-- can edit its own. The text below is placeholder copy for Jason to replace.

BEGIN;

ALTER TABLE public.education_guide_profiles
  ADD COLUMN IF NOT EXISTS current_ad_path text,
  ADD COLUMN IF NOT EXISTS current_ad_name text,
  ADD COLUMN IF NOT EXISTS current_ad_mime text,
  ADD COLUMN IF NOT EXISTS current_advertorial_path text,
  ADD COLUMN IF NOT EXISTS current_advertorial_name text,
  ADD COLUMN IF NOT EXISTS current_advertorial_mime text,
  ADD COLUMN IF NOT EXISTS current_advertorial_url text,
  ADD COLUMN IF NOT EXISTS review_flags text[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.education_guide_profiles.current_ad_path IS
  'Object path in the private education-guide-private bucket. Never a public URL.';
COMMENT ON COLUMN public.education_guide_profiles.review_flags IS
  'Staff routing flags from the latest school submission: ad_change, advertorial_change, interest_new, interest_upgrade.';

INSERT INTO storage.buckets (id, name, public)
VALUES ('education-guide-private', 'education-guide-private', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- No SELECT policy for anon. Service role bypasses RLS and is the only writer.

ALTER TABLE public.guide_type_copy
  ADD COLUMN IF NOT EXISTS sales_pitch jsonb;

COMMENT ON COLUMN public.guide_type_copy.sales_pitch IS
  'Per-brand pitch shown on the Education Guide update form. Keys: modalTitle, modalBody, callout, advertiserModalTitle, advertiserModalBody, advertiserCallout.';

-- Placeholder wording. Marked so it is obvious it is not approved copy.
UPDATE public.guide_type_copy
   SET sales_pitch = jsonb_build_object(
     'modalTitle', 'PLACEHOLDER — A bigger presence in the Education Guide',
     'modalBody', 'PLACEHOLDER — Your free listing is included. Schools that advertise can add a logo, a photo, a highlighted open house, featured placement in the section, and a web spotlight. A full-page advertorial is also available: you send the write-up and photos, and we lay it out, or you can supply the page. Jason will replace this wording.',
     'callout', 'PLACEHOLDER — Want a logo, photo, and featured placement? Tell us you are interested. No prices on this form.',
     'advertiserModalTitle', 'PLACEHOLDER — Renew or step up this year',
     'advertiserModalBody', 'PLACEHOLDER — You already have a paid presence. You can renew the enhanced listing (logo, photo, highlighted open house, featured placement, web spotlight) or add a full-page advertorial. Send the write-up and photos and we will lay it out, or supply the finished page. Jason will replace this wording.',
     'advertiserCallout', 'PLACEHOLDER — Ready to renew or add a full-page advertorial? Tell us you are interested. No prices on this form.'
   )
 WHERE guide_type_slug = 'education-guide'
   AND market IN ('rrp', '*')
   AND sales_pitch IS NULL;

COMMIT;
