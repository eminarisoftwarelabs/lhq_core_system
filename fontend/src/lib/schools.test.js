import { describe, expect, it } from 'vitest'
import { isListedSchool, OTHER_SCHOOL, PICKER_SCHOOLS, pickSchool, schoolChoice, schoolOptions, SCHOOLS } from './schools'

describe('SCHOOLS', () => {
  it('lists the 27 Cambridge schools in Malawi, sorted and unique', () => {
    const names = SCHOOLS.map((s) => s.name)
    expect(names).toHaveLength(27)
    expect(new Set(names).size).toBe(27)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  })

  it('gives every school a town and a name that fits the 150 character field', () => {
    for (const s of SCHOOLS) {
      expect(s.town).toMatch(/^(Blantyre|Kasungu|Lilongwe|Limbe|Mzuzu|Zomba)$/)
      expect(s.name.length).toBeLessThanOrEqual(150)
    }
  })
})

describe('PICKER_SCHOOLS', () => {
  it('offers the 11 Lilongwe schools plus Kamuzu Academy', () => {
    expect(PICKER_SCHOOLS).toHaveLength(12)
    expect(PICKER_SCHOOLS.filter((s) => s.town === 'Lilongwe')).toHaveLength(11)
    expect(PICKER_SCHOOLS.filter((s) => s.town !== 'Lilongwe').map((s) => s.name)).toEqual(['Kamuzu Academy'])
  })

  it('leaves out schools far from Lilongwe', () => {
    expect(isListedSchool('Hillview International School')).toBe(false)
    expect(isListedSchool('Mzuzu Academy')).toBe(false)
    expect(isListedSchool('Sir Harry Johnston International School')).toBe(false)
  })
})

describe('schoolOptions', () => {
  it('shows each nearby school with its town, then Other school last', () => {
    const options = schoolOptions()
    expect(options[0]).toEqual({ value: 'Bambino Schools', label: 'Bambino Schools', hint: 'Lilongwe' })
    expect(options).toContainEqual({ value: 'Kamuzu Academy', label: 'Kamuzu Academy', hint: 'Kasungu' })
    expect(options.at(-1)).toMatchObject({ value: OTHER_SCHOOL, label: 'Other school' })
    expect(options).toHaveLength(13)
  })
})

describe('schoolChoice', () => {
  it('is blank when nothing is chosen', () => {
    expect(schoolChoice({ school: '', schoolOther: false })).toBe('')
  })

  it('is the school when a listed one is chosen', () => {
    expect(schoolChoice({ school: 'Kamuzu Academy', schoolOther: false })).toBe('Kamuzu Academy')
  })

  it('is Other while the parent types a name, even one that matches the list', () => {
    expect(schoolChoice({ school: '', schoolOther: true })).toBe(OTHER_SCHOOL)
    expect(schoolChoice({ school: 'Kamuzu Academy', schoolOther: true })).toBe(OTHER_SCHOOL)
  })

  it('treats a typed name from an older draft as Other', () => {
    expect(schoolChoice({ school: 'Chipembere Secondary' })).toBe(OTHER_SCHOOL)
    expect(isListedSchool('Chipembere Secondary')).toBe(false)
  })
})

describe('pickSchool', () => {
  it('sets a listed school', () => {
    expect(pickSchool('Kamuzu Academy', { school: 'x', schoolOther: true })).toEqual({ school: 'Kamuzu Academy', schoolOther: false })
  })

  it('starts Other blank when coming from a listed school', () => {
    expect(pickSchool(OTHER_SCHOOL, { school: 'Kamuzu Academy', schoolOther: false })).toEqual({ school: '', schoolOther: true })
  })

  it('keeps the typed name when Other is picked again', () => {
    expect(pickSchool(OTHER_SCHOOL, { school: 'Chipembere', schoolOther: true })).toEqual({ school: 'Chipembere', schoolOther: true })
  })
})
