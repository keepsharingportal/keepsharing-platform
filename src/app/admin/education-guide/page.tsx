import Link from 'next/link'
import { marketsToQuery, requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { publicUrl } from '@/lib/markets'
import { OUTREACH_LABEL, type OutreachStatus } from '@/lib/education-guide/constants'
import { FLAG_LABEL, interestLabel, type ReviewFlag } from '@/lib/education-guide/materials'
import { updatePath } from '@/lib/education-guide/records'
import { CopyLinkButton } from './CopyLinkButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Education Guide — Admin' }

interface Row {
  listing_id: string
  market: string
  outreach_status: OutreachStatus
  duplicate_note: string | null
  update_token: string
  review_flags?: string[] | null
  public_data: { name?: string; category?: string; city?: string }
  listing: { listing_tier: string | null; is_published: boolean | null } | Array<{ listing_tier: string | null; is_published: boolean | null }> | null
}

const STATUS_CLASS: Record<OutreachStatus, string> = {
  not_contacted: 'bg-portal-bg text-portal-sub',
  link_sent: 'bg-portal-blue-lt text-portal-blue',
  submitted: 'bg-amber-50 text-amber-800',
  approved: 'bg-portal-green-lt text-portal-green',
}

export default async function EducationGuideAdminPage() {
  const ctx = await requireAdmin()
  const markets = marketsToQuery(ctx)
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('education_guide_profiles')
    .select('listing_id, market, outreach_status, duplicate_note, update_token, review_flags, public_data, listing:guide_listings!inner(listing_tier, is_published)')
    .in('market', markets)
  const ids = ((data ?? []) as Array<{ listing_id: string }>).map(row => row.listing_id)
  const leadRes = ids.length === 0
    ? { data: [] as Array<{ listing_id: string; interests: string[] }> }
    : await supabase.from('education_guide_leads').select('listing_id, interests').in('listing_id', ids)
  const interestsByListing = new Map<string, string[]>()
  for (const lead of (leadRes.data ?? []) as Array<{ listing_id: string; interests: string[] | null }>) {
    interestsByListing.set(lead.listing_id, lead.interests ?? [])
  }

  return (
    <div className="flex-1 overflow-y-auto bg-portal-bg">
      <div className="border-b border-portal-border bg-white px-6 py-4">
        <h1 className="text-[18px] font-bold text-portal-text">Education Guide</h1>
        <p className="mt-1 text-[12px] text-portal-sub">
          School listings, update links, and review. The public page stays off the navigation until the guide is switched on.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/admin/education-guide/new" className="rounded-md bg-portal-navy px-3 py-1.5 text-[12px] font-semibold text-white">Add a school</Link>
          <Link href="/admin/education-guide/leads" className="rounded-md border border-portal-border px-3 py-1.5 text-[12px] font-semibold text-portal-text">Advertising leads</Link>
          {ctx.viewingAll ? (
            <span className="self-center text-[12px] text-portal-sub">Pick one brand in the switcher to export.</span>
          ) : (
            <a href={`/api/admin/education-guide/export?market=${encodeURIComponent(ctx.activeMarket)}`} className="rounded-md border border-portal-border px-3 py-1.5 text-[12px] font-semibold text-portal-text">Export InData CSV</a>
          )}
        </div>
      </div>
      <div className="p-6">
        {error && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            The Education Guide tables are not on this database yet. Run <code>supabase/migrations/236_education_guide.sql</code> before using this screen.
            <span className="mt-1 block text-xs">{error.message}</span>
          </p>
        )}
        {!error && (
          <div className="overflow-x-auto rounded-lg border border-portal-border bg-white">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead className="border-b border-portal-border text-[11px] uppercase tracking-wide text-portal-sub">
                <tr>
                  <th className="px-3 py-2 font-semibold">School</th>
                  <th className="px-3 py-2 font-semibold">Section</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Tier</th>
                  <th className="px-3 py-2 font-semibold">Link</th>
                </tr>
              </thead>
              <tbody>
                {((data ?? []) as unknown as Row[])
                  .sort((a, b) => (a.public_data?.name ?? '').localeCompare(b.public_data?.name ?? ''))
                  .map(row => {
                    const listing = Array.isArray(row.listing) ? row.listing[0] : row.listing
                    const url = publicUrl(updatePath(row.update_token), row.market)
                    return (
                      <tr key={row.listing_id} className="border-b border-portal-border last:border-0">
                        <td className="px-3 py-2">
                          <Link href={`/admin/education-guide/${row.listing_id}`} className="font-semibold text-portal-text hover:underline">
                            {row.public_data?.name ?? 'School'}
                          </Link>
                          {row.duplicate_note && <p className="mt-0.5 max-w-sm text-[11px] text-amber-800">{row.duplicate_note}</p>}
                          {(row.review_flags ?? []).length > 0 && (
                            <p className="mt-1 flex flex-wrap gap-1">
                              {(row.review_flags ?? []).map(flag => (
                                <span key={flag} className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                                  {FLAG_LABEL[flag as ReviewFlag] ?? flag}
                                  {flag === 'advertising_lead' && (interestsByListing.get(row.listing_id) ?? []).length > 0
                                    ? `: ${(interestsByListing.get(row.listing_id) ?? []).map(interestLabel).join(', ')}`
                                    : ''}
                                </span>
                              ))}
                            </p>
                          )}
                          <p className="text-[11px] text-portal-sub">{row.public_data?.city} · {row.market.toUpperCase()}{listing?.is_published ? '' : ' · unpublished'}</p>
                        </td>
                        <td className="px-3 py-2 text-portal-sub">{row.public_data?.category}</td>
                        <td className="px-3 py-2">
                          <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_CLASS[row.outreach_status] ?? ''}`}>
                            {OUTREACH_LABEL[row.outreach_status] ?? row.outreach_status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-portal-sub">{listing?.listing_tier}</td>
                        <td className="px-3 py-2"><CopyLinkButton url={url} id={row.listing_id} status={row.outreach_status} /></td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
            {(data ?? []).length === 0 && !error && (
              <p className="px-4 py-8 text-center text-sm text-portal-sub">No schools yet. Add one, or run the seed script.</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
