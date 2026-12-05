import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  SPOTLIGHT_BUCKET,
  stripDraftMarkdown,
  urlsForStoredPhotos,
  type StoredSpotlightObject,
} from '@/lib/business-spotlight/photos'
import { photoReceiptMatches } from '@/lib/business-spotlight/photo-receipt'

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY ?? '',
})

interface SpotlightBody {
  info: { businessName: string; contactName: string; email: string; phone: string; website?: string }
  answers: Record<string, string>
  photoPaths?: unknown
  photoReceipt?: unknown
}

const SAVE_FAILED = 'Sorry — we couldn\'t save your submission. Please try again.'

const QUESTION_LABELS = [
  'What the business does and who they serve',
  'What makes them different',
  'How long in business and how it started',
  'Connection to Montgomery families',
  'What parents should know',
  'Current specials or promotions',
  'A success story or testimonial',
  'How to get in touch',
]

function requestedPaths(body: SpotlightBody): string[] {
  if (body.photoPaths == null) return []
  if (!Array.isArray(body.photoPaths) || body.photoPaths.some(path => typeof path !== 'string')) return []
  return body.photoPaths as string[]
}

async function listFolder(folder: string): Promise<StoredSpotlightObject[]> {
  const admin = createAdminClient()
  const { data, error } = await admin.storage.from(SPOTLIGHT_BUCKET).list(folder)
  if (error) throw new Error(error.message)
  return (data ?? []).map(file => {
    const meta = file.metadata as { size?: number; mimetype?: string } | null
    return {
      name: file.name,
      size: typeof meta?.size === 'number' ? meta.size : null,
      mimetype: typeof meta?.mimetype === 'string' ? meta.mimetype : null,
    }
  })
}

