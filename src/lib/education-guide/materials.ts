// Ad files, advertorial files, and the sales-pitch interest that ride
// along on a school submission. None of this is public guide copy.

export type MaterialDecision = 'approve' | 'changes'

export interface MaterialResponse {
  decision: MaterialDecision
  note: string | null
  replacementPath: string | null
  replacementName: string | null
}

export interface PitchInterest {
  interested: boolean
  preferredContact: string | null
}

export interface SubmissionExtras {
  ad: MaterialResponse | null
  advertorial: MaterialResponse | null
  interest: PitchInterest | null
}

export const REVIEW_FLAGS = ['ad_change', 'advertorial_change', 'interest_new', 'interest_upgrade', 'advertising_lead'] as const
export type ReviewFlag = typeof REVIEW_FLAGS[number]

export const FLAG_LABEL: Record<ReviewFlag, string> = {
  ad_change: 'Ad change requested',
  advertorial_change: 'Advertorial change requested',
  interest_new: 'Interested in advertising',
  interest_upgrade: 'Interested in an upgrade',
  advertising_lead: 'Advertising lead',
}

export interface SalesPitch {
  /** Full-width image. Empty means the on-brand graphic with no words in it. */
  graphicUrl: string | null
  headline: string
  body: string
  callout: string
}

export const RRP_HEADLINE = 'Make Your School a VIP in the Education Issue and Private School Guide'

export const RRP_BODY = 'Every January, River Region parents start the big decision about where their child will learn next year, and they use our Education Issue to choose which schools to visit. VIP schools stand out with their logo, a photo and open house dates up front, plus the option of a full-page story told in their own words. Leave your info and we\'ll reach out with options.'

/** Other brands. Same offer, no River Region wording. */
export const NEUTRAL_BODY = 'Every January, local parents start the big decision about where their child will learn next year, and they use our Education Issue to choose which schools to visit. VIP schools stand out with their logo, a photo and open house dates up front, plus the option of a full-page story told in their own words. Leave your info and we\'ll reach out with options.'

export const PITCH_CALLOUT = 'VIP schools are seen first when families choose where to visit. Leave your info and we\'ll reach out with options.'

export function fallbackPitch(market: string): SalesPitch {
  return {
    graphicUrl: null,
    headline: RRP_HEADLINE,
    body: market === 'rrp' ? RRP_BODY : NEUTRAL_BODY,
    callout: PITCH_CALLOUT,
  }
}

export function pitchFromStored(raw: unknown): SalesPitch | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const str = (k: string) => typeof o[k] === 'string' && (o[k] as string).trim() ? (o[k] as string).trim() : null
  const headline = str('headline') ?? str('modalTitle')
  const body = str('body') ?? str('modalBody')
  const callout = str('callout')
  if (!headline || !body || !callout) return null
  return { graphicUrl: str('graphicUrl'), headline, body, callout }
}

export const LEAD_INTERESTS = [
  { id: 'featured_listing', label: 'Featured listing' },
  { id: 'full_page_advertorial', label: 'Full-page advertorial' },
  { id: 'display_ad', label: 'Display ad' },
  { id: 'not_sure', label: 'Not sure — show me options' },
] as const

export type LeadInterest = typeof LEAD_INTERESTS[number]['id']

const INTEREST_IDS = new Set<string>(LEAD_INTERESTS.map(item => item.id))

export function interestLabel(id: string): string {
  return LEAD_INTERESTS.find(item => item.id === id)?.label ?? id
}

export interface EducationLeadInput {
  contactName: string
  title: string | null
  email: string
  phone: string | null
  interests: LeadInterest[]
  notes: string | null
}

export function parseLead(raw: unknown): { lead: EducationLeadInput } | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: 'Missing lead' }
  const o = raw as Record<string, unknown>
  const contactName = typeof o.contactName === 'string' ? o.contactName.trim() : ''
  const email = typeof o.email === 'string' ? o.email.trim().toLowerCase() : ''
  const title = typeof o.title === 'string' && o.title.trim() ? o.title.trim().slice(0, 120) : null
  const phone = typeof o.phone === 'string' && o.phone.trim() ? o.phone.trim().slice(0, 40) : null
  const notes = typeof o.notes === 'string' && o.notes.trim() ? o.notes.trim().slice(0, 2000) : null
  if (contactName.length < 2) return { error: 'Add your name.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Add a real email address.' }
  if (!Array.isArray(o.interests)) return { error: 'Choose at least one option.' }
  const interests = [...new Set(o.interests.filter((id): id is LeadInterest => typeof id === 'string' && INTEREST_IDS.has(id)))]
  if (interests.length === 0) return { error: 'Choose at least one option.' }
  return { lead: { contactName: contactName.slice(0, 120), title, email, phone, interests, notes } }
}

function clip(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return v ? v.slice(0, max) : null
}

export function materialFromRaw(raw: unknown, allowedPrefix: string): MaterialResponse | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const decision = o.decision === 'changes' ? 'changes' : o.decision === 'approve' ? 'approve' : null
  if (!decision) return null
  const path = clip(o.replacementPath, 300)
  const safePath = path && path.startsWith(allowedPrefix) && !path.includes('..') ? path : null
  return {
    decision,
    note: decision === 'changes' ? clip(o.note, 2000) : null,
    replacementPath: decision === 'changes' ? safePath : null,
    replacementName: decision === 'changes' ? clip(o.replacementName, 200) : null,
  }
}

export function interestFromRaw(raw: unknown): PitchInterest | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.interested !== true) return null
  return { interested: true, preferredContact: clip(o.preferredContact, 200) }
}

export function extrasFromPayload(raw: unknown, allowedPrefix: string): SubmissionExtras {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const materials = o.materials && typeof o.materials === 'object' ? o.materials as Record<string, unknown> : {}
  return {
    ad: materialFromRaw(materials.ad, allowedPrefix),
    advertorial: materialFromRaw(materials.advertorial, allowedPrefix),
    interest: interestFromRaw(o.interest),
  }
}

/** Flags staff use to route the submission. Ad corrections are for the designer. */
export function flagsForSubmission(extras: SubmissionExtras, isAdvertiser: boolean): ReviewFlag[] {
  const flags: ReviewFlag[] = []
  if (extras.ad?.decision === 'changes') flags.push('ad_change')
  if (extras.advertorial?.decision === 'changes') flags.push('advertorial_change')
  if (extras.interest?.interested) flags.push(isAdvertiser ? 'interest_upgrade' : 'interest_new')
  return flags
}

export function replacementPrefix(market: string, listingId: string): string {
  return `${market}/${listingId}/replacements/`
}
