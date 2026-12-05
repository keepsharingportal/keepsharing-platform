// Browser upload for the Business Spotlight form.
// The server issues a signed URL per file with the service role. The
// browser PUTs the bytes to that URL. Anon storage writes stay closed.

import { photoSpecError, validatePhotoSpecs, type PhotoSpec } from '@/lib/business-spotlight/photos'

export interface SignedSpotlightUpload {
  path: string
  signedUrl: string
}

export interface PreparedSpotlightPhotos {
  paths: string[]
  receipt: string
}

const SAVE_FAILED = 'Sorry — we couldn\'t save your submission. Please try again.'

export async function uploadSpotlightPhotos(
  files: File[],
  fetchImpl: typeof fetch = fetch,
): Promise<PreparedSpotlightPhotos> {
  if (files.length === 0) return { paths: [], receipt: '' }

  const specs: PhotoSpec[] = files.map(file => ({ name: file.name, type: file.type, size: file.size }))
  for (const spec of specs) {
    const problem = photoSpecError(spec)
    if (problem) throw new Error(problem)
  }
  const valid = validatePhotoSpecs(specs)
  if (!valid.ok) throw new Error(valid.error)

  const issued = await fetchImpl('/api/business-spotlight/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: specs }),
  })
  const issuedBody = await issued.json().catch(() => ({})) as {
    error?: string
    receipt?: string
    uploads?: SignedSpotlightUpload[]
  }
  if (!issued.ok || !issuedBody.receipt || !Array.isArray(issuedBody.uploads) || issuedBody.uploads.length !== files.length) {
    throw new Error(issuedBody.error || SAVE_FAILED)
  }

  const paths: string[] = []
  try {
    for (let i = 0; i < files.length; i++) {
      const slot = issuedBody.uploads[i]
      const put = await fetchImpl(slot.signedUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': files[i].type,
          'x-upsert': 'false',
        },
        body: files[i],
      })
      if (!put.ok) throw new Error('A photo failed to upload. Please try again.')
      paths.push(slot.path)
    }
  } catch (err) {
    await fetchImpl('/api/business-spotlight/uploads', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths: issuedBody.uploads.map(slot => slot.path), receipt: issuedBody.receipt }),
    }).catch(() => undefined)
    throw err instanceof Error ? err : new Error(SAVE_FAILED)
  }

  return { paths, receipt: issuedBody.receipt }
}
