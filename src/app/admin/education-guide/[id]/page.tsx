import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/auth'
import { publicUrl } from '@/lib/markets'
import { OUTREACH_LABEL, TIER_LABEL } from '@/lib/education-guide/constants'
import { FLAG_LABEL, type ReviewFlag } from '@/lib/education-guide/materials'
import { FORM_STATUS_LABEL, schoolFormStatus } from '@/lib/education-guide/progress'
import { DIFF_FIELDS, displayValue, fieldChanged } from '@/lib/education-guide/model'
import { loadProfileById, updatePath } from '@/lib/education-guide/records'
import { MaterialsPanel } from './MaterialsPanel'
import { ReviewActions } from './ReviewActions'

export const dynamic = 'force-dynamic'

export default async function EducationGuideReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAdmin()
  const { id } = await params
  const profile = await loadProfileById(id)
  if (!profile) notFound()
  if (ctx.role !== 'super' && ctx.role !== 'admin' && !ctx.allowedMarkets.includes(profile.market)) notFound()

  const pending = profile.pending
  const formStatus = schoolFormStatus({
    outreach: profile.outreach,
    openedAt: profile.openedAt,
    draftSavedAt: profile.draftSavedAt,
    lastSubmittedAt: profile.lastSubmittedAt,
    hasPending: Boolean(pending),
  })
  const newerDraft = Boolean(profile.draftSavedAt && (!profile.lastSubmittedAt || profile.draftSavedAt > profile.lastSubmittedAt))
  const contact = profile.contact
  const changes = pending
    ? DIFF_FIELDS.filter(field => fieldChanged(profile.content, pending.payload, field.key))
    : []

  return (
    <div className="flex-1 overflow-y-auto bg-portal-bg">
      <div className="border-b border-portal-border bg-white px-6 py-4">
        <Link href="/admin/education-guide" className="text-[11px] font-semibold text-portal-sub hover:underline">Education Guide</Link>
        <h1 className="text-[18px] font-bold text-portal-text">{profile.content.name}</h1>
        <p className="mt-1 text-[12px] text-portal-sub">
          {profile.content.category} · {FORM_STATUS_LABEL[formStatus]} · {TIER_LABEL[profile.tier]}
          {profile.published ? ' · published' : ' · unpublished'}
          {profile.outreach === 'link_sent' ? ` · ${OUTREACH_LABEL.link_sent}` : ''}
        </p>
        <p className="mt-1 text-[12px] text-portal-sub">
          Opened {profile.openedAt ? new Date(profile.openedAt).toLocaleString() : '—'}
          {' · '}Saved {profile.draftSavedAt ? new Date(profile.draftSavedAt).toLocaleString() : '—'}
          {' · '}Submitted {profile.lastSubmittedAt ? new Date(profile.lastSubmittedAt).toLocaleString() : '—'}
        </p>
        <p className="mt-1 text-[12px] text-portal-text">
          Contact: {[contact.name, contact.title, contact.email, contact.phone].filter(Boolean).join(' · ') || '—'}
        </p>
        {profile.duplicateNote && <p className="mt-2 max-w-2xl text-[12px] text-amber-800">{profile.duplicateNote}</p>}
        {profile.reviewFlags.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-1">
            {profile.reviewFlags.map(flag => (
              <span key={flag} className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
                {FLAG_LABEL[flag as ReviewFlag] ?? flag}
              </span>
            ))}
          </p>
        )}
      </div>
      <div className="grid gap-4 p-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          <MaterialsPanel
            id={profile.listingId}
            adName={profile.ad?.name ?? null}
            advertorialName={profile.advertorialFile?.name ?? null}
            advertorialUrl={profile.advertorialUrl}
          />
          {pending?.extras.ad?.decision === 'changes' && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <strong>Ad change requested.</strong> Route this to the ad designer. {pending.extras.ad.note}
              {pending.extras.ad.replacementName ? ` Replacement: ${pending.extras.ad.replacementName}.` : ''}
            </p>
          )}
          {pending?.extras.advertorial?.decision === 'changes' && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <strong>Advertorial change requested.</strong> {pending.extras.advertorial.note}
              {pending.extras.advertorial.replacementName ? ` Replacement: ${pending.extras.advertorial.replacementName}.` : ''}
            </p>
          )}
          {pending?.extras.interest?.interested && (
            <p className="rounded-lg border border-portal-border bg-white px-4 py-3 text-sm text-portal-text">
              <strong>{profile.tier === 'basic' ? 'Interested in advertising.' : 'Interested in an upgrade.'}</strong>
              {pending.extras.interest.preferredContact ? ` Preferred contact: ${pending.extras.interest.preferredContact}` : ''}
            </p>
          )}
          {newerDraft && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              A newer draft was saved {profile.draftSavedAt ? new Date(profile.draftSavedAt).toLocaleString() : ''}. It has not been submitted and it is not published.
              {pending ? ' The submission below is the last one they sent.' : ''}
            </p>
          )}
          {!pending && <p className="rounded-lg border border-portal-border bg-white px-4 py-6 text-sm text-portal-sub">No submission is waiting. The record below is the current listing.</p>}
          {pending && (
            <div className="rounded-lg border border-portal-border bg-white">
              <div className="border-b border-portal-border px-4 py-3 text-[12px] text-portal-sub">
                Submitted {new Date(pending.submittedAt).toLocaleString()} by {pending.submittedByName}
                {pending.contact.title ? `, ${pending.contact.title}` : ''} ({pending.submittedByEmail}
                {pending.contact.phone ? ` · ${pending.contact.phone}` : ''})
              </div>
              {changes.length === 0 && <p className="px-4 py-4 text-sm text-portal-sub">The school confirmed the listing with no text changes.</p>}
              <table className="w-full text-left text-[13px]">
                <tbody>
                  {changes.map(field => (
                    <tr key={field.key} className="border-b border-portal-border align-top last:border-0">
                      <th className="w-36 px-3 py-2 text-[11px] font-semibold uppercase text-portal-sub">{field.label}</th>
                      <td className="px-3 py-2 whitespace-pre-wrap text-portal-sub line-through">{displayValue(profile.content, field.key) || '—'}</td>
                      <td className="px-3 py-2 whitespace-pre-wrap text-portal-text">{displayValue(pending.payload, field.key) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-portal-border px-4 py-3 text-[12px]">
                <p className="font-semibold text-portal-text">Private admissions contact — not published</p>
                <p className="text-portal-sub">
                  Was: {[profile.admissions.name, profile.admissions.email, profile.admissions.phone].filter(Boolean).join(' · ') || 'none'}
                </p>
                <p className="text-portal-text">
                  Submitted: {[pending.admissions.name, pending.admissions.email, pending.admissions.phone].filter(Boolean).join(' · ') || 'none'}
                </p>
              </div>
            </div>
          )}
        </div>
        <ReviewActions
          id={profile.listingId}
          tier={profile.tier}
          advertorialUrl={profile.content.advertorialUrl}
          updateUrl={publicUrl(updatePath(profile.token), profile.market)}
          hasPending={Boolean(pending)}
          openHouseCount={profile.content.openHouses.length}
        />
      </div>
    </div>
  )
}
