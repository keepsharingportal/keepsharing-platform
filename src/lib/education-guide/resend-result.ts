// Resend SDK v6 returns { data, error } and does not throw. emailSent is
// true only when error is null. A reply-to rejection is retried once
// without that header. Callers log and continue; the submission stays saved.

export interface ResendErrorLike {
  name?: string | null
  statusCode?: number | null
  message?: string | null
}

export interface ResendSendLike {
  data: { id?: string | null } | null
  error: ResendErrorLike | null
}

const SINGLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** One address, nothing else. A list or a sentence is not a reply-to. */
export function validReplyTo(value: string | null | undefined): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed || trimmed.includes(',') || /\s/.test(trimmed)) return undefined
  return SINGLE_EMAIL.test(trimmed) ? trimmed : undefined
}

export function isReplyToRejection(error: ResendErrorLike | null | undefined): boolean {
  return Boolean(error && /reply[_ -]?to/i.test(error.message ?? ''))
}

export async function deliverPublisherEmail(options: {
  label: 'submit' | 'lead'
  replyTo: string | null | undefined
  send: (replyTo: string | undefined) => Promise<ResendSendLike>
  log?: { error: (...args: unknown[]) => void; info: (...args: unknown[]) => void }
}): Promise<boolean> {
  const log = options.log ?? console
  const replyTo = validReplyTo(options.replyTo)
  let { data, error } = await options.send(replyTo)
  if (error && replyTo && isReplyToRejection(error)) {
    log.error(
      `[education-guide] ${options.label} email reply-to rejected`,
      error.name,
      error.statusCode,
      error.message,
    )
    ;({ data, error } = await options.send(undefined))
  }
  if (error) {
    log.error(
      `[education-guide] ${options.label} email failed`,
      error.name,
      error.statusCode,
      error.message,
    )
    return false
  }
  log.info(`[education-guide] ${options.label} email sent`, data?.id ?? '')
  return true
}
