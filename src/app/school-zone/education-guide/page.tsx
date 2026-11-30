import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Navigation } from '@/components/Navigation'
import { PublicFooter } from '@/components/PublicFooter'
import { loadBrandContext } from '@/lib/brand-context'
import { EDUCATION_GUIDE_PATH, EDUCATION_GUIDE_TYPE } from '@/lib/education-guide/constants'
import { educationGuideGate, loadSchools } from '@/lib/education-guide/records'
import { guideMarketCopy } from '@/lib/guides/market-copy'
import { EducationGuideBrowser } from './EducationGuideBrowser'

export const dynamic = 'force-dynamic'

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

export default async function EducationGuidePage() {
  const gate = await educationGuideGate()
  if (gate === 'hidden') notFound()

  const { market } = await loadBrandContext()
  const schools = await loadSchools(market.slug, gate === 'preview')
  let intro: string | null = null
  try {
    const copy = await guideMarketCopy(EDUCATION_GUIDE_TYPE, {})
    intro = copy.subtitle ?? copy.shortDescription ?? null
  } catch {
    intro = null
  }

  const jsonLd = gate === 'live' ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${market.displayName} Education Guide`,
    itemListElement: schools.map((school, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: school.name,
      url: school.website ?? undefined,
    })),
  } : null

  return (
    <>
      <Navigation />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {jsonLd && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        )}
        <EducationGuideBrowser
          schools={schools}
          preview={gate === 'preview'}
          region={market.regionLabel}
          showChooseAct={market.state === 'AL'}
          intro={intro}
        />
      </main>
      <PublicFooter />
    </>
  )
}
