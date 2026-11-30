import { NextRequest, NextResponse } from 'next/server'
import { requireMarketAccess } from '@/lib/admin/auth'
import { recordAuditEvent } from '@/lib/admin/audit'
import { createAdminClient } from '@/lib/supabase/admin'
import { AD_FILE_TYPES, AD_MAX_BYTES, PRIVATE_BUCKET } from '@/lib/education-guide/constants'
import { loadProfileById } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const profile = await loadProfileById(id)
    if (!profile) return NextResponse.json({ error: 'School not found' }, { status: 404 })
    const admin = await requireMarketAccess(profile.market)
    const supabase = createAdminClient()
    const contentType = req.headers.get('content-type') ?? ''

    if (contentType.includes('application/json')) {
      const body = await req.json().catch(() => null) as { advertorialUrl?: string } | null
      const advertorialUrl = body?.advertorialUrl?.trim() || null
      const { error } = await supabase.from('education_guide_profiles').update({
        current_advertorial_url: advertorialUrl,
      }).eq('listing_id', id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      await recordAuditEvent({
        ctx: admin, req, action: 'education_guide.advertorial_url_set',
        target_table: 'education_guide_profiles', target_id: id,
      })
      return NextResponse.json({ ok: true })
    }

    const form = await req.formData()
    const kind = String(form.get('kind') ?? '')
    const file = form.get('file')
    if (!(file instanceof File) || (kind !== 'ad' && kind !== 'advertorial')) {
      return NextResponse.json({ error: 'Choose a file' }, { status: 400 })
    }
    const mime = file.type === 'image/tif' ? 'image/tiff' : file.type
    if (!AD_FILE_TYPES.has(mime)) return NextResponse.json({ error: 'Use a PDF, JPEG, PNG, or TIFF file.' }, { status: 400 })
    if (file.size <= 0 || file.size > AD_MAX_BYTES) return NextResponse.json({ error: 'That file is too large. The limit is 25 MB.' }, { status: 400 })

    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80) || 'file'
    const objectPath = `${profile.market}/${id}/current/${kind}-${crypto.randomUUID()}-${safe}`
    const uploaded = await supabase.storage.from(PRIVATE_BUCKET).upload(objectPath, Buffer.from(await file.arrayBuffer()), {
      contentType: mime,
      upsert: false,
    })
    if (uploaded.error) return NextResponse.json({ error: uploaded.error.message }, { status: 500 })

    const patch = kind === 'ad'
      ? { current_ad_path: objectPath, current_ad_name: file.name.slice(0, 200), current_ad_mime: mime }
      : { current_advertorial_path: objectPath, current_advertorial_name: file.name.slice(0, 200), current_advertorial_mime: mime }
    const { error } = await supabase.from('education_guide_profiles').update(patch).eq('listing_id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await recordAuditEvent({
      ctx: admin, req, action: kind === 'ad' ? 'education_guide.ad_attached' : 'education_guide.advertorial_attached',
      target_table: 'education_guide_profiles', target_id: id,
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    if (e instanceof Response) return e
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
