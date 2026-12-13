import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  COMMUNITY_BURST_MAX,
  COMMUNITY_MAX_FORM_AGE_MS,
  COMMUNITY_MIN_SUBMIT_MS,
  checkCommunityFormTiming,
  communityGuardEffects,
  guardCommunitySubmission,
  isBotGibberish,
  issueCommunityFormToken,
  minuteBurstKeys,
  normalizeBurstEmail,
  observeCommunityBurst,
  reserveCommunityBurstSlot,
  screenCommunitySubmission,
  spamTextsFromSubmission,
  validInet,
  type CommunityBurstSnapshot,
  type CommunityBurstStore,
} from '@/lib/submissions/community-spam'

const SECRET = 'test-secret-value-0123456789'
const ROOT = path.resolve(import.meta.dirname, '..')

function memoryStore(snapshot: CommunityBurstSnapshot, bumpResult: boolean | null = true): CommunityBurstStore & { bumps: string[] } {
  return {
    bumps: [],
    async countRecent() { return snapshot },
    async bump(key) {
      this.bumps.push(key)
      return bumpResult
    },
  }
}

function allowedScreen(now: number) {
  return screenCommunitySubmission({
    honeypot: '',
    token: issueCommunityFormToken(now - 60_000, SECRET),
    now,
    secret: SECRET,
    texts: spamTextsFromSubmission({
      submitterName: 'Jane Smith',
      submitterEmail: 'jane.smith@gmail.com',
      nomineeFirstName: 'DeAnne',
      nomineeLastName: "O'Brien",
      nomineeContactName: 'Mary-Jane Watson',
      textFieldValues: ['Eastwood Elementary', 'River Region Pediatrics'],
    }),
  })
}

test('a legitimate submission passes and may insert and notify', () => {
  const now = 1_700_000_060_000
  const screen = allowedScreen(now)
  assert.equal(screen.outcome, 'allow')
  const guard = guardCommunitySubmission({ screen, identical: false, burst: 'allow' })
  assert.deepEqual(communityGuardEffects(guard), { insert: true, notify: true })
  assert.equal(guard.action, 'insert')

  // A tab left open for hours is still legitimate.
  const opened = now - 6 * 60 * 60 * 1000
  assert.equal(checkCommunityFormTiming(issueCommunityFormToken(opened, SECRET), now, SECRET), 'ok')
  // Exactly at the minimum is allowed. "Under 3 seconds" is not.
  assert.equal(
    checkCommunityFormTiming(issueCommunityFormToken(now - COMMUNITY_MIN_SUBMIT_MS, SECRET), now, SECRET),
    'ok',
  )
})

test('a filled honeypot is silently blocked with no insert and no email', () => {
  const now = 1_700_000_060_000
  for (const honeypot of ['https://spam.example', '  bot  ']) {
    const screen = screenCommunitySubmission({
      honeypot,
      token: issueCommunityFormToken(now - 60_000, SECRET),
      now,
      secret: SECRET,
      texts: ['Jane Smith'],
    })
    assert.deepEqual(screen, { outcome: 'silent', reason: 'honeypot' })
    const guard = guardCommunitySubmission({ screen, identical: false, burst: 'allow' })
    assert.equal(guard.action, 'thank')
    if (guard.action === 'thank') assert.equal(guard.reason, 'honeypot')
    assert.deepEqual(communityGuardEffects(guard), { insert: false, notify: false })
  }
})

test('a submission that arrives in under 3 seconds is blocked', () => {
  const now = 1_700_000_060_000
  const screen = screenCommunitySubmission({
    honeypot: '',
    token: issueCommunityFormToken(now - (COMMUNITY_MIN_SUBMIT_MS - 1), SECRET),
    now,
    secret: SECRET,
    texts: ['Jane Smith', 'Montgomery'],
  })
  const guard = guardCommunitySubmission({ screen, identical: false, burst: 'allow' })
  assert.equal(guard.action, 'error')
  if (guard.action === 'error') assert.equal(guard.reason, 'too_fast')
  assert.deepEqual(communityGuardEffects(guard), { insert: false, notify: false })

  // A future timestamp (clock skew, or a bot minting "now") is also too fast.
  const future = screenCommunitySubmission({
    honeypot: '',
    token: issueCommunityFormToken(now + 5_000, SECRET),
    now,
    secret: SECRET,
    texts: ['Jane Smith'],
  })
  assert.equal(future.outcome, 'reject')
  if (future.outcome === 'reject') assert.equal(future.reason, 'too_fast')

  const weekLater = now + COMMUNITY_MAX_FORM_AGE_MS + 1
  assert.equal(
    checkCommunityFormTiming(issueCommunityFormToken(now, SECRET), weekLater, SECRET),
    'stale',
  )
  const tampered = issueCommunityFormToken(now - 60_000, SECRET).replace(/.$/, c => c === 'a' ? 'b' : 'a')
  assert.equal(checkCommunityFormTiming(tampered, now, SECRET), 'invalid')
  assert.equal(checkCommunityFormTiming(issueCommunityFormToken(now - 60_000, SECRET), now, 'other-secret-value-0123456789'), 'invalid')
})

