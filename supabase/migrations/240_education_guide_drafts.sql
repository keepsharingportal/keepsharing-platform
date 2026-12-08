-- Migration 240: in-progress saves on the Education Guide update link.
--
-- Additive. Does not change update_token, the private URL, or any existing
-- row's outreach status. Apply this by hand before the app that reads these
-- columns is deployed. Do not apply it to production from an agent.
--
-- A draft is the school's unfinished edit. It is not a submission and it
-- does not publish the listing. opened_at is the first time the link was
-- opened. last_submitted_at is the last time they chose Submit.

BEGIN;

ALTER TABLE public.education_guide_profiles
  ADD COLUMN IF NOT EXISTS opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS draft_saved_at timestamptz,
  ADD COLUMN IF NOT EXISTS draft_payload jsonb,
  ADD COLUMN IF NOT EXISTS draft_hour_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS draft_hour_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS contact_name text,
  ADD COLUMN IF NOT EXISTS contact_title text,
  ADD COLUMN IF NOT EXISTS contact_email text,
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS last_submitted_at timestamptz;

COMMENT ON COLUMN public.education_guide_profiles.opened_at IS
  'First time the private update link was opened. Null means not started.';

COMMENT ON COLUMN public.education_guide_profiles.draft_payload IS
  'Latest unfinished edit. Not a submission and not published.';

COMMENT ON COLUMN public.education_guide_profiles.contact_name IS
  'Person who filled out the form. Not the public listing and not the admissions office.';

COMMIT;
