import { createHmac, timingSafeEqual } from 'node:crypto'

// Binds a photo batch to the signed URLs this server issued. The service
// role key stays on the server; callers only see the digest.

function secret(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured')
  return key
}

export function signPhotoPaths(paths: readonly string[]): string {
  return createHmac('sha256', secret()).update(paths.join('\n')).digest('hex')
}

export function photoReceiptMatches(paths: readonly string[], receipt: unknown): boolean {
  if (typeof receipt !== 'string' || !/^[0-9a-f]{64}$/.test(receipt)) return false
  const expected = signPhotoPaths(paths)
  const a = Buffer.from(expected, 'hex')
  const b = Buffer.from(receipt, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
