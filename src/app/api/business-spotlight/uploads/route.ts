import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  SPOTLIGHT_BUCKET,
  spotlightPhotoPath,
  validatePhotoSpecs,
  type PhotoSpec,
  isSpotlightPhotoPath,
} from '@/lib/business-spotlight/photos'
import { photoReceiptMatches, signPhotoPaths } from '@/lib/business-spotlight/photo-receipt'

export const runtime = 'nodejs'

function serviceReady(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

export async function POST(req: NextRequest) {
  if (!serviceReady()) {
    console.error('[business-spotlight uploads] SUPABASE_SERVICE_ROLE_KEY is not configured')
    return NextResponse.json({ error: 'Sorry — we couldn\'t save your submission. Please try again.' }, { status: 500 })
  }

  let body: { files?: PhotoSpec[] }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const files = Array.isArray(body.files) ? body.files : null
  if (!files) return NextResponse.json({ error: 'Expected a list of photos.' }, { status: 400 })
  const valid = validatePhotoSpecs(files)
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 })
  if (files.length === 0) return NextResponse.json({ uploads: [], receipt: '' })

  const batchId = crypto.randomUUID()
  const admin = createAdminClient()
  const uploads: { path: string; signedUrl: string }[] = []

  for (let i = 0; i < files.length; i++) {
    const path = spotlightPhotoPath(batchId, i, files[i].type)
    const { data, error } = await admin.storage.from(SPOTLIGHT_BUCKET).createSignedUploadUrl(path)
    if (error || !data?.signedUrl) {
      console.error('[business-spotlight uploads] signed URL failed:', error?.message)
      if (uploads.length > 0) {
        await admin.storage.from(SPOTLIGHT_BUCKET).remove(uploads.map(slot => slot.path))
      }
      return NextResponse.json({ error: 'Sorry — we couldn\'t save your submission. Please try again.' }, { status: 500 })
    }
    // Keep the path we asked for. photo_urls[0] is that first file, the hero.
    uploads.push({ path, signedUrl: data.signedUrl })
  }

  return NextResponse.json({
    uploads,
    receipt: signPhotoPaths(uploads.map(slot => slot.path)),
  })
}

export async function DELETE(req: NextRequest) {
  if (!serviceReady()) {
    return NextResponse.json({ error: 'Sorry — we couldn\'t save your submission. Please try again.' }, { status: 500 })
  }
  let body: { paths?: unknown; receipt?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }
  const paths = Array.isArray(body.paths) ? body.paths.filter((path): path is string => typeof path === 'string') : []
  if (paths.length === 0 || paths.some(path => !isSpotlightPhotoPath(path))) {
    return NextResponse.json({ error: 'A photo upload could not be verified.' }, { status: 400 })
  }
  if (!photoReceiptMatches(paths, body.receipt)) {
    return NextResponse.json({ error: 'A photo upload could not be verified.' }, { status: 400 })
  }
  const admin = createAdminClient()
  const { error } = await admin.storage.from(SPOTLIGHT_BUCKET).remove(paths)
  if (error) {
    console.error('[business-spotlight uploads] cleanup failed:', error.message)
    return NextResponse.json({ error: 'Sorry — we couldn\'t save your submission. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ removed: paths.length })
}
