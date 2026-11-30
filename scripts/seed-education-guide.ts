/**
 * Load the Education Guide CSV as unpublished drafts.
 *
 * Does not publish anything. Re-running updates a draft in place and
 * keeps its update link. A listing that has already been approved
 * (is_published) is left alone.
 *
 * Refuses to run unless ALLOW_EDUCATION_GUIDE_SEED=1. Point
 * NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY at the database
 * you mean — never production until you have decided to.
 *
 *   ALLOW_EDUCATION_GUIDE_SEED=1 npx tsx --env-file=.env.local scripts/seed-education-guide.ts
 *
 * Optional: --market rrp   --file data/education-guide/RRP-Education-Guide-2026-InData.csv
 */

import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { EDUCATION_GUIDE_TYPE, SOURCE_CSV_FILENAME } from '../src/lib/education-guide/constants'
import { parseEducationCsv } from '../src/lib/education-guide/csv'
import { listingProjection } from '../src/lib/education-guide/model'
import { MARKETS } from '../src/lib/markets'

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`)
  if (index === -1 || !process.argv[index + 1]) return fallback
  return process.argv[index + 1]
}

async function main() {
  if (process.env.ALLOW_EDUCATION_GUIDE_SEED !== '1') {
    console.error('Refusing to seed. Set ALLOW_EDUCATION_GUIDE_SEED=1 and point the Supabase env vars at a non-production database.')
    process.exit(1)
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.')
    process.exit(1)
  }

  const market = arg('market', 'rrp')
  const state = MARKETS.find(m => m.slug === market)?.state ?? 'AL'
  const file = path.resolve(arg('file', 'data/education-guide/RRP-Education-Guide-2026-InData.csv'))
  const host = new URL(url).host

  console.log(`Seeding Education Guide drafts`)
  console.log(`  database host: ${host}`)
  console.log(`  market:        ${market}`)
  console.log(`  file:          ${file}`)
  console.log('Listings are inserted unpublished. Nothing is approved.')

  const rows = parseEducationCsv(readFileSync(file, 'utf8'), state)
  const flagged = rows.filter(r => r.duplicateNote)
  console.log(`  parsed rows:   ${rows.length}`)
  console.log(`  flagged dupes: ${flagged.length}`)
  for (const row of flagged) {
    console.log(`    - ${row.content.name} (row ${row.sourceRow}): ${row.duplicateNote}`)
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } })

  let inserted = 0
  let updated = 0
  let skipped = 0

  for (const row of rows) {
    const { data: existing, error: findError } = await supabase
      .from('guide_listings')
      .select('id, is_published')
      .eq('market', market)
      .eq('guide_type_slug', EDUCATION_GUIDE_TYPE)
      .eq('source_csv_filename', SOURCE_CSV_FILENAME)
      .eq('source_csv_row_number', row.sourceRow)
      .maybeSingle()

    if (findError) {
      console.error(`Lookup failed on row ${row.sourceRow}: ${findError.message}`)
      process.exit(1)
    }

    if (existing?.is_published) {
      skipped++
      continue
    }

    const projection = listingProjection(row.content, {
      market,
      tier: row.tier,
      displayOrder: row.sourceRow,
      published: false,
      sourceFile: SOURCE_CSV_FILENAME,
      sourceRow: row.sourceRow,
      includeBody: false,
    })

    let listingId = existing?.id as string | undefined

    if (listingId) {
      const { error } = await supabase.from('guide_listings').update({
        ...projection,
        updated_at: new Date().toISOString(),
      }).eq('id', listingId)
      if (error) {
        console.error(`Update failed for ${row.content.name}: ${error.message}`)
        process.exit(1)
      }
      const { error: profileError } = await supabase.from('education_guide_profiles').update({
        public_data: row.content,
        duplicate_note: row.duplicateNote,
      }).eq('listing_id', listingId)
      if (profileError) {
        console.error(`Profile update failed for ${row.content.name}: ${profileError.message}`)
        process.exit(1)
      }
      updated++
    } else {
      const { data: created, error } = await supabase
        .from('guide_listings')
        .insert({ ...projection, imported_at: new Date().toISOString() })
        .select('id')
        .single()
      if (error || !created) {
        console.error(`Insert failed for ${row.content.name}: ${error?.message}`)
        process.exit(1)
      }
      listingId = created.id as string
      const { error: profileError } = await supabase.from('education_guide_profiles').insert({
        listing_id: listingId,
        market,
        update_token: randomBytes(32).toString('hex'),
        outreach_status: 'not_contacted',
        duplicate_note: row.duplicateNote,
        public_data: row.content,
      })
      if (profileError) {
        console.error(`Profile insert failed for ${row.content.name}: ${profileError.message}`)
        process.exit(1)
      }
      inserted++
    }
  }

  console.log(`Done. inserted ${inserted}, updated ${updated}, skipped approved ${skipped}.`)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
