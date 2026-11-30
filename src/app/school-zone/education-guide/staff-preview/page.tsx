import { notFound } from 'next/navigation'
import { FLAG_LABEL, type ReviewFlag } from '@/lib/education-guide/materials'
import { fixtureEnabled } from '@/lib/education-guide/records'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

// Local-only stand-in for the admin flag row. The real flags render on
// /admin/education-guide, which requires a staff session. This route 404s
// unless EDUCATION_GUIDE_FIXTURE=1 and is not a production page.
const SAMPLE: ReviewFlag[] = ['ad_change', 'advertorial_change', 'interest_upgrade']

export default function StaffFlagPreview() {
  if (!fixtureEnabled()) notFound()
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-xl font-bold">Education Guide — staff flags</h1>
      <p className="mt-2 text-sm text-muted-foreground">Same labels the admin list shows on a school that asked for changes.</p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {SAMPLE.map(flag => (
          <li key={flag} className="rounded bg-amber-100 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-900">
            {FLAG_LABEL[flag]}
          </li>
        ))}
      </ul>
    </main>
  )
}
