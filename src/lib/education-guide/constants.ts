// Education Guide — shared by every parenting brand. River Region is the
// first market that has a guide_configs row; the others get one when a
// publisher turns the guide on for that brand. Nothing here names a brand.

export const EDUCATION_GUIDE_TYPE = 'education-guide'

/** Public directory. Not linked from navigation while the guide is inactive. */
export const EDUCATION_GUIDE_PATH = '/school-zone/education-guide'

export const EDUCATION_GUIDE_YEAR = 2026

export const SOURCE_CSV_FILENAME = 'RRP-Education-Guide-2026-InData.csv'

/**
 * Print section order from the InData file. The category cell is filled
 * only on the first row of each section; every later row inherits it.
 * A brand can override this with guide_configs.category_order.
 */
export const EDUCATION_CATEGORY_ORDER = [
  'Independent',
  'Protestant',
  'Roman Catholic',
  'Homeschools',
  'Unique Learning Needs',
] as const

export function categoryRank(category: string, order: readonly string[] = EDUCATION_CATEGORY_ORDER): number {
  const index = order.indexOf(category)
  return index === -1 ? order.length : index
}

/** Staff-controlled. A school never sends this. */
export type EducationTier = 'basic' | 'enhanced' | 'advertorial'

export const EDUCATION_TIERS: EducationTier[] = ['basic', 'enhanced', 'advertorial']

export const TIER_LABEL: Record<EducationTier, string> = {
  basic:       'Basic (free listing)',
  enhanced:    'Enhanced (advertiser)',
  advertorial: 'Full-page advertorial',
}

/** Outreach, shown in the admin list. Not a public field. */
export type OutreachStatus = 'not_contacted' | 'link_sent' | 'submitted' | 'approved'

export const OUTREACH_LABEL: Record<OutreachStatus, string> = {
  not_contacted: 'Not contacted',
  link_sent:     'Link sent',
  submitted:     'Submitted',
  approved:      'Approved',
}

export const STORAGE_BUCKET = 'education-guide'

/** Print ads and advertorial files. Not public. Served only through a token or admin check. */
export const PRIVATE_BUCKET = 'education-guide-private'

export const AD_MAX_BYTES = 25 * 1024 * 1024

export const AD_FILE_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/tiff',
  'image/tif',
])

export const LOGO_MAX_BYTES = 2 * 1024 * 1024
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024
export const PHOTO_MAX_COUNT = 4

export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
])
