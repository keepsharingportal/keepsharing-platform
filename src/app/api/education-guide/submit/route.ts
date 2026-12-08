import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { flagsForSubmission, replacementPrefix } from '@/lib/education-guide/materials'
import { readSchoolUpdate } from '@/lib/education-guide/progress'
import { allowedSchoolImages, fixtureEnabled, loadProfileByToken, missingEducationColumn } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

function withContact(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body
  const o = body as Record<string, unknown>
  if (o.contact && typeof o.contact === 'object') return body
  return { ...o, contact: { name: o.submittedByName, email: o.submittedByEmail } }
}

export async function POST(req: NextRequest) {
  if (!await checkRateLimit({ scope: 'education_guide.submit', req, max: 8 })) {
    return NextResponse.json({ error: 'Too many submissions. Wait a minute and try again.' }, { status: 429 })
  }

  const body = withContact(await req.json().catch(() => null))
  const token = body && typeof body === 'object' ? String((body as { token?: string }).token ?? '') : ''
  const profile = await loadProfileByToken(token)
  if (!profile) return NextResponse.json({ error: 'This update link is not valid.' }, { status: 404 })

  const rawContent = body && typeof body === 'object' ? (body as { content?: unknown }).content : null
  const current = profile.draft?.content ?? profile.pending?.payload ?? profile.content
  const parsed = readSchoolUpdate(
    body,
    current,
    allowedSchoolImages(profile, rawContent),
    replacementPrefix(profile.market, profile.listingId),
    'submit',
  )
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })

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

  const update = parsed.update
  if (!profile.ad) update.extras.ad = null
  if (!profile.advertorialFile && !profile.advertorialUrl) update.extras.advertorial = null
  const flags = flagsForSubmission(update.extras, profile.tier !== 'basic')
  const { error } = await supabase.from('education_guide_submissions').insert({
    listing_id: profile.listingId,
    market: profile.market,
    status: 'pending',
    payload: {
      ...update.content,
      admissions: update.admissions,
      contact: update.contact,
      materials: { ad: update.extras.ad, advertorial: update.extras.advertorial },
      interest: update.extras.interest,
    },
    submitted_by_name: update.contact.name,
    submitted_by_email: update.contact.email,
  })
  if (error) {
    console.error('[education-guide] submit', error.message)
    return NextResponse.json({ error: 'The update could not be saved. Try again.' }, { status: 500 })
  }

  const submittedAt = new Date().toISOString()
  const saved = await supabase.from('education_guide_profiles').update({
    outreach_status: 'submitted',
    review_flags: flags,
    contact_name: update.contact.name,
    contact_title: update.contact.title,
    contact_email: update.contact.email,
    contact_phone: update.contact.phone,
    last_submitted_at: submittedAt,
    draft_saved_at: null,
  }).eq('listing_id', profile.listingId)
  if (saved.error && missingEducationColumn(saved.error.message)) {
    await supabase.from('education_guide_profiles').update({
      outreach_status: 'submitted',
      review_flags: flags,
    }).eq('listing_id', profile.listingId)
  } else if (saved.error) {
    console.error('[education-guide] submit profile', saved.error.message)
  }

  return NextResponse.json({ ok: true })
}
