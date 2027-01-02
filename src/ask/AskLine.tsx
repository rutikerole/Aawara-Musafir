import { type ReactNode, useRef, useState } from 'react'
import { TONGUES, useVoice } from '../journey/voice'
import { Sheet } from '../ui/kit'
import './ask.css'

/** One line for everything he wants to say: by hand, by voice, with a picture. */
export function AskLine({
  label,
  hint,
  onSay,
  onPhoto,
  busy,
  big,
  children,
}: {
  label: string
  hint: string
  onSay: (text: string, spoken: boolean) => void
  onPhoto?: (f: File) => void
  busy?: boolean
  big?: boolean
  children?: ReactNode
}) {
  const [text, set] = useState('')
  const photo = useRef<HTMLInputElement>(null)
  const send = (t: string, spoken = false) => {
    const s = t.trim()
    if (!s || busy) return
    set('')
    onSay(s, spoken)
  }
  const v = useVoice((t, done) => {
    set(t)
    if (done) send(t, true)
  })
  return (
    <>
      <form
        className={big ? 'ask-line big' : 'ask-line'}
        data-on={v.on || undefined}
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        <input
          type="text"
          aria-label={label}
          placeholder={v.on ? 'I am listening' : hint}
          value={text}
          onChange={(e) => set(e.target.value)}
          enterKeyHint="send"
          autoComplete="off"
          autoCapitalize="sentences"
        />
        {text.trim() && !v.on ? (
          <button type="submit" className="ask-go" aria-label="Say it" disabled={busy}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12h15M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" />
            </svg>
          </button>
        ) : (
          <>
            {onPhoto && (
              <>
                <button type="button" aria-label="Show it a picture" onClick={() => photo.current?.click()}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 7h4l2-3h6l2 3h4v13H3z" fill="none" stroke="currentColor" strokeWidth="2.6" />
                    <circle cx="12" cy="13" r="3.6" fill="none" stroke="currentColor" strokeWidth="2.6" />
                  </svg>
                </button>
                <input
                  ref={photo}
                  type="file"
                  accept="image/*,application/pdf"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) onPhoto(f)
                  }}
                />
              </>
            )}
            {v.can && (
              <button
                type="button"
                className="ask-mic"
                aria-label={v.on ? 'Stop listening' : 'Speak'}
                aria-pressed={v.on}
                onClick={v.toggle}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z" fill="currentColor" />
                  <path d="M6 11v1a6 6 0 0 0 12 0v-1M12 18v3" fill="none" stroke="currentColor" strokeWidth="2.6" />
                </svg>
              </button>
            )}
          </>
        )}
      </form>
      {children}
      {v.asked && (
        <Sheet title="Speak to me" onClose={v.no}>
          <p className="lead">Which language do you speak?</p>
          <div className="j-choices">
            {TONGUES.map(([l, n]) => (
              <button type="button" key={l} lang={l} onClick={() => v.allow(l)}>
                <b>{n}</b>
              </button>
            ))}
          </div>
          <p className="dim">
            Your browser turns the sound into words. It may send the sound to its maker for that, for example to Google. I keep only the
            words you see.
          </p>
        </Sheet>
      )}
    </>
  )
}
