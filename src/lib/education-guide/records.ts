import 'server-only'
import { headers } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { currentBrandSlug } from '@/lib/current-brand'
import { MARKETS } from '@/lib/markets'
import {
  EDUCATION_GUIDE_PATH, EDUCATION_GUIDE_TYPE, STORAGE_BUCKET, type OutreachStatus,
} from './constants'
import type { EducationContent, EducationSchool, PrivateContact } from './model'
import { asTier, contentFromStored } from './model'
import { extrasFromPayload, fallbackPitch, pitchFromStored, type SalesPitch, type SubmissionExtras } from './materials'
import { draftFromPayload, EMPTY_CONTACT, parseFormContact, type FormContact, type SchoolUpdate } from './progress'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parseEducationCsv } from './csv'

export function fixtureEnabled(): boolean {
  return process.env.EDUCATION_GUIDE_FIXTURE === '1' && process.env.NODE_ENV !== 'production'
}

/**
 * Fail closed. A missing config row means this brand does not have the
 * guide yet — including when the migration has not been applied. Preview
 * (?preview=1, stamped by the proxy) renders an inactive guide for review.
 */
export async function educationGuideGate(): Promise<'live' | 'preview' | 'hidden'> {
  if (fixtureEnabled()) return 'preview'
  const market = (await currentBrandSlug()) ?? 'rrp'
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('guide_configs')
    .select('is_active')
    .eq('guide_type_slug', EDUCATION_GUIDE_TYPE)
    .eq('market', market)
    .maybeSingle()
  if (error || !data) return 'hidden'
  if (data.is_active) return 'live'
  const h = await headers()
  return h.get('x-guide-preview') === '1' ? 'preview' : 'hidden'
}

export interface ProfileRecord {
  listingId: string
  market: string
  outreach: OutreachStatus
  duplicateNote: string | null
  token: string
  admissions: PrivateContact
  content: EducationContent
  tier: EducationSchool['tier']
  ad: { name: string; mime: string } | null
  advertorialFile: { name: string; mime: string } | null
  advertorialUrl: string | null
  reviewFlags: string[]
  displayOrder: number
  published: boolean
  openedAt: string | null
  draftSavedAt: string | null
  lastSubmittedAt: string | null
  contact: FormContact
  draft: SchoolUpdate | null
  pending: {
    id: string
    payload: EducationContent
    admissions: PrivateContact
    extras: SubmissionExtras
    contact: FormContact
    submittedByName: string
    submittedByEmail: string
    submittedAt: string
  } | null
}

interface ListingEmbed {
  id: string
  listing_tier: string | null
  is_published: boolean | null
  display_order: number | null
  market: string | null
  category: string | null
  business_name: string | null
}

