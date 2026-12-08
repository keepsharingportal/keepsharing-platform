import { notFound } from 'next/navigation'
import { FLAG_LABEL } from '@/lib/education-guide/materials'
import { fixtureEnabled } from '@/lib/education-guide/records'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

// Local-only stand-in for /admin/education-guide/leads. The real list
// requires a staff session. This route 404s unless EDUCATION_GUIDE_FIXTURE=1.
const SAMPLE = {
  school: 'Macon-East Academy',
  contact: 'Glynn Lott',
  title: 'Headmaster',
  email: 'glott@maconeast.net',
  phone: '(334) 277-6566',
  interests: 'Featured listing, Full-page advertorial',
  date: 'Dec 8, 2026, 4:10 PM',
}

export default function StaffFlagPreview() {
  if (!fixtureEnabled()) notFound()
  return (
    <main className="min-h-screen bg-portal-bg p-6">
      <div className="mb-4">
        <h1 className="text-[18px] font-bold text-portal-text">Advertising leads</h1>
        <p className="mt-1 text-[12px] text-portal-sub">Schools that asked to hear about VIP placement. No prices are collected here.</p>
        <p className="mt-2">
          <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
            {FLAG_LABEL.advertising_lead}: {SAMPLE.interests}
          </span>
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-portal-border bg-white">
        <table className="w-full min-w-[760px] text-left text-[13px]">
          <thead className="border-b border-portal-border text-[11px] uppercase tracking-wide text-portal-sub">
            <tr>
              <th className="px-3 py-2 font-semibold">School</th>
              <th className="px-3 py-2 font-semibold">Contact</th>
              <th className="px-3 py-2 font-semibold">Email</th>
              <th className="px-3 py-2 font-semibold">Phone</th>
              <th className="px-3 py-2 font-semibold">Interests</th>
              <th className="px-3 py-2 font-semibold">Date</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="px-3 py-2 font-semibold">{SAMPLE.school}</td>
              <td className="px-3 py-2">{SAMPLE.contact}<span className="block text-[11px] text-portal-sub">{SAMPLE.title}</span></td>
              <td className="px-3 py-2">{SAMPLE.email}</td>
              <td className="px-3 py-2">{SAMPLE.phone}</td>
              <td className="px-3 py-2">{SAMPLE.interests}</td>
              <td className="px-3 py-2 text-portal-sub">{SAMPLE.date}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </main>
  )
}
