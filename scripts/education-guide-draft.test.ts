/**
 * Draft vs submit rules. No database.
 *   npx tsx scripts/education-guide-draft.test.ts
 */

import assert from 'node:assert/strict'
import { contentFromStored } from '../src/lib/education-guide/model'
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

console.log('education guide draft tests passed')
