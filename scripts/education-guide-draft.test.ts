/**
 * Draft vs submit rules. No database.
 *   npx tsx scripts/education-guide-draft.test.ts
 */

import assert from 'node:assert/strict'
import { toInDataCsv } from '../src/lib/education-guide/csv'
import { EDUCATION_FIELD_LIMITS } from '../src/lib/education-guide/limits'
import { contentFromStored, contentFromSubmission } from '../src/lib/education-guide/model'
import {
  chooseEditSource,
  draftFromPayload,
  parseFormContact,
  readSchoolUpdate,
  schoolFormStatus,
} from '../src/lib/education-guide/progress'

const base = {
  outreach: 'link_sent',
  openedAt: null as string | null,
  draftSavedAt: null as string | null,
  lastSubmittedAt: null as string | null,
  hasPending: false,
}

assert.equal(schoolFormStatus(base), 'not_started')
assert.equal(schoolFormStatus({ ...base, openedAt: '2026-12-08T15:00:00.000Z' }), 'opened')
assert.equal(schoolFormStatus({ ...base, openedAt: '2026-12-08T15:00:00.000Z', draftSavedAt: '2026-12-08T16:00:00.000Z' }), 'draft')
assert.equal(schoolFormStatus({ ...base, openedAt: '2026-12-08T15:00:00.000Z', draftSavedAt: '2026-12-08T18:00:00.000Z' }), 'draft', 'another save is still a draft')

assert.equal(schoolFormStatus({
  ...base,
  outreach: 'submitted',
  openedAt: '2026-12-08T15:00:00.000Z',
  draftSavedAt: '2026-12-08T16:00:00.000Z',
  lastSubmittedAt: '2026-12-08T17:00:00.000Z',
  hasPending: true,
}), 'submitted', 'a draft saved before submit is not the current state')

assert.equal(schoolFormStatus({
  ...base,
  outreach: 'submitted',
  openedAt: '2026-12-08T15:00:00.000Z',
  draftSavedAt: '2026-12-08T18:00:00.000Z',
  lastSubmittedAt: '2026-12-08T17:00:00.000Z',
  hasPending: true,
}), 'draft', 'a save after submit is not a new submission')

assert.equal(schoolFormStatus({
  ...base,
  outreach: 'approved',
  openedAt: '2026-12-08T15:00:00.000Z',
  draftSavedAt: '2026-12-08T16:00:00.000Z',
  lastSubmittedAt: '2026-12-08T17:00:00.000Z',
}), 'approved')

assert.equal(schoolFormStatus({
  ...base,
  outreach: 'approved',
  openedAt: '2026-12-08T15:00:00.000Z',
  draftSavedAt: '2026-12-08T18:00:00.000Z',
  lastSubmittedAt: '2026-12-08T17:00:00.000Z',
}), 'draft', 'a save after approval does not publish')

assert.equal(chooseEditSource({ draftSavedAt: null, lastSubmittedAt: null, hasPending: false }), 'published')
assert.equal(chooseEditSource({ draftSavedAt: '2026-12-08T16:00:00.000Z', lastSubmittedAt: null, hasPending: false }), 'draft')
assert.equal(chooseEditSource({ draftSavedAt: '2026-12-08T16:00:00.000Z', lastSubmittedAt: '2026-12-08T17:00:00.000Z', hasPending: true }), 'pending')
assert.equal(chooseEditSource({ draftSavedAt: '2026-12-08T18:00:00.000Z', lastSubmittedAt: '2026-12-08T17:00:00.000Z', hasPending: true }), 'draft')

const empty = parseFormContact({}, 'draft')
assert.ok(!('error' in empty))
if (!('error' in empty)) {
  assert.equal(empty.contact.name, null)
  assert.equal(empty.contact.email, null)
}
const missing = parseFormContact({ name: 'A', email: 'not-an-email' }, 'submit')
assert.ok('error' in missing)
const ready = parseFormContact({ name: 'Glynn Lott', title: 'Head of School', email: 'Glynn@MaconEast.net', phone: '334-555-0100' }, 'submit')
assert.ok(!('error' in ready))
if (!('error' in ready)) {
  assert.equal(ready.contact.email, 'glynn@maconeast.net')
  assert.equal(ready.contact.title, 'Head of School')
  assert.equal(ready.contact.phone, '334-555-0100')
}

const current = contentFromStored({ name: 'Macon-East Academy', category: 'Independent', mission: 'Old mission' })
const saved = readSchoolUpdate({
  content: { name: '', category: '', mission: 'Rewritten mission' },
  contact: { name: '', email: '' },
}, current, new Set(), '', 'draft')
assert.ok(!('error' in saved), 'a draft does not require a contact')
if (!('error' in saved)) {
  assert.equal(saved.update.content.name, 'Macon-East Academy')
  assert.equal(saved.update.content.category, 'Independent')
  assert.equal(saved.update.content.mission, 'Rewritten mission')
  assert.equal(saved.update.contact.name, null)
}

const sent = readSchoolUpdate({
  content: { name: 'Macon-East Academy', category: 'Independent', mission: 'Rewritten mission' },
  contact: { name: 'Glynn Lott', email: 'glott@maconeast.net', title: 'Head of School' },
}, current, new Set(), '', 'submit')
assert.ok(!('error' in sent))
const blocked = readSchoolUpdate({
  content: { name: 'Macon-East Academy', category: 'Independent' },
  contact: { name: 'Glynn Lott' },
}, current, new Set(), '', 'submit')
assert.ok('error' in blocked, 'submit requires an email')

