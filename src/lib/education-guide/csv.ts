import { parse } from 'csv-parse/sync'
import { EDUCATION_CATEGORY_ORDER, categoryRank, type EducationTier } from './constants'
import type { EducationContent } from './model'
import { blankContent } from './model'
import {
  blockToNull, emptyToNull, normalizeSchoolName, parseEmail,
  splitWebsite, tidyLine, websiteDisplay, websiteHref,
} from './text'

export interface ParsedSchoolRow {
  sourceRow: number
  tier: EducationTier
  content: EducationContent
  duplicateNote: string | null
}

const HEADER = [
  'advertiser', 'category', 'business', 'address', 'city ', 'zip', 'phone',
  'website', 'email', 'leadership', 'grade', 'mission', 'extracurricula',
  'description', 'other',
] as const

function cell(row: string[], index: number): string {
  return row[index] ?? ''
}

/**
 * Parse the InData export. Category is filled only on the first row of a
 * section and carries forward. Same-name rows are flagged and kept.
 */
export function parseEducationCsv(text: string, state = 'AL'): ParsedSchoolRow[] {
  const table = parse(text, {
    relax_quotes: true,
    relax_column_count: true,
    skip_empty_lines: true,
    bom: true,
  }) as string[][]

  if (table.length < 2) return []

  let category = ''
  const rows: ParsedSchoolRow[] = []

  for (let i = 1; i < table.length; i++) {
    const row = table[i]
    const section = tidyLine(cell(row, 1))
    if (section) category = section
    const name = tidyLine(cell(row, 2))
    if (!name || !category) continue

    const advertiser = tidyLine(cell(row, 0)).toLowerCase() === 'a'
    const email = parseEmail(cell(row, 8))
    const websiteRaw = tidyLine(cell(row, 7))
    const extraSite = splitWebsite(websiteRaw).extra
    const other = [blockToNull(cell(row, 14)), extraSite].filter(Boolean).join('\n\n') || null
    const content = blankContent({
      name,
      category,
      address: emptyToNull(cell(row, 3)),
      city: emptyToNull(cell(row, 4)),
      state,
      zip: emptyToNull(cell(row, 5)),
      phone: emptyToNull(cell(row, 6)),
      website: websiteHref(websiteRaw),
      websiteDisplay: websiteDisplay(websiteRaw),
      email: email.email,
      emailNote: email.emailNote,
      leadership: emptyToNull(cell(row, 9)),
      grade: emptyToNull(cell(row, 10)),
      mission: blockToNull(cell(row, 11)),
      extracurricular: blockToNull(cell(row, 12)),
      description: blockToNull(cell(row, 13)),
      other,
    })

    rows.push({
      sourceRow: i + 1,
      tier: advertiser ? 'enhanced' : 'basic',
      content,
      duplicateNote: null,
    })
  }

  flagDuplicates(rows)
  return rows
}

function flagDuplicates(rows: ParsedSchoolRow[]) {
  const groups = new Map<string, number[]>()
  rows.forEach((row, index) => {
    const key = normalizeSchoolName(row.content.name)
    const list = groups.get(key) ?? []
    list.push(index)
    groups.set(key, list)
  })
  for (const indexes of groups.values()) {
    if (indexes.length < 2) continue
    for (const index of indexes) {
      const others = indexes
        .filter(i => i !== index)
        .map(i => {
          const other = rows[i]
          const where = [other.content.category, other.content.city].filter(Boolean).join(', ')
          return `row ${other.sourceRow}${where ? ` (${where})` : ''}`
        })
      rows[index].duplicateNote =
        `Same name as ${others.join('; ')}. Kept as its own listing and not merged.`
    }
  }
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

/**
 * InData column layout. `city ` keeps the trailing space from the source
 * header — the layout file maps on that header. Category is written only
 * on the first row of each section. Advertisers are the letter a.
 */
export function toInDataCsv(schools: Array<{ tier: EducationTier; content: EducationContent; displayOrder: number }>): string {
  const order = new Map<string, number>(EDUCATION_CATEGORY_ORDER.map((name, i) => [name, i]))
  const sorted = [...schools].sort((a, b) => {
    const ca = order.get(a.content.category) ?? 99
    const cb = order.get(b.content.category) ?? 99
    if (ca !== cb) return ca - cb
    if (a.content.category !== b.content.category) return a.content.category.localeCompare(b.content.category)
    if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder
    return a.content.name.localeCompare(b.content.name)
  })

  const lines = [HEADER.join(',')]
  let previous = ''
  for (const school of sorted) {
    const c = school.content
    const first = c.category !== previous
    previous = c.category
    const values = [
      school.tier === 'basic' ? '' : 'a',
      first ? c.category : '',
      c.name,
      c.address ?? '',
      c.city ?? '',
      c.zip ?? '',
      c.phone ?? '',
      c.websiteDisplay ?? '',
      c.emailNote ?? c.email ?? '',
      c.leadership ?? '',
      c.grade ?? '',
      c.mission ?? '',
      c.extracurricular ?? '',
      c.description ?? '',
      c.other ?? '',
    ]
    lines.push(values.map(csvEscape).join(','))
  }
  return lines.join('\r\n') + '\r\n'
}

export { categoryRank }
