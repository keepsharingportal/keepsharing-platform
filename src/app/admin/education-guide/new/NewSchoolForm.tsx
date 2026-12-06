'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { EDUCATION_TIERS, TIER_LABEL } from '@/lib/education-guide/constants'

export function NewSchoolForm({ market, categories }: { market: string; categories: string[] }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [category, setCategory] = useState(categories[0] ?? 'Independent')
  const [city, setCity] = useState('')
  const [tier, setTier] = useState('basic')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await fetch('/api/admin/education-guide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', market, name, category, city, tier }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) {
      setError(typeof data.error === 'string' ? data.error : 'Could not add the school')
      return
    }
    router.push(`/admin/education-guide/${data.id}`)
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-portal-border bg-white p-4">
      <label className="block text-[12px] font-semibold text-portal-text">School name
        <input required value={name} onChange={e => setName(e.target.value)} className="mt-1 w-full rounded-md border border-portal-border px-2 py-1.5 text-sm" />
      </label>
      <label className="block text-[12px] font-semibold text-portal-text">Section
        <select value={category} onChange={e => setCategory(e.target.value)} className="mt-1 w-full rounded-md border border-portal-border px-2 py-1.5 text-sm">
          {categories.map(item => <option key={item}>{item}</option>)}
        </select>
      </label>
      <label className="block text-[12px] font-semibold text-portal-text">City
        <input value={city} onChange={e => setCity(e.target.value)} className="mt-1 w-full rounded-md border border-portal-border px-2 py-1.5 text-sm" />
      </label>
      <label className="block text-[12px] font-semibold text-portal-text">Tier (staff only)
        <select value={tier} onChange={e => setTier(e.target.value)} className="mt-1 w-full rounded-md border border-portal-border px-2 py-1.5 text-sm">
          {EDUCATION_TIERS.map(item => <option key={item} value={item}>{TIER_LABEL[item]}</option>)}
        </select>
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="rounded-md bg-portal-navy px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-60">
        {busy ? 'Saving…' : 'Add school'}
      </button>
    </form>
  )
}
