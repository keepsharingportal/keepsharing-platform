'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { EDUCATION_TIERS, TIER_LABEL, type EducationTier } from '@/lib/education-guide/constants'

interface Props {
  id: string
  tier: EducationTier
  advertorialUrl: string | null
  updateUrl: string
  hasPending: boolean
  openHouseCount: number
}

export function ReviewActions(props: Props) {
  const router = useRouter()
  const [tier, setTier] = useState<EducationTier>(props.tier)
  const [advertorialUrl, setAdvertorialUrl] = useState(props.advertorialUrl ?? '')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function post(body: Record<string, unknown>) {
    setBusy(true)
    setMessage(null)
    const res = await fetch(`/api/admin/education-guide/${props.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) {
      setMessage(typeof data.error === 'string' ? data.error : 'That did not save')
      return
    }
    if (body.action === 'open_house_drafts') setMessage(`Created ${data.created ?? 0} calendar draft${data.created === 1 ? '' : 's'}.`)
    else setMessage('Saved.')
    router.refresh()
  }

  return (
    <aside className="space-y-3">
      <div className="rounded-lg border border-portal-border bg-white p-3">
        <p className="text-[11px] font-semibold uppercase text-portal-sub">Update link</p>
        <button type="button" className="mt-2 text-[12px] font-semibold text-portal-blue" onClick={() => navigator.clipboard.writeText(props.updateUrl)}>
          Copy link
        </button>
      </div>
      <div className="rounded-lg border border-portal-border bg-white p-3 space-y-2">
        <p className="text-[11px] font-semibold uppercase text-portal-sub">Tier — staff only</p>
        <select value={tier} onChange={e => setTier(e.target.value as EducationTier)} className="w-full rounded-md border border-portal-border px-2 py-1.5 text-sm">
          {EDUCATION_TIERS.map(item => <option key={item} value={item}>{TIER_LABEL[item]}</option>)}
        </select>
        {tier === 'advertorial' && (
          <input value={advertorialUrl} onChange={e => setAdvertorialUrl(e.target.value)} placeholder="Link to the advertorial article" className="w-full rounded-md border border-portal-border px-2 py-1.5 text-sm" />
        )}
        <button type="button" disabled={busy} onClick={() => post({ action: 'set_tier', tier, advertorialUrl })} className="text-[12px] font-semibold text-portal-navy">
          Save tier
        </button>
      </div>
      <div className="rounded-lg border border-portal-border bg-white p-3 space-y-2">
        <button type="button" disabled={busy || !props.hasPending} onClick={() => post({ action: 'approve' })} className="w-full rounded-md bg-portal-navy px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-50">
          Approve and publish listing
        </button>
        <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Note if you send it back" className="w-full rounded-md border border-portal-border px-2 py-1.5 text-sm" />
        <button type="button" disabled={busy || !props.hasPending} onClick={() => post({ action: 'reject', note })} className="text-[12px] font-semibold text-red-700 disabled:opacity-50">
          Reject submission
        </button>
      </div>
      <div className="rounded-lg border border-portal-border bg-white p-3">
        <button type="button" disabled={busy || props.openHouseCount === 0} onClick={() => post({ action: 'open_house_drafts' })} className="text-[12px] font-semibold text-portal-navy disabled:opacity-50">
          Create calendar drafts ({props.openHouseCount})
        </button>
        <p className="mt-1 text-[11px] text-portal-sub">Uses the approved open-house dates. Drafts stay off the public calendar.</p>
      </div>
      {message && <p className="text-[12px] text-portal-sub">{message}</p>}
    </aside>
  )
}
