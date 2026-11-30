import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/auth'
import { publicUrl } from '@/lib/markets'
import { OUTREACH_LABEL, TIER_LABEL } from '@/lib/education-guide/constants'
import { DIFF_FIELDS, displayValue, fieldChanged } from '@/lib/education-guide/model'
import { loadProfileById, updatePath } from '@/lib/education-guide/records'
import { ReviewActions } from './ReviewActions'

export const dynamic = 'force-dynamic'

export default async function EducationGuideReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAdmin()
  const { id } = await params
  const profile = await loadProfileById(id)
  if (!profile) notFound()
  if (ctx.role !== 'super' && ctx.role !== 'admin' && !ctx.allowedMarkets.includes(profile.market)) notFound()

  const pending = profile.pending
  const changes = pending
    ? DIFF_FIELDS.filter(field => fieldChanged(profile.content, pending.payload, field.key))
    : []

  return (
    <div className="flex-1 overflow-y-auto bg-portal-bg">
      <div className="border-b border-portal-border bg-white px-6 py-4">
        <Link href="/admin/education-guide" className="text-[11px] font-semibold text-portal-sub hover:underline">Education Guide</Link>
        <h1 className="text-[18px] font-bold text-portal-text">{profile.content.name}</h1>
        <p className="mt-1 text-[12px] text-portal-sub">
          {profile.content.category} · {OUTREACH_LABEL[profile.outreach]} · {TIER_LABEL[profile.tier]}
          {profile.published ? ' · published' : ' · unpublished'}
        </p>
        {profile.duplicateNote && <p className="mt-2 max-w-2xl text-[12px] text-amber-800">{profile.duplicateNote}</p>}
      </div>
      <div className="grid gap-4 p-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          {!pending && <p className="rounded-lg border border-portal-border bg-white px-4 py-6 text-sm text-portal-sub">No submission is waiting. The record below is the current listing.</p>}
          {pending && (
            <div className="rounded-lg border border-portal-border bg-white">
              <div className="border-b border-portal-border px-4 py-3 text-[12px] text-portal-sub">
                Submitted {new Date(pending.submittedAt).toLocaleString()} by {pending.submittedByName} ({pending.submittedByEmail})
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