const restored = draftFromPayload({
  content: { name: 'Macon-East Academy', category: 'Independent', mission: 'Rewritten mission' },
  contact: { name: 'Glynn Lott', email: 'glott@maconeast.net', title: 'Head of School', phone: '334-555-0100' },
  admissions: { name: 'Office', email: null, phone: null },
}, 'School', 'Independent')
assert.ok(restored)
assert.equal(restored?.content.mission, 'Rewritten mission')
assert.equal(restored?.contact.title, 'Head of School')
assert.equal(restored?.contact.phone, '334-555-0100')

const saintJames = '(334) 277.8033 Admisions Number: (334) 273-3021'
assert.equal(saintJames.length, 47)
assert.equal(saintJames.slice(0, 40), '(334) 277.8033 Admisions Number: (334) 2')

const catholicOneLine = 'St. Bede Campus (K3-6): (334) 272-3033 Holy Spirit Campus (K3-6): (334) 649-4404 Middle School (7-8): (334) 272-2465 High School (9-12): (334) 272-7220'
assert.equal(catholicOneLine.slice(0, 40), 'St. Bede Campus (K3-6): (334) 272-3033 H')

const catholic = [
  'St. Bede Campus (K3-6): (334) 272-3033',
  'Holy Spirit Campus (K3-6): (334) 649-4404',
  'Middle School (7-8): (334) 272-2465',
  'High School (9-12): (334) 272-7220',
].join('\n')
assert.ok(catholic.length > 40)

const longPhone = `${catholic} Admissions desk: (334) 555-0199. Call the front office after 3 p.m. for tour times.`
assert.ok(longPhone.length >= 200, `need a 200-character phone, got ${longPhone.length}`)
assert.ok(EDUCATION_FIELD_LIMITS.phone >= 200)

const kept = contentFromSubmission({
  name: 'Montgomery Catholic Preparatory School',
  category: 'Roman Catholic',
  phone: longPhone,
  address: 'St. Bede Elementary Campus\n3850 Atlanta Highway, Montgomery, 36109',
  leadership: 'President: Justin Castanza\nMiddle and High School Principal: Eileen Aaron',
  grade: 'Saint Bede Campus (K3-6), Holy Spirit Campus (K3-6), Middle School Campus (7-8), and High School Campus (9-12).',
  website: 'www.montgomerycatholic.org',
  email: 'Link on website',
}, current, new Set())
assert.equal(kept.error, undefined)
assert.equal(kept.content.phone, longPhone)
assert.ok((kept.content.phone ?? '').length >= 200)
assert.match(kept.content.address ?? '', /St\. Bede Elementary Campus/)
assert.match(kept.content.leadership ?? '', /Justin Castanza/)

const saintJamesSave = readSchoolUpdate({
  content: { name: 'Saint James School', category: 'Protestant', phone: saintJames },
  contact: { name: 'Pat Lee', email: 'pat@stjames.edu', phone: saintJames },
  admissions: { name: 'Admissions', email: 'admissions@stjames.edu', phone: saintJames },
}, current, new Set(), '', 'submit')
assert.ok(!('error' in saintJamesSave))
if (!('error' in saintJamesSave)) {
  assert.equal(saintJamesSave.update.content.phone, saintJames)
  assert.equal(saintJamesSave.update.contact.phone, saintJames)
  assert.equal(saintJamesSave.update.admissions.phone, saintJames)
}

const twoHundred = readSchoolUpdate({
  content: { name: 'Montgomery Catholic Preparatory School', category: 'Roman Catholic', phone: longPhone },
  contact: { name: 'Pat Lee', email: 'pat@catholic.edu', phone: longPhone },
  admissions: { phone: longPhone },
}, current, new Set(), '', 'draft')
assert.ok(!('error' in twoHundred), 'a 200-character phone saves on draft')
if (!('error' in twoHundred)) {
  assert.equal(twoHundred.update.content.phone, longPhone)
  assert.equal(twoHundred.update.contact.phone, longPhone)
  assert.equal(twoHundred.update.admissions.phone, longPhone)
}

const tooLong = '9'.repeat(EDUCATION_FIELD_LIMITS.phone + 1)
const blockedPhone = readSchoolUpdate({
  content: { name: 'Saint James School', category: 'Protestant', phone: tooLong },
  contact: { name: 'Pat Lee', email: 'pat@stjames.edu' },
}, current, new Set(), '', 'submit')
assert.ok('error' in blockedPhone)
if ('error' in blockedPhone) {
  assert.match(blockedPhone.error, /Phone is limited to/)
  assert.doesNotMatch(blockedPhone.error, /slice/)
}

const csv = toInDataCsv([{
  tier: 'basic',
  displayOrder: 1,
  content: kept.content,
}])
assert.match(csv, /St\. Bede Campus \(K3-6\): \(334\) 272-3033/)
assert.match(csv, /High School \(9-12\): \(334\) 272-7220/)
assert.match(csv, /Admissions desk: \(334\) 555-0199/)

console.log('education guide draft tests passed')
