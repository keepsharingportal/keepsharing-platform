import Link from 'next/link'
import { marketsToQuery, requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Education Guide leads — Admin' }

interface LeadRow {
  id: string
  market: string
  school_name: string
  contact_name: string
  email: string
  created_at: string
}

export default async function EducationGuideLeadsPage() {
  const ctx = await requireAdmin()
  const markets = marketsToQuery(ctx)
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('education_guide_leads')
    .select('id, market, school_name, contact_name, email, created_at')
    .in('market', markets)
    .order('created_at', { ascending: false })
  const leads = (data ?? []) as LeadRow[]

  return (
    <div className="flex-1 overflow-y-auto bg-portal-bg">
      <div className="border-b border-portal-border bg-white px-6 py-4">
        <Link href="/admin/education-guide" className="text-[11px] font-semibold text-portal-sub hover:underline">Education Guide</Link>
        <h1 className="text-[18px] font-bold text-portal-text">Advertising leads</h1>
        <p className="mt-1 text-[12px] text-portal-sub">Schools that asked to be a VIP. No prices are collected here.</p>
        <div className="mt-3">
          {ctx.viewingAll ? (
            <span className="text-[12px] text-portal-sub">Pick one brand in the switcher to export.</span>
          ) : (
            <a href={`/api/admin/education-guide/leads/export?market=${encodeURIComponent(ctx.activeMarket)}`} className="rounded-md border border-portal-border px-3 py-1.5 text-[12px] font-semibold text-portal-text">Export CSV</a>
          )}
        </div>
      </div>
      <div className="p-6">
        {error && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            Run <code>supabase/migrations/239_education_guide_leads.sql</code> before this list will load.
            <span className="mt-1 block text-xs">{error.message}</span>
          </p>
        )}
        {!error && (
          <div className="overflow-x-auto rounded-lg border border-portal-border bg-white">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="border-b border-portal-border text-[11px] uppercase tracking-wide text-portal-sub">
                <tr>
                  <th className="px-3 py-2 font-semibold">School</th>
                  <th className="px-3 py-2 font-semibold">Contact</th>
                  <th className="px-3 py-2 font-semibold">Email</th>
                  <th className="px-3 py-2 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody>
                {leads.map(lead => (
                  <tr key={lead.id} className="border-b border-portal-border last:border-0">
                    <td className="px-3 py-2 font-semibold text-portal-text">{lead.school_name}</td>
                    <td className="px-3 py-2">{lead.contact_name}</td>
                    <td className="px-3 py-2"><a className="text-portal-blue underline" href={`mailto:${lead.email}`}>{lead.email}</a></td>
                    <td className="px-3 py-2 text-portal-sub">{new Date(lead.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {leads.length === 0 && <p className="px-4 py-8 text-center text-sm text-portal-sub">No leads yet.</p>}
          </div>
        )}
      </div>
    </div>
  )
}
