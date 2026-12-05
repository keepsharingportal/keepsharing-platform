// Business Spotlight photos.
//
// The apply form's first selected photo is the hero. Staff and the
// article hero read business_spotlights.photo_urls (text[]): index 0 is
// the hero, the rest follow in the order the owner arranged them.
// Photos are optional. An empty submission stores [] rather than null.

export const SPOTLIGHT_BUCKET = 'article-media'
export const MAX_SPOTLIGHT_PHOTOS = 5
export const MAX_SPOTLIGHT_PHOTO_BYTES = 10 * 1024 * 1024

export const SPOTLIGHT_PHOTO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

const PATH_RE = /^business-spotlights\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-4]\.(jpg|png|webp)$/

export interface PhotoSpec {
  name?: string
  type: string
  size: number
}

export function photoSpecError(file: PhotoSpec): string | null {
  if (!Number.isFinite(file.size) || file.size <= 0) return 'One of the photos is empty.'
  if (file.size > MAX_SPOTLIGHT_PHOTO_BYTES) return 'Each photo must be 10 MB or smaller.'
  if (!SPOTLIGHT_PHOTO_TYPES[file.type]) return 'Photos must be JPG, PNG, or WebP.'
  return null
}

export function validatePhotoSpecs(files: PhotoSpec[]): { ok: true } | { ok: false; error: string } {
  if (files.length > MAX_SPOTLIGHT_PHOTOS) {
    return { ok: false, error: `You can attach up to ${MAX_SPOTLIGHT_PHOTOS} photos.` }
  }
  for (const file of files) {
    const problem = photoSpecError(file)
    if (problem) return { ok: false, error: problem }
  }
  return { ok: true }
}

export function spotlightPhotoPath(batchId: string, index: number, contentType: string): string {
  const ext = SPOTLIGHT_PHOTO_TYPES[contentType]
  if (!ext) throw new Error('Unsupported photo type')
  if (index < 0 || index >= MAX_SPOTLIGHT_PHOTOS) throw new Error('Photo index out of range')
  return `business-spotlights/${batchId}/${index}.${ext}`
}

export function isSpotlightPhotoPath(path: string): boolean {
  return PATH_RE.test(path)
}

/** Index 0 is the hero. Reject anything outside the prefix we issue. */
export function orderedSpotlightPaths(paths: readonly string[]): { ok: true; paths: string[] } | { ok: false; error: string } {
  if (paths.length === 0) return { ok: true, paths: [] }
  if (paths.length > MAX_SPOTLIGHT_PHOTOS) {
    return { ok: false, error: `You can attach up to ${MAX_SPOTLIGHT_PHOTOS} photos.` }
  }
  if (paths.some(path => !isSpotlightPhotoPath(path))) {
    return { ok: false, error: 'A photo upload could not be verified.' }
  }
  const batch = paths[0].split('/')[1]
  if (paths.some(path => path.split('/')[1] !== batch)) {
    return { ok: false, error: 'A photo upload could not be verified.' }
  }
  const ordered = [...paths].sort((a, b) => pathIndex(a) - pathIndex(b))
  const indexes = ordered.map(pathIndex)
  for (let i = 0; i < indexes.length; i++) {
    if (indexes[i] !== i) return { ok: false, error: 'A photo upload could not be verified.' }
  }
  return { ok: true, paths: ordered }
}

function pathIndex(path: string): number {
  const file = path.split('/').pop() ?? ''
  return Number(file.split('.')[0])
}

export function storagePublicUrl(projectUrl: string, bucket: string, objectPath: string): string {
  const root = projectUrl.replace(/\/$/, '')
  const encoded = objectPath.split('/').map(encodeURIComponent).join('/')
  return `${root}/storage/v1/object/public/${bucket}/${encoded}`
}

export interface StoredSpotlightObject {
  name: string
  size: number | null
  mimetype: string | null
}

/** Match issued paths to objects that actually landed in storage. Index 0 is the hero URL. */
export function urlsForStoredPhotos(
  projectUrl: string,
  paths: readonly string[],
  objects: readonly StoredSpotlightObject[],
): { ok: true; urls: string[] } | { ok: false; error: string } {
  const ordered = orderedSpotlightPaths(paths)
  if (!ordered.ok) return ordered
  if (ordered.paths.length === 0) return { ok: true, urls: [] }
  const byName = new Map(objects.map(object => [object.name, object]))
  const urls: string[] = []
  for (const path of ordered.paths) {
    const name = path.split('/').pop() ?? ''
    const object = byName.get(name)
    if (!object) return { ok: false, error: 'A photo didn\'t finish uploading. Please try again.' }
    if (object.size != null && object.size > MAX_SPOTLIGHT_PHOTO_BYTES) {
      return { ok: false, error: 'Each photo must be 10 MB or smaller.' }
    }
    if (object.mimetype && !SPOTLIGHT_PHOTO_TYPES[object.mimetype]) {
      return { ok: false, error: 'Photos must be JPG, PNG, or WebP.' }
    }
    urls.push(storagePublicUrl(projectUrl, SPOTLIGHT_BUCKET, path))
  }
  return { ok: true, urls }
}

/** The model bolds the phone and website with markdown asterisks. The preview is plain text. */
export function stripDraftMarkdown(article: string): string {
  return article
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/gm, '$1$2')
}
