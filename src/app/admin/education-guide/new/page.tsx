import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/auth'
import { ALL_MARKETS_SLUG } from '@/lib/markets'
import { EDUCATION_CATEGORY_ORDER } from '@/lib/education-guide/constants'
import { NewSchoolForm } from './NewSchoolForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Add a school — Education Guide' }

export default async function NewEducationSchoolPage() {
  const ctx = await requireAdmin()
  const market = ctx.viewingAll || ctx.activeMarket === ALL_MARKETS_SLUG ? ctx.allowedMarkets[0] : ctx.activeMarket
  return (
    <div className="flex-1 overflow-y-auto bg-portal-bg">
      <div className="border-b border-portal-border bg-white px-6 py-4">
        <Link href="/admin/education-guide" className="text-[11px] font-semibold text-portal-sub hover:underline">Education Guide</Link>
        <h1 className="text-[18px] font-bold text-portal-text">Add a school</h1>
      </div>
      <div className="max-w-lg p-6">
        <NewSchoolForm market={market} categories={[...EDUCATION_CATEGORY_ORDER]} />
      </div>
    </div>
  )
}