interface ProfileRow {
  listing_id: string
  market: string
  update_token?: string
  outreach_status: string
  duplicate_note: string | null
  public_data: unknown
  admissions_name: string | null
  admissions_email: string | null
  admissions_phone: string | null
  current_ad_name?: string | null
  current_ad_mime?: string | null
  current_ad_path?: string | null
  current_advertorial_name?: string | null
  current_advertorial_mime?: string | null
  current_advertorial_path?: string | null
  current_advertorial_url?: string | null
  review_flags?: string[] | null
  opened_at?: string | null
  draft_saved_at?: string | null
  draft_payload?: unknown
  contact_name?: string | null
  contact_title?: string | null
  contact_email?: string | null
  contact_phone?: string | null
  last_submitted_at?: string | null
  listing: ListingEmbed | ListingEmbed[] | null
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export function schoolFromProfile(row: ProfileRow, includePrivate = false): EducationSchool & { duplicateNote?: string | null; outreach?: OutreachStatus; admissions?: PrivateContact } {
  const listing = one(row.listing)
  const content = contentFromStored(
    row.public_data,
    listing?.business_name ?? 'School',
    listing?.category ?? 'Independent',
  )
  const school: EducationSchool & { duplicateNote?: string | null; outreach?: OutreachStatus; admissions?: PrivateContact } = {
    ...content,
    id: row.listing_id,
    market: row.market,
    tier: asTier(listing?.listing_tier),
    displayOrder: listing?.display_order ?? 0,
    published: listing?.is_published === true,
  }
  if (includePrivate) {
    school.duplicateNote = row.duplicate_note
    school.outreach = row.outreach_status as OutreachStatus
    school.admissions = {
      name: row.admissions_name,
      email: row.admissions_email,
      phone: row.admissions_phone,
    }
  }
  return school
}

const LISTING_EMBED = `listing:guide_listings!inner (
    id, listing_tier, is_published, display_order, market, category, business_name
  )`

/** Directory read. No token, no admissions contact. */
const DIRECTORY_COLUMNS = `
  listing_id, market, public_data,
  ${LISTING_EMBED}
`

const ADMIN_COLUMNS = `
  listing_id, market, update_token, outreach_status, duplicate_note, public_data,
  admissions_name, admissions_email, admissions_phone,
  current_ad_name, current_ad_mime, current_ad_path,
  current_advertorial_name, current_advertorial_mime, current_advertorial_path,
  current_advertorial_url, review_flags,
  ${LISTING_EMBED}
`

/** Added in migration 240. Missing until that file is applied by hand. */
const DRAFT_COLUMNS = `
  opened_at, draft_saved_at, draft_payload,
  contact_name, contact_title, contact_email, contact_phone, last_submitted_at
`

export function missingEducationColumn(message: string | undefined): boolean {
  return Boolean(message && /does not exist|schema cache/i.test(message))
}

function profileRecord(row: ProfileRow, token: string, pending: ProfileRecord['pending']): ProfileRecord {
  const school = schoolFromProfile(row, true)
  const ad = row.current_ad_path && row.current_ad_name
    ? { name: row.current_ad_name, mime: row.current_ad_mime || 'application/octet-stream' }
    : null
  const advertorialFile = row.current_advertorial_path && row.current_advertorial_name
    ? { name: row.current_advertorial_name, mime: row.current_advertorial_mime || 'application/octet-stream' }
    : null
  return {
    listingId: school.id,
    market: school.market,
    outreach: (row.outreach_status as OutreachStatus) ?? 'not_contacted',
    duplicateNote: row.duplicate_note,
    token,
    admissions: school.admissions ?? { name: null, email: null, phone: null },
    content: school,
    tier: school.tier,
    ad,
    advertorialFile,
    advertorialUrl: row.current_advertorial_url ?? school.advertorialUrl,
    reviewFlags: row.review_flags ?? [],
    displayOrder: school.displayOrder,
    published: school.published,
    openedAt: row.opened_at ?? null,
    draftSavedAt: row.draft_saved_at ?? null,
    lastSubmittedAt: row.last_submitted_at ?? null,
    contact: {
      name: row.contact_name ?? null,
      title: row.contact_title ?? null,
      email: row.contact_email ?? null,
      phone: row.contact_phone ?? null,
    },
    draft: draftFromPayload(row.draft_payload, school.name, school.category),
    pending,
  }
}

export async function loadSchools(market: string, includeUnpublished: boolean): Promise<EducationSchool[]> {
  if (fixtureEnabled()) return fixtureSchools(market)
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('education_guide_profiles')
    .select(DIRECTORY_COLUMNS)
    .eq('market', market)
  if (error) {
    console.error('[education-guide] load', error.message)
    return []
  }
  return ((data ?? []) as unknown as ProfileRow[])
    .map(row => schoolFromProfile(row))
    .filter(school => includeUnpublished || school.published)
    .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name))
}

export async function loadProfileByToken(token: string): Promise<ProfileRecord | null> {
  if (fixtureEnabled() && token.startsWith('fixture-')) {
    const schools = fixtureSchools('rrp')
    const index = Number(token.slice('fixture-'.length))
    const school = schools[Number.isFinite(index) ? index : 0]
    if (!school) return null
    const sampleAd = school.tier !== 'basic'
    return {
      listingId: school.id,
      market: 'rrp',
      outreach: 'not_contacted',
      duplicateNote: null,
      token,
      admissions: { name: null, email: null, phone: null },
      content: school,
      tier: school.tier,
      ad: sampleAd ? { name: 'current-print-ad.png', mime: 'image/png' } : null,
      advertorialFile: school.tier === 'advertorial' ? { name: 'advertorial.pdf', mime: 'application/pdf' } : null,
      advertorialUrl: school.advertorialUrl,
      reviewFlags: [],
      displayOrder: school.displayOrder,
      published: false,
      openedAt: null,
      draftSavedAt: null,
      lastSubmittedAt: null,
      contact: EMPTY_CONTACT,
      draft: null,
      pending: null,
    }
  }
  if (!token || token.length < 32) return null
  const row = await selectProfile('update_token', token)
  if (!row) return null
  return profileRecord(row, token, await latestPending(row.listing_id))
}

export async function loadProfileById(listingId: string): Promise<ProfileRecord | null> {
  const row = await selectProfile('listing_id', listingId)
  if (!row) return null
  return profileRecord(row, row.update_token ?? '', await latestPending(row.listing_id))
}

async function selectProfile(column: 'update_token' | 'listing_id', value: string): Promise<ProfileRow | null> {
  const supabase = createAdminClient()
  const withDraft = await supabase
    .from('education_guide_profiles')
    .select(`${ADMIN_COLUMNS}, ${DRAFT_COLUMNS}`)
    .eq(column, value)
    .maybeSingle()
  if (!withDraft.error && withDraft.data) return withDraft.data as unknown as ProfileRow
  if (withDraft.error && !missingEducationColumn(withDraft.error.message)) return null
  if (!withDraft.error && !withDraft.data) return null
  const plain = await supabase
    .from('education_guide_profiles')
    .select(ADMIN_COLUMNS)
    .eq(column, value)
    .maybeSingle()
  if (plain.error || !plain.data) return null
  return plain.data as unknown as ProfileRow
}

