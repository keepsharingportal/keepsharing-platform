import type { EducationTier } from './constants'
import { EDUCATION_GUIDE_TYPE, EDUCATION_GUIDE_YEAR, EDUCATION_TIERS } from './constants'
import { EDUCATION_FIELD_LIMITS, tooLongMessage } from './limits'
import { parseEmail, websiteDisplay, websiteHref } from './text'

export interface OpenHouse {
  date: string
  startTime: string | null
  endTime: string | null
  note: string | null
}

/**
 * The school's public record. This is what print, the public page, and the
 * prefilled update form all read. Private admissions contact is NOT here.
 */
export interface EducationContent {
  name: string
  category: string
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  phone: string | null
  website: string | null
  websiteDisplay: string | null
  email: string | null
  emailNote: string | null
  leadership: string | null
  grade: string | null
  mission: string | null
  extracurricular: string | null
  description: string | null
  other: string | null
  tuitionRange: string | null
  applicationDeadlines: string | null
  acceptsChooseAct: boolean
  acceptsAaa: boolean
  beforeAfterCare: string | null
  transportation: string | null
  classSize: string | null
  studentTeacherRatio: string | null
  accreditation: string | null
  learningSupport: string | null
  logoUrl: string | null
  photoUrls: string[]
  openHouses: OpenHouse[]
  advertorialUrl: string | null
}

export interface EducationSchool extends EducationContent {
  id: string
  market: string
  tier: EducationTier
  displayOrder: number
  published: boolean
}

export interface PrivateContact {
  name: string | null
  email: string | null
  phone: string | null
}

const TEXT_KEYS = [
  'name', 'category', 'address', 'city', 'state', 'zip', 'phone',
  'website', 'websiteDisplay', 'email', 'emailNote', 'leadership', 'grade',
  'mission', 'extracurricular', 'description', 'other', 'tuitionRange',
  'applicationDeadlines', 'beforeAfterCare', 'transportation', 'classSize',
  'studentTeacherRatio', 'accreditation', 'learningSupport', 'logoUrl',
  'advertorialUrl',
] as const satisfies ReadonlyArray<keyof EducationContent>

