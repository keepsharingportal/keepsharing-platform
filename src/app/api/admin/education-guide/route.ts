import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireAdmin, requireMarketAccess } from '@/lib/admin/auth'
import { recordAuditEvent } from '@/lib/admin/audit'
import { createAdminClient } from '@/lib/supabase/admin'
import { isKnownMarket, publicUrl } from '@/lib/markets'
import { blankContent, isEducationTier, listingProjection } from '@/lib/education-guide/model'
import { stateForMarket, updatePath } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAdmin()
    const body = await req.json().catch(() => null) as Record<string, unknown> | null
    if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
    const supabase = createAdminClient()

    if (body.action === 'mark_link_sent') {
      const id = String(body.id ?? '')
      const { data: profile } = await supabase
        .from('education_guide_profiles')
        .select('listing_id, market, outreach_status')
        .eq('listing_id', id)
        .maybeSingle()
      if (!profile) return NextResponse.json({ error: 'School not found' }, { status: 404 })
      await requireMarketAccess(profile.market as string)
      if (profile.outreach_status === 'not_contacted') {
        await supabase.from('education_guide_profiles').update({
          outreach_status: 'link_sent',
          link_sent_at: new Date().toISOString(),
        }).eq('listing_id', id)
        await recordAuditEvent({
          ctx, req, action: 'education_guide.link_sent',
          target_table: 'education_guide_profiles', target_id: id,
        })
      }
      return NextResponse.json({ ok: true })
    }

    if (body.action !== 'create') {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }

    const market = String(body.market ?? ctx.activeMarket)
    if (!isKnownMarket(market)) return NextResponse.json({ error: 'Pick a brand' }, { status: 400 })
    await requireMarketAccess(market)
    const name = String(body.name ?? '').trim()
    const category = String(body.category ?? '').trim()
    if (!name || !category) return NextResponse.json({ error: 'Name and section are required' }, { status: 400 })
    const tier = isEducationTier(body.tier) ? body.tier : 'basic'

    const content = blankContent({
      name,
      category,
      state: stateForMarket(market) || null,
      city: String(body.city ?? '').trim() || null,
    })
    const projection = listingProjection(content, {
      market, tier, displayOrder: 1000, published: false, includeBody: false,
    })
    const { data: created, error } = await supabase
      .from('guide_listings')
      .insert(projection)
      .select('id')
      .single()
    if (error || !created) {
      return NextResponse.json({ error: error?.message ?? 'Could not add the school' }, { status: 500 })
    }
    const token = randomBytes(32).toString('hex')
    const { error: profileError } = await supabase.from('education_guide_profiles').insert({
      listing_id: created.id,
      market,
      update_token: token,
      outreach_status: 'not_contacted',
      public_data: content,
    })
    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 500 })
    }
    await recordAuditEvent({
      ctx, req, action: 'education_guide.school_created',
      target_table: 'guide_listings', target_id: created.id as string,
      after: { name, category, market, tier },
    })
    revalidatePath('/admin/education-guide')
    return NextResponse.json({
      ok: true,
      id: created.id,
      updateUrl: publicUrl(updatePath(token), market),
    })
  } catch (e) {
    if (e instanceof Response) return e
    console.error('[education-guide] admin', e)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