test('a rapid burst from the same IP or email is rate-limited', async () => {
  const now = Date.UTC(2026, 10, 2, 15, 0, 0)
  const subject = { email: 'A.B.C+tag@gmail.com', ip: '203.0.113.8', now }

  const byEmail = memoryStore({ byEmail: COMMUNITY_BURST_MAX, byIp: 0 })
  assert.equal(await observeCommunityBurst(byEmail, subject), 'rate_limited')
  assert.deepEqual(byEmail.bumps, [])
  const emailGuard = guardCommunitySubmission({
    screen: { outcome: 'allow' },
    identical: false,
    burst: 'rate_limited',
  })
  assert.equal(emailGuard.action, 'error')
  if (emailGuard.action === 'error') assert.equal(emailGuard.reason, 'rate_limited')
  assert.deepEqual(communityGuardEffects(emailGuard), { insert: false, notify: false })

  const byIp = memoryStore({ byEmail: 0, byIp: COMMUNITY_BURST_MAX })
  assert.equal(await observeCommunityBurst(byIp, subject), 'rate_limited')
  assert.equal(await reserveCommunityBurstSlot(byIp, subject), 'rate_limited')
  assert.deepEqual(byIp.bumps, [])

  const under = memoryStore({ byEmail: COMMUNITY_BURST_MAX - 1, byIp: 1 })
  assert.equal(await observeCommunityBurst(under, subject), 'allow')
  assert.equal(await reserveCommunityBurstSlot(under, subject), 'allow')
  assert.ok(under.bumps.length >= 1)

  // Parallel requests can all observe zero saved rows. The atomic counter
  // is what stops the ones past the cap from inserting.
  const raced = memoryStore({ byEmail: 0, byIp: 0 }, false)
  assert.equal(await reserveCommunityBurstSlot(raced, subject), 'rate_limited')
  assert.ok(raced.bumps.length >= 1)

  const failedOpen = memoryStore({ byEmail: null, byIp: null }, null)
  assert.equal(await reserveCommunityBurstSlot(failedOpen, subject), 'allow')

  const dotted = minuteBurstKeys('203.0.113.8', 'a.b.c+tag@gmail.com', now)
  const plain = minuteBurstKeys('203.0.113.8', 'abc@gmail.com', now)
  assert.deepEqual(dotted, plain)
  assert.equal(normalizeBurstEmail('Jane.Smith+news@googlemail.com'), 'janesmith@gmail.com')
  assert.equal(normalizeBurstEmail('Jane.Smith@yahoo.com'), 'jane.smith@yahoo.com')
})

