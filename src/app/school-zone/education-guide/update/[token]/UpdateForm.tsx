'use client'

import { useState } from 'react'
import { EDUCATION_CATEGORY_ORDER, PHOTO_MAX_COUNT } from '@/lib/education-guide/constants'
import type { SalesPitch } from '@/lib/education-guide/materials'
import type { EducationContent, OpenHouse, PrivateContact } from '@/lib/education-guide/model'
import type { FormContact } from '@/lib/education-guide/progress'
import { CurrentMaterials, SalesPitchLayer, type MaterialChoice } from './PitchAndMaterials'

interface Props {
  token: string
  brandName: string
  contactEmail: string | null
  initial: EducationContent
  admissions: PrivateContact
  contactPerson: FormContact
  adChoiceInitial: MaterialChoice
  advertorialChoiceInitial: MaterialChoice
  pitch: SalesPitch
  ad: { name: string; mime: string } | null
  advertorialFile: { name: string; mime: string } | null
  advertorialUrl: string | null
}

const inputCls = 'mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground'
const labelCls = 'block text-sm font-medium text-foreground'

export function UpdateForm({ token, brandName, contactEmail, initial, admissions, contactPerson, adChoiceInitial, advertorialChoiceInitial, pitch, ad, advertorialFile, advertorialUrl }: Props) {
  const [content, setContent] = useState<EducationContent>(initial)
  const [privateContact, setPrivateContact] = useState<PrivateContact>(admissions)
  const [person, setPerson] = useState<FormContact>(contactPerson)
  const [adChoice, setAdChoice] = useState<MaterialChoice>(adChoiceInitial)
  const [advertorialChoice, setAdvertorialChoice] = useState<MaterialChoice>(advertorialChoiceInitial)
  const [busy, setBusy] = useState<'save' | 'submit' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [uploading, setUploading] = useState<'logo' | 'photo' | null>(null)

  const set = <K extends keyof EducationContent>(key: K, value: EducationContent[K]) => {
    setContent(prev => ({ ...prev, [key]: value }))
  }

  async function upload(kind: 'logo' | 'photo', file: File) {
    setUploading(kind)
    setError(null)
    try {
      const body = new FormData()
      body.set('token', token)
      body.set('kind', kind)
      body.set('file', file)
      const res = await fetch('/api/education-guide/upload', { method: 'POST', body })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'The image could not be uploaded.')
        return
      }
      if (kind === 'logo') set('logoUrl', data.url)
      else setContent(prev => ({ ...prev, photoUrls: [...prev.photoUrls, data.url].slice(0, PHOTO_MAX_COUNT) }))
    } finally {
      setUploading(null)
    }
  }

  function setHouse(index: number, patch: Partial<OpenHouse>) {
    set('openHouses', content.openHouses.map((house, i) => i === index ? { ...house, ...patch } : house))
  }

  function payload() {
    return {
      token,
      content: { ...content, openHouses: content.openHouses.filter(h => h.date) },
      admissions: privateContact,
      contact: person,
      materials: {
        ad: ad ? adChoice : null,
        advertorial: (advertorialFile || advertorialUrl) ? advertorialChoice : null,
      },
    }
  }

  async function saveDraft() {
    setBusy('save')
    setError(null)
    try {
      const res = await fetch('/api/education-guide/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload()),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'The draft could not be saved.')
        return
      }
      setSavedAt(typeof data.savedAt === 'string' ? data.savedAt : new Date().toISOString())
    } finally {
      setBusy(null)
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy('submit')
    setError(null)
    try {
      const res = await fetch('/api/education-guide/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload()),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'The update could not be sent.')
        return
      }
      setDone(true)
    } finally {
      setBusy(null)
    }
  }

  if (done) {
    return (
      <div className="rounded-2xl border border-border bg-card px-6 py-12 text-center">
        <h1 className="text-2xl font-bold text-foreground">Thank you</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          {brandName} has your update. It will not appear in the guide until an editor reviews it.
          You can close this page.
        </p>
      </div>
    )
  }

  const sections = Array.from(new Set([content.category, ...EDUCATION_CATEGORY_ORDER]))

  return (
    <div className="space-y-8">
      <SalesPitchLayer token={token} pitch={pitch} schoolName={initial.name} />
    <form onSubmit={onSubmit} className="space-y-8">
      <header>
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">{brandName}</p>
        <h1 className="mt-1 text-3xl font-bold text-foreground">Update your Education Guide listing</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Last year&apos;s information is filled in. Change anything that is out of date and add what is missing.
          Save and finish later keeps your work on this private link. Nothing is published until you submit and {brandName} reviews it.
        </p>
      </header>

      <CurrentMaterials
        token={token}
        ad={ad}
        advertorialFile={advertorialFile}
        advertorialUrl={advertorialUrl}
        adChoice={adChoice}
        advertorialChoice={advertorialChoice}
        onAd={setAdChoice}
        onAdvertorial={setAdvertorialChoice}
        onUpload={async (kind, file) => {
          const body = new FormData()
          body.set('token', token)
          body.set('kind', kind)
          body.set('file', file)
          const res = await fetch('/api/education-guide/upload', { method: 'POST', body })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) {
            setError(typeof data.error === 'string' ? data.error : 'The file could not be uploaded.')
            return null
          }
          return { path: data.path as string, name: data.name as string }
        }}
      />

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">The school</legend>
        <label className={labelCls}>School name
          <input className={inputCls} required value={content.name} onChange={e => set('name', e.target.value)} />
        </label>
        <label className={labelCls}>Section
          <select className={inputCls} value={content.category} onChange={e => set('category', e.target.value)}>
            {sections.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className={labelCls}>Street address
          <input className={inputCls} value={content.address ?? ''} onChange={e => set('address', e.target.value || null)} />
        </label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={labelCls}>City
            <input className={inputCls} value={content.city ?? ''} onChange={e => set('city', e.target.value || null)} />
          </label>
          <label className={labelCls}>ZIP
            <input className={inputCls} value={content.zip ?? ''} onChange={e => set('zip', e.target.value || null)} />
          </label>
          <label className={labelCls}>Phone
            <input className={inputCls} type="tel" value={content.phone ?? ''} onChange={e => set('phone', e.target.value || null)} />
          </label>
          <label className={labelCls}>Website
            <input className={inputCls} value={content.websiteDisplay ?? ''} placeholder="school.org"
              onChange={e => {
                const value = e.target.value || null
                setContent(prev => ({ ...prev, website: value, websiteDisplay: value }))
              }} />
          </label>
          <label className={labelCls}>Public email
            <input className={inputCls} type="email" value={content.email ?? ''} placeholder={content.emailNote ?? ''} onChange={e => set('email', e.target.value || null)} />
          </label>
          <label className={labelCls}>Leadership
            <input className={inputCls} value={content.leadership ?? ''} onChange={e => set('leadership', e.target.value || null)} />
          </label>
        </div>
        <label className={labelCls}>Grades served
          <input className={inputCls} value={content.grade ?? ''} onChange={e => set('grade', e.target.value || null)} />
        </label>
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">What families read</legend>
        <Area label="Mission" value={content.mission} onChange={v => set('mission', v)} />
        <Area label="Extracurriculars" value={content.extracurricular} onChange={v => set('extracurricular', v)} />
        <Area label="Description" value={content.description} onChange={v => set('description', v)} />
        <Area label="Other" value={content.other} onChange={v => set('other', v)} />
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">Admissions details</legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={labelCls}>Tuition range
            <input className={inputCls} value={content.tuitionRange ?? ''} onChange={e => set('tuitionRange', e.target.value || null)} placeholder="$8,000–$14,000" />
          </label>
          <label className={labelCls}>Application deadlines
            <input className={inputCls} value={content.applicationDeadlines ?? ''} onChange={e => set('applicationDeadlines', e.target.value || null)} />
          </label>
          <label className={labelCls}>Before / after care
            <input className={inputCls} value={content.beforeAfterCare ?? ''} onChange={e => set('beforeAfterCare', e.target.value || null)} />
          </label>
          <label className={labelCls}>Transportation
            <input className={inputCls} value={content.transportation ?? ''} onChange={e => set('transportation', e.target.value || null)} />
          </label>
          <label className={labelCls}>Average class size
            <input className={inputCls} value={content.classSize ?? ''} onChange={e => set('classSize', e.target.value || null)} />
          </label>
          <label className={labelCls}>Student-teacher ratio
            <input className={inputCls} value={content.studentTeacherRatio ?? ''} onChange={e => set('studentTeacherRatio', e.target.value || null)} />
          </label>
        </div>
        <label className={labelCls}>Accreditation
          <input className={inputCls} value={content.accreditation ?? ''} onChange={e => set('accreditation', e.target.value || null)} />
        </label>
        <Area label="Special-needs and learning support" value={content.learningSupport} onChange={v => set('learningSupport', v)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={content.acceptsChooseAct} onChange={e => set('acceptsChooseAct', e.target.checked)} />
          Accepts the Alabama CHOOSE Act
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={content.acceptsAaa} onChange={e => set('acceptsAaa', e.target.checked)} />
          Accepts AAA scholarships
        </label>
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">Open houses</legend>
        {content.openHouses.map((house, index) => (
          <div key={index} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3 sm:grid-cols-4">
            <label className={labelCls}>Date
              <input type="date" className={inputCls} value={house.date} onChange={e => setHouse(index, { date: e.target.value })} />
            </label>
            <label className={labelCls}>Start
              <input type="time" className={inputCls} value={house.startTime ?? ''} onChange={e => setHouse(index, { startTime: e.target.value || null })} />
            </label>
            <label className={labelCls}>End
              <input type="time" className={inputCls} value={house.endTime ?? ''} onChange={e => setHouse(index, { endTime: e.target.value || null })} />
            </label>
            <label className={labelCls}>Note
              <input className={inputCls} value={house.note ?? ''} onChange={e => setHouse(index, { note: e.target.value || null })} />
            </label>
            <button type="button" className="text-left text-xs text-muted-foreground underline sm:col-span-4" onClick={() => set('openHouses', content.openHouses.filter((_, i) => i !== index))}>
              Remove this date
            </button>
          </div>
        ))}
        <button
          type="button"
          className="text-sm font-semibold text-primary"
          onClick={() => set('openHouses', [...content.openHouses, { date: '', startTime: null, endTime: null, note: null }])}
        >
          Add an open house
        </button>
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">Logo and photos</legend>
        <p className="text-xs text-muted-foreground">JPEG, PNG, or WebP. Logo up to 2 MB. Photos up to 5 MB, four at most. How much of this appears depends on the listing your magazine has placed — that is not chosen here.</p>
        <label className={labelCls}>Logo
          <input className="mt-1 block text-sm" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading !== null}
            onChange={e => { const file = e.target.files?.[0]; if (file) upload('logo', file) }} />
        </label>
        {content.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- storage URLs are not on the image optimizer allow-list
          <img src={content.logoUrl} alt="Logo preview" className="h-16 w-16 rounded-lg object-contain" />
        )}
        <label className={labelCls}>Photos
          <input className="mt-1 block text-sm" type="file" accept="image/jpeg,image/png,image/webp"
            disabled={uploading !== null || content.photoUrls.length >= PHOTO_MAX_COUNT}
            onChange={e => { const file = e.target.files?.[0]; if (file) upload('photo', file) }} />
        </label>
        {uploading && <p className="text-xs text-muted-foreground">Uploading {uploading}…</p>}
        <ul className="flex flex-wrap gap-2">
          {content.photoUrls.map(url => (
            <li key={url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- storage URLs are not on the image optimizer allow-list */}
              <img src={url} alt="" className="h-20 w-28 rounded-lg object-cover" />
              <button type="button" className="mt-1 block text-xs underline" onClick={() => set('photoUrls', content.photoUrls.filter(item => item !== url))}>Remove</button>
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-amber-300 bg-amber-50 p-5">
        <legend className="px-1 text-base font-semibold text-amber-950">Admissions contact — not published</legend>
        <p className="text-xs text-amber-900">The magazine uses this to reach the right person. It is not printed and it is not shown on the website.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className={labelCls}>Name
            <input className={inputCls} value={privateContact.name ?? ''} onChange={e => setPrivateContact(p => ({ ...p, name: e.target.value || null }))} />
          </label>
          <label className={labelCls}>Email
            <input className={inputCls} type="email" value={privateContact.email ?? ''} onChange={e => setPrivateContact(p => ({ ...p, email: e.target.value || null }))} />
          </label>
          <label className={labelCls}>Phone
            <input className={inputCls} type="tel" value={privateContact.phone ?? ''} onChange={e => setPrivateContact(p => ({ ...p, phone: e.target.value || null }))} />
          </label>
        </div>
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">Who is filling this out</legend>
        <p className="text-xs text-muted-foreground">The magazine uses this to reach you. Your name and email are required when you submit. Title and phone are optional. A saved draft can leave them blank.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={labelCls}>Your name
            <input className={inputCls} required autoComplete="name" value={person.name ?? ''} onChange={e => setPerson(p => ({ ...p, name: e.target.value || null }))} />
          </label>
          <label className={labelCls}>Title
            <input className={inputCls} autoComplete="organization-title" value={person.title ?? ''} onChange={e => setPerson(p => ({ ...p, title: e.target.value || null }))} />
          </label>
          <label className={labelCls}>Your email
            <input className={inputCls} required type="email" autoComplete="email" value={person.email ?? ''} onChange={e => setPerson(p => ({ ...p, email: e.target.value || null }))} />
          </label>
          <label className={labelCls}>Your phone
            <input className={inputCls} type="tel" autoComplete="tel" value={person.phone ?? ''} onChange={e => setPerson(p => ({ ...p, phone: e.target.value || null }))} />
          </label>
        </div>
      </fieldset>

      {error && <p className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</p>}
      {savedAt && !error && (
        <p className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground" role="status">
          Saved. Come back to this same link whenever you are ready. Nothing is submitted until you choose Submit.
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="button" disabled={busy !== null || uploading !== null} onClick={saveDraft} className="rounded-xl border border-border bg-card px-4 py-3 text-base font-semibold text-foreground disabled:opacity-60">
          {busy === 'save' ? 'Saving…' : 'Save and finish later'}
        </button>
        <button type="submit" disabled={busy !== null || uploading !== null} className="rounded-xl bg-primary px-4 py-3 text-base font-semibold text-primary-foreground disabled:opacity-60 sm:ml-auto">
          {busy === 'submit' ? 'Sending…' : 'Submit'}
        </button>
      </div>
      {contactEmail && (
        <p className="text-center text-xs text-muted-foreground">
          Questions? Email <a className="underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>.
        </p>
      )}
    </form>
    </div>
  )
}

function Area({ label, value, onChange }: { label: string; value: string | null; onChange: (value: string | null) => void }) {
  return (
    <label className={labelCls}>{label}
      <textarea className={`${inputCls} min-h-28`} value={value ?? ''} onChange={e => onChange(e.target.value || null)} />
    </label>
  )
}