export async function POST(req: NextRequest) {
  let body: SpotlightBody
  try {
    body = await req.json() as SpotlightBody
  } catch {
    return NextResponse.json({ error: 'Invalid JSON', article: null, success: false }, { status: 400 })
  }

  const { info, answers } = body
  if (!info?.businessName || !info.contactName || !info.email || !answers) {
    return NextResponse.json({ error: 'Please complete the business information and questions.', article: null, success: false }, { status: 400 })
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[business-spotlight] SUPABASE_SERVICE_ROLE_KEY is not configured')
    return NextResponse.json({ error: SAVE_FAILED, article: null, success: false }, { status: 500 })
  }

  if (body.photoPaths != null && !Array.isArray(body.photoPaths)) {
    return NextResponse.json({ error: 'A photo upload could not be verified.', article: null, success: false }, { status: 400 })
  }
  if (Array.isArray(body.photoPaths) && body.photoPaths.some(path => typeof path !== 'string')) {
    return NextResponse.json({ error: 'A photo upload could not be verified.', article: null, success: false }, { status: 400 })
  }
  const paths = requestedPaths(body)
  if (paths.length > 0 && !photoReceiptMatches(paths, body.photoReceipt)) {
    return NextResponse.json({ error: 'A photo upload could not be verified.', article: null, success: false }, { status: 400 })
  }

  let photoUrls: string[] = []
  if (paths.length > 0) {
    const folder = paths[0].split('/').slice(0, 2).join('/')
    let objects: StoredSpotlightObject[]
    try {
      objects = await listFolder(folder)
    } catch (err) {
      console.error('[business-spotlight] could not read uploaded photos:', err)
      return NextResponse.json({ error: SAVE_FAILED, article: null, success: false }, { status: 500 })
    }
    const confirmed = urlsForStoredPhotos(process.env.NEXT_PUBLIC_SUPABASE_URL, paths, objects)
    if (!confirmed.ok) {
      const admin = createAdminClient()
      await admin.storage.from(SPOTLIGHT_BUCKET).remove(paths)
      return NextResponse.json({ error: confirmed.error, article: null, success: false }, { status: 400 })
    }
    photoUrls = confirmed.urls
  }

  try {
    const qaText = QUESTION_LABELS.map((label, i) => {
      const key = `q${i + 1}`
      const ans = answers[key]?.trim()
      return ans ? `${label}: ${ans}` : null
    }).filter(Boolean).join('\n\n')

    const prompt = `You are a warm, professional editorial writer for River Region Parents, a hyperlocal family magazine in Montgomery, Alabama. Write a 400-word business spotlight article about ${info.businessName}.

Use the following information the business owner provided:

${qaText}

Guidelines:
- Write in a warm, engaging editorial style appropriate for a family magazine
- Write in third-person (refer to the business and owner by name)
- Lead with something compelling about what makes this business special to local families
- Include a quote if the owner shared one in their answers (format it naturally)
- End with a clear call to action: how families can reach them
- Do NOT include a headline (the editorial team will add one)
- Do NOT use generic filler phrases like "in conclusion" or "in summary"
- Keep it exactly around 400 words — tight, readable, no fluff
- Make it feel local and specific to Montgomery, not generic
- Write plain text only. Do not use markdown or asterisks, including around the phone number and website

Business details:
- Name: ${info.businessName}
- Contact: ${info.contactName}
- Phone: ${info.phone}
- Website: ${info.website || 'not provided'}

Write the article now:`

    const message = await anthropic.messages.create({
      model:      'claude-sonnet-4-6',
      max_tokens: 700,
      messages: [{ role: 'user', content: prompt }],
    })

    const article = stripDraftMarkdown(message.content[0].type === 'text' ? message.content[0].text : '')

    // Service role for the row and the staff notification. Anon has no
    // insert policy on notifications. photo_urls[0] is the hero.
    const admin = createAdminClient()
    const { data: spotlight, error: spotErr } = await admin.from('business_spotlights').insert({
      business_name: info.businessName,
      contact_name:  info.contactName,
      email:         info.email,
      phone:         info.phone,
      website:       info.website ?? null,
      answers:       answers,
      article_draft: article,
      photo_urls:    photoUrls,
      status:        'pending_review',
      publication:   'RRP',
      submitted_at:  new Date().toISOString(),
    }).select('id').maybeSingle()

    if (spotErr || !spotlight?.id) {
      console.error('[business-spotlight] insert failed:', spotErr?.message ?? 'no id returned')
      if (paths.length > 0) await admin.storage.from(SPOTLIGHT_BUCKET).remove(paths)
      return NextResponse.json({ error: SAVE_FAILED, article: null, success: false }, { status: 500 })
    }

    const { data: note, error: noteErr } = await admin.from('notifications').insert({
      type:    'business_spotlight_submitted',
      title:   `Business Spotlight ready for review — ${info.businessName}`,
      body:    `AI article draft generated · ${info.contactName} · ${info.email}`,
      urgency: 'incoming',
      publication: 'RRP',
      metadata: {
        businessName: info.businessName,
        email: info.email,
        spotlightId: spotlight.id,
        heroPhoto: photoUrls[0] ?? null,
        photoCount: photoUrls.length,
      },
    }).select('id').maybeSingle()

    if (noteErr || !note?.id) {
      console.error('[business-spotlight] notification insert failed:', noteErr?.message ?? 'no id returned')
      const { error: rollbackErr } = await admin.from('business_spotlights').delete().eq('id', spotlight.id)
      if (rollbackErr) console.error('[business-spotlight] could not roll back spotlight:', rollbackErr.message)
      if (paths.length > 0) await admin.storage.from(SPOTLIGHT_BUCKET).remove(paths)
      return NextResponse.json({ error: SAVE_FAILED, article: null, success: false }, { status: 500 })
    }

    return NextResponse.json({ article, success: true, id: spotlight.id, photoUrls })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('Business spotlight API error:', msg)
    if (paths.length > 0 && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminClient()
      await admin.storage.from(SPOTLIGHT_BUCKET).remove(paths)
    }
    return NextResponse.json({ error: SAVE_FAILED, article: null, success: false }, { status: 500 })
  }
}
