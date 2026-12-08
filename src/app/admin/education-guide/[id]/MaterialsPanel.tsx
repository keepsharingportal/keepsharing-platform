'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export function MaterialsPanel({
  id, adName, advertorialName, advertorialUrl,
}: {
  id: string
  adName: string | null
  advertorialName: string | null
  advertorialUrl: string | null
}) {
  const router = useRouter()
  const [url, setUrl] = useState(advertorialUrl ?? '')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function upload(kind: 'ad' | 'advertorial', file: File) {
    setBusy(true)
    setMessage(null)
    const body = new FormData()
    body.set('kind', kind)
    body.set('file', file)
    const res = await fetch(`/api/admin/education-guide/${id}/materials`, { method: 'POST', body })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    setMessage(res.ok ? 'Saved.' : (typeof data.error === 'string' ? data.error : 'Could not save the file'))
    if (res.ok) router.refresh()
  }

  async function saveUrl() {
    setBusy(true)
    const res = await fetch(`/api/admin/education-guide/${id}/materials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ advertorialUrl: url }),
    })
    setBusy(false)
    setMessage(res.ok ? 'Saved.' : 'Could not save the link')
    if (res.ok) router.refresh()
  }

  return (
    <div className="rounded-lg border border-portal-border bg-white p-4 space-y-3">
      <p className="text-[12px] font-bold text-portal-text">Current ad and advertorial</p>
      <p className="text-[11px] text-portal-sub">Private files. The school sees them only on their update link. Ad change requests go to the designer.</p>
      <p className="text-[12px]">
        Print ad: {adName ? <a className="text-portal-blue underline" href={`/api/admin/education-guide/${id}/file?kind=ad`}>{adName}</a> : 'none'}
      </p>
      <label className="block text-[12px]">Replace print ad (PDF, JPG, PNG, TIF)
        <input className="mt-1 block" type="file" accept="application/pdf,image/jpeg,image/png,image/tiff" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) upload('ad', f) }} />
      </label>
      <p className="text-[12px]">
        Advertorial file: {advertorialName ? <a className="text-portal-blue underline" href={`/api/admin/education-guide/${id}/file?kind=advertorial`}>{advertorialName}</a> : 'none'}
      </p>
      <label className="block text-[12px]">Replace advertorial file
        <input className="mt-1 block" type="file" accept="application/pdf,image/jpeg,image/png,image/tiff" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) upload('advertorial', f) }} />
      </label>
      <label className="block text-[12px]">Advertorial web URL
        <input className="mt-1 w-full rounded-md border border-portal-border px-2 py-1.5 text-sm" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" />
      </label>
      <button type="button" disabled={busy} onClick={saveUrl} className="text-[12px] font-semibold text-portal-navy">Save advertorial link</button>
      {message && <p className="text-[12px] text-portal-sub">{message}</p>}
    </div>
  )
}