test('obvious bot tokens are caught and real names are not', () => {
  const bots = ['OjCBaNzTQMvMZwBPzfaZtg', 'Svlbwlwcme LLC', 'Svlbwlwcme']
  for (const value of bots) {
    assert.equal(isBotGibberish(value), true, value)
    const screen = screenCommunitySubmission({
      honeypot: '',
      token: issueCommunityFormToken(0, SECRET),
      now: 0,
      secret: SECRET,
      texts: [value],
    })
    assert.equal(screen.outcome, 'silent', value)
    if (screen.outcome === 'silent') assert.equal(screen.reason, 'gibberish')
    assert.deepEqual(
      communityGuardEffects(guardCommunitySubmission({ screen, identical: false, burst: 'allow' })),
      { insert: false, notify: false },
    )
  }

  const people = [
    'DeAnne', 'Mary-Jane', 'Anne-Marie', "O'Brien", "D'Angelo", 'McDonald', 'MacLeod',
    'DeLaCruz', 'DeLaCruz Hernandez', 'Li', 'Ann', 'Bo', 'José García', 'François', 'Søren',
    'Mary Jane Watson', 'Eastwood Elementary', 'River Region Pediatrics', 'Principal Karen Hayes',
    'Knightsbridge', 'Schwarzschild', 'Christopher', 'Higginbotham', 'MaryJaneElizabethAnn',
    'iPhone', 'YouTube', 'strengths', 'Jr', 'III', 'Montgomery',
  ]
  for (const value of people) assert.equal(isBotGibberish(value), false, value)

  const local = spamTextsFromSubmission({
    submitterName: 'Jane Smith',
    submitterEmail: 'OjCBaNzTQMvMZwBPzfaZtg@gmail.com',
    textFieldValues: [],
  })
  assert.equal(local.some(text => isBotGibberish(text)), true)
  const dotted = spamTextsFromSubmission({
    submitterName: 'Jane Smith',
    submitterEmail: 'jane.smith+mom@gmail.com',
    textFieldValues: [],
  })
  assert.equal(dotted.some(text => isBotGibberish(text)), false)
})

test('an identical double-click does not insert or email again', () => {
  const guard = guardCommunitySubmission({
    screen: { outcome: 'allow' },
    identical: true,
    burst: 'allow',
  })
  assert.equal(guard.action, 'thank')
  assert.deepEqual(communityGuardEffects(guard), { insert: false, notify: false })
})

test('inet values stored on the row are real addresses', () => {
  assert.equal(validInet('203.0.113.8'), '203.0.113.8')
  assert.equal(validInet(' 2001:db8::1 '), '2001:db8::1')
  assert.equal(validInet('unknown'), null)
  assert.equal(validInet('1.2.3.4.5'), null)
  assert.equal(validInet('010.0.0.1'), null)
  assert.equal(validInet(''), null)
})

test('the public submit action applies the guard before insert and email', () => {
  const page = readFileSync(path.join(ROOT, 'src/app/submit/[type]/page.tsx'), 'utf8')
  const controls = readFileSync(path.join(ROOT, 'src/app/submit/[type]/SubmitControls.tsx'), 'utf8')
  const at = (needle: string) => {
    const i = page.indexOf(needle)
    assert.ok(i > 0, `missing ${needle}`)
    return i
  }

  const screen = at('screenCommunitySubmission({')
  const observe = at('observeCommunityBurst(')
  const upload = at('uploadSubmissionPhoto(')
  const duplicate = at('isSameCommunityBurst(')
  const reserve = at('reserveCommunityBurstSlot(')
  const insert = at(".from('community_submissions').insert(")
  const notify = at('notifyEditorOfSubmission(')
  assert.ok(screen < observe, 'honeypot and timing run before the burst lookup')
  assert.ok(observe < upload, 'an over-limit burst does not upload photos')
  assert.ok(upload < duplicate)
  assert.ok(duplicate < reserve, 'a double-click returns before taking a rate-limit slot')
  assert.ok(reserve < insert)
  assert.ok(insert < notify)

  assert.match(page, /submitter_ip:\s*burstSubject\.ip/)
  assert.match(page, /name=\{HONEYPOT_FIELD\}/)
  assert.match(page, /name=\{FORM_TOKEN_FIELD\}/)
  assert.match(page, /aria-hidden="true"/)
  assert.match(page, /tabIndex=\{-1\}/)
  assert.match(page, /autoComplete="off"/)
  assert.match(page, /function stop\(guard: CommunityGuardResult\): never/)

  assert.match(controls, /disabled=\{busy\}/)
  assert.match(controls, /lock\.current = true/)
  assert.match(controls, /event\.preventDefault\(\)/)

  const education = readFileSync(path.join(ROOT, 'src/app/api/education-guide/submit/route.ts'), 'utf8')
  assert.doesNotMatch(education, /community-spam|screenCommunitySubmission|HONEYPOT_FIELD/)

  const migration = readFileSync(path.join(ROOT, 'supabase/migrations/241_community_submission_burst_indexes.sql'), 'utf8')
  assert.match(migration, /cs_submitter_email_created_idx/)
  assert.match(migration, /cs_submitter_ip_created_idx/)
  assert.doesNotMatch(migration, /\b(DROP|DELETE|TRUNCATE|UPDATE)\b/i)
})
