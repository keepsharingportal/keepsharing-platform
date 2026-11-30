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
  displayOrder: number
  published: boolean
  pending: {
    id: string
    payload: EducationContent
    admissions: PrivateContact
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
  ${LISTING_EMBED}
`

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
    return {
      listingId: school.id,
      market: 'rrp',
      outreach: 'not_contacted',
      duplicateNote: null,
      token,
      admissions: { name: null, email: null, phone: null },
      content: school,
      tier: school.tier,
      displayOrder: school.displayOrder,
      published: false,
      pending: null,
    }
  }
  if (!token || token.length < 32) return null
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('education_guide_profiles')
    .select(ADMIN_COLUMNS)
    .eq('update_token', token)
    .maybeSingle()
  if (error || !data) return null
  const row = data as unknown as ProfileRow
  const school = schoolFromProfile(row, true)
  const pending = await latestPending(row.listing_id)
  return {
    listingId: school.id,
    market: school.market,
    outreach: (row.outreach_status as OutreachStatus),
    duplicateNote: row.duplicate_note,
    token,
    admissions: school.admissions ?? { name: null, email: null, phone: null },
    content: school,
    tier: school.tier,
    displayOrder: school.displayOrder,
    published: school.published,
    pending,
  }
}

export async function loadProfileById(listingId: string): Promise<ProfileRecord | null> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('education_guide_profiles')
    .select(ADMIN_COLUMNS)
    .eq('listing_id', listingId)
    .maybeSingle()
  if (error || !data) return null
  const row = data as unknown as ProfileRow
  const school = schoolFromProfile(row, true)
  return {
    listingId: school.id,
    market: school.market,
    outreach: row.outreach_status as OutreachStatus,
    duplicateNote: row.duplicate_note,
    token: row.update_token ?? '',
    admissions: school.admissions ?? { name: null, email: null, phone: null },
    content: school,
    tier: school.tier,
    displayOrder: school.displayOrder,
    published: school.published,
    pending: await latestPending(school.id),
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
  return {
    id: data.id as string,
    payload: contentFromStored(data.payload),
    admissions: { name: clip(admissions.name), email: clip(admissions.email), phone: clip(admissions.phone) },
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
