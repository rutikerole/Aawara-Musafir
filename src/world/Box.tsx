import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import { STATE_CODES, type StateCode } from '../core/types'
import { link, useOver } from '../ui/router'
import type { Trail } from './trail'

/** The matchbox: 28 labels. Find yours, go there, send it to someone. */
export function Box({
  here,
  trail,
  onPick,
  onShare,
  onClose,
  onStill,
  onMove,
  onEnd,
}: {
  here: StateCode
  trail: Trail | null
  onPick: (c: StateCode) => void
  onShare: (c: StateCode) => Promise<void>
  onClose: () => void
  onStill?: () => void
  onMove?: () => void
  onEnd: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [mine, setMine] = useState<StateCode | null>(null)
  const [busy, setBusy] = useState(false)
  useOver(onClose)
  useLayoutEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  // Back from one label is the tray again, with the same label in hand.
  const last = useRef<StateCode | null>(null)
  const back = () => {
    last.current = mine
    setMine(null)
  }
  useEffect(() => {
    if (!mine && last.current) ref.current?.querySelector<HTMLElement>(`[data-code="${last.current}"]`)?.focus()
  }, [mine])
  const list = [...STATE_CODES].sort((a, b) => STATES[a].name.localeCompare(STATES[b].name))
  const left = new Set(trail?.walked ?? [])
  return (
    <dialog
      ref={ref}
      className="tray"
      aria-label="All 28 states"
      onCancel={(e) => {
        e.preventDefault()
        if (mine) back()
        else onClose()
      }}
    >
      <header>
        <h2>{mine ? STATES[mine].name : 'Which state is yours?'}</h2>
        <button type="button" onClick={mine ? back : onClose}>
          {mine ? 'All 28' : 'Close'}
        </button>
      </header>
      {mine ? (
        <Yours
          code={mine}
          busy={busy}
          onBack={back}
          onPick={() => onPick(mine)}
          onShare={async () => {
            setBusy(true)
            await onShare(mine).catch(() => {})
            setBusy(false)
          }}
        />
      ) : (
        <>
          <ul className="labels">
            {list.map((c) => (
              <li key={c}>
                <button
                  type="button"
                  data-code={c}
                  onClick={() => setMine(c)}
                  aria-current={c === here ? 'true' : undefined}
                  className={left.has(c) ? 'burnt' : ''}
                >
                  <img src={`/prints/${c}-s.webp`} alt="" width={240} height={320} loading="lazy" decoding="async" />
                  <span lang={STATES[c].lang}>{STATES[c].own}</span>
                  {STATES[c].own !== STATES[c].name && <small>{STATES[c].name}</small>}
                </button>
              </li>
            ))}
          </ul>
          <footer>
            {trail && trail.walked.length > 0 && <p>Burnt matches are states already walked. You see a place only after he has left it.</p>}
            <button type="button" onClick={onEnd}>
              See how all 28 fit together
            </button>
            <a {...link('/go')}>The musafir's own box</a>
            <a {...link('/credits')}>Pictures and thanks</a>
            {onStill && (
              <button type="button" onClick={onStill}>
                Hold still, no motion
              </button>
            )}
            {onMove && (
              <button type="button" onClick={onMove}>
                Let it move
              </button>
            )}
          </footer>
        </>
      )}
    </dialog>
  )
}

/** The last page: the country, put together from all the prints. It is made only when he comes near it, so go there twice. */
export function toEnd() {
  const down = () => window.scrollTo(0, document.documentElement.scrollHeight)
  requestAnimationFrame(down)
  setTimeout(down, 400)
}

/** One label, large. Whoever came by keyboard stands on the button that matters. */
function Yours(p: { code: StateCode; busy: boolean; onBack: () => void; onPick: () => void; onShare: () => void }) {
  const go = useRef<HTMLButtonElement>(null)
  useOver(p.onBack)
  useEffect(() => go.current?.focus({ preventScroll: true }), [])
  return (
    <div className="yours">
      <img src={`/prints/${p.code}.webp`} alt={`Matchbox label for ${STATES[p.code].name}`} width={600} height={800} />
      <div>
        <button ref={go} type="button" className="go" onClick={p.onPick}>
          Walk there
        </button>
        <button type="button" className="go alt" disabled={p.busy} onClick={p.onShare}>
          {p.busy ? 'Printing' : 'Send this label'}
        </button>
      </div>
    </div>
  )
}
