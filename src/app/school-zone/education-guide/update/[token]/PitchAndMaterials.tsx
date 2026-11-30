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
  advertiser,
  interested,
  contact,
  onInterested,
  onContact,
}: {
  token: string
  pitch: SalesPitch
  advertiser: boolean
  interested: boolean
  contact: string
  onInterested: (value: boolean) => void
  onContact: (value: string) => void
}) {
  // Open in the first HTML so the pitch is visible without waiting on hydration.
  // After hydration, a return visit in the same session stays closed.
  const [open, setOpen] = useState(true)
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

  const title = advertiser ? pitch.advertiserModalTitle : pitch.modalTitle
  const body = advertiser ? pitch.advertiserModalBody : pitch.modalBody
  const callout = advertiser ? pitch.advertiserCallout : pitch.callout

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="edu-pitch-title">
          <button type="button" className="absolute inset-0 bg-foreground/40" aria-label="Dismiss" onClick={dismiss} />
          <div className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-xl">
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">Education Guide</p>
            <h2 id="edu-pitch-title" className="mt-1 text-xl font-bold text-foreground">{title}</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{body}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" onClick={() => { onInterested(true); dismiss() }}>
                I&apos;m interested
              </button>
              <button type="button" className="rounded-full border border-border px-4 py-2 text-sm font-semibold" onClick={dismiss}>
                Not now
              </button>
            </div>
          </div>
        </div>
      )}
      <aside className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
        <p className="text-sm leading-relaxed text-foreground">{callout}</p>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={interested} onChange={e => onInterested(e.target.checked)} />
          I&apos;m interested
        </label>
        {interested && (
          <label className="mt-3 block text-sm">
            Preferred contact (optional)
            <input className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" value={contact} onChange={e => onContact(e.target.value)} placeholder="Name, email, or phone" />
          </label>
        )}
      </aside>
    </>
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
