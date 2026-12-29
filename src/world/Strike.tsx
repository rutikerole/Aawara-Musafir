import { useEffect, useRef, useState } from 'react'
import { flatPrint } from './moves'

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
    <button type="button" className={`strike s-${step}`} onClick={() => step === 'wait' && setStep('strike')} aria-label="Strike the match">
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
    </button>
  )
}
