// Spam screen for the public /submit/[type] server action.
//
// Runs before any community_submissions insert and before the editor
// notification email. Decisions are pure so tests can cover them without
// a database. The durable burst check (community-spam-store.ts) is the
// only part that talks to Postgres, and it is injected here as a store
// so a cold serverless instance cannot forget an earlier submission.

import { createHmac, timingSafeEqual } from 'node:crypto'

/** Hidden field. Not a real question id in submissions.ts. */
export const HONEYPOT_FIELD = 'ks_hp_field'

/** Signed "form was rendered at" token. Not a real question id. */
export const FORM_TOKEN_FIELD = 'ks_form_token'

/** Reject submits that arrive sooner than this after the form rendered. */
export const COMMUNITY_MIN_SUBMIT_MS = 3_000

/**
 * A tab left open overnight — or over a weekend — is still a real parent.
 * Only tokens older than this are asked to refresh.
 */
export const COMMUNITY_MAX_FORM_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** Sliding window for saved rows from the same IP or email. */
export const COMMUNITY_BURST_WINDOW_MS = 10 * 60 * 1000

/** Max saved submissions in that window. The next one is refused. */
export const COMMUNITY_BURST_MAX = 3

export const TOO_FAST_MESSAGE = 'Please wait a few seconds and submit the form again.'
export const STALE_FORM_MESSAGE = 'This page has been open a while. Refresh it and submit again.'
export const RATE_LIMIT_MESSAGE = 'You\'ve sent several submissions in a few minutes. Please wait a little while and try again.'

export type SpamScreen =
  | { outcome: 'allow' }
  | { outcome: 'silent'; reason: 'honeypot' | 'gibberish' }
  | { outcome: 'reject'; reason: 'too_fast' | 'stale_form' | 'invalid_token'; message: string }

export type CommunityGuardResult =
  | { action: 'insert'; notify: true }
  | { action: 'thank'; notify: false; reason: 'honeypot' | 'gibberish' | 'duplicate' }
  | { action: 'error'; notify: false; reason: 'too_fast' | 'stale_form' | 'invalid_token' | 'rate_limited'; message: string }

export interface CommunityBurstSnapshot {
  /** Null when the lookup failed — treated as "unknown", not "over limit". */
  byEmail: number | null
  byIp: number | null
}

export interface CommunityBurstStore {
  countRecent(args: { email: string; ip: string | null; sinceIso: string }): Promise<CommunityBurstSnapshot>
  /** True = under the cap, false = over, null = the counter itself failed. */
  bump(key: string, max: number): Promise<boolean | null>
}

export interface BurstSubject {
  email: string
  ip: string | null
  now: number
}

/**
 * HMAC key for the render token. Prefer a dedicated secret, then the cron
 * secret, then the service-role key (server-only, already required in
 * production). The public anon key is intentionally not a fallback — it
 * ships to the browser, so a bot could forge tokens with it.
 * Returns null when nothing secret is configured; the token is then an
 * unsigned timestamp, which still enforces the minimum fill time for
 * clients that submit the value the page rendered.
 */
export function communityFormSecret(): string | null {
  const secret = process.env.COMMUNITY_FORM_SECRET
    || process.env.CRON_SECRET
    || process.env.SUPABASE_SERVICE_ROLE_KEY
    || ''
  return secret.length >= 16 ? secret : null
}

export function issueCommunityFormToken(now: number, secret: string | null): string {
  const issued = String(now)
  if (!secret) return issued
  return `${issued}.${signIssued(issued, secret)}`
}

export function checkCommunityFormTiming(
  token: string,
  now: number,
  secret: string | null,
): 'ok' | 'too_fast' | 'stale' | 'invalid' {
  const raw = token.trim()
  if (!raw) return 'invalid'

  let issuedMs: number
  if (secret) {
    const dot = raw.indexOf('.')
    if (dot <= 0) return 'invalid'
    const issued = raw.slice(0, dot)
    const sig = raw.slice(dot + 1)
    if (!sameSig(sig, signIssued(issued, secret))) return 'invalid'
    if (!/^\d+$/.test(issued)) return 'invalid'
    issuedMs = Number(issued)
  } else {
    if (!/^\d+$/.test(raw)) return 'invalid'
    issuedMs = Number(raw)
  }

  if (!Number.isSafeInteger(issuedMs)) return 'invalid'
  const age = now - issuedMs
  if (age < COMMUNITY_MIN_SUBMIT_MS) return 'too_fast'
  if (age > COMMUNITY_MAX_FORM_AGE_MS) return 'stale'
  return 'ok'
}

