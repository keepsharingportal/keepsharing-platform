import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { contentFromSubmission } from '@/lib/education-guide/model'
import { extrasFromPayload, flagsForSubmission, replacementPrefix } from '@/lib/education-guide/materials'
import { fixtureEnabled, imageUrlAllowed, loadProfileByToken } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

function contact(raw: unknown): { name: string | null; email: string | null; phone: string | null } {
  if (!raw || typeof raw !== 'object') return { name: null, email: null, phone: null }
  const o = raw as Record<string, unknown>
  const clip = (v: unknown, max: number) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
  return { name: clip(o.name, 120), email: clip(o.email, 200), phone: clip(o.phone, 40) }
}

export async function POST(req: NextRequest) {
  if (!await checkRateLimit({ scope: 'education_guide.submit', req, max: 8 })) {
    return NextResponse.json({ error: 'Too many submissions. Wait a minute and try again.' }, { status: 429 })
  }

  const body = await req.json().catch(() => null) as {
    token?: string
    content?: unknown
    admissions?: unknown
    submittedByName?: string
    submittedByEmail?: string
  } | null

  const token = body?.token ?? ''
  const profile = await loadProfileByToken(token)
  if (!profile) return NextResponse.json({ error: 'This update link is not valid.' }, { status: 404 })

  const submittedByName = (body?.submittedByName ?? '').trim()
  const submittedByEmail = (body?.submittedByEmail ?? '').trim()
  if (submittedByName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submittedByEmail)) {
    return NextResponse.json({ error: 'Add your name and a real email so we know who sent this.' }, { status: 400 })
  }

  const allowed = new Set<string>()
  if (profile.content.logoUrl && imageUrlAllowed(profile.content.logoUrl)) allowed.add(profile.content.logoUrl)
  for (const url of profile.content.photoUrls) if (imageUrlAllowed(url)) allowed.add(url)
  const rawContent = body?.content
  if (rawContent && typeof rawContent === 'object') {
    const c = rawContent as Record<string, unknown>
    if (typeof c.logoUrl === 'string' && imageUrlAllowed(c.logoUrl)) allowed.add(c.logoUrl)
    if (Array.isArray(c.photoUrls)) {
      for (const url of c.photoUrls) if (typeof url === 'string' && imageUrlAllowed(url)) allowed.add(url)
    }
  }

  const parsed = contentFromSubmission(body?.content, profile.content, allowed)
  if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 })

  if (fixtureEnabled()) return NextResponse.json({ ok: true })

  const supabase = createAdminClient()
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { count } = await supabase
    .from('education_guide_submissions')
    .select('id', { count: 'exact', head: true })
    .eq('listing_id', profile.listingId)
    .gte('submitted_at', since)
  if ((count ?? 0) >= 5) {
    return NextResponse.json({ error: 'This school already sent several updates in the last hour. Try again later.' }, { status: 429 })
  }

  const admissions = contact(body?.admissions)
  const prefix = replacementPrefix(profile.market, profile.listingId)
  const extras = extrasFromPayload(body, prefix)
  if (!profile.ad) extras.ad = null
  if (!profile.advertorialFile && !profile.advertorialUrl) extras.advertorial = null
  const isAdvertiser = profile.tier !== 'basic'
  const flags = flagsForSubmission(extras, isAdvertiser)
  const { error } = await supabase.from('education_guide_submissions').insert({
    listing_id: profile.listingId,
    market: profile.market,
    status: 'pending',
    payload: { ...parsed.content, admissions, materials: { ad: extras.ad, advertorial: extras.advertorial }, interest: extras.interest },
    submitted_by_name: submittedByName,
    submitted_by_email: submittedByEmail,
  })
  if (error) {
    console.error('[education-guide] submit', error.message)
    return NextResponse.json({ error: 'The update could not be saved. Try again.' }, { status: 500 })
  }

  await supabase.from('education_guide_profiles').update({
    outreach_status: 'submitted',
    review_flags: flags,
  }).eq('listing_id', profile.listingId)

  return NextResponse.json({ ok: true })
}
