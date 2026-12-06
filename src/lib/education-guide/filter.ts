import type { EducationSchool } from './model'

export interface EducationFilters {
  category: string
  city: string
  grade: string
  chooseAct: boolean
}

export function matchesGrade(school: Pick<EducationSchool, 'grade' | 'category'>, band: string): boolean {
  if (band === 'all') return true
  const text = `${school.grade ?? ''} ${school.category}`
  if (band === 'homeschool') return /home\s*school/i.test(text)
  if (band === 'early') return /pre-?k|k3|k4|infant|weeks of age|preschool|months/i.test(text)
  if (band === 'elementary') return /elementary|kindergarten|\bk5\b|k-6|grades? k|1-5|lower school/i.test(text)
  if (band === 'middle') return /middle school|\b6th\b|\b7th\b|\b8th\b|6-8/i.test(text)
  if (band === 'high') return /high school|\b9th\b|\b1[0-2]th\b|9-12|upper school/i.test(text)
  return true
}

export function filterSchools(schools: EducationSchool[], filters: EducationFilters): EducationSchool[] {
  return schools.filter(school => {
    if (filters.category !== 'all' && school.category !== filters.category) return false
    if (filters.city !== 'all' && school.city !== filters.city) return false
    if (!matchesGrade(school, filters.grade)) return false
    if (filters.chooseAct && !school.acceptsChooseAct) return false
    return true
  })
}
