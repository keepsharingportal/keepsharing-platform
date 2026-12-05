// Shape of a row for /api/submissions (content_submissions).
//
// The public insert policy allows the anon role to INSERT, but there is no
// SELECT policy. Postgres rejects INSERT ... RETURNING in that case
// ("new row violates row-level security policy") and rolls the row back.
// supabase-js `.insert().select()` is that statement. Callers must insert
// with the service role (bypassrls) and only treat the save as successful
// when the returned id is present.
//
// photo_urls is optional. It is always stored as an array, including [].

export const CONTENT_DUPLICATE_WINDOW_MS = 20_000

export const API_SUBMISSION_FORMS = {
  'second-act':           { publication: 'RRB', department: 'Inspiration',            articleWordCount: 400, needsAI: true  },
  'then-and-now':         { publication: 'RRB', department: 'Relationships',          articleWordCount: 400, needsAI: true  },
  'ask-the-doctor':       { publication: 'RRB', department: 'Health',                 articleWordCount: 0,   needsAI: false },
  'student-spotlight':    { publication: 'RRP', department: 'Student Spotlight',      articleWordCount: 200, needsAI: true  },
  'local-kid':            { publication: 'RRP', department: 'Local Kid Cool Things',  articleWordCount: 200, needsAI: true  },
  'parent-poll':          { publication: 'RRP', department: 'Parent Poll',            articleWordCount: 0,   needsAI: false },
  'anniversary-spotlight':{ publication: 'RRB', department: 'Relationships',          articleWordCount: 0,   needsAI: false },
} as const

export type ApiSubmissionFormType = keyof typeof API_SUBMISSION_FORMS

const MAX_SHORT = 500
const MAX_FORM_JSON = 50_000
const MAX_PHOTOS = 8

export interface ContentSubmissionRow {
  form_type: ApiSubmissionFormType
  publication: 'RRP' | 'RRB'
  name: string
  email: string | null
  phone: string | null
  form_data: Record<string, unknown>
  photo_urls: string[]
  status: 'pending'
}

export interface PreparedContentSubmission {
  row: ContentSubmissionRow
  department: string
  needsAI: boolean
  articleWordCount: number
}

export type PrepareResult =
  | { ok: true; value: PreparedContentSubmission }
  | { ok: false; status: 400; error: string }

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function shortText(value: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value == null) return { ok: true, value: null }
  if (typeof value !== 'string') return { ok: false, error: 'Expected text' }
  const trimmed = value.trim()
  if (!trimmed) return { ok: true, value: null }
  if (trimmed.length > MAX_SHORT) return { ok: false, error: 'One of the fields is too long' }
  return { ok: true, value: trimmed }
}

export function normalizePhotoUrls(value: unknown): { ok: true; urls: string[] } | { ok: false; error: string } {
  if (value == null) return { ok: true, urls: [] }
  if (!Array.isArray(value)) return { ok: false, error: 'photo_urls must be an array of URLs' }
  if (value.length > MAX_PHOTOS) return { ok: false, error: `You can attach up to ${MAX_PHOTOS} photos` }
  const urls: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return { ok: false, error: 'Each photo must be a URL' }
    const trimmed = item.trim()
    if (!trimmed || trimmed.length > 2000) return { ok: false, error: 'Each photo must be a URL' }
    let parsed: URL
    try { parsed = new URL(trimmed) } catch { return { ok: false, error: 'Each photo must be an http(s) URL' } }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Each photo must be an http(s) URL' }
    }
    urls.push(trimmed)
  }
  return { ok: true, urls }
}

export function prepareContentSubmission(body: unknown): PrepareResult {
  const record = asRecord(body)
  if (!record) return { ok: false, status: 400, error: 'Expected a JSON object' }

  const formType = record.formType
  if (typeof formType !== 'string' || !(formType in API_SUBMISSION_FORMS)) {
    return { ok: false, status: 400, error: 'Unknown form type' }
  }
  const cfg = API_SUBMISSION_FORMS[formType as ApiSubmissionFormType]

  let formData: Record<string, unknown>
  if (record.formData == null && formType === 'anniversary-spotlight') {
    formData = {
      person1Name: typeof record.person1Name === 'string' ? record.person1Name.trim() : '',
      person2Name: typeof record.person2Name === 'string' ? record.person2Name.trim() : '',
      yearsTogether: typeof record.yearsTogether === 'string' ? record.yearsTogether.trim() : '',
      anniversaryDate: typeof record.anniversaryDate === 'string' ? record.anniversaryDate.trim() : '',
      shortMessage: typeof record.shortMessage === 'string' ? record.shortMessage.trim() : '',
      tier: typeof record.tier === 'string' ? record.tier.trim() : 'free',
    }
  } else if (record.formData == null) {
    formData = {}
  } else {
    const parsed = asRecord(record.formData)
    if (!parsed) return { ok: false, status: 400, error: 'formData must be an object' }
    formData = parsed
  }

  let encoded = ''
  try { encoded = JSON.stringify(formData) } catch {
    return { ok: false, status: 400, error: 'formData must be JSON' }
  }
  if (encoded.length > MAX_FORM_JSON) {
    return { ok: false, status: 400, error: 'That submission is too large' }
  }

  const nameField = shortText(record.name)
  if (!nameField.ok) return { ok: false, status: 400, error: nameField.error }
  let name = nameField.value
  if (!name && formType === 'anniversary-spotlight') {
    const a = typeof formData.person1Name === 'string' ? formData.person1Name.trim() : ''
    const b = typeof formData.person2Name === 'string' ? formData.person2Name.trim() : ''
    name = [a, b].filter(Boolean).join(' & ') || null
  }
  if (!name) return { ok: false, status: 400, error: 'A name is required' }

  const emailField = shortText(record.email)
  if (!emailField.ok) return { ok: false, status: 400, error: emailField.error }
  const phoneField = shortText(record.phone)
  if (!phoneField.ok) return { ok: false, status: 400, error: phoneField.error }

  const photos = normalizePhotoUrls(record.photo_urls ?? record.photoUrls)
  if (!photos.ok) return { ok: false, status: 400, error: photos.error }

  return {
    ok: true,
    value: {
      row: {
        form_type: formType as ApiSubmissionFormType,
        publication: cfg.publication,
        name,
        email: emailField.value,
        phone: phoneField.value,
        form_data: formData,
        photo_urls: photos.urls,
        status: 'pending',
      },
      department: cfg.department,
      needsAI: cfg.needsAI,
      articleWordCount: cfg.articleWordCount,
    },
  }
}

/** Match a burst of identical posts even after jsonb reorders keys. */
export function matchingRecentSubmission(
  recent: ReadonlyArray<{ id: string; form_data?: unknown; photo_urls?: unknown }>,
  formData: Record<string, unknown>,
  photoUrls: readonly string[],
): string | null {
  const wantData = stableStringify(formData)
  const wantPhotos = stableStringify(photoUrls)
  for (const row of recent) {
    const photos = Array.isArray(row.photo_urls) ? row.photo_urls : []
    if (stableStringify(row.form_data ?? {}) === wantData && stableStringify(photos) === wantPhotos) {
      return row.id
    }
  }
  return null
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.keys(value as Record<string, unknown>).sort()
    return `{${entries.map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}
