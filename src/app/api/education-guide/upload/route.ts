import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  ALLOWED_IMAGE_TYPES, LOGO_MAX_BYTES, PHOTO_MAX_BYTES, STORAGE_BUCKET,
} from '@/lib/education-guide/constants'
import { loadProfileByToken } from '@/lib/education-guide/records'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  if (!await checkRateLimit({ scope: 'education_guide.upload', req, max: 20 })) {
    return NextResponse.json({ error: 'Too many uploads. Wait a minute and try again.' }, { status: 429 })
  }

  const form = await req.formData().catch(() => null)
  const token = String(form?.get('token') ?? '')
  const kind = String(form?.get('kind') ?? '')
  const file = form?.get('file')
  if (!(file instanceof File) || (kind !== 'logo' && kind !== 'photo')) {
    return NextResponse.json({ error: 'Choose an image to upload.' }, { status: 400 })
  }

  const profile = await loadProfileByToken(token)
  if (!profile) return NextResponse.json({ error: 'This update link is not valid.' }, { status: 404 })

  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return NextResponse.json({ error: 'Use a JPEG, PNG, or WebP image.' }, { status: 400 })
  }
  const max = kind === 'logo' ? LOGO_MAX_BYTES : PHOTO_MAX_BYTES
  if (file.size <= 0 || file.size > max) {
    return NextResponse.json({ error: `That image is too large. The limit is ${Math.round(max / 1024 / 1024)} MB.` }, { status: 400 })
  }

  const input = Buffer.from(await file.arrayBuffer())
  let webp: Buffer
  try {
    const image = sharp(input, { failOn: 'error' }).rotate()
    const meta = await image.metadata()
    if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) {
      return NextResponse.json({ error: 'Use a JPEG, PNG, or WebP image.' }, { status: 400 })
    }
    webp = await image
      .resize({ width: kind === 'logo' ? 800 : 1600, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer()
  } catch {
    return NextResponse.json({ error: 'That file could not be read as an image.' }, { status: 400 })
  }

  const objectPath = `${profile.market}/${profile.listingId}/${crypto.randomUUID()}.webp`
  const supabase = createAdminClient()
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(objectPath, webp, {
    contentType: 'image/webp',
    upsert: false,
  })
  if (error) {
    console.error('[education-guide] upload', error.message)
    return NextResponse.json({ error: 'The image could not be saved. Try again.' }, { status: 500 })
  }
  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(objectPath)
  return NextResponse.json({ url: data.publicUrl })
}
