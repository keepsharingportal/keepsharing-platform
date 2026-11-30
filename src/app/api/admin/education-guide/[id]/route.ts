import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireMarketAccess } from '@/lib/admin/auth'
import { recordAuditEvent } from '@/lib/admin/audit'
import { createAdminClient } from '@/lib/supabase/admin'
import { EDUCATION_GUIDE_PATH } from '@/lib/education-guide/constants'
import { isEducationTier, listingProjection, type EducationContent } from '@/lib/education-guide/model'
import { loadProfileById } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'school'
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const profile = await loadProfileById(id)
    if (!profile) return NextResponse.json({ error: 'School not found' }, { status: 404 })
    const admin = await requireMarketAccess(profile.market)
    const body = await req.json().catch(() => null) as Record<string, unknown> | null
    if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
    const supabase = createAdminClient()

    if (body.action === 'set_tier') {
      if (!isEducationTier(body.tier)) return NextResponse.json({ error: 'Unknown tier' }, { status: 400 })
      const advertorialUrl = typeof body.advertorialUrl === 'string' ? body.advertorialUrl.trim() || null : profile.content.advertorialUrl
      const content: EducationContent = { ...profile.content, advertorialUrl: body.tier === 'advertorial' ? advertorialUrl : profile.content.advertorialUrl }
      await supabase.from('education_guide_profiles').update({ public_data: content }).eq('listing_id', id)
      const patch = listingProjection(content, {
        market: profile.market,
        tier: body.tier,
        displayOrder: profile.displayOrder,
        published: profile.published,
        includeBody: profile.published,
      })
      await supabase.from('guide_listings').update({
        listing_tier: patch.listing_tier,
        guide_data: patch.guide_data,
        updated_at: new Date().toISOString(),
      }).eq('id', id)
      await recordAuditEvent({
        ctx: admin, req, action: 'education_guide.tier_set',
        target_table: 'guide_listings', target_id: id,
        after: { tier: body.tier },
      })
      revalidatePath(`${EDUCATION_GUIDE_PATH}`)
      return NextResponse.json({ ok: true })
    }

    if (body.action === 'reject') {
      if (!profile.pending) return NextResponse.json({ error: 'Nothing is waiting for review' }, { status: 400 })
      const note = typeof body.note === 'string' ? body.note.slice(0, 500) : null
      await supabase.from('education_guide_submissions').update({
        status: 'rejected',
        reviewed_at: new Date().toISOString(),
        reviewed_by: admin.email,
        review_note: note,
      }).eq('id', profile.pending.id)
      await supabase.from('education_guide_profiles').update({
        outreach_status: 'link_sent',
      }).eq('listing_id', id)
      await recordAuditEvent({
        ctx: admin, req, action: 'education_guide.submission_rejected',
        target_table: 'education_guide_submissions', target_id: profile.pending.id,
      })
      return NextResponse.json({ ok: true })
    }

    if (body.action === 'approve') {
      if (!profile.pending) return NextResponse.json({ error: 'Nothing is waiting for review' }, { status: 400 })
      const content = profile.pending.payload
      const admissions = profile.pending.admissions
      await supabase.from('education_guide_profiles').update({
        public_data: content,
        admissions_name: admissions?.name ?? null,
        admissions_email: admissions?.email ?? null,
        admissions_phone: admissions?.phone ?? null,
        outreach_status: 'approved',
      }).eq('listing_id', id)
      const patch = listingProjection(content, {
        market: profile.market,
        tier: profile.tier,
        displayOrder: profile.displayOrder,
        published: true,
        includeBody: true,
      })
      const { error } = await supabase.from('guide_listings').update({
        ...patch,
        updated_at: new Date().toISOString(),
      }).eq('id', id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      const now = new Date().toISOString()
      await supabase.from('education_guide_submissions').update({
        status: 'approved', reviewed_at: now, reviewed_by: admin.email,
      }).eq('id', profile.pending.id)
      await supabase.from('education_guide_submissions').update({
        status: 'rejected', reviewed_at: now, reviewed_by: admin.email, review_note: 'Superseded by a newer submission',
      }).eq('listing_id', id).eq('status', 'pending')
      await recordAuditEvent({
        ctx: admin, req, action: 'education_guide.submission_approved',
        target_table: 'guide_listings', target_id: id,
      })
      revalidatePath(EDUCATION_GUIDE_PATH)
      return NextResponse.json({ ok: true })
    }

    if (body.action === 'open_house_drafts') {
      const created: string[] = []
      for (const house of profile.content.openHouses) {
        const externalId = `edu-oh:${id}:${house.date}:${house.startTime ?? ''}`
        const { data: existing } = await supabase
          .from('calendar_events')
          .select('id')
          .eq('source_external_id', externalId)
          .maybeSingle()
        if (existing) continue
        const title = `${profile.content.name} Open House`
        const slug = `${slugify(profile.content.name)}-open-house-${house.date}-${crypto.randomUUID().slice(0, 4)}`
        const { data: event, error } = await supabase.from('calendar_events').insert({
          title,
          slug,
          market: profile.market,
          start_date: house.date,
          end_date: house.date,
          start_time: house.startTime,
          end_time: house.endTime,
          location_name: profile.content.name,
          address: profile.content.address,
          city: profile.content.city,
          phone: profile.content.phone,
          email: profile.content.email,
          website: profile.content.website,
          description: house.note || `Open house at ${profile.content.name}.`,
          category: 'Education',
          age_range: profile.content.grade,
          status: 'draft',
          source_type: 'education-guide',
          source_external_id: externalId,
          source_name: profile.content.name,
          organizer_name: profile.content.name,
        }).select('id').single()
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        created.push(event.id as string)
      }
      await recordAuditEvent({
        ctx: admin, req, action: 'education_guide.open_house_drafts',
        target_table: 'calendar_events', target_id: id,
        after: { created },
      })
      return NextResponse.json({ ok: true, created: created.length })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    if (e instanceof Response) return e
    console.error('[education-guide] review', e)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
