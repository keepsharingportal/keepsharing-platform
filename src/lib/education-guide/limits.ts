// Caps for the private school update form. Last year's InData file already
// has phones, addresses, and leadership lines longer than the old 40- and
// 300-character cuts, so these limits leave room for campus lists and notes.
// The parser rejects anything over the cap. It does not slice the answer.

export const EDUCATION_FIELD_LIMITS = {
  name: 200,
  category: 80,
  address: 500,
  city: 80,
  state: 40,
  zip: 16,
  phone: 500,
  website: 500,
  email: 254,
  leadership: 800,
  grade: 500,
  mission: 4000,
  extracurricular: 4000,
  description: 8000,
  other: 4000,
  tuitionRange: 500,
  applicationDeadlines: 800,
  beforeAfterCare: 500,
  transportation: 500,
  classSize: 200,
  studentTeacherRatio: 200,
  accreditation: 500,
  learningSupport: 2000,
  logoUrl: 500,
  openHouseNote: 500,
  contactName: 120,
  contactTitle: 120,
  contactEmail: 254,
  contactPhone: 500,
  admissionsName: 120,
  admissionsEmail: 254,
  admissionsPhone: 500,
} as const

export function tooLongMessage(label: string, length: number, max: number): string {
  return `${label} is limited to ${max} characters (${length} entered). Shorten it and try again.`
}

export function overLimitError(
  fields: Array<{ label: string; value: string | null | undefined; max: number }>,
): string | null {
  for (const field of fields) {
    const length = field.value?.trim().length ?? 0
    if (length > field.max) return tooLongMessage(field.label, length, field.max)
  }
  return null
}
