// Helpers for the public /submit/[type] server action.
//
// community_submissions.photo_urls is `jsonb NOT NULL DEFAULT '[]'`.
// Sending an explicit null overrides that default and Postgres rejects the
// row with 23502. A photo is optional, so the column must be an array —
// empty when the submitter skipped the upload.

export const COMMUNITY_DUPLICATE_WINDOW_MS = 20_000

export interface CommunityPhoto {
  web: string
  print: string
}

/** Always an array. Never null. */
export function communityPhotoUrls(
  photos: readonly CommunityPhoto[] | null | undefined,
): CommunityPhoto[] {
  if (!photos || photos.length === 0) return []
  return photos.map((photo) => ({ web: photo.web, print: photo.print }))
}

/**
 * Stable JSON so a jsonb round-trip (which does not preserve key order)
 * still matches the payload we just inserted. Used to collapse a burst of
 * identical submits — one Mom to Mom form produced 9 rows in 10 seconds.
 */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.keys(value as Record<string, unknown>).sort()
    return `{${entries.map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

export function isSameCommunityBurst(
  recent: ReadonlyArray<{ payload?: unknown; photo_urls?: unknown }>,
  payload: Record<string, string>,
  photoUrls: readonly unknown[],
): boolean {
  const wantPayload = stableJson(payload)
  const wantPhotos = stableJson(photoUrls)
  return recent.some((row) => {
    const photos = Array.isArray(row.photo_urls) ? row.photo_urls : []
    return stableJson(row.payload ?? {}) === wantPayload && stableJson(photos) === wantPhotos
  })
}
