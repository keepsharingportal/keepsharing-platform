import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateFeatureArticle } from '@/lib/ai/article-generator'
import {
  CONTENT_DUPLICATE_WINDOW_MS,
  matchingRecentSubmission,
  prepareContentSubmission,
} from '@/lib/submissions/content-submission'

const MONTH_LABELS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC']
function currentMonthKey() {
  const d = new Date()
  return `${MONTH_LABELS[d.getMonth()]}${String(d.getFullYear()).slice(2)}`
}

const SAVE_FAILED = 'Sorry — we couldn\'t save your submission. Please try again.'

export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const prepared = prepareContentSubmission(body)
  if (!prepared.ok) {
    return NextResponse.json({ error: prepared.error }, { status: prepared.status })
  }

  // Service role, not the anon SSR client. `.insert().select()` is
  // INSERT ... RETURNING. The anon role may insert but cannot select, and
  // Postgres then aborts the whole statement — the row is not saved, while
  // the form used to show success anyway. The service role bypasses RLS,
  // so a returned id is proof the row committed. The key stays on the server.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[api/submissions] SUPABASE_SERVICE_ROLE_KEY is not configured')
    return NextResponse.json({ error: SAVE_FAILED }, { status: 500 })
  }

  const { row, needsAI, articleWordCount, department } = prepared.value
  let aiArticle: string | null = null

  if (needsAI && process.env.ANTHROPIC_API_KEY) {
    try {
      const formDataStrings: Record<string, string> = {}
      for (const [key, value] of Object.entries(row.form_data)) {
        if (typeof value === 'string') formDataStrings[key] = value
      }
      aiArticle = await generateFeatureArticle(
        row.form_type.replace(/-/g, ' '),
        formDataStrings,
        row.publication,
        articleWordCount,
      )
    } catch (e) {
      console.error('AI generation failed:', e)
    }
  }

  const supabase = createAdminClient()

  if (row.email) {
    const since = new Date(Date.now() - CONTENT_DUPLICATE_WINDOW_MS).toISOString()
    const { data: recent, error: recentErr } = await supabase
      .from('content_submissions')
      .select('id, form_data, photo_urls')
      .eq('form_type', row.form_type)
      .eq('email', row.email)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(5)
    if (recentErr) {
      console.error('[api/submissions] duplicate lookup failed:', recentErr.message)
    } else {
      const existingId = matchingRecentSubmission(recent ?? [], row.form_data, row.photo_urls)
      if (existingId) {
        return NextResponse.json({ id: existingId, hasArticle: !!aiArticle, duplicate: true })
      }
    }
  }

  const { data: submission, error: subErr } = await supabase
    .from('content_submissions')
    .insert({ ...row, ai_article: aiArticle })
    .select('id')
    .maybeSingle()

  if (subErr || !submission?.id) {
    console.error('[api/submissions] insert failed:', row.form_type, subErr?.message ?? 'no id returned')
    return NextResponse.json({ error: SAVE_FAILED }, { status: 500 })
  }

  // The editorial card is a convenience. The submission row is the save.
  if (aiArticle) {
    const fd = row.form_data
    const title =
      (typeof fd.name === 'string' && fd.name) ||
      (typeof fd.studentName === 'string' && fd.studentName) ||
      (typeof fd.student_name === 'string' && fd.student_name) ||
      (typeof fd.subject === 'string' && fd.subject) ||
      row.name
    const { error: boardErr } = await supabase.from('editorial_items').insert({
      publication:          row.publication,
      month_key:            currentMonthKey(),
      title:                `${row.form_type.replace(/-/g, ' ')} — ${title}`,
      department,
      status:               'draft-ready',
      article_body:         aiArticle,
      source_submission_id: submission.id,
      form_exists:          true,
    })
    if (boardErr) console.error('[api/submissions] editorial item failed:', boardErr.message)
  }

  return NextResponse.json({ id: submission.id, hasArticle: !!aiArticle })
}

export async function GET(req: NextRequest) {
  // Session client on purpose. This route is public; a service-role read
  // would hand every submission to anyone who can call it. Staff see rows
  // only when their JWT matches the existing select policy.
  const formType = req.nextUrl.searchParams.get('formType')
  try {
    const supabase = await createClient()
    let query = supabase
      .from('content_submissions')
      .select('*')
      .order('created_at', { ascending: false })
    if (formType) query = query.eq('form_type', formType)
    const { data } = await query
    return NextResponse.json(data ?? [])
  } catch {
    return NextResponse.json([])
  }
}
