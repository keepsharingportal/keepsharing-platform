// Form progress for the private school update link. A saved draft is not a
// submission and it does not publish. Pure functions so the rules can be
// tested without a database.

import { EDUCATION_FIELD_LIMITS, overLimitError } from './limits'
import { extrasFromPayload, type SubmissionExtras } from './materials'
import { contentFromStored, contentFromSubmission, type EducationContent, type PrivateContact } from './model'

export type SchoolFormStatus = 'not_started' | 'opened' | 'draft' | 'submitted' | 'approved'

export const FORM_STATUS_LABEL: Record<SchoolFormStatus, string> = {
  not_started: 'Not started',
  opened: 'Opened',
  draft: 'Saved draft',
  submitted: 'Submitted',
  approved: 'Approved',
}

/** Saves from one school in an hour. Higher than the submit cap on purpose. */
export const DRAFT_SAVES_PER_HOUR = 60

/** Per-IP per-minute cap. Submit stays at 8. */
export const DRAFT_SAVES_PER_MINUTE = 30

export interface FormContact {
  name: string | null
  title: string | null
  email: string | null
  phone: string | null
}

export const EMPTY_CONTACT: FormContact = { name: null, title: null, email: null, phone: null }

export function schoolFormStatus(input: {
  outreach: string
  openedAt: string | null
  draftSavedAt: string | null
  lastSubmittedAt: string | null
  hasPending: boolean
}): SchoolFormStatus {
  const newerDraft = Boolean(
    input.draftSavedAt && (!input.lastSubmittedAt || input.draftSavedAt > input.lastSubmittedAt),
  )
  if (newerDraft) return 'draft'
  if (input.outreach === 'approved') return 'approved'
  if (input.hasPending || input.outreach === 'submitted') return 'submitted'
  if (input.draftSavedAt) return 'draft'
  if (input.openedAt) return 'opened'
  return 'not_started'
}

/** What the private link should show. A newer draft wins over a submission. */
export function chooseEditSource(input: {
  draftSavedAt: string | null
  lastSubmittedAt: string | null
  hasPending: boolean
}): 'draft' | 'pending' | 'published' {
  if (input.draftSavedAt && (!input.lastSubmittedAt || input.draftSavedAt > input.lastSubmittedAt)) return 'draft'
  if (input.hasPending) return 'pending'
  return 'published'
}

function clip(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function parseFormContact(raw: unknown, mode: 'draft' | 'submit'): { contact: FormContact } | { error: string } {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const name = clip(o.name)
  const title = clip(o.title)
  const email = clip(o.email)?.toLowerCase() ?? null
  const phone = clip(o.phone)
  if (mode === 'submit') {
    if (!name || name.length < 2 || !email || !EMAIL.test(email)) {
      return { error: 'Add your name and a real email so we know who sent this.' }
    }
  }
  return { contact: { name, title, email, phone } }
}

function parseAdmissions(raw: unknown): PrivateContact {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  return { name: clip(o.name), email: clip(o.email), phone: clip(o.phone) }
}

function contactLimitError(contact: FormContact, admissions: PrivateContact): string | null {
  return overLimitError([
    { label: 'Your name', value: contact.name, max: EDUCATION_FIELD_LIMITS.contactName },
    { label: 'Title', value: contact.title, max: EDUCATION_FIELD_LIMITS.contactTitle },
    { label: 'Your email', value: contact.email, max: EDUCATION_FIELD_LIMITS.contactEmail },
    { label: 'Your phone', value: contact.phone, max: EDUCATION_FIELD_LIMITS.contactPhone },
    { label: 'Admissions contact name', value: admissions.name, max: EDUCATION_FIELD_LIMITS.admissionsName },
    { label: 'Admissions contact email', value: admissions.email, max: EDUCATION_FIELD_LIMITS.admissionsEmail },
    { label: 'Admissions contact phone', value: admissions.phone, max: EDUCATION_FIELD_LIMITS.admissionsPhone },
  ])
}

export interface SchoolUpdate {
  content: EducationContent
  admissions: PrivateContact
  contact: FormContact
  extras: SubmissionExtras
}

/**
 * Read a save or a submit. A draft may omit the contact and may leave the
 * school name blank (the stored name is kept). Submit still requires a name
 * and a real email. Neither path publishes.
 */
export function readSchoolUpdate(
  body: unknown,
  current: EducationContent,
  allowedImages: Set<string>,
  replacementPrefix: string,
  mode: 'draft' | 'submit',
): { update: SchoolUpdate } | { error: string } {
  const o = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  let rawContent = o.content
  if (mode === 'draft' && (!rawContent || typeof rawContent !== 'object')) {
    rawContent = { name: current.name, category: current.category }
  }
  if (mode === 'draft' && rawContent && typeof rawContent === 'object') {
    const filled = { ...(rawContent as Record<string, unknown>) }
    if (typeof filled.name !== 'string' || !filled.name.trim()) filled.name = current.name
    if (typeof filled.category !== 'string' || !filled.category.trim()) filled.category = current.category
    rawContent = filled
  }
  const parsed = contentFromSubmission(rawContent, current, allowedImages)
  if (parsed.error) return { error: parsed.error }
  const contact = parseFormContact(o.contact, mode)
  if ('error' in contact) return contact
  const admissions = parseAdmissions(o.admissions)
  const lengthError = contactLimitError(contact.contact, admissions)
  if (lengthError) return { error: lengthError }
  return {
    update: {
      content: parsed.content,
      admissions,
      contact: contact.contact,
      extras: extrasFromPayload(o, replacementPrefix),
    },
  }
}

export function draftFromPayload(
  raw: unknown,
  fallbackName: string,
  fallbackCategory: string,
): SchoolUpdate | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const contact = parseFormContact(o.contact, 'draft')
  if ('error' in contact) return null
  return {
    content: contentFromStored(o.content, fallbackName, fallbackCategory),
    admissions: parseAdmissions(o.admissions),
    contact: contact.contact,
    extras: extrasFromPayload({ materials: o.materials }, ''),
  }
}
