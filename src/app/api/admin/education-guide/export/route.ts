import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ALL_MARKETS_SLUG, isKnownMarket } from '@/lib/markets'
import { toInDataCsv } from '@/lib/education-guide/csv'
import { asTier, contentFromStored } from '@/lib/education-guide/model'

export const runtime = 'nodejs'

interface ExportRow {
  public_data: unknown
  market: string
  listing: { listing_tier: string | null; display_order: number | null; is_published: boolean | null; category: string | null; business_name: string | null } | { listing_tier: string | null; display_order: number | null; is_published: boolean | null; category: string | null; business_name: string | null }[] | null
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAdmin()
    const requested = req.nextUrl.searchParams.get('market')
    const market = requested && isKnownMarket(requested) ? requested : ctx.activeMarket
    if (market === ALL_MARKETS_SLUG) {
      return NextResponse.json({ error: 'Pick one brand before exporting. The InData file is per magazine.' }, { status: 400 })
    }
    if (ctx.role !== 'super' && ctx.role !== 'admin' && !ctx.allowedMarkets.includes(market)) {
      return NextResponse.json({ error: 'No access to that brand' }, { status: 403 })
    }

    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from('education_guide_profiles')
      .select(`market, public_data, listing:guide_listings!inner (listing_tier, display_order, is_published, category, business_name)`)
      .eq('market', market)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const schools = ((data ?? []) as unknown as ExportRow[]).map(row => {
      const listing = Array.isArray(row.listing) ? row.listing[0] : row.listing
      const content = contentFromStored(row.public_data, listing?.business_name ?? 'School', listing?.category ?? 'Independent')
      return {
        tier: asTier(listing?.listing_tier),
        content,
        displayOrder: listing?.display_order ?? 0,
      }
    })
    const csv = toInDataCsv(schools)
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${market}-education-guide-indata.csv"`,
      },
    })
  } catch (e) {
    if (e instanceof Response) return e
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
