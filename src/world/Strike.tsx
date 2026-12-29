import { useEffect, useRef, useState } from 'react'

/** Black. A match on the striker. One stroke, and the light prints the world. It is also the loading screen. */
export function Strike({ ready, short, onLight, onDone }: { ready: boolean; short: boolean; onLight: () => void; onDone: () => void }) {
  const [step, setStep] = useState<'wait' | 'strike' | 'burn' | 'open' | 'gone'>('wait')
  const calls = useRef({ onLight, onDone })
  calls.current = { onLight, onDone }
  useEffect(() => {
    if (step === 'wait') {
      const id = setTimeout(() => setStep('strike'), short ? 80 : 1300)
      return () => clearTimeout(id)
    }
    if (step === 'strike') {
      const id = setTimeout(() => setStep('burn'), short ? 160 : 420)
      return () => clearTimeout(id)
    }
    if (step === 'burn' && ready) {
      const id = setTimeout(() => setStep('open'), short ? 60 : 380)
      return () => clearTimeout(id)
    }
    if (step === 'open') {
      calls.current.onLight()
      sessionStorage.setItem('aw.struck', '1')
      const a = setTimeout(() => calls.current.onDone(), 500)
      const b = setTimeout(() => setStep('gone'), 1500)
      return () => {
        clearTimeout(a)
        clearTimeout(b)
      }
    }
  }, [step, ready, short])
  if (step === 'gone') return null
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
