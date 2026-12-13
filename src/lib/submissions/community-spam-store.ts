// Durable burst lookups for /submit/[type].
//
// Two stores, both already in Postgres, because a Vercel function's memory
// does not survive the next instance:
//
//   1. community_submissions itself — a sliding 10-minute count by the
//      submitter's email and by submitter_ip. This is the cap parents and
//      bots actually hit ("3 submissions, then stop").
//   2. rate_limit_counters via bump_rate_limit — an atomic per-minute
//      increment. Parallel requests can all see a count of zero before
//      any insert commits; the counter serializes that race. It fails
//      open, same as the other public limiters, so a counter outage does
//      not block a real submission the row count already allowed.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { CommunityBurstStore } from '@/lib/submissions/community-spam'

export function communityBurstStore(supabase: SupabaseClient): CommunityBurstStore {
  return {
    async countRecent({ email, ip, sinceIso }) {
      const [byEmail, byIp] = await Promise.all([
        email.trim()
          ? countEq(supabase, 'submitter_email', email.trim(), sinceIso)
          : Promise.resolve(0),
        ip
          ? countEq(supabase, 'submitter_ip', ip, sinceIso)
          : Promise.resolve(0),
      ])
      return { byEmail, byIp }
    },
    async bump(key, max) {
      try {
        const { data, error } = await supabase.rpc('bump_rate_limit', { p_key: key, p_max: max })
        if (error) {
          console.warn('[submit spam] burst counter failed', error.message)
          return null
        }
        return data === true
      } catch (err) {
        console.warn('[submit spam] burst counter threw', err)
        return null
      }
    },
  }
}

async function countEq(
  supabase: SupabaseClient,
  column: 'submitter_email' | 'submitter_ip',
  value: string,
  sinceIso: string,
): Promise<number | null> {
  const { count, error } = await supabase
    .from('community_submissions')
    .select('id', { count: 'exact', head: true })
    .eq(column, value)
    .gte('created_at', sinceIso)
  if (error) {
    console.warn('[submit spam] burst lookup failed', column, error.message)
    return null
  }
  return count ?? 0
}