/**
 * Gmail ignores dots and +tags, so a burst of dotted addresses is one
 * person (or one bot) for the rate-limit key. Other providers keep dots.
 */
export function normalizeBurstEmail(email: string): string {
  const trimmed = email.trim().toLowerCase()
  const at = trimmed.lastIndexOf('@')
  if (at <= 0 || at === trimmed.length - 1) return trimmed
  let local = trimmed.slice(0, at)
  let domain = trimmed.slice(at + 1)
  if (domain === 'googlemail.com') domain = 'gmail.com'
  if (domain === 'gmail.com') local = local.split('+')[0].replace(/\./g, '')
  return `${local}@${domain}`
}

/** Per-minute atomic bucket. The 10-minute cap is the row count. */
export function minuteBurstKeys(ip: string | null, email: string, now: number): string[] {
  const minute = new Date(now).toISOString().slice(0, 16)
  const keys: string[] = []
  const norm = normalizeBurstEmail(email)
  if (norm.includes('@')) keys.push(`community_submit:email:${norm}:${minute}`)
  if (ip) keys.push(`community_submit:ip:${ip}:${minute}`)
  return keys
}

export function validInet(raw: string | null | undefined): string | null {
  if (!raw) return null
  const ip = raw.trim()
  if (!ip || ip.length > 45) return null
  const octet = '(?:0|[1-9]\\d?|1\\d\\d|2[0-4]\\d|25[0-5])'
  if (new RegExp(`^${octet}(?:\\.${octet}){3}$`).test(ip)) return ip
  if (ip.includes(':') && /^[0-9a-f:]+$/i.test(ip) && (ip.match(/:/g) ?? []).length >= 2) return ip
  return null
}

export function clientIpFromHeaders(h: { get(name: string): string | null }): string | null {
  const fwd = h.get('x-forwarded-for')
  const raw = fwd ? fwd.split(',')[0].trim() : (h.get('x-real-ip') ?? '').trim()
  return validInet(raw)
}

export function spamTextsFromSubmission(input: {
  submitterName: string
  submitterEmail: string
  nomineeFirstName?: string
  nomineeLastName?: string
  nomineeContactName?: string
  textFieldValues: readonly string[]
}): string[] {
  const texts = [
    input.submitterName,
    input.nomineeFirstName ?? '',
    input.nomineeLastName ?? '',
    input.nomineeContactName ?? '',
    ...input.textFieldValues,
  ]
  // Keep the local-part's original case. Lowercasing would hide the
  // mixed-case blobs these bots put in the address.
  const rawEmail = input.submitterEmail.trim()
  const at = rawEmail.lastIndexOf('@')
  if (at > 0) texts.push(rawEmail.slice(0, at).split('+')[0].replace(/\./g, ''))
  return texts
}

/**
 * Obvious machine-generated tokens only.
 * Real names, hyphenated names, apostrophes, accents, and short names
 * are not flagged. A paragraph is not scanned — callers pass names and
 * short text fields, not the story textareas.
 */
export function isBotGibberish(value: string): boolean {
  const raw = value.trim()
  if (!raw || raw.length > 80) return false
  for (const part of raw.split(/[\s,./]+/)) {
    const token = part.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '')
    if (!token) continue
    if (isRandomMixedCaseToken(token) || isExtremeConsonantToken(token)) return true
  }
  return false
}

export function screenCommunitySubmission(input: {
  honeypot: string
  token: string
  now: number
  secret: string | null
  texts: readonly string[]
}): SpamScreen {
  if (input.honeypot.trim()) return { outcome: 'silent', reason: 'honeypot' }
  if (input.texts.some(text => isBotGibberish(text))) return { outcome: 'silent', reason: 'gibberish' }

  const timing = checkCommunityFormTiming(input.token, input.now, input.secret)
  if (timing === 'too_fast') return { outcome: 'reject', reason: 'too_fast', message: TOO_FAST_MESSAGE }
  if (timing === 'stale') return { outcome: 'reject', reason: 'stale_form', message: STALE_FORM_MESSAGE }
  if (timing === 'invalid') return { outcome: 'reject', reason: 'invalid_token', message: STALE_FORM_MESSAGE }
  return { outcome: 'allow' }
}

/**
 * What the server action is allowed to do. `thank` is the silent success
 * path (honeypot, gibberish, or an identical double-click whose first row
 * already saved). `error` is a message a real parent can act on. Only
 * `insert` may write community_submissions and send the editor email.
 */