export const DIFF_FIELDS: Array<{ key: keyof EducationContent; label: string; block?: boolean }> = [
  { key: 'name', label: 'School' },
  { key: 'category', label: 'Section' },
  { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' },
  { key: 'zip', label: 'ZIP' },
  { key: 'phone', label: 'Phone' },
  { key: 'websiteDisplay', label: 'Website' },
  { key: 'email', label: 'Email' },
  { key: 'emailNote', label: 'Email note' },
  { key: 'leadership', label: 'Leadership' },
  { key: 'grade', label: 'Grades' },
  { key: 'mission', label: 'Mission', block: true },
  { key: 'extracurricular', label: 'Extracurricular', block: true },
  { key: 'description', label: 'Description', block: true },
  { key: 'other', label: 'Other', block: true },
  { key: 'tuitionRange', label: 'Tuition range' },
  { key: 'applicationDeadlines', label: 'Application deadlines' },
  { key: 'acceptsChooseAct', label: 'Alabama CHOOSE Act' },
  { key: 'acceptsAaa', label: 'AAA scholarships' },
  { key: 'beforeAfterCare', label: 'Before / after care' },
  { key: 'transportation', label: 'Transportation' },
  { key: 'classSize', label: 'Average class size' },
  { key: 'studentTeacherRatio', label: 'Student-teacher ratio' },
  { key: 'accreditation', label: 'Accreditation' },
  { key: 'learningSupport', label: 'Learning support', block: true },
  { key: 'logoUrl', label: 'Logo' },
  { key: 'advertorialUrl', label: 'Advertorial link' },
  { key: 'openHouses', label: 'Open houses' },
  { key: 'photoUrls', label: 'Photos' },
]

export function asTier(value: string | null | undefined): EducationTier {
  if (value === 'enhanced' || value === 'advertorial' || value === 'basic') return value
  if (value === 'featured' || value === 'free') return value === 'featured' ? 'enhanced' : 'basic'
  return 'basic'
}

export function isEducationTier(value: unknown): value is EducationTier {
  return typeof value === 'string' && (EDUCATION_TIERS as string[]).includes(value)
}

export function blankContent(partial: Partial<EducationContent> & { name: string; category: string }): EducationContent {
  return {
    name: partial.name,
    category: partial.category,
    address: partial.address ?? null,
    city: partial.city ?? null,
    state: partial.state ?? null,
    zip: partial.zip ?? null,
    phone: partial.phone ?? null,
    website: partial.website ?? null,
    websiteDisplay: partial.websiteDisplay ?? null,
    email: partial.email ?? null,
    emailNote: partial.emailNote ?? null,
    leadership: partial.leadership ?? null,
    grade: partial.grade ?? null,
    mission: partial.mission ?? null,
    extracurricular: partial.extracurricular ?? null,
    description: partial.description ?? null,
    other: partial.other ?? null,
    tuitionRange: partial.tuitionRange ?? null,
    applicationDeadlines: partial.applicationDeadlines ?? null,
    acceptsChooseAct: partial.acceptsChooseAct ?? false,
    acceptsAaa: partial.acceptsAaa ?? false,
    beforeAfterCare: partial.beforeAfterCare ?? null,
    transportation: partial.transportation ?? null,
    classSize: partial.classSize ?? null,
    studentTeacherRatio: partial.studentTeacherRatio ?? null,
    accreditation: partial.accreditation ?? null,
    learningSupport: partial.learningSupport ?? null,
    logoUrl: partial.logoUrl ?? null,
    photoUrls: partial.photoUrls ?? [],
    openHouses: partial.openHouses ?? [],
    advertorialUrl: partial.advertorialUrl ?? null,
  }
}

function str(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.replace(/\r\n/g, '\n').trim()
  if (!v) return null
  return v
}

function overLimit(label: string, value: string | null, max: number): string | undefined {
  if (value && value.length > max) return tooLongMessage(label, value.length, max)
  return undefined
}

function bool(value: unknown): boolean {
  return value === true || value === 'true' || value === 'on' || value === 'yes'
}

function openHouses(value: unknown): OpenHouse[] {
  if (!Array.isArray(value)) return []
  const out: OpenHouse[] = []
  for (const row of value.slice(0, 12)) {
    if (!row || typeof row !== 'object') continue
    const r = row as Record<string, unknown>
    const date = str(r.date)
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    out.push({
      date,
      startTime: str(r.startTime),
      endTime:   str(r.endTime),
      note:      str(r.note),
    })
  }
  return out
}

/**
 * What a school is allowed to submit. Tier is intentionally absent —
 * a crafted request cannot promote itself to advertiser.
 */
export function contentFromSubmission(
  raw: unknown,
  current: EducationContent,
  allowedImageUrls: Set<string>,
): { content: EducationContent; error?: string } {
  if (!raw || typeof raw !== 'object') return { content: current, error: 'Missing listing' }
  const body = raw as Record<string, unknown>
  const name = str(body.name)
  const category = str(body.category)
  if (!name) return { content: current, error: 'School name is required' }
  if (!category) return { content: current, error: 'Section is required' }

  const photos = Array.isArray(body.photoUrls)
    ? body.photoUrls.filter((u): u is string => typeof u === 'string').slice(0, 4)
    : []
  const logo = str(body.logoUrl)
  for (const url of [logo, ...photos]) {
    if (url && !allowedImageUrls.has(url)) {
      return { content: current, error: 'A photo link was not one this form uploaded' }
    }
  }

  const websiteRaw = str(body.website) ?? str(body.websiteDisplay)
  const emailRaw = str(body.email)
  const address = str(body.address)
  const city = str(body.city)
  const state = str(body.state) ?? current.state
  const zip = str(body.zip)
  const phone = str(body.phone)
  const leadership = str(body.leadership)
  const grade = str(body.grade)
  const mission = str(body.mission)
  const extracurricular = str(body.extracurricular)
  const description = str(body.description)
  const other = str(body.other)
  const tuitionRange = str(body.tuitionRange)
  const applicationDeadlines = str(body.applicationDeadlines)
  const beforeAfterCare = str(body.beforeAfterCare)
  const transportation = str(body.transportation)
  const classSize = str(body.classSize)
  const studentTeacherRatio = str(body.studentTeacherRatio)
  const accreditation = str(body.accreditation)
  const learningSupport = str(body.learningSupport)
  const houses = openHouses(body.openHouses)

  const lengthError =
    overLimit('School name', name, EDUCATION_FIELD_LIMITS.name)
    ?? overLimit('Section', category, EDUCATION_FIELD_LIMITS.category)
    ?? overLimit('Street address', address, EDUCATION_FIELD_LIMITS.address)
    ?? overLimit('City', city, EDUCATION_FIELD_LIMITS.city)
    ?? overLimit('State', state, EDUCATION_FIELD_LIMITS.state)
    ?? overLimit('ZIP', zip, EDUCATION_FIELD_LIMITS.zip)
    ?? overLimit('Phone', phone, EDUCATION_FIELD_LIMITS.phone)
    ?? overLimit('Website', websiteRaw, EDUCATION_FIELD_LIMITS.website)
    ?? overLimit('Public email', emailRaw, EDUCATION_FIELD_LIMITS.email)
    ?? overLimit('Leadership', leadership, EDUCATION_FIELD_LIMITS.leadership)
    ?? overLimit('Grades served', grade, EDUCATION_FIELD_LIMITS.grade)
    ?? overLimit('Mission', mission, EDUCATION_FIELD_LIMITS.mission)
    ?? overLimit('Extracurriculars', extracurricular, EDUCATION_FIELD_LIMITS.extracurricular)
    ?? overLimit('Description', description, EDUCATION_FIELD_LIMITS.description)
    ?? overLimit('Other', other, EDUCATION_FIELD_LIMITS.other)
    ?? overLimit('Tuition range', tuitionRange, EDUCATION_FIELD_LIMITS.tuitionRange)
    ?? overLimit('Application deadlines', applicationDeadlines, EDUCATION_FIELD_LIMITS.applicationDeadlines)
    ?? overLimit('Before / after care', beforeAfterCare, EDUCATION_FIELD_LIMITS.beforeAfterCare)
    ?? overLimit('Transportation', transportation, EDUCATION_FIELD_LIMITS.transportation)
    ?? overLimit('Average class size', classSize, EDUCATION_FIELD_LIMITS.classSize)
    ?? overLimit('Student-teacher ratio', studentTeacherRatio, EDUCATION_FIELD_LIMITS.studentTeacherRatio)
    ?? overLimit('Accreditation', accreditation, EDUCATION_FIELD_LIMITS.accreditation)
    ?? overLimit('Special-needs and learning support', learningSupport, EDUCATION_FIELD_LIMITS.learningSupport)
    ?? overLimit('Logo', logo, EDUCATION_FIELD_LIMITS.logoUrl)
    ?? houses.map(house => overLimit('Open house note', house.note, EDUCATION_FIELD_LIMITS.openHouseNote)).find(Boolean)
  if (lengthError) return { content: current, error: lengthError }

  const email = parseEmail(emailRaw ?? '')
  return {
    content: blankContent({
      name,
      category,
      address,
      city,
      state,
      zip,
      phone,
      website: websiteHref(websiteRaw),
      websiteDisplay: websiteDisplay(websiteRaw),
      email: email.email,
      // An empty email keeps "Link on website" rather than erasing it.
      emailNote: email.email ? null : (email.emailNote ?? current.emailNote),
      leadership,
      grade,
      mission,
      extracurricular,
      description,
      other,
      tuitionRange,
      applicationDeadlines,
      acceptsChooseAct: bool(body.acceptsChooseAct),
      acceptsAaa: bool(body.acceptsAaa),
      beforeAfterCare,
      transportation,
      classSize,
      studentTeacherRatio,
      accreditation,
      learningSupport,
      logoUrl: logo,
      photoUrls: photos,
      openHouses: houses,
      // Schools do not edit the advertorial link. Staff sets it with the tier.
      advertorialUrl: current.advertorialUrl,
    }),
  }
}

export function displayValue(content: EducationContent, key: keyof EducationContent): string {
  const value = content[key]
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (key === 'openHouses') {
    return content.openHouses
      .map(h => [h.date, h.startTime, h.endTime, h.note].filter(Boolean).join(' '))
      .join('\n') || ''
  }
  if (key === 'photoUrls') return content.photoUrls.join('\n')
  if (value == null) return ''
  return String(value)
}

export function fieldChanged(before: EducationContent, after: EducationContent, key: keyof EducationContent): boolean {
  return displayValue(before, key) !== displayValue(after, key)
}

export function contentEqual(a: EducationContent, b: EducationContent): boolean {
  return (Object.keys(a) as Array<keyof EducationContent>).every(k => !fieldChanged(a, b, k))
}

/** Drop keys we don't recognise so a stored JSON blob can't grow surprises. */
export function contentFromStored(raw: unknown, fallbackName = 'School', fallbackCategory = 'Independent'): EducationContent {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const base = blankContent({
    name: typeof o.name === 'string' && o.name.trim() ? o.name : fallbackName,
    category: typeof o.category === 'string' && o.category.trim() ? o.category : fallbackCategory,
  })
  for (const key of TEXT_KEYS) {
    if (key === 'name' || key === 'category') continue
    const v = o[key]
    if (typeof v === 'string') (base[key] as string | null) = v
  }
  base.acceptsChooseAct = o.acceptsChooseAct === true
  base.acceptsAaa = o.acceptsAaa === true
  base.photoUrls = Array.isArray(o.photoUrls) ? o.photoUrls.filter((u): u is string => typeof u === 'string') : []
  base.openHouses = openHouses(o.openHouses)
  return base
}

/** Columns the shared guide_listings row carries. Body JSON is written only once staff approve. */
export function listingProjection(content: EducationContent, extra: {
  market: string
  tier: EducationTier
  displayOrder: number
  published: boolean
  sourceFile?: string | null
  sourceRow?: number | null
  includeBody: boolean
}) {
  return {
    guide_type_slug: EDUCATION_GUIDE_TYPE,
    market: extra.market,
    listing_year: EDUCATION_GUIDE_YEAR,
    listing_tier: extra.tier,
    category: content.category,
    business_name: content.name,
    address: content.address,
    office_phone: content.phone,
    website_url: content.website,
    contact_email: content.email,
    city_state_zip: cityStateZip(content),
    is_published: extra.published,
    display_order: extra.displayOrder,
    guide_data: extra.includeBody ? content : {},
    ...(extra.sourceFile !== undefined ? { source_csv_filename: extra.sourceFile } : {}),
    ...(extra.sourceRow !== undefined ? { source_csv_row_number: extra.sourceRow } : {}),
  }
}

export function cityStateZip(content: Pick<EducationContent, 'city' | 'state' | 'zip'>): string | null {
  const city = content.city?.trim()
  const state = content.state?.trim()
  const zip = content.zip?.trim()
  if (!city && !zip) return null
  if (city && state && zip) return `${city}, ${state} ${zip}`
  if (city && state) return `${city}, ${state}`
  if (city && zip) return `${city} ${zip}`
  return city || zip || null
}
