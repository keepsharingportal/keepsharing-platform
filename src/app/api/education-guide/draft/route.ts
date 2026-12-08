import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { DRAFT_SAVES_PER_HOUR, DRAFT_SAVES_PER_MINUTE, readSchoolUpdate } from '@/lib/education-guide/progress'
import { allowedSchoolImages, fixtureEnabled, loadProfileByToken, missingEducationColumn } from '@/lib/education-guide/records'
import { replacementPrefix } from '@/lib/education-guide/materials'

export const runtime = 'nodejs'

function withContact(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body
  const o = body as Record<string, unknown>
  if (o.contact && typeof o.contact === 'object') return body
  return { ...o, contact: { name: o.submittedByName, title: o.submittedByTitle, email: o.submittedByEmail, phone: o.submittedByPhone } }
}

export async function POST(req: NextRequest) {
  if (!await checkRateLimit({ scope: 'education_guide.draft', req, max: DRAFT_SAVES_PER_MINUTE })) {
    return NextResponse.json({ error: 'Too many saves. Wait a minute and try again.' }, { status: 429 })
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
    'draft',
  )
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })

  if (fixtureEnabled()) return NextResponse.json({ ok: true, savedAt: new Date().toISOString() })

  const supabase = createAdminClient()
  const { data: pace, error: paceError } = await supabase
    .from('education_guide_profiles')
    .select('draft_hour_started_at, draft_hour_count')
    .eq('listing_id', profile.listingId)
    .maybeSingle()
  if (paceError) {
    if (missingEducationColumn(paceError.message)) {
      return NextResponse.json({ error: 'Saving is not available yet. Your link still works, and Submit will send the listing for review.' }, { status: 503 })
    }
    console.error('[education-guide] draft pace', paceError.message)
    return NextResponse.json({ error: 'The draft could not be saved. Try again.' }, { status: 500 })
  }

  const now = new Date()
  const started = pace?.draft_hour_started_at ? new Date(pace.draft_hour_started_at) : null
  const windowOpen = !started || now.getTime() - started.getTime() >= 60 * 60 * 1000
  const used = windowOpen ? 0 : (pace?.draft_hour_count ?? 0)
  if (used >= DRAFT_SAVES_PER_HOUR) {
    return NextResponse.json({ error: 'This link has been saved many times in the last hour. Wait a bit, then save again.' }, { status: 429 })
  }

  const savedAt = now.toISOString()
  const update = parsed.update
  const { error } = await supabase.from('education_guide_profiles').update({
    draft_saved_at: savedAt,
    draft_payload: {
      content: update.content,
      admissions: update.admissions,
      contact: update.contact,
      materials: { ad: update.extras.ad, advertorial: update.extras.advertorial },
    },
    draft_hour_started_at: windowOpen ? savedAt : pace?.draft_hour_started_at,
    draft_hour_count: used + 1,
    contact_name: update.contact.name,
    contact_title: update.contact.title,
    contact_email: update.contact.email,
    contact_phone: update.contact.phone,
  }).eq('listing_id', profile.listingId)

  if (error) {
    console.error('[education-guide] draft', error.message)
    return NextResponse.json({ error: 'The draft could not be saved. Try again.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true, savedAt })
}
