'use client'

import { useMemo, useState } from 'react'
import { categoryRank } from '@/lib/education-guide/constants'
import { filterSchools } from '@/lib/education-guide/filter'
import type { EducationSchool } from '@/lib/education-guide/model'

interface Props {
  schools: EducationSchool[]
  preview: boolean
  region: string
  showChooseAct: boolean
  intro: string | null
}

const GRADE_BANDS = [
  { id: 'all', label: 'All grades' },
  { id: 'early', label: 'Early childhood' },
  { id: 'elementary', label: 'Elementary' },
  { id: 'middle', label: 'Middle school' },
  { id: 'high', label: 'High school' },
  { id: 'homeschool', label: 'Homeschool' },
] as const

function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

export function EducationGuideBrowser({ schools, preview, region, showChooseAct, intro }: Props) {
  const [category, setCategory] = useState('all')
  const [city, setCity] = useState('all')
  const [grade, setGrade] = useState('all')
  const [choose, setChoose] = useState(false)

  const cities = useMemo(() => {
    const set = new Set<string>()
    for (const school of schools) if (school.city) set.add(school.city)
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [schools])

  const categories = useMemo(() => {
    const set = new Set(schools.map(s => s.category))
    return [...set].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b))
  }, [schools])

  const visible = filterSchools(schools, { category, city, grade, chooseAct: choose })

  const grouped = categories
    .filter(name => category === 'all' || name === category)
    .map(name => ({ name, schools: visible.filter(s => s.category === name) }))
    .filter(group => group.schools.length > 0)

  return (
    <div>
      {preview && (
        <p className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Draft preview. This Education Guide is not in the site navigation and is hidden from search until an editor turns it on.
          {schools.some(s => !s.published) ? ' Unpublished drafts are included so the print list can be reviewed.' : ''}
        </p>
      )}

      <header className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">School Zone</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Education Guide</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          {intro ?? `Private, independent, faith-based, homeschool, and learning-support schools serving ${region} families.`}
        </p>
      </header>

      <form className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={e => e.preventDefault()}>
        <label className="block text-sm font-medium text-foreground">
          Section
          <select value={category} onChange={e => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="all">All sections</option>
            {categories.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-foreground">
          City
          <select value={city} onChange={e => setCity(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="all">All cities</option>
            {cities.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-foreground">
          Grade level
          <select value={grade} onChange={e => setGrade(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
            {GRADE_BANDS.map(band => <option key={band.id} value={band.id}>{band.label}</option>)}
          </select>
        </label>
        {showChooseAct ? (
          <label className="flex items-end gap-2 pb-2 text-sm font-medium text-foreground">
            <input type="checkbox" checked={choose} onChange={e => setChoose(e.target.checked)} className="h-4 w-4 rounded border-border" />
            Alabama CHOOSE Act
          </label>
        ) : <span />}
      </form>

      <p className="mb-6 text-sm text-muted-foreground">
        Showing {visible.length} of {schools.length} {schools.length === 1 ? 'school' : 'schools'}
      </p>

      {grouped.length === 0 && (
        <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {choose
            ? 'No schools in this guide have confirmed Alabama CHOOSE Act participation yet.'
            : 'No schools match those filters.'}
        </p>
      )}

      <div className="space-y-10">
        {grouped.map(group => (
          <section key={group.name} aria-labelledby={`section-${group.name}`}>
            <h2 id={`section-${group.name}`} className="mb-4 border-b border-border pb-2 text-2xl font-bold text-foreground">
              {group.name}
            </h2>
            <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {group.schools.map(school => <SchoolCard key={school.id} school={school} />)}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

function SchoolCard({ school }: { school: EducationSchool }) {
  const enhanced = school.tier !== 'basic'
  const blurb = school.description || school.mission
  const shown = enhanced || !blurb || blurb.length <= 420 ? blurb : `${blurb.slice(0, 420).replace(/\s+\S*$/, '')}…`
  const house = enhanced ? school.openHouses[0] : null

  return (
    <li className={`min-w-0 rounded-2xl border p-5 ${enhanced ? 'border-primary/40 bg-primary/5' : 'border-border bg-card'}`}>
      <div className="flex items-start gap-4">
        {enhanced && school.logoUrl && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- storage URLs are not on the image optimizer allow-list */}
            <img src={school.logoUrl} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-white object-contain" />
          </>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold text-foreground">{school.name}</h3>
            {enhanced && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary-foreground">
                {school.tier === 'advertorial' ? 'Feature' : 'Advertiser'}
              </span>
            )}
            {!school.published && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Draft</span>
            )}
          </div>
          {school.grade && <p className="mt-1 text-sm text-muted-foreground">{school.grade}</p>}
        </div>
      </div>

      {enhanced && school.photoUrls[0] && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- storage URLs are not on the image optimizer allow-list */}
          <img src={school.photoUrls[0]} alt="" className="mt-4 h-44 w-full rounded-xl object-cover" />
        </>
      )}

      <dl className="mt-4 space-y-1 break-words text-sm text-foreground [overflow-wrap:anywhere]">
        {(school.address || school.city) && (
          <div>{[school.address, school.city, school.zip].filter(Boolean).join(', ')}</div>
        )}
        {school.leadership && <div><span className="text-muted-foreground">Leadership: </span>{school.leadership}</div>}
        {school.phone && <div><a className="text-primary underline-offset-2 hover:underline" href={telHref(school.phone)}>{school.phone}</a></div>}
        {school.website && (
          <div><a className="text-primary underline-offset-2 hover:underline" href={school.website}>{school.websiteDisplay || school.website}</a></div>
        )}
        {school.email && <div><a className="text-primary underline-offset-2 hover:underline" href={`mailto:${school.email}`}>{school.email}</a></div>}
        {!school.email && school.emailNote && <div className="text-muted-foreground">{school.emailNote}</div>}
      </dl>

      {school.mission && school.mission !== shown && (
        <p className="mt-3 text-sm italic leading-relaxed text-muted-foreground">{school.mission}</p>
      )}
      {shown && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-foreground">{shown}</p>}

      {enhanced && (school.tuitionRange || school.acceptsChooseAct || school.acceptsAaa || school.accreditation) && (
        <ul className="mt-3 flex flex-wrap gap-2 text-xs">
          {school.tuitionRange && <li className="rounded-full bg-background px-2 py-1">{school.tuitionRange}</li>}
          {school.acceptsChooseAct && <li className="rounded-full bg-background px-2 py-1">CHOOSE Act</li>}
          {school.acceptsAaa && <li className="rounded-full bg-background px-2 py-1">AAA scholarships</li>}
          {school.accreditation && <li className="rounded-full bg-background px-2 py-1">{school.accreditation}</li>}
        </ul>
      )}

      {house && (
        <p className="mt-4 rounded-xl bg-background px-3 py-2 text-sm">
          <span className="font-semibold">Open house: </span>
          {house.date}{house.startTime ? ` · ${house.startTime}` : ''}{house.endTime ? `–${house.endTime}` : ''}
          {house.note ? ` · ${house.note}` : ''}
        </p>
      )}

      {school.tier === 'advertorial' && school.advertorialUrl && (
        <p className="mt-3">
          <a className="text-sm font-semibold text-primary underline-offset-2 hover:underline" href={school.advertorialUrl}>
            Read the school feature
          </a>
        </p>
      )}
    </li>
  )
}