export function guardCommunitySubmission(input: {
  screen: SpamScreen
  identical: boolean
  burst: 'allow' | 'rate_limited'
}): CommunityGuardResult {
  if (input.screen.outcome === 'silent') {
    return { action: 'thank', notify: false, reason: input.screen.reason }
  }
  if (input.screen.outcome === 'reject') {
    return {
      action: 'error',
      notify: false,
      reason: input.screen.reason,
      message: input.screen.message,
    }
  }
  if (input.identical) return { action: 'thank', notify: false, reason: 'duplicate' }
  if (input.burst === 'rate_limited') {
    return { action: 'error', notify: false, reason: 'rate_limited', message: RATE_LIMIT_MESSAGE }
  }
  return { action: 'insert', notify: true }
}

export function communityGuardEffects(guard: CommunityGuardResult): { insert: boolean; notify: boolean } {
  return {
    insert: guard.action === 'insert',
    notify: guard.notify,
  }
}

/**
 * Sliding 10-minute cap from rows already saved. Does not increment the
 * atomic counter — call this before photo upload so a burst that is
 * already over the cap never stores files.
 */
export async function observeCommunityBurst(
  store: CommunityBurstStore,
  subject: BurstSubject,
): Promise<'allow' | 'rate_limited'> {
  const counts = await safeCount(store, subject)
  if (overLimit(counts.byEmail) || overLimit(counts.byIp)) return 'rate_limited'
  return 'allow'
}

/**
 * Re-checks the saved-row cap, then takes an atomic per-minute slot.
 * The row count is the 10-minute rule. The counter closes the race where
 * several parallel requests all see "zero recent rows" before any insert
 * commits. In-memory maps do not survive a second Vercel instance.
 */
export async function reserveCommunityBurstSlot(
  store: CommunityBurstStore,
  subject: BurstSubject,
): Promise<'allow' | 'rate_limited'> {
  const observed = await observeCommunityBurst(store, subject)
  if (observed === 'rate_limited') return 'rate_limited'

  for (const key of minuteBurstKeys(subject.ip, subject.email, subject.now)) {
    let allowed: boolean | null
    try {
      allowed = await store.bump(key, COMMUNITY_BURST_MAX)
    } catch {
      allowed = null
    }
    // null: the counter failed. The row count above already passed, and
    // a database blip should not turn a real parent away.
    if (allowed === false) return 'rate_limited'
  }
  return 'allow'
}

async function safeCount(store: CommunityBurstStore, subject: BurstSubject): Promise<CommunityBurstSnapshot> {
  try {
    return await store.countRecent({
      email: subject.email,
      ip: subject.ip,
      sinceIso: new Date(subject.now - COMMUNITY_BURST_WINDOW_MS).toISOString(),
    })
  } catch {
    return { byEmail: null, byIp: null }
  }
}

function overLimit(count: number | null): boolean {
  return count != null && count >= COMMUNITY_BURST_MAX
}

function signIssued(issued: string, secret: string): string {
  return createHmac('sha256', secret).update(issued).digest('base64url')
}

function sameSig(given: string, expected: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function isRandomMixedCaseToken(token: string): boolean {
  if (token.length < 16 || !/^[A-Za-z]+$/.test(token)) return false
  let flips = 0
  let vowels = 0
  for (let i = 0; i < token.length; i++) {
    const upper = token[i] >= 'A' && token[i] <= 'Z'
    if (i > 0) {
      const prevUpper = token[i - 1] >= 'A' && token[i - 1] <= 'Z'
      if (prevUpper !== upper) flips++
    }
    if ('aeiouAEIOU'.includes(token[i])) vowels++
  }
  if (flips < 4) return false
  const ratio = vowels / token.length
  // Long vowel-starved tokens with lots of case changes. Concatenated
  // real names (MaryJaneElizabethAnn, DeLaCruz) stay under the vowel
  // floor or under the length floor, so they are not flagged.
  if (token.length >= 20 && ratio < 0.28) return true
  if (ratio < 0.2 && flips >= 6) return true
  return false
}

function isExtremeConsonantToken(token: string): boolean {
  // 8 consonants in a row. "Knightsbridge" peaks at 6; "Svlbwlwcme" at 9.
  // y counts as a vowel so Welsh and "rhythm"-style names are left alone.
  if (token.length < 8 || token.length > 40 || !/^[A-Za-z]+$/.test(token)) return false
  const vowels = new Set(['a', 'e', 'i', 'o', 'u', 'y'])
  let run = 0
  for (const ch of token.toLowerCase()) {
    if (vowels.has(ch)) {
      run = 0
      continue
    }
    run++
    if (run >= 8) return true
  }
  return false
}
