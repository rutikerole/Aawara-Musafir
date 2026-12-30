import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Claim, Source } from '../core/types'
import { back, useOver } from './router'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useOver(onClose)
  // Closed while it still stands in the page: only then does the browser hand the focus back to the button that opened it.
  useLayoutEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      onKeyDown={() => {}}
    >
      <div className="sheet-in">
        <header className="sheet-top">
          <h2>{title}</h2>
          <button type="button" className="quiet" onClick={onClose}>
            Close
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

const WORD = { verified: 'Checked', single: 'One source', unverified: 'Not confirmed' } as const
/** How sure we are, everywhere the same: two, one or no struck marks. Tap to see who says so. */
export function Trust({ claim, sources, what }: { claim: Claim; sources: Source[]; what: string }) {
  const [open, set] = useState(false)
  const mine = sources.filter((s) => claim.sourceIds?.includes(s.id))
  const when = mine[0]?.checkedOn
  return (
    <>
      <button type="button" className={`trust t-${claim.confidence}`} onClick={() => set(true)}>
        <i aria-hidden="true" />
        <i aria-hidden="true" />
        {WORD[claim.confidence]}
      </button>
      {open && (
        <Sheet title={what} onClose={() => set(false)}>
          <p className="lead">
            {claim.confidence === 'verified' && 'Two independent sources agree, or the authority itself says so.'}
            {claim.confidence === 'single' && 'Only one source says this. Check it again before you depend on it.'}
            {claim.confidence === 'unverified' && 'Nobody could confirm this. Do not rely on it until you have checked.'}
          </p>
          {claim.howToCheck && (
            <p className="howto">
              <b>How to check:</b> {claim.howToCheck}
            </p>
          )}
          {mine.some((s) => s.url.includes('enquiry.indianrail.gov.in')) && (
            <p className="howto">
              <b>On the railway's page:</b> open Train Schedule, type the number, choose your date, and press Get Schedule again. Without
              that second press the old times stay on the screen under the new date.
            </p>
          )}
          <ul className="sources">
            {mine.map((s) => (
              <li key={s.id}>
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.title}
                </a>
                {s.says && <span>{s.says}</span>}
                <small>
                  {s.official ? 'Official. ' : ''}Checked {s.checkedOn}
                </small>
              </li>
            ))}
          </ul>
          {!mine.length && !when && <p className="dim">No source is attached to this line.</p>}
        </Sheet>
      )}
    </>
  )
}

export function Top({ title, up, right }: { title: ReactNode; up?: string; right?: ReactNode }) {
  useTitle(typeof title === 'string' ? title : '')
  return (
    <header className="top">
      {up && (
        <button type="button" className="up" aria-label="Back" onClick={() => back(up)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" strokeWidth="3" />
          </svg>
        </button>
      )}
      <h1>{title}</h1>
      {right}
    </header>
  )
}

export const Call = ({ number, children }: { number: string; children?: ReactNode }) => (
  <a className="call" href={`tel:${number.replace(/[^\d+]/g, '')}`}>
    <b>{number}</b>
    {children && <span>{children}</span>}
  </a>
)

export function Check({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className={on ? 'check on' : 'check'}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className="tick" aria-hidden="true" />
      <span className="check-text">{children}</span>
    </label>
  )
}

/** A box that shows what is saved until he touches it, and from then on what he types. */
export function useTyped(saved: string): [string, (v: string) => void] {
  const [typed, set] = useState<string | null>(null)
  return [typed ?? saved, set]
}

/** `bad`: something was not kept. It stays until he has had time to look, or until the next word. */
export function toast(msg: string, undo?: () => void, bad = false) {
  window.dispatchEvent(new CustomEvent('toast', { detail: { msg, undo, bad } }))
}
export function Toasts() {
  const [{ msg, undo, bad }, set] = useState<{ msg: string; undo?: () => void; bad?: boolean }>({ msg: '' })
  useEffect(() => {
    let id = 0
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ msg: string; undo?: () => void; bad?: boolean }>).detail
      set(d)
      clearTimeout(id)
      id = window.setTimeout(() => set({ msg: '' }), d.bad ? 30_000 : d.undo ? 9000 : 3600)
    }
    window.addEventListener('toast', f)
    return () => window.removeEventListener('toast', f)
  }, [])
  return (
    <div className="toast" role={bad ? 'alert' : 'status'} data-on={Boolean(msg)} data-bad={bad || undefined}>
      {msg}
      {undo && (
        <button
          type="button"
          onClick={() => {
            undo()
            set({ msg: '' })
          }}
        >
          Undo
        </button>
      )}
    </div>
  )
}

export function saveAs(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
}

export async function shareOrSave(blob: Blob, name: string, title: string) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' })
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  saveAs(blob, name)
  return 'saved'
}

/** These notes were written for the first plan. After a lost day their weekdays point to the wrong trains. */
export function Written({ text, by }: { text?: string; by: number }) {
  if (!text || !by || !/\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b|\b\d{1,2} (Dec|Jan)/.test(text)) return null
  return (
    <p className="warn">
      Written before your plan moved. You are {Math.abs(by)} {Math.abs(by) === 1 ? 'day' : 'days'} {by > 0 ? 'later' : 'earlier'} than its
      dates and weekdays, and not every train runs daily. Look it up before you go.
    </p>
  )
}

/** The name in the tab: what this page is, then the site. */
export function useTitle(t?: string) {
  useEffect(() => {
    if (t !== undefined) document.title = t ? `${t} · Aawara Traveller` : 'Aawara Traveller'
  }, [t])
}
