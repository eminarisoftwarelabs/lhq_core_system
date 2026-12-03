import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChecklistShare } from './ChecklistShare'

const LINK = 'https://lhq.example.com/checklist'
const MESSAGE =
  "Hello! Please fill in this short LHQ topic checklist so we know which subjects and topics you'd like help with. It takes about 3 minutes: https://lhq.example.com/checklist"

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  delete navigator.clipboard
  delete document.execCommand
})

describe('ChecklistShare', () => {
  it('shows the full checklist link for this site', () => {
    render(<ChecklistShare origin="https://lhq.example.com" />)
    expect(screen.getByRole('textbox', { name: 'Checklist link' })).toHaveValue(LINK)
    expect(screen.getByRole('heading', { name: 'Topic checklist link' })).toBeInTheDocument()
  })

  it('uses the current site address by default', () => {
    render(<ChecklistShare />)
    expect(screen.getByRole('textbox', { name: 'Checklist link' })).toHaveValue(`${window.location.origin}/checklist`)
  })

  it('opens WhatsApp with the message and link filled in', () => {
    render(<ChecklistShare origin="https://lhq.example.com" />)
    const whatsapp = screen.getByRole('link', { name: 'Send on WhatsApp' })
    const url = new URL(whatsapp.getAttribute('href'))
    expect(url.origin + url.pathname).toBe('https://wa.me/')
    expect(url.searchParams.get('text')).toBe(MESSAGE)
    expect(whatsapp).toHaveAttribute('target', '_blank')
    expect(whatsapp).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('copies the link and says so, then resets', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    navigator.clipboard = { writeText }
    render(<ChecklistShare origin="https://lhq.example.com" />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy link' })))
    expect(writeText).toHaveBeenCalledWith(LINK)
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Link copied.')
    act(() => vi.advanceTimersByTime(2600))
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()
  })

  it('falls back to select-and-copy without the Clipboard API, and says when even that fails', async () => {
    document.execCommand = vi.fn().mockReturnValue(true)
    const { unmount } = render(<ChecklistShare origin="https://lhq.example.com" />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy link' })))
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(screen.getByRole('status')).toHaveTextContent('Link copied.')
    unmount()

    document.execCommand = vi.fn().mockReturnValue(false)
    render(<ChecklistShare origin="https://lhq.example.com" />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy link' })))
    expect(screen.getByRole('status')).toHaveTextContent('Could not copy.')
  })
})
