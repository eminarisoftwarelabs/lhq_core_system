import { Check, Copy, Link2, MessageCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { checklistLink, whatsAppUrl } from '../../lib/tuitionCards'

/** Copies `text`: the Clipboard API where the browser allows it, else the
 * old select-and-copy on `input` (plain http, older phones). */
async function copyText(text, input) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    input?.select()
    try {
      return document.execCommand?.('copy') === true
    } catch {
      return false
    }
  }
}

/**
 * Staff: the public checklist link for this site, with Copy link and Send
 * on WhatsApp (WhatsApp's "choose a chat" link with the message filled in).
 */
export function ChecklistShare({ origin = window.location.origin }) {
  const link = checklistLink(origin)
  const [copied, setCopied] = useState(null)
  const input = useRef(null)

  useEffect(() => {
    if (copied !== 'yes') return undefined
    const timer = setTimeout(() => setCopied(null), 2500)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    setCopied((await copyText(link, input.current)) ? 'yes' : 'no')
  }

  return (
    <section className="checklist-share directory-card" aria-labelledby="checklist-share-title">
      <div className="checklist-share__intro">
        <span className="checklist-share__icon" aria-hidden="true">
          <Link2 size={18} strokeWidth={1.75} />
        </span>
        <div>
          <h2 id="checklist-share-title">Topic checklist link</h2>
          <p>Send it to a parent. What they fill in arrives here as a new tuition card.</p>
        </div>
      </div>
      <div className="checklist-share__row">
        <input
          ref={input}
          className="checklist-share__link"
          readOnly
          value={link}
          aria-label="Checklist link"
          onFocus={(e) => e.target.select()}
        />
        <div className="checklist-share__buttons">
          <button type="button" className="button--secondary checklist-share__copy" onClick={copy}>
            {copied === 'yes' ? <Check size={16} strokeWidth={2.25} aria-hidden="true" /> : <Copy size={16} strokeWidth={2} aria-hidden="true" />}
            {copied === 'yes' ? 'Copied' : 'Copy link'}
          </button>
          <a className="button checklist-share__whatsapp" href={whatsAppUrl(link)} target="_blank" rel="noopener noreferrer">
            <MessageCircle size={16} strokeWidth={2} aria-hidden="true" />
            Send on WhatsApp
          </a>
        </div>
      </div>
      <p className="checklist-share__status" role="status">
        {copied === 'yes' && 'Link copied.'}
        {copied === 'no' && 'Could not copy. The link is selected: copy it with your keyboard or long-press.'}
      </p>
    </section>
  )
}
