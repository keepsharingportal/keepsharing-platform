// Publisher alert for a successful Education Guide Submit. A saved draft
// does not use this. The route sends it only after the submission row exists,
// and a mail failure must not undo that row.

import type { FormContact } from './progress'

export const SUBMIT_ALERT_TO = 'jason@riverregionparents.com'

export interface SubmitAlertInput {
  schoolName: string
  listingId: string
  market: string
  contact: FormContact
  /** ISO time from the submission row. */
  submittedAt: string
  reviewUrl: string
}

export interface SubmitAlert {
  notification: {
    type: 'education_guide_submitted'
    title: string
    body: string
    urgency: 'incoming'
    publication: string
    metadata: Record<string, string | null>
  }
  email: {
    to: string
    replyTo: string | undefined
    subject: string
    html: string
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function shown(value: string | null): string {
  return value && value.trim() ? value.trim() : '—'
}

/** Central time, so the inbox matches the magazine's clock. */
export function formatSubmittedAt(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
  return `${formatted} CT`
}

export function submitAlert(input: SubmitAlertInput): SubmitAlert {
  const school = input.schoolName.trim() || 'School'
  const name = shown(input.contact.name)
  const title = shown(input.contact.title)
  const email = shown(input.contact.email)
  const phone = shown(input.contact.phone)
  const when = formatSubmittedAt(input.submittedAt)
  const body = `${name} · ${title} · ${email} · ${phone}`
  return {
    notification: {
      type: 'education_guide_submitted',
      title: `Education Guide update — ${school}`,
      body,
      urgency: 'incoming',
      publication: input.market.toUpperCase(),
      metadata: {
        listingId: input.listingId,
        school,
        contactName: input.contact.name,
        contactTitle: input.contact.title,
        email: input.contact.email,
        phone: input.contact.phone,
        submittedAt: input.submittedAt,
        reviewUrl: input.reviewUrl,
      },
    },
    email: {
      to: SUBMIT_ALERT_TO,
      replyTo: input.contact.email ?? undefined,
      subject: `Education Guide update: ${school}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;">
          <p style="margin:0 0 8px;"><strong>${escapeHtml(school)}</strong> submitted an Education Guide update.</p>
          <p style="margin:0 0 6px;">Name: ${escapeHtml(name)}</p>
          <p style="margin:0 0 6px;">Title: ${escapeHtml(title)}</p>
          <p style="margin:0 0 6px;">Email: ${email === '—' ? '—' : `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`}</p>
          <p style="margin:0 0 6px;">Phone: ${escapeHtml(phone)}</p>
          <p style="margin:0 0 6px;">Submitted: ${escapeHtml(when)}</p>
          <p style="margin:12px 0 0;"><a href="${escapeHtml(input.reviewUrl)}">Review in Education Guide</a></p>
        </div>`,
    },
  }
}
