// The 2026 InData export was saved so that en dashes, apostrophes, curly
// quotes and bullets all became U+FFFD. The original byte is gone, so the
// repair is contextual. Order matters: a bullet and a quotation mark are
// the same character in this file, and the surrounding text is what
// distinguishes them.

const FFFD = '\uFFFD'

/** Repair one string. Safe to run on text that has no replacement chars. */
export function cleanMojibake(input: string): string {
  let s = input.normalize('NFC')

  // A replacement on both sides of a short title is a curly quote.
  // This runs before the bullet rule: a title at the start of a string
  // would otherwise be eaten as a line-leading bullet.
  s = s.replace(new RegExp(`${FFFD}([A-Z][^${FFFD}\\n]{0,80}?)${FFFD}`, 'g'), '"$1"')

  // Line-leading replacement is a bullet ("• Pre-K2 $7,862").
  s = s.replace(new RegExp(`(^|\\n)[ \\t]*${FFFD}[ \\t]*`, 'g'), '$1• ')

  // "etc." lost its period.
  s = s.replace(new RegExp(`etc${FFFD}`, 'gi'), 'etc.')

  // Letter + replacement + letter is either a possessive ("Mother's")
  // or an em dash ("person—mind").
  s = s.replace(new RegExp(`([A-Za-z])${FFFD}([A-Za-z])`, 'g'), (_m, a: string, b: string) =>
    b.toLowerCase() === 's' ? `${a}'${b}` : `${a}—${b}`,
  )

  // "Scholars' Bowl", "students' academic".
  s = s.replace(new RegExp(`([A-Za-z])${FFFD}(?=\\s)`, 'g'), "$1'")

  // "Non-secular": a replacement jammed against the next word.
  s = s.replace(new RegExp(`([A-Za-z])[ \\t]+${FFFD}(?=[A-Za-z])`, 'g'), '$1-')

  // A replacement sitting at the end of a cell is leftover noise.
  s = s.replace(new RegExp(`${FFFD}(?=$|["'])`, 'g'), '')

  // "K3 – 12th", "grades 1 – 3", "12 months – Kindergarten".
  s = s.replace(new RegExp(`[ \\t]*${FFFD}[ \\t]*`, 'g'), ' – ')

  s = s.replace(new RegExp(FFFD, 'g'), '')
  return s
}

/** Single-line cell: trim, collapse whitespace, repair mojibake. */
export function tidyLine(input: string | null | undefined): string {
  if (!input) return ''
  return cleanMojibake(input)
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Multi-line cell. Keeps paragraph breaks, tidies each line. */
export function tidyBlock(input: string | null | undefined): string {
  if (!input) return ''
  return cleanMojibake(input)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(line => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function emptyToNull(input: string | null | undefined): string | null {
  const v = tidyLine(input)
  return v ? v : null
}

export function blockToNull(input: string | null | undefined): string | null {
  const v = tidyBlock(input)
  return v ? v : null
}

/** "Link on website" is a note, not an address. */
export function parseEmail(input: string | null | undefined): { email: string | null; emailNote: string | null } {
  const v = tidyLine(input)
  if (!v) return { email: null, emailNote: null }
  if (/^link on website$/i.test(v)) return { email: null, emailNote: 'Link on website' }
  return { email: v, emailNote: null }
}

/**
 * Some cells jam a second URL after the website ("school.com http://facebook.com/...").
 * The first token is the website. Anything after it is returned separately so it
 * is not lost and does not blow out the line on a phone.
 */
export function splitWebsite(input: string | null | undefined): { site: string; extra: string | null } {
  const v = tidyLine(input)
  if (!v || /^link on website$/i.test(v)) return { site: '', extra: null }
  const parts = v.split(/\s+/).filter(Boolean)
  return { site: parts[0] ?? '', extra: parts.length > 1 ? parts.slice(1).join(' ') : null }
}

/** Bare domains in the CSV become real links. The print export strips the scheme back off. */
export function websiteHref(input: string | null | undefined): string | null {
  const { site } = splitWebsite(input)
  if (!site) return null
  if (/^https?:\/\//i.test(site)) return site
  return `https://${site.replace(/^\/+/, '')}`
}

/** What InData had in the website column: no scheme. */
export function websiteDisplay(input: string | null | undefined): string | null {
  const href = websiteHref(input)
  if (!href) return null
  try {
    const u = new URL(href)
    const host = u.host.replace(/^www\./, '')
    const path = u.pathname === '/' ? '' : u.pathname
    return `${host}${path}${u.search}` || null
  } catch {
    return tidyLine(input) || null
  }
}

export function normalizeSchoolName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
