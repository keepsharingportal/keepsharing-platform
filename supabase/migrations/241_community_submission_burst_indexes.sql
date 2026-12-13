-- Indexes for the /submit/[type] burst check.
--
-- The handler counts community_submissions from the last 10 minutes for
-- one email and, when we have it, one IP:
--
--   WHERE submitter_email = $1 AND created_at >= $2
--   WHERE submitter_ip    = $1 AND created_at >= $2
--
-- Equality column first, then the time range. submitter_ip is null on
-- rows saved before the form started recording it, so that index is
-- partial. Additive only — safe to run more than once.

CREATE INDEX IF NOT EXISTS cs_submitter_email_created_idx
  ON community_submissions (submitter_email, created_at DESC);

CREATE INDEX IF NOT EXISTS cs_submitter_ip_created_idx
  ON community_submissions (submitter_ip, created_at DESC)
  WHERE submitter_ip IS NOT NULL;
