// Browser helper for the public nomination forms. Success is an HTTP 2xx
// response that includes the saved row id. Anything else is a failure the
// form must show — including a network error and a 200 with no id.

export const SAVE_FAILED = 'Sorry — we couldn\'t save your submission. Please try again.'

export type PostJsonResult =
  | { ok: true; id: string }
  | { ok: false; error: string }

export function claimSubmit(lock: { current: boolean }): boolean {
  if (lock.current) return false
  lock.current = true
  return true
}

export function releaseSubmit(lock: { current: boolean }) {
  lock.current = false
}

export async function postJsonForm(url: string, body: unknown): Promise<PostJsonResult> {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { ok: false, error: SAVE_FAILED }
  }

  let data: { id?: unknown; error?: unknown } = {}
  try { data = await res.json() } catch { /* non-JSON error page */ }

  if (!res.ok || typeof data.id !== 'string' || !data.id) {
    const message = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : SAVE_FAILED
    return { ok: false, error: message }
  }
  return { ok: true, id: data.id }
}
