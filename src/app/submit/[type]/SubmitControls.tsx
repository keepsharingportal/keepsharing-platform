'use client'

import { createContext, useContext, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { ArrowRight } from 'lucide-react'

const SubmitLockContext = createContext(false)

/**
 * One in-flight submit. The Mom to Mom form recorded 9 identical rows in
 * 10 seconds because the button stayed clickable while the server action
 * was still running. The ref lock is synchronous, so a second click in
 * the same turn cannot start another action. The button also disables
 * as soon as that lock is taken, before useFormStatus flips to pending.
 * A failed validation redirect remounts the page and clears both.
 */
export function GuardedSubmitForm({
  action,
  className,
  children,
}: {
  action: (formData: FormData) => void | Promise<void>
  className?: string
  children: ReactNode
}) {
  const lock = useRef(false)
  const [locked, setLocked] = useState(false)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (lock.current) {
      event.preventDefault()
      return
    }
    lock.current = true
    setLocked(true)
  }

  return (
    <SubmitLockContext.Provider value={locked}>
      <form action={action} encType="multipart/form-data" className={className} onSubmit={onSubmit}>
        {children}
      </form>
    </SubmitLockContext.Provider>
  )
}

export function SubmitPendingButton({ label, accentColor }: { label: string; accentColor: string }) {
  const { pending } = useFormStatus()
  const locked = useContext(SubmitLockContext)
  const busy = pending || locked
  return (
    <button
      type="submit"
      disabled={busy}
      aria-disabled={busy}
      aria-busy={busy}
      className="inline-flex items-center gap-1.5 rounded-full text-white font-bold text-sm px-7 py-3 shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed"
      style={{ backgroundColor: accentColor }}
    >
      {busy ? 'Sending…' : <>Submit {label} <ArrowRight className="h-4 w-4" /></>}
    </button>
  )
}
