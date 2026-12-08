'use client'

import { useEffect, useState } from 'react'
import type { SalesPitch } from '@/lib/education-guide/materials'
import type { MaterialDecision } from '@/lib/education-guide/materials'

export interface MaterialChoice {
  decision: MaterialDecision
  note: string
  replacementPath: string | null
  replacementName: string | null
}

interface FileInfo { name: string; mime: string }

export function SalesPitchLayer({
  token,
  pitch,
  schoolName,
}: {
  token: string
  pitch: SalesPitch
  schoolName: string
}) {
  // Open in the first HTML so the pop-up is visible without waiting on hydration.
  // After hydration, a return visit in the same session stays closed until the callout reopens it.
  const [open, setOpen] = useState(true)
  const [thanks, setThanks] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')

  useEffect(() => {
    if (sessionStorage.getItem(`edu-guide-pitch:${token}`) === '1') {
      // sessionStorage is not available while the server renders this component.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(false)
    }
  }, [token])

  function dismiss() {
    sessionStorage.setItem(`edu-guide-pitch:${token}`, '1')
    setOpen(false)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/education-guide/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          lead: { contactName: name, email },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'We could not save that.')
        return
      }
      setThanks(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="edu-pitch-title">
          <button type="button" className="absolute inset-0 bg-foreground/40" aria-label="Dismiss" onClick={dismiss} />
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <PitchGraphic url={pitch.graphicUrl} />
            <div className="px-4 py-3 sm:px-5 sm:py-4">
              {thanks ? (
                <div>
                  <h2 id="edu-pitch-title" className="text-lg font-bold text-foreground">Thank you</h2>
                  <p className="mt-1.5 text-sm leading-snug text-muted-foreground">We have your information and will reach out with options.</p>
                  <button type="button" className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" onClick={dismiss}>Back to the form</button>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-2">
                  <h2 id="edu-pitch-title" className="text-lg font-bold leading-snug text-foreground sm:text-xl">{pitch.headline}</h2>
                  <p className="text-[13px] leading-snug text-muted-foreground sm:text-sm">{pitch.body}</p>
                  <label className="block text-sm font-medium">Full name
                    <input required autoComplete="name" value={name} onChange={e => setName(e.target.value)} className="mt-0.5 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm" />
                  </label>
                  <label className="block text-sm font-medium">School
                    <input readOnly value={schoolName} className="mt-0.5 w-full rounded-lg border border-border bg-muted px-3 py-1.5 text-sm" />
                  </label>
                  <label className="block text-sm font-medium">Email
                    <input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className="mt-0.5 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm" />
                  </label>
                  {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button type="submit" disabled={busy} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">
                      {busy ? 'Sending…' : 'Yes, I want to be a VIP'}
                    </button>
                    <button type="button" className="rounded-full border border-border px-4 py-2 text-sm font-semibold" onClick={dismiss}>Not now</button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
      <aside className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
        <p className="text-sm leading-relaxed text-foreground">{pitch.callout}</p>
        <button type="button" className="mt-3 text-sm font-semibold text-primary" onClick={() => setOpen(true)}>
          See VIP options
        </button>
      </aside>
    </>
  )
}

function PitchGraphic({ url }: { url: string | null }) {
  if (url) {
    // object-top object-right keeps the VIP badge in frame when cover crops the photo.
    // eslint-disable-next-line @next/next/no-img-element -- publisher graphic, served from this site or a brand URL
    return <img src={url} alt="" className="h-32 w-full rounded-t-2xl object-cover object-[right_top] sm:h-40" />
  }
  return (
    <div className="relative h-32 w-full overflow-hidden rounded-t-2xl bg-[#1a2744] sm:h-40" aria-hidden="true">
      <div className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-[#ef6442]" />
      <div className="absolute bottom-4 left-5 h-1 w-16 bg-[#d4a847]" />
    </div>
  )
}

export function CurrentMaterials({
  token,
  ad,
  advertorialFile,
  advertorialUrl,
  adChoice,
  advertorialChoice,
  onAd,
  onAdvertorial,
  onUpload,
}: {
  token: string
  ad: FileInfo | null
  advertorialFile: FileInfo | null
  advertorialUrl: string | null
  adChoice: MaterialChoice
  advertorialChoice: MaterialChoice
  onAd: (next: MaterialChoice) => void
  onAdvertorial: (next: MaterialChoice) => void
  onUpload: (kind: 'ad_replacement' | 'advertorial_replacement', file: File) => Promise<{ path: string; name: string } | null>
}) {
  if (!ad && !advertorialFile && !advertorialUrl) return null
  const fileUrl = (kind: string) => `/api/education-guide/file?token=${encodeURIComponent(token)}&kind=${kind}`
  return (
    <fieldset className="space-y-6 rounded-2xl border border-border bg-card p-5">
      <legend className="px-1 text-base font-semibold">Your current ad and advertorial</legend>
      <p className="text-xs text-muted-foreground">These are the files we have on hand. They are not public. Approve them as they are, or tell us what to change. Ad corrections go to our designer.</p>
      {ad && (
        <MaterialBlock
          title="Current print ad"
          fileName={ad.name}
          previewable={ad.mime.startsWith('image/')}
          href={fileUrl('ad')}
          choice={adChoice}
          onChange={onAd}
          onFile={file => onUpload('ad_replacement', file)}
        />
      )}
      {(advertorialFile || advertorialUrl) && (
        <MaterialBlock
          title="Full-page advertorial"
          fileName={advertorialFile?.name ?? null}
          previewable={Boolean(advertorialFile?.mime.startsWith('image/'))}
          href={advertorialFile ? fileUrl('advertorial') : null}
          webUrl={advertorialUrl}
          choice={advertorialChoice}
          onChange={onAdvertorial}
          onFile={file => onUpload('advertorial_replacement', file)}
        />
      )}
    </fieldset>
  )
}

function MaterialBlock({
  title, fileName, previewable, href, webUrl, choice, onChange, onFile,
}: {
  title: string
  fileName: string | null
  previewable: boolean
  href: string | null
  webUrl?: string | null
  choice: MaterialChoice
  onChange: (next: MaterialChoice) => void
  onFile: (file: File) => Promise<{ path: string; name: string } | null>
}) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="rounded-xl border border-border p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {previewable && href && (
        // eslint-disable-next-line @next/next/no-img-element -- private file is streamed through our token route, not a public image host
        <img src={href} alt="" className="mt-3 max-h-80 w-full rounded-lg border border-border object-contain bg-muted" />
      )}
      <div className="mt-3 flex flex-wrap gap-3 text-sm">
        {href && <a className="font-semibold text-primary underline" href={href}>Download {fileName ?? 'file'}</a>}
        {webUrl && <a className="font-semibold text-primary underline" href={webUrl}>Open the advertorial</a>}
      </div>
      <div className="mt-3 space-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" checked={choice.decision === 'approve'} onChange={() => onChange({ ...choice, decision: 'approve', note: '', replacementPath: null, replacementName: null })} />
          Approve as-is
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={choice.decision === 'changes'} onChange={() => onChange({ ...choice, decision: 'changes' })} />
          Request changes
        </label>
      </div>
      {choice.decision === 'changes' && (
        <div className="mt-3 space-y-2">
          <label className="block text-sm">What should change?
            <textarea className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" value={choice.note} onChange={e => onChange({ ...choice, note: e.target.value })} />
          </label>
          <label className="block text-sm">Replacement art, copy, or photos (optional)
            <input className="mt-1 block text-sm" type="file" accept="application/pdf,image/jpeg,image/png,image/tiff" disabled={busy}
              onChange={async e => {
                const file = e.target.files?.[0]
                if (!file) return
                setBusy(true)
                const saved = await onFile(file)
                setBusy(false)
                if (saved) onChange({ ...choice, replacementPath: saved.path, replacementName: saved.name })
              }} />
          </label>
          {choice.replacementName && <p className="text-xs text-muted-foreground">Attached: {choice.replacementName}</p>}
          {busy && <p className="text-xs text-muted-foreground">Uploading…</p>}
        </div>
      )}
    </div>
  )
}
