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

export const REVIEW_FLAGS = ['ad_change', 'advertorial_change', 'interest_new', 'interest_upgrade'] as const
export type ReviewFlag = typeof REVIEW_FLAGS[number]

export const FLAG_LABEL: Record<ReviewFlag, string> = {
  ad_change: 'Ad change requested',
  advertorial_change: 'Advertorial change requested',
  interest_new: 'Interested in advertising',
  interest_upgrade: 'Interested in an upgrade',
}

export interface SalesPitch {
  modalTitle: string
  modalBody: string
  callout: string
  advertiserModalTitle: string
  advertiserModalBody: string
  advertiserCallout: string
}

/** Shown when a brand has not written its own pitch yet. Jason replaces this. */
export const PLACEHOLDER_PITCH: SalesPitch = {
  modalTitle: 'PLACEHOLDER — A bigger presence in the Education Guide',
  modalBody: 'PLACEHOLDER — Your free listing is included. Schools that advertise can add a logo, a photo, a highlighted open house, featured placement in the section, and a web spotlight. A full-page advertorial is also available: you send the write-up and photos, and we lay it out, or you can supply the page. Jason will replace this wording.',
  callout: 'PLACEHOLDER — Want a logo, photo, and featured placement? Tell us you are interested. No prices on this form.',
  advertiserModalTitle: 'PLACEHOLDER — Renew or step up this year',
  advertiserModalBody: 'PLACEHOLDER — You already have a paid presence. You can renew the enhanced listing (logo, photo, highlighted open house, featured placement, web spotlight) or add a full-page advertorial. Send the write-up and photos and we will lay it out, or supply the finished page. Jason will replace this wording.',
  advertiserCallout: 'PLACEHOLDER — Ready to renew or add a full-page advertorial? Tell us you are interested. No prices on this form.',
}

export function pitchFromStored(raw: unknown): SalesPitch | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const str = (k: string) => typeof o[k] === 'string' && o[k].trim() ? (o[k] as string).trim() : null
  const modalTitle = str('modalTitle')
  const modalBody = str('modalBody')
  const callout = str('callout')
  if (!modalTitle || !modalBody || !callout) return null
  return {
    modalTitle,
    modalBody,
    callout,
    advertiserModalTitle: str('advertiserModalTitle') ?? modalTitle,
    advertiserModalBody: str('advertiserModalBody') ?? modalBody,
    advertiserCallout: str('advertiserCallout') ?? callout,
  }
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
