/**
 * Publisher alert for a successful Submit. No database and no mail.
 *   npx tsx scripts/education-guide-submit-alert.test.ts
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { publicUrl } from '../src/lib/markets'
import { SUBMIT_ALERT_TO, formatSubmittedAt, submitAlert } from '../src/lib/education-guide/submit-alert'

const reviewUrl = publicUrl('/admin/education-guide/listing-1', 'rrp')
assert.equal(reviewUrl, 'https://www.riverregionparents.com/admin/education-guide/listing-1')

const alert = submitAlert({
  schoolName: 'Macon-East Academy',
  listingId: 'listing-1',
  market: 'rrp',
  contact: {
    name: 'Glynn Lott',
    title: 'Head of School',
    email: 'glott@maconeast.net',
    phone: '334-555-0100',
  },
  submittedAt: '2026-12-08T23:06:00.000Z',
  reviewUrl,
})

assert.equal(alert.email.to, SUBMIT_ALERT_TO)
assert.equal(alert.email.to, 'jason@riverregionparents.com')
assert.equal(alert.email.replyTo, 'glott@maconeast.net')
assert.equal(alert.email.subject, 'Education Guide update: Macon-East Academy')
assert.match(alert.email.html, /Macon-East Academy/)
assert.match(alert.email.html, /Glynn Lott/)
assert.match(alert.email.html, /Head of School/)
assert.match(alert.email.html, /glott@maconeast\.net/)
assert.match(alert.email.html, /334-555-0100/)
assert.match(alert.email.html, /Dec 8, 2026, 5:06 PM CT/)
assert.match(alert.email.html, /https:\/\/www\.riverregionparents\.com\/admin\/education-guide\/listing-1/)
assert.equal(formatSubmittedAt('2026-12-08T23:06:00.000Z'), 'Dec 8, 2026, 5:06 PM CT')

assert.equal(alert.notification.type, 'education_guide_submitted')
assert.equal(alert.notification.urgency, 'incoming')
assert.equal(alert.notification.publication, 'RRP')
assert.match(alert.notification.title, /Macon-East Academy/)
assert.match(alert.notification.body, /Glynn Lott/)
assert.equal(alert.notification.metadata.reviewUrl, reviewUrl)

const escaped = submitAlert({
  schoolName: 'School <script>',
  listingId: 'listing-1',
  market: 'rrp',
  contact: { name: 'A & B', title: null, email: 'a@school.edu', phone: null },
  submittedAt: '2026-12-08T23:06:00.000Z',
  reviewUrl,
})
assert.match(escaped.email.html, /School &lt;script&gt;/)
assert.match(escaped.email.html, /A &amp; B/)
assert.match(escaped.email.html, /Title: —/)
assert.match(escaped.email.html, /Phone: —/)
assert.doesNotMatch(escaped.email.html, /<script>/)

const draft = readFileSync('src/app/api/education-guide/draft/route.ts', 'utf8')
assert.equal(draft.includes('submitAlert'), false, 'a draft save does not alert')
assert.equal(draft.includes('notifications'), false)
assert.equal(draft.includes('RESEND'), false)

const submit = readFileSync('src/app/api/education-guide/submit/route.ts', 'utf8')
const failedSave = submit.indexOf('The update could not be saved')
const alertCall = submit.indexOf('submitAlert(')
assert.ok(failedSave > 0 && alertCall > failedSave, 'the alert runs only after the submission is saved')

console.log('education guide submit alert tests passed')
