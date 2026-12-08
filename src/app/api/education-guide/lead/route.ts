import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { brandSender } from '@/lib/email/brand-sender'
import { interestLabel, parseLead } from '@/lib/education-guide/materials'
import { fixtureEnabled, loadProfileByToken } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

const JASON = 'jason@riverregionparents.com'

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export async function POST(req: NextRequest) {
  if (!await checkRateLimit({ scope: 'education_guide.lead', req, max: 6 })) {
    return NextResponse.json({ error: 'Too many tries. Wait a minute and send it again.' }, { status: 429 })
  }

  const body = await req.json().catch(() => null) as { token?: string; lead?: unknown } | null
  const profile = await loadProfileByToken(body?.token ?? '')
  if (!profile) return NextResponse.json({ error: 'This update link is not valid.' }, { status: 404 })

  const parsed = parseLead(body?.lead)
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const lead = parsed.lead

  if (fixtureEnabled()) return NextResponse.json({ ok: true, emailSent: false })

  const supabase = createAdminClient()
  const { data: created, error } = await supabase.from('education_guide_leads').insert({
    listing_id: profile.listingId,
    market: profile.market,
    school_name: profile.content.name,
    contact_name: lead.contactName,
    title: lead.title,
    email: lead.email,
    phone: lead.phone,
    interests: lead.interests,
    notes: lead.notes,
  }).select('id, created_at').maybeSingle()

  if (error?.code === '23505') {
    return NextResponse.json({ ok: true, already: true })
  }
  if (error || !created?.id) {
    console.error('[education-guide] lead insert', error?.message)
    return NextResponse.json({ error: 'We could not save that. Please try again.' }, { status: 500 })
  }

  const flags = Array.from(new Set([...(profile.reviewFlags ?? []), 'advertising_lead']))
  await supabase.from('education_guide_profiles').update({ review_flags: flags }).eq('listing_id', profile.listingId)

  const interestText = lead.interests.map(interestLabel).join(', ')
  const { error: noteErr } = await supabase.from('notifications').insert({
    type: 'education_guide_lead',
    title: `Education Guide advertising lead — ${profile.content.name}`,
    body: `${lead.contactName} · ${lead.email} · ${interestText}`,
    urgency: 'incoming',
    publication: profile.market.toUpperCase(),
    metadata: {
      leadId: created.id,
      listingId: profile.listingId,
      school: profile.content.name,
      email: lead.email,
      phone: lead.phone,
      interests: lead.interests,
    },
  })
  if (noteErr) console.error('[education-guide] lead notification', noteErr.message)

  let emailSent = false
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.error('[education-guide] lead saved but email not sent — RESEND_API_KEY is not set')
  } else {
    try {
      const from = brandSender(profile.market, process.env.SUBMISSIONS_FROM_EMAIL).from
      await new Resend(apiKey).emails.send({
        from,
        to: [JASON],
        replyTo: lead.email,
        subject: `Education Guide lead: ${profile.content.name}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;">
          <p style="margin:0 0 8px;"><strong>${escapeHtml(profile.content.name)}</strong> left an advertising lead.</p>
          <p style="margin:0 0 6px;">Contact: ${escapeHtml(lead.contactName)}${lead.title ? ` · ${escapeHtml(lead.title)}` : ''}</p>
          <p style="margin:0 0 6px;">Email: <a href="mailto:${escapeHtml(lead.email)}">${escapeHtml(lead.email)}</a></p>
          ${lead.phone ? `<p style="margin:0 0 6px;">Phone: ${escapeHtml(lead.phone)}</p>` : ''}
          <p style="margin:0 0 6px;">Interests: ${escapeHtml(interestText)}</p>
          ${lead.notes ? `<p style="margin:12px 0 0;white-space:pre-wrap;">${escapeHtml(lead.notes)}</p>` : ''}
        </div>`,
      })
      emailSent = true
    } catch (err) {
      console.error('[education-guide] lead email', err instanceof Error ? err.message : err)
    }
  }

  return NextResponse.json({ ok: true, emailSent })
}
