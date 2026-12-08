import type { Metadata } from 'next'
import { Navigation } from '@/components/Navigation'
import { PublicFooter } from '@/components/PublicFooter'
import { loadBrand } from '@/lib/brands'
import { chromeForBrand } from '@/lib/brands'
import { MARKETS } from '@/lib/markets'
import { loadProfileByToken, loadSalesPitch, markProfileOpened } from '@/lib/education-guide/records'
import { chooseEditSource, EMPTY_CONTACT } from '@/lib/education-guide/progress'
import { UpdateForm } from './UpdateForm'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Update your Education Guide listing',
  robots: { index: false, follow: false },
}

export default async function EducationGuideUpdatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const profile = await loadProfileByToken(token)

  if (!profile) {
    return (
      <>
        <Navigation />
        <main className="mx-auto max-w-xl px-4 py-16 text-center">
          <h1 className="text-2xl font-bold text-foreground">Link not found</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            This update link is not valid. Ask the magazine to send a new one.
          </p>
        </main>
        <PublicFooter />
      </>
    )
  }

  const market = MARKETS.find(m => m.slug === profile.market) ?? MARKETS[0]
  const brand = await loadBrand(profile.market)
  const chrome = chromeForBrand(brand ?? {
    slug: profile.market,
    displayName: market.displayName,
    market,
    voice: null,
  })
  const contact = chrome.contactEmailEditorial ?? chrome.contactEmail
  const pitch = await loadSalesPitch(profile.market)
  await markProfileOpened(profile.listingId)
  const source = chooseEditSource({
    draftSavedAt: profile.draftSavedAt,
    lastSubmittedAt: profile.lastSubmittedAt,
    hasPending: Boolean(profile.pending),
  })
  const editing = source === 'draft' ? profile.draft : null
  const pending = source === 'pending' ? profile.pending : null
  const extras = editing?.extras ?? pending?.extras
  const materialChoice = (kind: 'ad' | 'advertorial') => {
    const response = extras?.[kind]
    return {
      decision: response?.decision ?? 'approve' as const,
      note: response?.note ?? '',
      replacementPath: response?.replacementPath ?? null,
      replacementName: response?.replacementName ?? null,
    }
  }

  return (
    <>
      <Navigation brandSlug={profile.market} chrome={chrome} />
      <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <UpdateForm
          token={token}
          brandName={market.displayName}
          contactEmail={contact}
          initial={editing?.content ?? pending?.payload ?? profile.content}
          admissions={editing?.admissions ?? pending?.admissions ?? profile.admissions}
          contactPerson={editing?.contact ?? pending?.contact ?? profile.contact ?? EMPTY_CONTACT}
          adChoiceInitial={materialChoice('ad')}
          advertorialChoiceInitial={materialChoice('advertorial')}
          pitch={pitch}
          ad={profile.ad}
          advertorialFile={profile.advertorialFile}
          advertorialUrl={profile.advertorialUrl}
        />
      </main>
      <PublicFooter brandSlug={profile.market} chrome={chrome} />
    </>
  )
}
