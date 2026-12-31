import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import { shareOrSave } from '../ui/kit'
import { link } from '../ui/router'
import { Walker } from '../ui/Walker'
import { Begin } from './Begin'
import { Box, toEnd } from './Box'
import { End } from './End'
import { makeLabel } from './label'
import { flatPrint } from './moves'
import { photosOf, photoUrl } from './photos'
import { PLACES, STROLL } from './places'
import { loadTrail, type Trail } from './trail'
import { slug } from './World'

/** The prints made after dark. A place that turns from night to day is printed at its best moment, so the hour alone does not tell. */
const DARK_PRINTS = new Set<StateCode>(['GJ', 'JH', 'UP', 'UK', 'NL', 'MZ'])

/** The same walk as a stack of prints: for phones without 3D, for tired batteries, and for people who prefer the world to hold still. */
export function Prints({ onMove, low }: { onMove?: () => void; low?: boolean }) {
  const [box, setBox] = useState(false)
  const [trail, setTrail] = useState<Trail | null>(null)
  const root = useRef<HTMLElement>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    loadTrail().then(setTrail)
    const first = location.pathname.split('/')[2]
    if (first) document.getElementById(first)?.scrollIntoView()
    // The first paint shows this very print. It goes when the page stands under it.
    requestAnimationFrame(() => flatPrint.gone())
    const io = new IntersectionObserver(
      (list) => {
        for (const e of list) if (e.isIntersecting) e.target.classList.add('in')
      },
      { threshold: 0.35 },
    )
    for (const el of root.current?.querySelectorAll('.pr-photo') ?? []) io.observe(el)
    // The button lies over prints only. Never over a photograph, its title or its maker, nor over the name of the next
    // place as it comes up, and the last page has one itself.
    const under = new Set<Element>()
    const io2 = new IntersectionObserver(
      (l) => {
        for (const e of l) e.isIntersecting ? under.add(e.target) : under.delete(e.target)
        setBusy(under.size > 0)
      },
      { rootMargin: '-84% 0px -4px 0px' },
    )
    const beside = matchMedia('(min-width: 900px) and (min-height: 501px)').matches
    for (const el of root.current?.querySelectorAll(beside ? '.pr .arrive, .end' : '.pr-photos, .end') ?? []) io2.observe(el)
    return () => {
      io.disconnect()
      io2.disconnect()
    }
  }, [])
  return (
    <main className="prints" ref={root}>
      <header className="world-top">
        <a {...link('/')} className="brand">
          <Walker size={44} />
          <span>
            Aawara
            <br />
            Musafir
          </span>
        </a>
        {onMove && (
          <button type="button" className="pill" onClick={onMove}>
            Let it move
          </button>
        )}
        <Begin />
      </header>
      <p className={low ? 'hint still tall' : 'hint still'}>
        28 states. One real person walking.
        <br />
        <b>{low ? 'Your battery is low, so he holds still to save it.' : 'Scroll, and turn the prints.'}</b>
      </p>
      {STROLL.map((c, i) => {
        const s = STATES[c]
        const p = PLACES[c]
        const night = DARK_PRINTS.has(c)
        return (
          <section
            key={c}
            id={slug(c)}
            className={night ? 'pr is-night' : 'pr'}
            style={{ '--w-key': s.inks.key, '--w-hot': s.inks.hot, '--w-sky': s.inks.sky, '--w-deep': s.inks.deep } as CSSProperties}
          >
            <div className="pr-print">
              <picture>
                <source media="(max-height: 500px) and (orientation: landscape)" srcSet={`/prints/${c}-w.webp`} />
                <img
                  src={`/prints/${c}.webp`}
                  alt={`A print of ${p.spot}, ${s.name}, with a lone walker`}
                  width={600}
                  height={800}
                  loading={i < 2 ? 'eager' : 'lazy'}
                  decoding="async"
                />
              </picture>
              <div className="arrive">
                <h2 lang={s.lang} className={s.own.length > 9 ? 'own long' : 'own'}>
                  {s.own}
                </h2>
                <div className="slip">
                  {s.own !== s.name && <p className="eng">{s.name}</p>}
                  <p className="says">{p.line}</p>
                  <p className="spot">{p.spot}</p>
                </div>
              </div>
            </div>
            <div className="pr-photos">
              {photosOf(c).map((x) => (
                <figure key={x.id} className="pr-photo">
                  <img
                    src={photoUrl(x, 's')}
                    alt={x.alt}
                    width={x.w}
                    height={x.h}
                    loading="lazy"
                    decoding="async"
                    style={{ objectPosition: `${x.focal[0] * 100}% ${x.focal[1] * 100}%` }}
                  />
                  <figcaption className="cap">
                    <b>{x.title}</b>
                    <span>{x.place}</span>
                    <small>
                      <a href={x.page} target="_blank" rel="noreferrer">
                        {x.author}, {x.licence}
                      </a>
                    </small>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        )
      })}
      <End onPick={() => setBox(true)} />
      <nav className="world-foot" aria-label="Walk" hidden={busy}>
        <button type="button" className="matchbox" onClick={() => setBox(true)}>
          <b>Which state is yours?</b>
        </button>
      </nav>
      {box && (
        <Box
          here={'RJ' as StateCode}
          trail={trail}
          onClose={() => setBox(false)}
          onPick={(c) => {
            setBox(false)
            document.getElementById(slug(c))?.scrollIntoView()
          }}
          onShare={async (c) => {
            const f = await makeLabel(c)
            await shareOrSave(f, f.name, `${STATES[c].name}. Mine.`)
          }}
          onMove={onMove}
          onEnd={() => {
            setBox(false)
            toEnd()
          }}
        />
      )}
    </main>
  )
}