/** First open only. A missing column (migration 240 not applied yet) does not break the link. */
export async function markProfileOpened(listingId: string): Promise<void> {
  if (fixtureEnabled()) return
  const supabase = createAdminClient()
  const { error } = await supabase
    .from('education_guide_profiles')
    .update({ opened_at: new Date().toISOString() })
    .eq('listing_id', listingId)
    .is('opened_at', null)
  if (error && !missingEducationColumn(error.message)) {
    console.error('[education-guide] opened', error.message)
  }
}

async function latestPending(listingId: string): Promise<ProfileRecord['pending']> {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('education_guide_submissions')
    .select('id, payload, submitted_by_name, submitted_by_email, submitted_at')
    .eq('listing_id', listingId)
    .eq('status', 'pending')
    .order('submitted_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!data) return null
  const raw = data.payload && typeof data.payload === 'object' ? data.payload as Record<string, unknown> : {}
  const admissions = raw.admissions && typeof raw.admissions === 'object' ? raw.admissions as Record<string, unknown> : {}
  const clip = (v: unknown) => typeof v === 'string' && v.trim() ? v : null
  const parsedContact = parseFormContact(raw.contact, 'draft')
  const contact = 'error' in parsedContact ? EMPTY_CONTACT : parsedContact.contact
  return {
    id: data.id as string,
    payload: contentFromStored(data.payload),
    admissions: { name: clip(admissions.name), email: clip(admissions.email), phone: clip(admissions.phone) },
    extras: extrasFromPayload(raw, ''),
    contact: {
      name: contact.name ?? (data.submitted_by_name as string),
      title: contact.title,
      email: contact.email ?? (data.submitted_by_email as string),
      phone: contact.phone,
    },
    submittedByName: data.submitted_by_name as string,
    submittedByEmail: data.submitted_by_email as string,
    submittedAt: data.submitted_at as string,
  }
}

export function stateForMarket(market: string): string {
  return MARKETS.find(m => m.slug === market)?.state ?? ''
}

export function updatePath(token: string): string {
  return `${EDUCATION_GUIDE_PATH}/update/${token}`
}

/** Image URLs this school is allowed to keep on a save. Anything else is rejected. */
export function allowedSchoolImages(profile: ProfileRecord, rawContent: unknown): Set<string> {
  const allowed = new Set<string>()
  if (profile.content.logoUrl && imageUrlAllowed(profile.content.logoUrl)) allowed.add(profile.content.logoUrl)
  for (const url of profile.content.photoUrls) if (imageUrlAllowed(url)) allowed.add(url)
  const extras = [profile.draft?.content, profile.pending?.payload]
  for (const content of extras) {
    if (!content) continue
    if (content.logoUrl && imageUrlAllowed(content.logoUrl)) allowed.add(content.logoUrl)
    for (const url of content.photoUrls) if (imageUrlAllowed(url)) allowed.add(url)
  }
  if (rawContent && typeof rawContent === 'object') {
    const c = rawContent as Record<string, unknown>
    if (typeof c.logoUrl === 'string' && imageUrlAllowed(c.logoUrl)) allowed.add(c.logoUrl)
    if (Array.isArray(c.photoUrls)) {
      for (const url of c.photoUrls) if (typeof url === 'string' && imageUrlAllowed(url)) allowed.add(url)
    }
  }
  return allowed
}

/** The brand's own pitch, then the neutral row, then the built-in wording. */
export async function loadSalesPitch(market: string): Promise<SalesPitch> {
  const fallback = fallbackPitch(market)
  if (fixtureEnabled()) return fallback
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('guide_type_copy')
    .select('market, sales_pitch')
    .eq('guide_type_slug', EDUCATION_GUIDE_TYPE)
    .in('market', [market, '*'])
  if (error || !data) return fallback
  const rows = data as Array<{ market: string; sales_pitch: unknown }>
  const own = pitchFromStored(rows.find(r => r.market === market)?.sales_pitch)
  if (own) return own
  return pitchFromStored(rows.find(r => r.market === '*')?.sales_pitch) ?? fallback
}

let fixtureCache: EducationSchool[] | null = null

export function fixtureSchools(market: string): EducationSchool[] {
  if (market !== 'rrp') return []
  if (fixtureCache) return fixtureCache
  const file = path.join(process.cwd(), 'data/education-guide/RRP-Education-Guide-2026-InData.csv')
  const rows = parseEducationCsv(readFileSync(file, 'utf8'), 'AL')
  fixtureCache = rows.map((row, index) => ({
    ...row.content,
    id: `fixture-${index}`,
    market: 'rrp',
    tier: row.tier,
    displayOrder: row.sourceRow,
    published: false,
  }))
  return fixtureCache
}

export function imageUrlAllowed(url: string): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.pathname.includes(`/storage/v1/object/public/${STORAGE_BUCKET}/`)
  } catch {
    return false
  }
}
