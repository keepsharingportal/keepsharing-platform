import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ALL_MARKETS_SLUG, isKnownMarket } from '@/lib/markets'
import { interestLabel } from '@/lib/education-guide/materials'

export const runtime = 'nodejs'

function cell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAdmin()
    const requested = req.nextUrl.searchParams.get('market')
    const market = requested && isKnownMarket(requested) ? requested : ctx.activeMarket
    if (market === ALL_MARKETS_SLUG) {
      return NextResponse.json({ error: 'Pick one brand before exporting.' }, { status: 400 })
    }
    if (ctx.role !== 'super' && ctx.role !== 'admin' && !ctx.allowedMarkets.includes(market)) {
      return NextResponse.json({ error: 'No access to that brand' }, { status: 403 })
    }
    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from('education_guide_leads')
      .select('school_name, contact_name, title, email, phone, interests, notes, created_at')
      .eq('market', market)
      .order('created_at', { ascending: false })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const lines = ['school,contact,title,email,phone,interests,notes,date']
    for (const row of data ?? []) {
      const interests = Array.isArray(row.interests) ? (row.interests as string[]).map(interestLabel).join('; ') : ''
      lines.push([
        row.school_name, row.contact_name, row.title ?? '', row.email, row.phone ?? '',
        interests, row.notes ?? '', row.created_at,
      ].map(value => cell(String(value ?? ''))).join(','))
    }
    return new NextResponse(lines.join('\r\n') + '\r\n', {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${market}-education-guide-leads.csv"`,
      },
    })
  } catch (e) {
    if (e instanceof Response) return e
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
