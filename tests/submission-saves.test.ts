import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { SUBMISSION_TYPES } from '@/lib/submissions'
import {
  communityPhotoUrls,
  isSameCommunityBurst,
  stableJson,
} from '@/lib/submissions/community-row'
import {
  API_SUBMISSION_FORMS,
  matchingRecentSubmission,
  normalizePhotoUrls,
  prepareContentSubmission,
} from '@/lib/submissions/content-submission'
import { claimSubmit, postJsonForm, releaseSubmit } from '@/lib/submissions/public-form-client'

const ROOT = path.resolve(import.meta.dirname, '..')
const MIGRATION = path.join(ROOT, 'supabase/migrations/238_public_column_gaps.sql')
const DB = 'submission_fix_test'

function psql(sql: string): string {
  const out = execFileSync(
    'sudo',
    ['-u', 'postgres', 'psql', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A', '-c', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim()
  const lines = out.split('\n').map(line => line.trim()).filter(line =>
    line && !line.startsWith('INSERT ') && !line.startsWith('SET') && !line.startsWith('NOTICE'),
  )
  return lines.at(-1) ?? ''
}

function psqlFile(file: string): string {
  return execFileSync(
    'sudo',
    ['-u', 'postgres', 'psql', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-q', '-f', file],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
}

function psqlFails(sql: string): string {
  try {
    execFileSync(
      'sudo',
      ['-u', 'postgres', 'psql', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    )
  } catch (err) {
    const error = err as { stderr?: string; stdout?: string }
    return `${error.stderr ?? ''}\n${error.stdout ?? ''}`
  }
  assert.fail('expected SQL to fail')
}

function q(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

test('a photo is optional on every community submission type', () => {
  const publicTypes = SUBMISSION_TYPES.filter(t => !t.externalUrl)
  assert.ok(publicTypes.length >= 10)
  for (const type of publicTypes) {
    assert.equal(type.photoRequired, false, type.type)
  }
})

test('community photo_urls is an array, never null', () => {
  assert.deepEqual(communityPhotoUrls(null), [])
  assert.deepEqual(communityPhotoUrls(undefined), [])
  assert.deepEqual(communityPhotoUrls([]), [])
  const photos = [{ web: 'https://cdn.example/w.webp', print: 'https://cdn.example/p.jpg' }]
  assert.deepEqual(communityPhotoUrls(photos), photos)
  photos[0].web = 'mutated'
  assert.equal(communityPhotoUrls([{ web: 'https://cdn.example/w.webp', print: 'https://cdn.example/p.jpg' }])[0].web, 'https://cdn.example/w.webp')
})

test('identical community bursts match after jsonb key reordering', () => {
  const payload = { why: 'She shows up', city: 'Montgomery' }
  const photos = [{ web: 'https://cdn.example/w.webp', print: 'https://cdn.example/p.jpg' }]
  assert.equal(stableJson({ b: 1, a: 2 }), stableJson({ a: 2, b: 1 }))
  assert.equal(isSameCommunityBurst(
    [{ payload: { city: 'Montgomery', why: 'She shows up' }, photo_urls: [{ print: photos[0].print, web: photos[0].web }] }],
    payload,
    photos,
  ), true)
  assert.equal(isSameCommunityBurst(
    [{ payload: { why: 'different' }, photo_urls: [] }],
    payload,
    [],
  ), false)
})

test('api forms prepare a row with and without a photo', () => {
  const types = Object.keys(API_SUBMISSION_FORMS)
  assert.deepEqual(types.sort(), [
    'anniversary-spotlight',
    'ask-the-doctor',
    'local-kid',
    'parent-poll',
    'second-act',
    'student-spotlight',
    'then-and-now',
  ])

  for (const formType of types) {
    const bare = prepareContentSubmission({
      formType,
      name: 'Pat Example',
      email: 'pat@example.com',
      formData: { note: 'hello' },
    })
    assert.equal(bare.ok, true, formType)
    if (!bare.ok) continue
    assert.deepEqual(bare.value.row.photo_urls, [])
    assert.equal(bare.value.row.status, 'pending')
    assert.equal(bare.value.row.name, 'Pat Example')

    const withPhoto = prepareContentSubmission({
      formType,
      name: 'Pat Example',
      email: 'pat@example.com',
      formData: { note: 'hello' },
      photo_urls: ['https://cdn.example/kid.jpg'],
    })
    assert.equal(withPhoto.ok, true, formType)
    if (!withPhoto.ok) continue
    assert.deepEqual(withPhoto.value.row.photo_urls, ['https://cdn.example/kid.jpg'])
  }
})

test('omitted, null, and invalid photos', () => {
  assert.deepEqual(normalizePhotoUrls(undefined), { ok: true, urls: [] })
  assert.deepEqual(normalizePhotoUrls(null), { ok: true, urls: [] })
  const rejected = normalizePhotoUrls(['javascript:alert(1)'])
  assert.equal(rejected.ok, false)

  const anniversary = prepareContentSubmission({
    formType: 'anniversary-spotlight',
    person1Name: 'Ada',
    person2Name: 'Grace',
    yearsTogether: '40',
    email: 'ada@example.com',
  })
  assert.equal(anniversary.ok, true)
  if (anniversary.ok) {
    assert.equal(anniversary.value.row.name, 'Ada & Grace')
    assert.deepEqual(anniversary.value.row.photo_urls, [])
    assert.equal(anniversary.value.row.form_data.person1Name, 'Ada')
  }

  assert.equal(prepareContentSubmission({ formType: 'nope', name: 'Pat' }).ok, false)
  assert.equal(prepareContentSubmission({ formType: 'parent-poll', formData: {} }).ok, false)
})

test('a repeated identical api submission resolves to the saved id', () => {
  const id = matchingRecentSubmission(
    [{ id: 'row-1', form_data: { b: '2', a: '1' }, photo_urls: [] }],
    { a: '1', b: '2' },
    [],
  )
  assert.equal(id, 'row-1')
  assert.equal(matchingRecentSubmission(
    [{ id: 'row-1', form_data: { a: '1' }, photo_urls: [] }],
    { a: '1' },
    ['https://cdn.example/p.jpg'],
  ), null)
})

test('the form helper shows success only when the save returned an id', async () => {
  const original = globalThis.fetch
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'nope' }), { status: 500 })
    const failed = await postJsonForm('/api/submissions', {})
    assert.equal(failed.ok, false)

    globalThis.fetch = async () => new Response(JSON.stringify({ success: true }), { status: 200 })
    const noId = await postJsonForm('/api/submissions', {})
    assert.equal(noId.ok, false)

    globalThis.fetch = async () => new Response(JSON.stringify({ id: 'abc' }), { status: 200 })
    const saved = await postJsonForm('/api/submissions', {})
    assert.deepEqual(saved, { ok: true, id: 'abc' })

    globalThis.fetch = async () => { throw new Error('offline') }
    const offline = await postJsonForm('/api/submissions', {})
    assert.equal(offline.ok, false)
  } finally {
    globalThis.fetch = original
  }

  const lock = { current: false }
  assert.equal(claimSubmit(lock), true)
  assert.equal(claimSubmit(lock), false)
  releaseSubmit(lock)
  assert.equal(claimSubmit(lock), true)
})

test('submit and api routes do not report a save that did not happen', () => {
  const page = readFileSync(path.join(ROOT, 'src/app/submit/[type]/page.tsx'), 'utf8')
  assert.match(page, /photo_urls:\s*storedPhotoUrls/)
  assert.match(page, /communityPhotoUrls\(photoUrls\)/)
  assert.doesNotMatch(page, /photo_urls:\s*null/)
  assert.match(page, /GuardedSubmitForm/)

  const api = readFileSync(path.join(ROOT, 'src/app/api/submissions/route.ts'), 'utf8')
  assert.match(api, /createAdminClient/)
  assert.match(api, /\.select\('id'\)/)
  assert.match(api, /!submission\?\.id/)

  const spotlight = readFileSync(path.join(ROOT, 'src/app/api/business-spotlight/route.ts'), 'utf8')
  assert.match(spotlight, /createAdminClient/)
  assert.match(spotlight, /from\('notifications'\)/)
  assert.doesNotMatch(spotlight, /supabase\/server/)
  assert.match(spotlight, /success: false/)

  const forms = [
    'src/components/rrp/StudentSpotlightForm.tsx',
    'src/components/rrp/LocalKidForm.tsx',
    'src/components/rrp/ParentPollForm.tsx',
    'src/components/boom/SecondActForm.tsx',
    'src/components/boom/ThenAndNowForm.tsx',
    'src/components/boom/AskTheDoctorForm.tsx',
    'src/components/boom/AnniversarySpotlightForm.tsx',
  ]
  for (const file of forms) {
    const src = readFileSync(path.join(ROOT, file), 'utf8')
    assert.match(src, /postJsonForm\(/, file)
    assert.match(src, /if \(!result\.ok\)/, file)
    assert.match(src, /claimSubmit\(lock\)/, file)
  }
})

test('migration 238 is additive and the schema accepts every form with and without a photo', () => {
  const executable = readFileSync(MIGRATION, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter(line => !line.trim().startsWith('--'))
    .join('\n')
  assert.doesNotMatch(executable, /\b(DROP|DELETE|TRUNCATE|UPDATE)\b/i)
  assert.match(executable, /ADD COLUMN IF NOT EXISTS hero_image_url text/i)
  assert.match(executable, /ADD COLUMN IF NOT EXISTS dek text/i)
  assert.match(executable, /ADD COLUMN IF NOT EXISTS placement_context text/i)

  execFileSync('sudo', ['-u', 'postgres', 'psql', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c',
    `DROP DATABASE IF EXISTS ${DB}`], { encoding: 'utf8' })
  execFileSync('sudo', ['-u', 'postgres', 'psql', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c',
    `CREATE DATABASE ${DB}`], { encoding: 'utf8' })

  psql(`
    CREATE TABLE community_submissions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      submission_type text NOT NULL,
      submitter_name text NOT NULL,
      submitter_email text NOT NULL,
      payload jsonb NOT NULL DEFAULT '{}',
      photo_urls jsonb NOT NULL DEFAULT '[]',
      status text NOT NULL DEFAULT 'new'
    );
    CREATE TABLE content_submissions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      form_type text NOT NULL,
      publication text NOT NULL DEFAULT 'RRB',
      name text,
      email text,
      phone text,
      form_data jsonb NOT NULL DEFAULT '{}',
      photo_urls text[] DEFAULT '{}',
      ai_article text,
      status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','reviewed','approved','rejected','published')),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE content_submissions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE content_submissions FORCE ROW LEVEL SECURITY;
    CREATE TABLE notifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      type text NOT NULL,
      title text NOT NULL,
      body text,
      urgency text NOT NULL DEFAULT 'incoming'
        CHECK (urgency IN ('urgent','review','incoming','activity')),
      publication text NOT NULL DEFAULT 'RRP',
      metadata jsonb
    );
    ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
    ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
    CREATE TABLE business_spotlights (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      business_name text NOT NULL,
      email text NOT NULL,
      status text NOT NULL DEFAULT 'pending_review'
    );
    ALTER TABLE business_spotlights ENABLE ROW LEVEL SECURITY;
    ALTER TABLE business_spotlights FORCE ROW LEVEL SECURITY;

    DO $$ BEGIN
      CREATE ROLE submission_anon NOLOGIN;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
    DO $$ BEGIN
      CREATE ROLE submission_service NOLOGIN BYPASSRLS;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;

    GRANT USAGE ON SCHEMA public TO submission_anon, submission_service;
    GRANT SELECT, INSERT ON content_submissions TO submission_anon;
    GRANT INSERT ON notifications TO submission_anon;
    GRANT INSERT ON business_spotlights TO submission_anon;
    GRANT ALL ON community_submissions, content_submissions, notifications, business_spotlights TO submission_service;

    CREATE POLICY "public submit form" ON content_submissions FOR INSERT TO submission_anon WITH CHECK (true);
    CREATE POLICY "public insert spotlight" ON business_spotlights FOR INSERT TO submission_anon WITH CHECK (true);

    CREATE TABLE monthly_columns (slug text PRIMARY KEY);
    CREATE TABLE guide_articles (id int PRIMARY KEY);
    CREATE TABLE ad_placements (id int PRIMARY KEY);
    INSERT INTO monthly_columns (slug) VALUES ('mom-to-mom');
    INSERT INTO guide_articles (id) VALUES (1);
    INSERT INTO ad_placements (id) VALUES (1);
  `)

  psqlFile(MIGRATION)
  psqlFile(MIGRATION)

  assert.equal(psql(`SELECT hero_image_url IS NULL FROM monthly_columns WHERE slug = 'mom-to-mom'`), 't')
  assert.equal(psql(`SELECT dek IS NULL FROM guide_articles WHERE id = 1`), 't')
  assert.equal(psql(`SELECT placement_context IS NULL FROM ad_placements WHERE id = 1`), 't')
  for (const [table, column] of [
    ['monthly_columns', 'hero_image_url'],
    ['guide_articles', 'dek'],
    ['ad_placements', 'placement_context'],
  ] as const) {
    assert.equal(
      psql(`SELECT is_nullable FROM information_schema.columns WHERE table_name = ${q(table)} AND column_name = ${q(column)}`),
      'YES',
      `${table}.${column}`,
    )
  }

  const nullAttempt = psqlFails(`
    INSERT INTO community_submissions (submission_type, submitter_name, submitter_email, payload, photo_urls)
    VALUES ('mom-to-mom', 'Pat', 'pat@example.com', '{}'::jsonb, NULL)
  `)
  assert.match(nullAttempt, /23502|not-null|null value in column "photo_urls"/i)

  const publicTypes = SUBMISSION_TYPES.filter(t => !t.externalUrl).map(t => t.type)
  for (const type of publicTypes) {
    const empty = psql(`
      INSERT INTO community_submissions (submission_type, submitter_name, submitter_email, payload, photo_urls)
      VALUES (${q(type)}, 'Pat Example', ${q(`${type}-none@example.com`)}, '{"why":"because"}'::jsonb, '[]'::jsonb)
      RETURNING photo_urls::text
    `)
    assert.equal(empty, '[]', type)

    const withPhoto = psql(`
      INSERT INTO community_submissions (submission_type, submitter_name, submitter_email, payload, photo_urls)
      VALUES (
        ${q(type)}, 'Pat Example', ${q(`${type}-photo@example.com`)},
        '{"why":"because"}'::jsonb,
        '[{"web":"https://cdn.example/w.webp","print":"https://cdn.example/p.jpg"}]'::jsonb
      )
      RETURNING jsonb_array_length(photo_urls)
    `)
    assert.equal(withPhoto, '1', type)
  }
  assert.equal(
    psql(`SELECT count(*) FROM community_submissions`),
    String(publicTypes.length * 2),
  )

  // Anon INSERT ... RETURNING is what .select() sends. With no SELECT
  // policy Postgres aborts the statement and the row is not saved.
  const before = psql(`SELECT count(*) FROM content_submissions`)
  const anonReturning = psqlFails(`
    SET ROLE submission_anon;
    INSERT INTO content_submissions (form_type, publication, name, email, form_data, photo_urls, status)
    VALUES ('student-spotlight', 'RRP', 'Pat', 'blocked@example.com', '{}'::jsonb, '{}', 'pending')
    RETURNING id;
  `)
  assert.match(anonReturning, /row-level security/i)
  assert.equal(psql(`SELECT count(*) FROM content_submissions`), before)

  for (const formType of Object.keys(API_SUBMISSION_FORMS)) {
    for (const photos of [[], ['https://cdn.example/kid.jpg']] as const) {
      const prepared = prepareContentSubmission({
        formType,
        name: 'Pat Example',
        email: `${formType}-${photos.length}@example.com`,
        formData: { note: 'hello' },
        photo_urls: photos.length ? photos : undefined,
      })
      assert.equal(prepared.ok, true, formType)
      if (!prepared.ok) continue
      const row = prepared.value.row
      const photoSql = row.photo_urls.length === 0
        ? `'{}'::text[]`
        : `ARRAY[${row.photo_urls.map(q).join(',')}]::text[]`
      const id = psql(`
        SET ROLE submission_service;
        INSERT INTO content_submissions (form_type, publication, name, email, phone, form_data, photo_urls, status)
        VALUES (
          ${q(row.form_type)}, ${q(row.publication)}, ${q(row.name)}, ${q(row.email ?? '')},
          NULL, ${q(JSON.stringify(row.form_data))}::jsonb, ${photoSql}, ${q(row.status)}
        )
        RETURNING id::text;
      `)
      assert.match(id, /^[0-9a-f-]{36}$/, formType)
      const stored = psql(`SELECT photo_urls::text FROM content_submissions WHERE id = ${q(id)}`)
      assert.equal(stored, photos.length === 0 ? '{}' : '{https://cdn.example/kid.jpg}', `${formType} photos=${photos.length}`)
    }
  }

  const anonNote = psqlFails(`
    SET ROLE submission_anon;
    INSERT INTO notifications (type, title, publication)
    VALUES ('business_spotlight_submitted', 'Business Spotlight ready', 'RRP');
  `)
  assert.match(anonNote, /row-level security/i)
  assert.equal(psql(`SELECT count(*) FROM notifications`), '0')

  const noteId = psql(`
    SET ROLE submission_service;
    INSERT INTO notifications (type, title, body, urgency, publication, metadata)
    VALUES (
      'business_spotlight_submitted',
      'Business Spotlight ready for review',
      'draft ready',
      'incoming',
      'RRP',
      '{"businessName":"Example Co"}'::jsonb
    )
    RETURNING id::text;
  `)
  assert.match(noteId, /^[0-9a-f-]{36}$/)
  assert.equal(psql(`SELECT count(*) FROM notifications`), '1')

  const spotlightId = psql(`
    SET ROLE submission_service;
    INSERT INTO business_spotlights (business_name, email, status)
    VALUES ('Example Co', 'owner@example.com', 'pending_review')
    RETURNING id::text;
  `)
  assert.match(spotlightId, /^[0-9a-f-]{36}$/)
})
