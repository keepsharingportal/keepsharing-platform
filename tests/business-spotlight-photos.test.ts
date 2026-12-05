import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  MAX_SPOTLIGHT_PHOTO_BYTES,
  orderedSpotlightPaths,
  photoSpecError,
  spotlightPhotoPath,
  storagePublicUrl,
  stripDraftMarkdown,
  urlsForStoredPhotos,
  validatePhotoSpecs,
} from '@/lib/business-spotlight/photos'
import { uploadSpotlightPhotos } from '@/lib/business-spotlight/upload-client'

const BATCH = '11111111-1111-4111-8111-111111111111'
const hero = spotlightPhotoPath(BATCH, 0, 'image/jpeg')
const second = spotlightPhotoPath(BATCH, 1, 'image/png')

test('photos are optional and the first stored URL is the hero', () => {
  const none = urlsForStoredPhotos('https://example.supabase.co', [], [])
  assert.deepEqual(none, { ok: true, urls: [] })

  const saved = urlsForStoredPhotos('https://example.supabase.co', [second, hero], [
    { name: '0.jpg', size: 1200, mimetype: 'image/jpeg' },
    { name: '1.png', size: 2400, mimetype: 'image/png' },
  ])
  assert.equal(saved.ok, true)
  if (!saved.ok) return
  assert.equal(saved.urls.length, 2)
  assert.equal(saved.urls[0], storagePublicUrl('https://example.supabase.co', 'article-media', hero))
  assert.ok(saved.urls[0].endsWith('/0.jpg'))
  assert.ok(saved.urls[1].endsWith('/1.png'))
})

test('a missing, oversized, or wrong-type photo is not treated as saved', () => {
  const missing = urlsForStoredPhotos('https://example.supabase.co', [hero], [])
  assert.equal(missing.ok, false)

  const huge = urlsForStoredPhotos('https://example.supabase.co', [hero], [
    { name: '0.jpg', size: MAX_SPOTLIGHT_PHOTO_BYTES + 1, mimetype: 'image/jpeg' },
  ])
  assert.equal(huge.ok, false)
  if (!huge.ok) assert.match(huge.error, /10 MB/)

  const pdf = urlsForStoredPhotos('https://example.supabase.co', [hero], [
    { name: '0.jpg', size: 100, mimetype: 'application/pdf' },
  ])
  assert.equal(pdf.ok, false)
})

test('type, size, and count are checked before anything is stored', () => {
  assert.equal(photoSpecError({ type: 'image/jpeg', size: 10 }), null)
  assert.match(photoSpecError({ type: 'image/gif', size: 10 }) ?? '', /JPG, PNG, or WebP/)
  assert.match(photoSpecError({ type: 'image/jpeg', size: MAX_SPOTLIGHT_PHOTO_BYTES + 1 }) ?? '', /10 MB/)
  assert.equal(validatePhotoSpecs([]).ok, true)
  assert.equal(validatePhotoSpecs(Array.from({ length: 6 }, () => ({ type: 'image/jpeg', size: 10 }))).ok, false)
  assert.equal(orderedSpotlightPaths(['https://evil.example/photo.jpg']).ok, false)
  assert.equal(orderedSpotlightPaths([hero, second]).ok, true)
})

test('the draft preview does not keep markdown asterisks around the phone or website', () => {
  const raw = 'Call **(334) 555-0100** or visit **https://example.com**. Also *www.riverregionparents.com*.'
  const clean = stripDraftMarkdown(raw)
  assert.equal(clean.includes('*'), false)
  assert.match(clean, /\(334\) 555-0100/)
  assert.match(clean, /https:\/\/example.com/)
  assert.match(clean, /www\.riverregionparents.com/)
  assert.equal(stripDraftMarkdown('Score was 50 * 2, not a wrap.'), 'Score was 50 * 2, not a wrap.')
})

test('the browser uploads photos in hero-first order and does not claim success when a photo fails', async () => {
  const calls: { url: string; method: string }[] = []
  const files = [
    new File([new Uint8Array([1, 2, 3])], 'hero.jpg', { type: 'image/jpeg' }),
    new File([new Uint8Array([4, 5])], 'second.png', { type: 'image/png' }),
  ]
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input)
    calls.push({ url, method: init?.method ?? 'GET' })
    if (url.endsWith('/api/business-spotlight/uploads') && init?.method === 'POST') {
      return new Response(JSON.stringify({
        receipt: 'a'.repeat(64),
        uploads: [
          { path: hero, signedUrl: 'https://storage.example/sign/0' },
          { path: second, signedUrl: 'https://storage.example/sign/1' },
        ],
      }), { status: 200 })
    }
    if (url.endsWith('/sign/0')) return new Response('', { status: 200 })
    if (url.endsWith('/sign/1')) return new Response('nope', { status: 500 })
    if (init?.method === 'DELETE') return new Response(JSON.stringify({ removed: 2 }), { status: 200 })
    return new Response('unexpected', { status: 500 })
  }

  await assert.rejects(() => uploadSpotlightPhotos(files, fetchImpl), /failed to upload/)
  assert.deepEqual(calls.map(call => call.method), ['POST', 'PUT', 'PUT', 'DELETE'])
  assert.equal(calls[1].url, 'https://storage.example/sign/0')
  assert.equal(calls[2].url, 'https://storage.example/sign/1')

  const none = await uploadSpotlightPhotos([], fetchImpl)
  assert.deepEqual(none, { paths: [], receipt: '' })
  assert.equal(calls.length, 4)
})

test('a successful upload keeps the hero path first', async () => {
  const files = [new File([new Uint8Array([1])], 'hero.jpg', { type: 'image/jpeg' })]
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input)
    if (url.endsWith('/uploads') && init?.method === 'POST') {
      return new Response(JSON.stringify({
        receipt: 'b'.repeat(64),
        uploads: [{ path: hero, signedUrl: 'https://storage.example/sign/0' }],
      }), { status: 200 })
    }
    return new Response('', { status: 200 })
  }
  const saved = await uploadSpotlightPhotos(files, fetchImpl)
  assert.deepEqual(saved.paths, [hero])
  assert.equal(saved.receipt, 'b'.repeat(64))
})

test('the form sends selected photos and the route writes photo_urls', () => {
  const root = path.resolve(import.meta.dirname, '..')
  const form = readFileSync(path.join(root, 'src/components/public/BusinessSpotlightForm.tsx'), 'utf8')
  assert.match(form, /uploadSpotlightPhotos\(photos\)/)
  assert.match(form, /photoPaths: uploaded\.paths/)
  assert.doesNotMatch(form, /photo\{photos\.length !== 1 \? 's' : ''\} uploaded/)

  const route = readFileSync(path.join(root, 'src/app/api/business-spotlight/route.ts'), 'utf8')
  assert.match(route, /photo_urls:\s*photoUrls/)
  assert.match(route, /heroPhoto: photoUrls\[0\]/)
  assert.match(route, /stripDraftMarkdown/)
  assert.doesNotMatch(route, /supabase\/server/)

  const bits = readFileSync(path.join(root, 'src/app/school-bits/submit/SubmitForm.tsx'), 'utf8')
  assert.match(bits, /images\.length > 0/)
})
