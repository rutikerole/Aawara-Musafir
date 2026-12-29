import type { CSSProperties } from 'react'

/**
 * The aawara. One silhouette, no face: a bedroll on his back, a stick in his hand, always mid-step.
 * The same drawing is the logo, the sticker, the map marker and the figure in the world.
 * Limbs are separate so he can walk; every joint is a rotation around hip, knee or shoulder.
 */
export function Walker({
  walking = false,
  size = 96,
  style,
  title,
}: {
  walking?: boolean
  size?: number
  style?: CSSProperties
  title?: string
}) {
  return (
    <svg
      className={walking ? 'walker is-walking' : 'walker'}
      viewBox="0 0 100 140"
      width={(size * 100) / 140}
      height={size}
      style={style}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <g fill="currentColor">
        <g className="w-leg w-back">
          <path d="M46 78 L56 78 L62 103 L53 106 Z" />
          <g className="w-shin">
            <path d="M53.5 101 L62 101 L74 125 L66 129 Z" />
            <path d="M66 124 L74 122 L82 128 L70 134 Z" />
          </g>
        </g>
        <g className="w-body">
          <path className="w-bag" d="M60 36 Q79 34 80 53 Q81 74 65 76 L56 74 Z" />
          <rect className="w-roll" x="55" y="25" width="29" height="12" rx="6" transform="rotate(8 69 31)" />
          <path d="M39 38 Q50 31 62 37 L61 62 L64 86 Q50 92 37 85 L41 60 Z" />
          <path d="M43 30 L55 30 L56 41 L43 41 Z" />
          <path d="M37 21 Q36 9 48 8 Q60 8 60 20 Q60 32 49 33 Q40 33 39 27 L34.5 25.5 Z" />
          <path d="M33 14 Q47 0 62 11 L66 16 L58 18 Q46 13 36 19 Z" />
          <path className="w-scarf" d="M55 34 Q66 33 72 41 L69 45 Q62 39 53 41 Z" />
        </g>
        <g className="w-leg w-front">
          <path d="M41 78 L52 78 L46 105 L36 104 Z" />
          <g className="w-shin">
            <path d="M36.4 101 L45.6 102 L39 127 L31 126 Z" />
            <path d="M31 122 L39 124 L38 132 L21 132 Q22 127 31 126 Z" />
          </g>
        </g>
        <g className="w-arm">
          <path d="M43 41 Q50 39 51 46 L42 64 L25 63 L25 56 L37 56 Z" />
          <path className="w-stick" d="M23.5 34 L27 33.4 L17.4 133 L14 133 Z" />
        </g>
      </g>
    </svg>
  )
}

/** The label: him, the sun and the line his stick leaves. */
export function Label({ size = 120 }: { size?: number }) {
  return (
    <div className="label" style={{ width: size, height: size * 1.25, fontSize: size / 10 }}>
      <div className="label-sun" />
      <Walker size={size * 0.72} />
      <div className="label-ground" />
      <div className="label-name">AAWARA</div>
    </div>
  )
}

/** A matchstick that burns down as time runs out. `left` 1 = whole, 0 = burnt. */
export function Matchstick({ left, lit = true, label }: { left: number; lit?: boolean; label?: string }) {
  const k = Math.min(1, Math.max(0, left))
  return (
    <div
      className={`stick ${lit ? 'is-lit' : ''} ${k === 0 ? 'is-out' : ''}`}
      style={{ '--left': k } as CSSProperties}
      role="img"
      aria-label={label ?? `${Math.round(k * 100)}% of the time left`}
    >
      <span className="stick-ash" />
      <span className="stick-wood" />
      <span className="stick-head" />
      {lit && k > 0 && <span className="stick-flame" />}
    </div>
  )
}
