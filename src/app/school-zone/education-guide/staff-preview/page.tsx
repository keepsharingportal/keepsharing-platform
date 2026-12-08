import { notFound } from 'next/navigation'
import { FLAG_LABEL } from '@/lib/education-guide/materials'
import { FORM_STATUS_LABEL, schoolFormStatus, type SchoolFormStatus } from '@/lib/education-guide/progress'
import { fixtureEnabled } from '@/lib/education-guide/records'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

// Local-only stand-in for /admin/education-guide/leads. The real list
// requires a staff session. This route 404s unless EDUCATION_GUIDE_FIXTURE=1.
const SAMPLE = {
  school: 'Macon-East Academy',
  contact: 'Glynn Lott',
  email: 'glott@maconeast.net',
  date: 'Dec 8, 2026, 4:10 PM',
}

const STATUSES: Array<{ school: string; status: SchoolFormStatus; saved: string; submitted: string; contact: string }> = [
  { school: 'Not started example', status: schoolFormStatus({ outreach: 'link_sent', openedAt: null, draftSavedAt: null, lastSubmittedAt: null, hasPending: false }), saved: '—', submitted: '—', contact: '—' },
  { school: 'Opened example', status: schoolFormStatus({ outreach: 'link_sent', openedAt: '2026-12-08T15:00:00.000Z', draftSavedAt: null, lastSubmittedAt: null, hasPending: false }), saved: '—', submitted: '—', contact: '—' },
  { school: 'Macon-East Academy', status: schoolFormStatus({ outreach: 'link_sent', openedAt: '2026-12-08T15:00:00.000Z', draftSavedAt: '2026-12-08T18:10:00.000Z', lastSubmittedAt: null, hasPending: false }), saved: 'Dec 8, 2026, 6:10 PM', submitted: '—', contact: 'Glynn Lott · Head of School · glott@maconeast.net · 334-555-0100' },
  { school: 'Submitted example', status: schoolFormStatus({ outreach: 'submitted', openedAt: '2026-12-08T15:00:00.000Z', draftSavedAt: '2026-12-08T16:00:00.000Z', lastSubmittedAt: '2026-12-08T17:00:00.000Z', hasPending: true }), saved: 'Dec 8, 2026, 4:00 PM', submitted: 'Dec 8, 2026, 5:00 PM', contact: 'Glynn Lott · glott@maconeast.net' },
  { school: 'Approved example', status: schoolFormStatus({ outreach: 'approved', openedAt: '2026-12-08T15:00:00.000Z', draftSavedAt: '2026-12-08T16:00:00.000Z', lastSubmittedAt: '2026-12-08T17:00:00.000Z', hasPending: false }), saved: 'Dec 8, 2026, 4:00 PM', submitted: 'Dec 8, 2026, 5:00 PM', contact: 'Glynn Lott · glott@maconeast.net' },
]

export default function StaffFlagPreview() {
  if (!fixtureEnabled()) notFound()
  return (
    <main className="min-h-screen bg-portal-bg p-6">
      <div className="mb-6">
        <h1 className="text-[18px] font-bold text-portal-text">Education Guide</h1>
        <p className="mt-1 text-[12px] text-portal-sub">Form progress. A saved draft is not a submission and is not published.</p>
      </div>
      <div className="mb-10 overflow-x-auto rounded-lg border border-portal-border bg-white">
        <table className="w-full min-w-[960px] text-left text-[13px]">
          <thead className="border-b border-portal-border text-[11px] uppercase tracking-wide text-portal-sub">
            <tr>
              <th className="px-3 py-2 font-semibold">School</th>
              <th className="px-3 py-2 font-semibold">Status</th>
              <th className="px-3 py-2 font-semibold">Last saved</th>
              <th className="px-3 py-2 font-semibold">Submitted</th>
              <th className="px-3 py-2 font-semibold">Contact</th>
            </tr>
          </thead>
          <tbody>
            {STATUSES.map(row => (
              <tr key={row.school} className="border-b border-portal-border last:border-0">
                <td className="px-3 py-2 font-semibold">{row.school}</td>
                <td className="px-3 py-2">{FORM_STATUS_LABEL[row.status]}</td>
                <td className="px-3 py-2 text-portal-sub">{row.saved}</td>
                <td className="px-3 py-2 text-portal-sub">{row.submitted}</td>
                <td className="px-3 py-2 text-portal-sub">{row.contact}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mb-4">
        <h1 className="text-[18px] font-bold text-portal-text">Advertising leads</h1>
        <p className="mt-1 text-[12px] text-portal-sub">Schools that asked to be a VIP. No prices are collected here.</p>
        <p className="mt-2">
          <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
            {FLAG_LABEL.advertising_lead}
          </span>
        </p>
      </div>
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
            <tr>
              <td className="px-3 py-2 font-semibold">{SAMPLE.school}</td>
              <td className="px-3 py-2">{SAMPLE.contact}</td>
              <td className="px-3 py-2">{SAMPLE.email}</td>
              <td className="px-3 py-2 text-portal-sub">{SAMPLE.date}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </main>
  )
}
