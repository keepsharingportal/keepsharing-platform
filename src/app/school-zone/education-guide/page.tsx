import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BookOpen, Filter, MapPin, Star } from 'lucide-react'
import { Navigation } from '@/components/Navigation'
import { PublicFooter } from '@/components/PublicFooter'
import { GuideCategoryBlocks } from '@/components/guides/GuideCategoryBlocks'
import { SectionSponsorBanner } from '@/components/guides/SectionSponsorBanner'
import { Badge } from '@/components/ui/badge'
import { PageHeader, SectionHeader, SidebarWidget, ListingCard } from '@/components/theme'
import { loadBrandContext } from '@/lib/brand-context'
import { EDUCATION_GUIDE_PATH, EDUCATION_GUIDE_TYPE } from '@/lib/education-guide/constants'
import { categoryRank } from '@/lib/education-guide/constants'
import { filterSchools } from '@/lib/education-guide/filter'
import { cityStateZip } from '@/lib/education-guide/model'
import type { EducationSchool } from '@/lib/education-guide/model'
import type { ListingData } from '@/components/theme/ListingCard'
import { educationGuideGate, loadSchools } from '@/lib/education-guide/records'
import { guideMarketCopy } from '@/lib/guides/market-copy'

export const dynamic = 'force-dynamic'

const URL_SLUG = 'school-zone/education-guide'

export async function generateMetadata(): Promise<Metadata> {
  const { market } = await loadBrandContext()
  const gate = await educationGuideGate()
  const { buildPageMetadata } = await import('@/lib/seo/metadata')
  const meta = await buildPageMetadata({
    title: 'Education Guide',
    description: `Private, independent, faith-based, homeschool, and learning-support schools serving ${market.regionLabel} families.`,
    path: EDUCATION_GUIDE_PATH,
    type: 'website',
    keywords: [`${market.regionLabel} schools`, `${market.city} private schools`, 'education guide'],
  })
  if (gate !== 'live') return { ...meta, robots: { index: false, follow: false } }
  return meta
}

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? ''
}

function listingFromSchool(school: EducationSchool): ListingData {
  const hook = school.description || school.mission || school.extracurricular
  return {
    id: school.id,
    slug: school.id,
    business_name: school.name,
    card_hook: hook,
    hero_photo_url: school.photoUrls[0] || school.logoUrl,
    city_state_zip: [school.address, cityStateZip(school)].filter(Boolean).join(', ') || null,
    website_url: school.website,
    office_phone: school.phone,
    contact_email: school.email,
  }
}

