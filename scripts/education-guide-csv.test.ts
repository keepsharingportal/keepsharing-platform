/**
 * Parser and InData export checks. No database.
 *   npx tsx scripts/education-guide-csv.test.ts
 */

import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { parseEducationCsv, toInDataCsv } from '../src/lib/education-guide/csv'
import { filterSchools } from '../src/lib/education-guide/filter'
import { flagsForSubmission, parseLead } from '../src/lib/education-guide/materials'
import { cleanMojibake } from '../src/lib/education-guide/text'
import type { EducationSchool } from '../src/lib/education-guide/model'

const file = readFileSync('data/education-guide/RRP-Education-Guide-2026-InData.csv', 'utf8')
const rows = parseEducationCsv(file, 'AL')

assert.equal(rows.length, 42, '42 schools')

const blob = JSON.stringify(rows)
assert.equal(blob.includes('\uFFFD'), false, 'no replacement characters left')
assert.equal(cleanMojibake('Mother\uFFFDs Day'), "Mother's Day")
assert.equal(cleanMojibake('K3 \uFFFD 12th'), 'K3 – 12th')
assert.equal(cleanMojibake('Scholars\uFFFD Bowl'), "Scholars' Bowl")
assert.equal(cleanMojibake('\uFFFDK-View\uFFFD'), '"K-View"')
assert.equal(cleanMojibake('Non \uFFFDsecular'), 'Non-secular')
assert.equal(cleanMojibake('person\uFFFDmind'), 'person—mind')

const macon = rows.find(r => r.content.name === 'Macon-East Academy')
assert.ok(macon)
assert.equal(macon.tier, 'enhanced')
assert.match(macon.content.grade ?? '', /K3 – 12th/)
assert.match(macon.content.description ?? '', /Scholars' Bowl/)
assert.match(macon.content.other ?? '', /Mother's Day Out/)
assert.equal(macon.content.category, 'Independent')

const second = rows[1]
assert.equal(second.content.category, 'Independent', 'category carries forward')

const aims = rows.filter(r => r.content.name === 'AIM Academy')
assert.equal(aims.length, 2)
assert.notEqual(aims[0].content.city, aims[1].content.city)
assert.ok(aims.every(r => r.duplicateNote))

for (const name of ['Eastwood Christian School', 'Evangel Christian Academy', 'New Hope Academy']) {
  const group = rows.filter(r => r.content.name === name)
  assert.equal(group.length, 2, name)
  assert.ok(group.every(r => r.duplicateNote), name)
}

const link = rows.find(r => r.content.emailNote === 'Link on website')
assert.ok(link, 'link-on-website email preserved as a note')
assert.equal(link.content.email, null)

const rra = rows.find(r => r.content.name === 'River Region Academy')
assert.ok(rra)
assert.equal(rra.content.websiteDisplay, 'riverregionacademy.com')
assert.match(rra.content.other ?? '', /facebook\.com/)

const homeschool = rows.find(r => r.content.name === 'Classical Conversations')
assert.ok(homeschool)
assert.equal(homeschool.content.category, 'Homeschools')
assert.equal(homeschool.tier, 'basic')

const csv = toInDataCsv(rows.map(r => ({ tier: r.tier, content: r.content, displayOrder: r.sourceRow })))
const header = csv.split('\r\n')[0]
assert.equal(header, 'advertiser,category,business,address,city ,zip,phone,website,email,leadership,grade,mission,extracurricula,description,other')
assert.match(csv.split('\r\n')[1], /^a,Independent,AIM Academy,/)
const lines = csv.trim().split('\r\n')
assert.equal(lines.length, 43)
const secondLine = lines[2]
assert.match(secondLine, /^a,,Macon-East Academy,/, 'category blank after the first row of a section')
assert.doesNotMatch(csv, /\uFFFD/)

const asSchools: EducationSchool[] = rows.map((row, index) => ({
  ...row.content,
  id: String(index),
  market: 'rrp',
  tier: row.tier,
  displayOrder: row.sourceRow,
  published: false,
}))
const montgomery = filterSchools(asSchools, { category: 'all', city: 'Montgomery', grade: 'all', chooseAct: false })
assert.ok(montgomery.length > 0 && montgomery.length < asSchools.length)
assert.ok(montgomery.every(s => s.city === 'Montgomery'))
assert.equal(filterSchools(asSchools, { category: 'all', city: 'all', grade: 'all', chooseAct: true }).length, 0)
const homeschoolOnly = filterSchools(asSchools, { category: 'Homeschools', city: 'all', grade: 'all', chooseAct: false })
assert.ok(homeschoolOnly.length > 0)
assert.ok(homeschoolOnly.every(s => s.category === 'Homeschools'))

assert.deepEqual(flagsForSubmission({
  ad: { decision: 'changes', note: 'Crop the logo', replacementPath: null, replacementName: null },
  advertorial: { decision: 'approve', note: null, replacementPath: null, replacementName: null },
  interest: { interested: true, preferredContact: 'pat@school.edu' },
}, true), ['ad_change', 'interest_upgrade'])

assert.deepEqual(flagsForSubmission({
  ad: null,
  advertorial: { decision: 'changes', note: 'New photos', replacementPath: null, replacementName: null },
  interest: null,
}, false), ['advertorial_change'])

const goodLead = parseLead({
  contactName: 'Glynn Lott',
  email: 'Glott@Example.com',
  interests: ['featured_listing', 'not_sure'],
  title: 'Headmaster',
})
assert.ok(!('error' in goodLead))
if (!('error' in goodLead)) assert.equal(goodLead.lead.email, 'glott@example.com')
const shortName = parseLead({ contactName: 'A', email: 'a@b.com', interests: ['featured_listing'] })
assert.ok('error' in shortName && shortName.error === 'Add your name.')
const badEmail = parseLead({ contactName: 'Ann Lee', email: 'not-an-email', interests: ['display_ad'] })
assert.ok('error' in badEmail && badEmail.error === 'Add a real email address.')
const noInterest = parseLead({ contactName: 'Ann Lee', email: 'ann@school.edu', interests: [] })
assert.ok('error' in noInterest && noInterest.error === 'Choose at least one option.')

console.log('education guide csv tests passed')
