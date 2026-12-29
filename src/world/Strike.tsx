import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { flatPrint } from './moves'

/** Where the head of the match is on the striker, in hundredths of the drawing: when the stroke begins and when it ends. */
const FROM = [21, 68]
const TO = [81, 64.4]
/**
 * Sparks along the stroke, then a head that spits until it catches. While the world is being cut the page itself
 * stands still, so all of this is written down before the stroke and run by the browser on its own.
 */
const SPARKS = Array.from({ length: 34 }, (_, i) => {
  const late = i > 15
  const k = late ? 1 : i / 15
  const turn = ((i * 137.5) % 180) * (Math.PI / 180)
  const far = (late ? 34 : 44) + ((i * 53) % 58)
  return {
    left: `${(FROM[0] as number) + ((TO[0] as number) - (FROM[0] as number)) * k}%`,
    top: `${(FROM[1] as number) + ((TO[1] as number) - (FROM[1] as number)) * k}%`,
    '--dx': `${(Math.cos(turn) * far * (late ? 1 : 0.7) - (late ? 0 : 18)).toFixed(0)}px`,
    '--dy': `${(-Math.sin(turn) * far * 1.15 - 6).toFixed(0)}px`,
    '--s': `${(late ? 3 : 4) + (i % 3)}px`,
    animationDelay: `calc(var(--stroke) * ${(late ? 0.92 + (i - 16) * 0.1 : k ** 0.6).toFixed(3)})`,
    animationDuration: `${0.34 + ((i * 29) % 26) / 100}s`,
    background: i % 4 === 0 ? '#fff6d8' : i % 3 === 0 ? '#ff5a1f' : '#ffc247',
  } as CSSProperties
})
// The match is moved by keyframes, not by a transition: a transition does not start while `ready` still runs,
// so the match used to jump to the end of the striker and wait there.
const FX = `
.strike > svg, .strike > .fx { grid-area: 1 / 1 }
.fx { position: relative; width: min(74vw, 340px); aspect-ratio: 2 / 3; pointer-events: none }
.strike .fx > * { position: absolute; opacity: 0; will-change: transform, opacity }
.strike.s-strike .m { transition: none; animation: fx-stroke var(--stroke) cubic-bezier(0.35, 0, 0.8, 0.7) }
.strike.s-burn .m, .strike.s-open .m { transition: none; animation: fx-rise 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) }
@keyframes fx-stroke { from { transform: translate(-61px, 8.6px) rotate(25.7deg) } }
@keyframes fx-rise { from { transform: translate(62px, 4px) rotate(14deg) } }
.fx i { width: var(--s); height: var(--s); margin: calc(var(--s) / -2); border-radius: 50%; animation: fx-spark 0.4s cubic-bezier(0.1, 0.7, 0.4, 1) forwards }
.fx b { left: ${TO[0]}%; top: ${TO[1]}%; width: 150px; height: 150px; margin: -75px; border-radius: 50%; background: radial-gradient(#ffe9ae 0, #ffb031 12%, rgb(255 90 31 / 0.55) 34%, transparent 68%); animation: fx-ember 1.1s calc(var(--stroke) * 0.8) linear forwards }
.strike .fx svg { left: 50%; bottom: 74%; width: 60px; height: 166px; margin-left: -30px; transform-origin: 50% 100% }
.s-burn .fx svg, .s-open .fx svg { animation: fx-smoke 1.5s 0.25s ease-out infinite }
.s-burn .fx b, .s-open .fx b { animation: none }
@keyframes fx-spark { 0% { opacity: 1 } 60% { opacity: 1 } 100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(0.4) } }
@keyframes fx-ember { 0% { opacity: 0; transform: scale(0.1) } 8% { opacity: 1; transform: scale(0.6) } 15% { transform: scale(0.32) } 26% { transform: scale(0.8) } 34% { transform: scale(0.46) } 48% { transform: scale(0.95) } 58% { transform: scale(0.6) } 76% { opacity: 1; transform: scale(1.05) } 100% { opacity: 1; transform: scale(0.8) } }
@keyframes fx-smoke { 0% { opacity: 0; transform: translateY(4px) scale(0.5, 0.05) } 20% { opacity: 0.85 } 60% { opacity: 0.55 } 100% { opacity: 0; transform: translateY(-34px) scale(1.25, 1.1) } }`

/**
 * Black. A match on the striker. One stroke, and the light prints the world. It is also the loading screen.
 * On a slow line the flat print of the place is on the screen first. Then there is no match: the print itself comes alive.
 */
