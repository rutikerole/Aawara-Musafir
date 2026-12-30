import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { INDIA } from '../atlas/project'
import { STATES } from '../atlas/states'
import { link } from '../ui/router'
import { Walker } from '../ui/Walker'
import { STROLL } from './places'

/** The night comes up over the last print in dots that grow until they close, as at every other border. */
const ROWS = 22
const CELL = 2.4
const DOTS = Array.from({ length: ROWS }, (_, n) => {
  const r = (0.1 + 0.66 * ((n + 1) / ROWS) ** 1.15) * CELL
  return {
    // Every second row is set half a dot to the side.
    image: `radial-gradient(circle, #0b1026 ${r.toFixed(2)}lvh, transparent ${(r + 0.08).toFixed(2)}lvh)`,
    at: `${n % 2 ? CELL / 2 : 0}lvh ${((n * CELL) / 2).toFixed(2)}lvh`,
  }
})
const EDGE = {
  height: `${((ROWS + 1) * CELL) / 2}lvh`,
  backgroundImage: DOTS.map((d) => d.image).join(),
  backgroundPosition: DOTS.map((d) => d.at).join(),
  backgroundSize: `${CELL}lvh ${CELL}lvh`,
  backgroundRepeat: 'repeat-x',
}
/** Every print he walked through falls into its own place, in the order he came, and together they are India. */
export function End({ onPick }: { onPick: () => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const [boxes, setBoxes] = useState<Record<string, DOMRect>>({})
  const [on, setOn] = useState(false)
  useLayoutEffect(() => {
    const out: Record<string, DOMRect> = {}
    for (const p of svg.current?.querySelectorAll<SVGPathElement>('path[data-s]') ?? []) out[p.dataset.s as string] = p.getBBox()
    setBoxes(out)
  }, [])
  useEffect(() => {
    if (!svg.current) return
    const io = new IntersectionObserver((l) => l.some((e) => e.isIntersecting) && setOn(true), { threshold: 0.35 })
    io.observe(svg.current)
    return () => io.disconnect()
  }, [])
  return (
    <section className={on ? 'end on' : 'end'}>
      <div className="end-dots" style={EDGE} aria-hidden="true" />
      <svg
        ref={svg}
        viewBox={`-6 -6 ${INDIA.w + 12} ${INDIA.h + 12}`}
        role="img"
        aria-label="India, made of the 28 prints he walked through"
      >
        {INDIA.territories.map((t) => (
          <path key={t.n} d={t.d} fill="#fff6df" opacity="0.9" />
        ))}
        {STROLL.map((c, n) => {
          const b = boxes[c]
          const d = INDIA.states[c]?.d
          return (
            <g key={c} className="piece" style={{ animationDelay: `${n * 0.09}s` }}>
              <clipPath id={`end-${c}`}>
                <path d={d} />
              </clipPath>
              <path data-s={c} d={d} fill={STATES[c].inks.land} />
              {b && (
                <image
                  href={`/prints/${c}.webp`}
                  x={b.x}
                  y={b.y}
                  width={b.width}
                  height={b.height}
                  preserveAspectRatio="xMidYMid slice"
                  clipPath={`url(#end-${c})`}
                />
              )}
              <path d={d} fill="none" stroke="#fff6df" strokeWidth="1.6" strokeLinejoin="round" />
            </g>
          )
        })}
      </svg>
      <div className="end-words">
        <Walker size={92} walking />
        <p>
          That was <span className="one-word">twenty-eight</span>. He is still walking.
        </p>
        <button type="button" className="matchbox" onClick={onPick}>
          <b>Which state is yours?</b>
        </button>
        <div>
          <a {...link('/go')}>Open the musafir's box</a>
          <a {...link('/credits')}>Who made these pictures</a>
        </div>
      </div>
    </section>
  )
}
