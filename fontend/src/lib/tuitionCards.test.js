import { describe, expect, it } from 'vitest'
import { bracketsText, checklistLink, daysText, gradeText, shareMessage, whatsAppUrl } from './tuitionCards'

const MORNING = { value: 'MORNING', label: 'Mornings', from: '08:00', to: '12:00' }
const AFTERNOON = { value: 'AFTERNOON', label: 'Afternoons', from: '12:00', to: '17:00' }

describe('tuition card text', () => {
  it('formats days, time brackets and grades', () => {
    expect(daysText([0, 2, 6])).toBe('Mon, Wed, Sun')
    expect(bracketsText([MORNING, AFTERNOON])).toBe('Mornings (08:00 to 12:00), Afternoons (12:00 to 17:00)')
    expect(bracketsText([AFTERNOON])).toBe('Afternoons (12:00 to 17:00)')
    expect(bracketsText(undefined)).toBe('')
    expect(gradeText({ latest_grade: 'C' })).toBe('C')
    expect(gradeText({ latest_grade: '' })).toBe('')
  })
})

describe('sharing the checklist', () => {
  it('builds the link from the site address', () => {
    expect(checklistLink('https://lhq.example.com')).toBe('https://lhq.example.com/checklist')
    expect(checklistLink('http://localhost:5173/')).toBe('http://localhost:5173/checklist')
  })

  it('fills in the WhatsApp message with the link', () => {
    const link = 'https://lhq.example.com/checklist'
    expect(shareMessage(link)).toBe(
      "Hello! Please fill in this short LHQ topic checklist so we know which subjects and topics you'd like help with. It takes about 3 minutes: https://lhq.example.com/checklist",
    )
    const url = new URL(whatsAppUrl(link))
    expect(url.origin + url.pathname).toBe('https://wa.me/')
    expect(url.searchParams.get('text')).toBe(shareMessage(link))
  })
})
