import { NextRequest, NextResponse } from 'next/server'
import { requireMarketAccess } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { PRIVATE_BUCKET } from '@/lib/education-guide/constants'
import { replacementPrefix } from '@/lib/education-guide/materials'
import { loadProfileById } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const profile = await loadProfileById(id)
    if (!profile) return new NextResponse('Not found', { status: 404 })
    await requireMarketAccess(profile.market)
    const kind = req.nextUrl.searchParams.get('kind') ?? ''
    const requested = req.nextUrl.searchParams.get('path') ?? ''
    const supabase = createAdminClient()
    const { data } = await supabase
      .from('education_guide_profiles')
      .select('current_ad_path, current_ad_name, current_ad_mime, current_advertorial_path, current_advertorial_name, current_advertorial_mime')
      .eq('listing_id', id)
      .maybeSingle()
    if (!data) return new NextResponse('Not found', { status: 404 })

    let objectPath: string | null = null
    let name = 'file'
    let mime = 'application/octet-stream'
    if (kind === 'ad') {
      objectPath = data.current_ad_path as string | null
      name = (data.current_ad_name as string | null) ?? name
      mime = (data.current_ad_mime as string | null) ?? mime
    } else if (kind === 'advertorial') {
      objectPath = data.current_advertorial_path as string | null
      name = (data.current_advertorial_name as string | null) ?? name
      mime = (data.current_advertorial_mime as string | null) ?? mime
    } else if (kind === 'replacement') {
      const prefix = replacementPrefix(profile.market, id)
      if (!requested.startsWith(prefix) || requested.includes('..')) return new NextResponse('Not found', { status: 404 })
      objectPath = requested
      name = requested.split('/').pop() ?? name
    }
    if (!objectPath) return new NextResponse('Not found', { status: 404 })
    const downloaded = await supabase.storage.from(PRIVATE_BUCKET).download(objectPath)
    if (downloaded.error || !downloaded.data) return new NextResponse('Not found', { status: 404 })
    const bytes = Buffer.from(await downloaded.data.arrayBuffer())
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': mime,
        'Content-Disposition': `inline; filename="${name.replace(/[\r\n"]/g, '')}"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (e) {
    if (e instanceof Response) return e
    return new NextResponse('Not found', { status: 404 })
  }
}
