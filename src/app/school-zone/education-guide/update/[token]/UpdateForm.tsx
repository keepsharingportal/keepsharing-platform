'use client'

import { useState } from 'react'
import { EDUCATION_CATEGORY_ORDER, PHOTO_MAX_COUNT } from '@/lib/education-guide/constants'
import { EDUCATION_FIELD_LIMITS, overLimitError } from '@/lib/education-guide/limits'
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

  function lengthError(): string | null {
    return overLimitError([
      { label: 'School name', value: content.name, max: EDUCATION_FIELD_LIMITS.name },
      { label: 'Street address', value: content.address, max: EDUCATION_FIELD_LIMITS.address },
      { label: 'City', value: content.city, max: EDUCATION_FIELD_LIMITS.city },
      { label: 'ZIP', value: content.zip, max: EDUCATION_FIELD_LIMITS.zip },
      { label: 'Phone', value: content.phone, max: EDUCATION_FIELD_LIMITS.phone },
      { label: 'Website', value: content.websiteDisplay ?? content.website, max: EDUCATION_FIELD_LIMITS.website },
      { label: 'Public email', value: content.email, max: EDUCATION_FIELD_LIMITS.email },
      { label: 'Leadership', value: content.leadership, max: EDUCATION_FIELD_LIMITS.leadership },
      { label: 'Grades served', value: content.grade, max: EDUCATION_FIELD_LIMITS.grade },
      { label: 'Mission', value: content.mission, max: EDUCATION_FIELD_LIMITS.mission },
      { label: 'Extracurriculars', value: content.extracurricular, max: EDUCATION_FIELD_LIMITS.extracurricular },
      { label: 'Description', value: content.description, max: EDUCATION_FIELD_LIMITS.description },
      { label: 'Other', value: content.other, max: EDUCATION_FIELD_LIMITS.other },
      { label: 'Tuition range', value: content.tuitionRange, max: EDUCATION_FIELD_LIMITS.tuitionRange },
      { label: 'Application deadlines', value: content.applicationDeadlines, max: EDUCATION_FIELD_LIMITS.applicationDeadlines },
      { label: 'Before / after care', value: content.beforeAfterCare, max: EDUCATION_FIELD_LIMITS.beforeAfterCare },
      { label: 'Transportation', value: content.transportation, max: EDUCATION_FIELD_LIMITS.transportation },
      { label: 'Average class size', value: content.classSize, max: EDUCATION_FIELD_LIMITS.classSize },
      { label: 'Student-teacher ratio', value: content.studentTeacherRatio, max: EDUCATION_FIELD_LIMITS.studentTeacherRatio },
      { label: 'Accreditation', value: content.accreditation, max: EDUCATION_FIELD_LIMITS.accreditation },
      { label: 'Special-needs and learning support', value: content.learningSupport, max: EDUCATION_FIELD_LIMITS.learningSupport },
      ...content.openHouses.map(house => ({ label: 'Open house note', value: house.note, max: EDUCATION_FIELD_LIMITS.openHouseNote })),
      { label: 'Admissions contact name', value: privateContact.name, max: EDUCATION_FIELD_LIMITS.admissionsName },
      { label: 'Admissions contact email', value: privateContact.email, max: EDUCATION_FIELD_LIMITS.admissionsEmail },
      { label: 'Admissions contact phone', value: privateContact.phone, max: EDUCATION_FIELD_LIMITS.admissionsPhone },
      { label: 'Your name', value: person.name, max: EDUCATION_FIELD_LIMITS.contactName },
      { label: 'Title', value: person.title, max: EDUCATION_FIELD_LIMITS.contactTitle },
      { label: 'Your email', value: person.email, max: EDUCATION_FIELD_LIMITS.contactEmail },
      { label: 'Your phone', value: person.phone, max: EDUCATION_FIELD_LIMITS.contactPhone },
    ])
  }

  async function saveDraft() {
    const tooLong = lengthError()
    if (tooLong) {
      setError(tooLong)
      return
    }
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
    const tooLong = lengthError()
    if (tooLong) {
      setError(tooLong)
      return
    }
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
        <Field id="edu-name" label="School name" max={EDUCATION_FIELD_LIMITS.name} value={content.name} required
          onChange={value => set('name', value)} />
        <label className={labelCls}>Section
          <select className={inputCls} value={content.category} onChange={e => set('category', e.target.value)}>
            {sections.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <Field id="edu-address" label="Street address" max={EDUCATION_FIELD_LIMITS.address} value={content.address ?? ''} multiline
          onChange={value => set('address', value || null)} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="edu-city" label="City" max={EDUCATION_FIELD_LIMITS.city} value={content.city ?? ''}
            onChange={value => set('city', value || null)} />
          <Field id="edu-zip" label="ZIP" max={EDUCATION_FIELD_LIMITS.zip} value={content.zip ?? ''}
            onChange={value => set('zip', value || null)} />
          <Field id="edu-phone" label="Phone" max={EDUCATION_FIELD_LIMITS.phone} value={content.phone ?? ''} multiline
            hint="Include every campus number or admissions line."
            onChange={value => set('phone', value || null)} />
          <Field id="edu-website" label="Website" max={EDUCATION_FIELD_LIMITS.website} value={content.websiteDisplay ?? ''} placeholder="school.org"
            onChange={value => {
              const next = value || null
              setContent(prev => ({ ...prev, website: next, websiteDisplay: next }))
            }} />
          <Field id="edu-email" label="Public email" max={EDUCATION_FIELD_LIMITS.email} value={content.email ?? ''} placeholder={content.emailNote ?? ''}
            type="email" onChange={value => set('email', value || null)} />
          <Field id="edu-leadership" label="Leadership" max={EDUCATION_FIELD_LIMITS.leadership} value={content.leadership ?? ''} multiline
            onChange={value => set('leadership', value || null)} />
        </div>
        <Field id="edu-grade" label="Grades served" max={EDUCATION_FIELD_LIMITS.grade} value={content.grade ?? ''} multiline
          onChange={value => set('grade', value || null)} />
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">What families read</legend>
        <Area id="edu-mission" label="Mission" max={EDUCATION_FIELD_LIMITS.mission} value={content.mission} onChange={v => set('mission', v)} />
        <Area id="edu-extra" label="Extracurriculars" max={EDUCATION_FIELD_LIMITS.extracurricular} value={content.extracurricular} onChange={v => set('extracurricular', v)} />
        <Area id="edu-description" label="Description" max={EDUCATION_FIELD_LIMITS.description} value={content.description} onChange={v => set('description', v)} />
        <Area id="edu-other" label="Other" max={EDUCATION_FIELD_LIMITS.other} value={content.other} onChange={v => set('other', v)} />
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">Admissions details</legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="edu-tuition" label="Tuition range" max={EDUCATION_FIELD_LIMITS.tuitionRange} value={content.tuitionRange ?? ''} placeholder="$8,000–$14,000"
            onChange={value => set('tuitionRange', value || null)} />
          <Field id="edu-deadlines" label="Application deadlines" max={EDUCATION_FIELD_LIMITS.applicationDeadlines} value={content.applicationDeadlines ?? ''}
            onChange={value => set('applicationDeadlines', value || null)} />
          <Field id="edu-care" label="Before / after care" max={EDUCATION_FIELD_LIMITS.beforeAfterCare} value={content.beforeAfterCare ?? ''}
            onChange={value => set('beforeAfterCare', value || null)} />
          <Field id="edu-transport" label="Transportation" max={EDUCATION_FIELD_LIMITS.transportation} value={content.transportation ?? ''}
            onChange={value => set('transportation', value || null)} />
          <Field id="edu-class-size" label="Average class size" max={EDUCATION_FIELD_LIMITS.classSize} value={content.classSize ?? ''}
            onChange={value => set('classSize', value || null)} />
          <Field id="edu-ratio" label="Student-teacher ratio" max={EDUCATION_FIELD_LIMITS.studentTeacherRatio} value={content.studentTeacherRatio ?? ''}
            onChange={value => set('studentTeacherRatio', value || null)} />
        </div>
        <Field id="edu-accreditation" label="Accreditation" max={EDUCATION_FIELD_LIMITS.accreditation} value={content.accreditation ?? ''}
          onChange={value => set('accreditation', value || null)} />
        <Area id="edu-support" label="Special-needs and learning support" max={EDUCATION_FIELD_LIMITS.learningSupport} value={content.learningSupport} onChange={v => set('learningSupport', v)} />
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
            <Field id={`edu-house-note-${index}`} label="Note" max={EDUCATION_FIELD_LIMITS.openHouseNote} value={house.note ?? ''}
              onChange={value => setHouse(index, { note: value || null })} />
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
          <Field id="edu-adm-name" label="Name" max={EDUCATION_FIELD_LIMITS.admissionsName} value={privateContact.name ?? ''}
            onChange={value => setPrivateContact(p => ({ ...p, name: value || null }))} />
          <Field id="edu-adm-email" label="Email" max={EDUCATION_FIELD_LIMITS.admissionsEmail} value={privateContact.email ?? ''}
            type="email" onChange={value => setPrivateContact(p => ({ ...p, email: value || null }))} />
          <Field id="edu-adm-phone" label="Phone" max={EDUCATION_FIELD_LIMITS.admissionsPhone} value={privateContact.phone ?? ''} multiline
            onChange={value => setPrivateContact(p => ({ ...p, phone: value || null }))} />
        </div>
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <legend className="px-1 text-base font-semibold">Who is filling this out</legend>
        <p className="text-xs text-muted-foreground">The magazine uses this to reach you. Your name and email are required when you submit. Title and phone are optional. A saved draft can leave them blank.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="edu-contact-name" label="Your name" max={EDUCATION_FIELD_LIMITS.contactName} value={person.name ?? ''} required autoComplete="name"
            onChange={value => setPerson(p => ({ ...p, name: value || null }))} />
          <Field id="edu-contact-title" label="Title" max={EDUCATION_FIELD_LIMITS.contactTitle} value={person.title ?? ''} autoComplete="organization-title"
            onChange={value => setPerson(p => ({ ...p, title: value || null }))} />
          <Field id="edu-contact-email" label="Your email" max={EDUCATION_FIELD_LIMITS.contactEmail} value={person.email ?? ''} required autoComplete="email"
            type="email" onChange={value => setPerson(p => ({ ...p, email: value || null }))} />
          <Field id="edu-contact-phone" label="Your phone" max={EDUCATION_FIELD_LIMITS.contactPhone} value={person.phone ?? ''} autoComplete="tel" multiline
            onChange={value => setPerson(p => ({ ...p, phone: value || null }))} />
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

function Field({
  id, label, value, max, onChange, required, placeholder, hint, multiline, autoComplete, type,
}: {
  id: string
  label: string
  value: string
  max: number
  onChange: (value: string) => void
  required?: boolean
  placeholder?: string
  hint?: string
  multiline?: boolean
  autoComplete?: string
  type?: 'email' | 'text'
}) {
  const over = value.length > max
  const counterId = `${id}-count`
  return (
    <label className={labelCls} htmlFor={id}>{label}
      {multiline ? (
        <textarea id={id} className={`${inputCls} min-h-32`} required={required} placeholder={placeholder}
          autoComplete={autoComplete} aria-describedby={counterId} aria-invalid={over || undefined}
          value={value} onChange={e => onChange(e.target.value)} />
      ) : (
        <input id={id} className={inputCls} required={required} placeholder={placeholder} type={type ?? 'text'}
          autoComplete={autoComplete} aria-describedby={counterId} aria-invalid={over || undefined}
          value={value} onChange={e => onChange(e.target.value)} />
      )}
      {hint && <span className="mt-1 block text-xs font-normal text-muted-foreground">{hint}</span>}
      <CharCount id={counterId} length={value.length} max={max} />
    </label>
  )
}

function Area({ id, label, max, value, onChange }: { id: string; label: string; max: number; value: string | null; onChange: (value: string | null) => void }) {
  const text = value ?? ''
  const over = text.length > max
  const counterId = `${id}-count`
  return (
    <label className={labelCls} htmlFor={id}>{label}
      <textarea id={id} className={`${inputCls} min-h-28`} aria-describedby={counterId} aria-invalid={over || undefined}
        value={text} onChange={e => onChange(e.target.value || null)} />
      <CharCount id={counterId} length={text.length} max={max} />
    </label>
  )
}

function CharCount({ id, length, max }: { id: string; length: number; max: number }) {
  const over = length > max
  return (
    <span id={id} className={`mt-1 block text-xs font-normal ${over ? 'text-red-700' : 'text-muted-foreground'}`}>
      {over
        ? `${length} / ${max} characters. Shorten this answer before saving.`
        : `${length} / ${max} characters`}
    </span>
  )
}