export function Strike({
  ready,
  short,
  onLight,
  onDone,
}: {
  ready: boolean
  short: boolean
  /** printed: his flat print is showing, and the moving world must take over in exactly that moment. */
  onLight: (printed: boolean) => void
  onDone: () => void
}) {
  const [step, setStep] = useState<'wait' | 'strike' | 'burn' | 'open' | 'gone'>('wait')
  const [flat, setFlat] = useState(() => flatPrint.shown)
  const calls = useRef({ onLight, onDone })
  calls.current = { onLight, onDone }
  useEffect(() => {
    if (!flatPrint.shown) flatPrint.under()
  }, [])
  useEffect(() => {
    if (flat) {
      if (!ready) return
      calls.current.onLight(true)
      // One breath, so the first live picture lies under the print before it dissolves.
      const a = setTimeout(() => flatPrint.open(), 140)
      const b = setTimeout(() => {
        sessionStorage.setItem('aw.struck', '1')
        calls.current.onDone()
        setStep('gone')
      }, 900)
      return () => {
        clearTimeout(a)
        clearTimeout(b)
      }
    }
    if (step === 'wait') {
      const id = setTimeout(() => setStep('strike'), short ? 80 : 620)
      return () => clearTimeout(id)
    }
    if (step === 'strike') {
      const id = setTimeout(() => setStep('burn'), short ? 160 : 360)
      return () => clearTimeout(id)
    }
    if (step === 'burn' && !ready) {
      // It burns longer than a match should. Then he shows the place flat, and says why.
      const id = setTimeout(() => {
        flatPrint.show()
        setFlat(flatPrint.shown)
      }, 1300)
      return () => clearTimeout(id)
    }
    if (step === 'burn') {
      const id = setTimeout(() => setStep('open'), short ? 60 : 260)
      return () => clearTimeout(id)
    }
    if (step === 'open') {
      calls.current.onLight(false)
      sessionStorage.setItem('aw.struck', '1')
      const a = setTimeout(() => calls.current.onDone(), 500)
      const b = setTimeout(() => {
        flatPrint.gone()
        setStep('gone')
      }, 1500)
      return () => {
        clearTimeout(a)
        clearTimeout(b)
      }
    }
  }, [step, ready, short, flat])
  if (step === 'gone') return null
  // The flat print does the showing. This stays, unseen, until he really walks, so nobody takes the opening for finished.
  if (flat) return <div className="strike" style={{ display: 'none' }} />
  return (
    <button
      type="button"
      className={`strike s-${step}`}
      style={{ '--stroke': short ? '0.16s' : '0.36s' } as CSSProperties}
      onClick={() => step === 'wait' && setStep('strike')}
      aria-label="Strike the match"
    >
      <svg viewBox="0 0 200 300" aria-hidden="true">
        <defs>
          <pattern id="grit" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <circle cx="2" cy="2" r="1.7" fill="#5e2f22" />
          </pattern>
          <radialGradient id="glow">
            <stop offset="0" stopColor="#fff6d8" />
            <stop offset=".25" stopColor="#ffc247" />
            <stop offset=".6" stopColor="#ff5a1f" stopOpacity=".55" />
            <stop offset="1" stopColor="#ff5a1f" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="-60" y="196" width="320" height="34" fill="#2a1512" />
        <rect x="-60" y="196" width="320" height="34" fill="url(#grit)" />
        <g className="m">
          <circle className="glow" cx="100" cy="186" r="90" fill="url(#glow)" />
          <rect x="96.6" y="192" width="6.8" height="104" fill="#e8c48a" />
          <ellipse cx="100" cy="189" rx="7.4" ry="10" fill="#f0432a" className="head" />
          <path className="flame" d="M100 120C112 144 120 158 116 174a16 16 0 0 1-32 0C82 158 94 146 100 120Z" fill="#ffb31a" />
          <path className="flame in" d="M100 146c5 12 9 18 7 27a7 7 0 0 1-14 0c-1-9 4-15 7-27Z" fill="#fff6d8" />
        </g>
      </svg>
      <style>{FX}</style>
      {step !== 'wait' && (
        <span className="fx" aria-hidden="true">
          <b />
          <svg viewBox="0 0 54 150" aria-hidden="true">
            <path
              d="M27 150C22 132 34 122 30 106C26 90 14 84 19 66C23 50 39 50 36 34C34 22 22 20 24 6"
              fill="none"
              stroke="#d9cbbd"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
            <path d="M31 118C40 106 33 96 38 84C42 74 47 72 44 60" fill="none" stroke="#d9cbbd" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          {SPARKS.map((s, i) => (
            <i key={String(i)} style={s} />
          ))}
        </span>
      )}
    </button>
  )
}
