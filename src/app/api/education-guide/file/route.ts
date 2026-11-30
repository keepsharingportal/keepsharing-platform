import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { PRIVATE_BUCKET } from '@/lib/education-guide/constants'
import { replacementPrefix } from '@/lib/education-guide/materials'
import { fixtureEnabled, loadProfileByToken } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

function attachment(body: Buffer, mime: string, name: string) {
  const safe = name.replace(/[\r\n"]/g, '')
  return new NextResponse(new Uint8Array(body), {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `inline; filename="${safe}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}

async function fixtureAd(): Promise<Buffer> {
  const svg = `<svg width="640" height="800" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#1a2744"/>
    <rect x="36" y="36" width="568" height="728" fill="none" stroke="#d4a847" stroke-width="3"/>
    <text x="320" y="280" text-anchor="middle" fill="#d4a847" font-family="Georgia, serif" font-size="18">CURRENT PRINT AD</text>
    <text x="320" y="340" text-anchor="middle" fill="white" font-family="Georgia, serif" font-size="36">Macon-East</text>
    <text x="320" y="390" text-anchor="middle" fill="white" font-family="Georgia, serif" font-size="36">Academy</text>
    <text x="320" y="460" text-anchor="middle" fill="#c5d0de" font-family="sans-serif" font-size="16">Sample preview for the update form</text>
  </svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

export async function GET(req: NextRequest) {
  if (!await checkRateLimit({ scope: 'education_guide.file', req, max: 40 })) {
    return new NextResponse('Too many requests', { status: 429 })
  }
  const token = req.nextUrl.searchParams.get('token') ?? ''
  const kind = req.nextUrl.searchParams.get('kind') ?? ''
  const requested = req.nextUrl.searchParams.get('path') ?? ''
  const profile = await loadProfileByToken(token)
  if (!profile) return new NextResponse('Not found', { status: 404 })

  if (fixtureEnabled() && token.startsWith('fixture-') && kind === 'ad' && profile.ad) {
    return attachment(await fixtureAd(), 'image/png', profile.ad.name)
  }

  const supabase = createAdminClient()
  let objectPath: string | null = null
  let name = 'file'
  let mime = 'application/octet-stream'

  if (kind === 'ad' || kind === 'advertorial') {
    const { data } = await supabase
      .from('education_guide_profiles')
      .select('current_ad_path, current_ad_name, current_ad_mime, current_advertorial_path, current_advertorial_name, current_advertorial_mime')
      .eq('listing_id', profile.listingId)
      .maybeSingle()
    if (!data) return new NextResponse('Not found', { status: 404 })
    if (kind === 'ad') {
      objectPath = data.current_ad_path as string | null
      name = (data.current_ad_name as string | null) ?? name
      mime = (data.current_ad_mime as string | null) ?? mime
    } else {
      objectPath = data.current_advertorial_path as string | null
      name = (data.current_advertorial_name as string | null) ?? name
      mime = (data.current_advertorial_mime as string | null) ?? mime
    }
  } else if (kind === 'replacement') {
    const prefix = replacementPrefix(profile.market, profile.listingId)
    if (!requested.startsWith(prefix) || requested.includes('..')) return new NextResponse('Not found', { status: 404 })
    objectPath = requested
    name = requested.split('/').pop() ?? name
  } else {
    return new NextResponse('Not found', { status: 404 })
  }

  if (!objectPath) return new NextResponse('Not found', { status: 404 })
  const downloaded = await supabase.storage.from(PRIVATE_BUCKET).download(objectPath)
  if (downloaded.error || !downloaded.data) return new NextResponse('Not found', { status: 404 })
  const bytes = Buffer.from(await downloaded.data.arrayBuffer())
  return attachment(bytes, mime, name)
}
