/**
 * Cambridge registered schools in Malawi, for the checklist's School picker.
 *
 * Source: Cambridge International "Find a Cambridge school", location Malawi
 * (https://www.cambridgeinternational.org/why-choose-us/find-a-cambridge-school/?Location=Malawi),
 * read 5 December 2026: 27 centres, towns from the directory's city filter.
 * Names are as listed, in normal capitals. A school not here is typed in
 * through "Other school".
 */
export const SCHOOLS = [
  { name: 'Bambino Schools', town: 'Lilongwe' },
  { name: 'Bedir Star International High School', town: 'Lilongwe' },
  { name: 'Blantyre Baptist Academy', town: 'Blantyre' },
  { name: 'British Council Blantyre', town: 'Blantyre' },
  { name: 'Central High International School', town: 'Blantyre' },
  { name: "Eagle's Nest Christian Academy", town: 'Lilongwe' },
  { name: 'Edge View International Academy', town: 'Lilongwe' },
  { name: "God's Grace Academy", town: 'Blantyre' },
  { name: 'Growing Star Montessori', town: 'Blantyre' },
  { name: 'Hillview International School', town: 'Limbe' },
  { name: 'Jill Schools International', town: 'Blantyre' },
  { name: 'Joyce Banda Foundation', town: 'Blantyre' },
  { name: 'Kalibu Academy', town: 'Blantyre' },
  { name: 'Kamuzu Academy', town: 'Kasungu' },
  { name: "Lili's Montessori School", town: 'Lilongwe' },
  { name: 'Lilongwe Academy International School', town: 'Lilongwe' },
  { name: 'Lilongwe Private School', town: 'Lilongwe' },
  { name: 'Mount Sinai International School', town: 'Lilongwe' },
  { name: 'Mzuzu Academy', town: 'Mzuzu' },
  { name: 'Paramount International Academy', town: 'Lilongwe' },
  { name: 'Sapitwa International Academy', town: 'Lilongwe' },
  { name: 'Sir Harry Johnston International School', town: 'Zomba' },
  { name: 'Southend Secondary School', town: 'Blantyre' },
  { name: 'Sparrows Christian Academy', town: 'Lilongwe' },
  { name: "St Andrew's International High School", town: 'Blantyre' },
  { name: "St Patrick's Academy", town: 'Blantyre' },
  { name: 'Zomba Private Primary & Secondary School', town: 'Zomba' },
]

/** LHQ teaches in Lilongwe, so the picker offers the schools in and around
 * it: Lilongwe itself, plus Kamuzu Academy (Kasungu, about two hours away).
 * Add a town here when LHQ opens somewhere new. */
export const PICKER_TOWNS = ['Lilongwe', 'Kasungu']

export const PICKER_SCHOOLS = SCHOOLS.filter((s) => PICKER_TOWNS.includes(s.town))

/** The picker value for "the school is not in the list". */
export const OTHER_SCHOOL = '__other__'

export function isListedSchool(name) {
  return PICKER_SCHOOLS.some((s) => s.name === name)
}

/** The picker's options: each nearby school with its town, then Other school. */
export function schoolOptions() {
  return [
    ...PICKER_SCHOOLS.map((s) => ({ value: s.name, label: s.name, hint: s.town })),
    { value: OTHER_SCHOOL, label: 'Other school', hint: 'Type its name' },
  ]
}

/** What the picker shows for this student: a listed school, Other, or nothing. */
export function schoolChoice(student) {
  if (student.schoolOther) return OTHER_SCHOOL
  if (isListedSchool(student.school)) return student.school
  // A name typed before the picker existed (an older saved draft).
  return student.school ? OTHER_SCHOOL : ''
}

/** The student fields after picking `value` in the School picker. Picking
 * Other again keeps the name already typed. */
export function pickSchool(value, student) {
  if (value !== OTHER_SCHOOL) return { school: value, schoolOther: false }
  const typed = schoolChoice(student) === OTHER_SCHOOL ? student.school : ''
  return { school: typed, schoolOther: true }
}