export default async function EducationGuidePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; city?: string; grade?: string; choose?: string; preview?: string }>
}) {
  const gate = await educationGuideGate()
  if (gate === 'hidden') notFound()
  const preview = gate === 'preview'
  const query = await searchParams
  const category = one(query.category)
  const city = one(query.city)
  const grade = one(query.grade) || 'all'
  const choose = one(query.choose) === '1'

  const { market } = await loadBrandContext()
  const schools = await loadSchools(market.slug, preview)
  let intro: string | null = null
  try {
    const copy = await guideMarketCopy(EDUCATION_GUIDE_TYPE, {})
    intro = copy.subtitle ?? copy.shortDescription ?? null
  } catch {
    intro = null
  }

  const filtered = filterSchools(schools, {
    category: category || 'all',
    city: city || 'all',
    grade,
    chooseAct: choose,
  })
  const counts = new Map<string, number>()
  for (const school of schools) counts.set(school.category, (counts.get(school.category) ?? 0) + 1)
  const categories = [...counts.entries()].sort((a, b) => categoryRank(a[0]) - categoryRank(b[0]) || a[0].localeCompare(b[0]))
  const cities = [...new Set(schools.map(s => s.city).filter((c): c is string => Boolean(c)))].sort()

  const featured = filtered.filter(s => s.tier !== 'basic')
  const basic = filtered.filter(s => s.tier === 'basic')
  const sections = categories
    .map(([name]) => ({ name, schools: basic.filter(s => s.category === name) }))
    .filter(section => section.schools.length > 0)

  function href(next: { category?: string; city?: string; grade?: string; choose?: boolean }) {
    const params = new URLSearchParams()
    if (preview) params.set('preview', '1')
    const cat = next.category ?? category
    const nextCity = next.city ?? city
    const nextGrade = next.grade ?? grade
    const nextChoose = next.choose ?? choose
    if (cat) params.set('category', cat)
    if (nextCity) params.set('city', nextCity)
    if (nextGrade && nextGrade !== 'all') params.set('grade', nextGrade)
    if (nextChoose) params.set('choose', '1')
    const q = params.toString()
    return q ? `${EDUCATION_GUIDE_PATH}?${q}` : EDUCATION_GUIDE_PATH
  }

  const jsonLd = gate === 'live' ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${market.displayName} Education Guide`,
    itemListElement: filtered.map((school, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: school.name,
      url: school.website ?? undefined,
    })),
  } : null

  return (
    <div className="min-h-screen bg-background public-page">
      <Navigation />
      {preview && (
        <div className="bg-amber-100 border-b-2 border-amber-400 text-amber-900">
          <div className="container py-2.5 text-sm font-semibold text-center">
            Preview — this guide is not public yet. Turn it on in guide settings when ready.
          </div>
        </div>
      )}
      <PageHeader
        title="Education Guide"
        subtitle={intro ?? `Private, independent, faith-based, homeschool, and learning-support schools serving ${market.regionLabel} families.`}
        badge={{ text: `${new Date().getFullYear()} Edition`, variant: 'default' }}
        variant="primary"
        size="lg"
      >
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <BookOpen className="h-4 w-4 text-primary" />
            {schools.length} listings
          </span>
          {categories.length > 0 && (
            <span className="flex items-center gap-1.5">
              <Filter className="h-4 w-4 text-primary" />
              {categories.length} categories
            </span>
          )}
        </div>
      </PageHeader>

      <main className="container py-10 lg:py-14">
        {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />}
        <div className="grid lg:grid-cols-12 gap-10">
          <div className="lg:col-span-8 space-y-12">
            <SectionSponsorBanner guideName="Education Guide" guideUrlSlug={URL_SLUG} />

            {categories.length >= 4 && !category && (
              <section>
                <SectionHeader title="Browse by Category" icon={Filter} />
                <GuideCategoryBlocks categories={categories} urlSlug={URL_SLUG} preview={preview} />
              </section>
            )}

            {featured.length > 0 && (
              <section>
                <SectionHeader
                  title={category ? `Featured in ${category}` : 'Featured Schools'}
                  icon={Star}
                  iconColor="accent"
                />
                <div className="grid gap-5 lg:grid-cols-2">
                  {featured.map(school => (
                    <ListingCard
                      key={school.id}
                      listing={listingFromSchool(school)}
                      guideUrlSlug={URL_SLUG}
                      guideContext={EDUCATION_GUIDE_TYPE}
                      variant="featured"
                      linkToDetail={false}
                    />
                  ))}
                </div>
              </section>
            )}

            {sections.map(section => (
              <section key={section.name}>
                <h2 className="text-2xl font-bold text-foreground mb-6">{section.name}</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  {section.schools.map(school => (
                    <ListingCard
                      key={school.id}
                      listing={listingFromSchool(school)}
                      guideUrlSlug={URL_SLUG}
                      guideContext={EDUCATION_GUIDE_TYPE}
                      variant="compact"
                      linkToDetail={false}
                      facts={[
                        ...(school.grade ? [{ key: 'grade', label: 'Grades', value: school.grade }] : []),
                        ...(school.acceptsChooseAct ? [{ key: 'choose', label: 'CHOOSE Act', value: 'Alabama CHOOSE Act' }] : []),
                        ...(school.openHouses[0] ? [{ key: 'dates', label: 'Open house', value: school.openHouses[0].date }] : []),
                      ]}
                    />
                  ))}
                </div>
              </section>
            ))}

            {filtered.length === 0 && (
              <div className="rounded-2xl border-2 border-dashed border-border/60 bg-muted/20 px-8 py-14 text-center">
                <h3 className="text-xl font-bold text-foreground mb-2">No schools match</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto mb-6">
                  {choose
                    ? 'No schools in this guide have confirmed Alabama CHOOSE Act participation yet.'
                    : 'Try another section, city, or grade.'}
                </p>
                <Link href={preview ? `${EDUCATION_GUIDE_PATH}?preview=1` : EDUCATION_GUIDE_PATH} className="text-sm font-semibold text-primary">
                  Show all schools
                </Link>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-20 lg:self-start">
            <SidebarWidget title="Filter Results" icon={Filter}>
              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Section</p>
                  <div className="flex flex-wrap gap-2">
                    <Link href={href({ category: '' })}><Badge variant={!category ? 'default' : 'outline'}>All</Badge></Link>
                    {categories.map(([name, count]) => (
                      <Link key={name} href={href({ category: name })}>
                        <Badge variant={category === name ? 'default' : 'outline'}>{name} ({count})</Badge>
                      </Link>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1"><MapPin className="h-3 w-3" /> City</p>
                  <div className="flex flex-wrap gap-2">
                    <Link href={href({ city: '' })}><Badge variant={!city ? 'default' : 'outline'}>All</Badge></Link>
                    {cities.map(name => (
                      <Link key={name} href={href({ city: name })}>
                        <Badge variant={city === name ? 'default' : 'outline'}>{name}</Badge>
                      </Link>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">Grade</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      ['all', 'All grades'],
                      ['early', 'Early childhood'],
                      ['elementary', 'Elementary'],
                      ['middle', 'Middle'],
                      ['high', 'High school'],
                      ['homeschool', 'Homeschool'],
                    ].map(([id, label]) => (
                      <Link key={id} href={href({ grade: id })}>
                        <Badge variant={grade === id ? 'default' : 'outline'}>{label}</Badge>
                      </Link>
                    ))}
                  </div>
                </div>
                {market.state === 'AL' && (
                  <Link href={href({ choose: !choose })}>
                    <Badge variant={choose ? 'default' : 'outline'}>Alabama CHOOSE Act</Badge>
                  </Link>
                )}
              </div>
            </SidebarWidget>
          </aside>
        </div>
      </main>
      <PublicFooter />
    </div>
  )
}
