import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import { shareOrSave, useTitle } from '../ui/kit'
import { usePath } from '../ui/router'
import { Walker } from '../ui/Walker'
import { Box } from './Box'
import { Credits } from './Credits'
import { End } from './End'
import { Engine, PHOTO_FROM, type PhotoRef, stroll } from './engine'
import { makeLabel } from './label'
import { Prints } from './Prints'
import { type Photo, photoUrl, sideOf, WALK, walkOf } from './photos'
import { PLACES, STROLL } from './places'
import { Strike } from './Strike'
import { Sound } from './sound'
import { loadTrail, type Trail } from './trail'
import './world.css'

declare global {
  interface Window {
    __world?: Engine
  }
}
/** Screens of scrolling that one state is worth. */
export const SEG = 4
const screens = () => innerHeight * SEG
export const slug = (c: StateCode) => STATES[c].name.toLowerCase().replace(/[^a-z]+/g, '-')
const bySlug = new Map(STROLL.map((c, i) => [slug(c), i]))
const dark = (c: StateCode) => {
  const h = PLACES[c].hour
  return Boolean(PLACES[c].moon) || h > 17.9 || h < 5.6
}

function canMove(): boolean {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false
  try {
    const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    if (!g) return false
    g.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
const saved = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const save = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {}
}

/** The whole photograph, uncut. The walk crops it to the screen; this does not. */
function Whole({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => box.current?.showModal(), [])
  return (
    <dialog ref={box} className="whole" aria-label={photo.title} onClose={onClose}>
      <img
        src={photoUrl(photo, 'l')}
        alt={photo.alt}
        width={photo.w}
        height={photo.h}
        onError={(e) => {
          // Without signal the small copy is on the phone.
          if (e.currentTarget.src.endsWith('-l.webp')) e.currentTarget.src = photoUrl(photo, 's')
        }}
      />
      <button type="button" className="pill" onClick={() => box.current?.close()}>
        Back to the walk
      </button>
    </dialog>
  )
}

export default function World() {
  const path = usePath()
  const [still, setStill] = useState(() => saved('aw.still') === '1' || !canMove())
  const [low, setLow] = useState(false)
  useEffect(() => {
    // A phone about to die should not be spent on scenery.
    const b = (navigator as { getBattery?: () => Promise<{ level: number; charging: boolean }> }).getBattery
    b?.call(navigator)
      .then((x) => {
        if (x.level >= 0.15 || x.charging) return
        setLow(true)
        setStill(true)
      })
      .catch(() => {})
  }, [])
  const choose = (v: boolean) => {
    save('aw.still', v ? '1' : '0')
    setStill(v)
  }
  if (path.startsWith('/credits')) return <Credits />
  return still ? (
    <Prints low={low} onMove={canMove() ? () => choose(false) : undefined} />
  ) : (
    <Walk onStill={() => choose(true)} onFail={() => setStill(true)} />
  )
}

function Walk({ onStill, onFail }: { onStill: () => void; onFail: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const eng = useRef<Engine | null>(null)
  const words = useRef<HTMLDivElement>(null)
  const name = useRef<HTMLHeadingElement>(null)
  const cap = useRef<HTMLElement>(null)
  const sound = useRef<Sound | null>(null)
  const began = useRef<() => void>(() => {})
  const [ready, setReady] = useState(false)
  const [struck, setStruck] = useState(false)
  const [i, setI] = useState(() => bySlug.get(location.pathname.split('/')[2] ?? '') ?? 0)
  const [shot, setShot] = useState(-1)
  const [box, setBox] = useState(false)
  const [full, setFull] = useState<Photo | null>(null)
  const [loud, setLoud] = useState(false)
  const [auto, setAuto] = useState(false)
  const [moved, setMoved] = useState(false)
  const [trail, setTrail] = useState<Trail | null>(null)
  const area = useRef({ right: 0, bottom: 0 })
  const code = STROLL[i] as StateCode
  const [night, setNight] = useState(() => dark(code))
  const s = STATES[code]
  const p = PLACES[code]
  const pics = walkOf(code)
  const pic = shot >= 0 ? pics[shot] : undefined
  useTitle(i > 0 || moved ? s.name : '')

  // The name is as big as the screen allows, whatever the script, and never runs off the edge.
  useLayoutEffect(() => {
    const el = name.current
    if (!el) return
    const fit = () => {
      el.style.fontSize = ''
      const w = el.scrollWidth
      if (w > el.clientWidth) el.style.fontSize = `${(Number.parseFloat(getComputedStyle(el).fontSize) * el.clientWidth) / w - 1}px`
      // A slip is cut to its words. A wrapped line would otherwise leave it as wide as the screen.
      const says = el.nextElementSibling?.querySelector<HTMLElement>('.says')
      if (says) {
        says.style.width = ''
        const r = document.createRange()
        r.selectNodeContents(says)
        says.style.width = `${Math.ceil(Math.max(...[...r.getClientRects()].map((q) => q.width))) + 3}px`
      }
      const slip = el.nextElementSibling?.getBoundingClientRect()
      if (slip) area.current = { right: slip.right / innerWidth, bottom: slip.bottom / innerHeight }
      if (eng.current) eng.current.words = area.current
    }
    fit()
    el.dataset.of = code
    document.fonts.ready.then(fit)
    document.fonts.addEventListener('loadingdone', fit)
    window.addEventListener('resize', fit)
    return () => {
      document.fonts.removeEventListener('loadingdone', fit)
      window.removeEventListener('resize', fit)
    }
  }, [code])

  const photos = useMemo(() => {
    // The large copy wherever the screen can show it; a phone short of memory keeps the small one.
    const few = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 2
    const size = !few && Math.max(innerWidth, innerHeight) * Math.min(2, devicePixelRatio || 1) > 1200 ? 'l' : 's'
    const out: Partial<Record<StateCode, PhotoRef[]>> = {}
    for (const x of WALK) {
      out[x.state] ??= []
      out[x.state]?.push({ url: photoUrl(x, size), w: x.w, h: x.h, focal: x.focal, side: sideOf(x) })
    }
    return out
  }, [])

  const jump = useCallback((n: number, u = 0.12) => {
    window.scrollTo(0, (n + u) * innerHeight * SEG)
    eng.current?.to(n + u, true)
    eng.current?.printAgain()
  }, [])

  useEffect(() => {
    loadTrail().then(setTrail)
    if (!cv.current) return
    history.scrollRestoration = 'manual'
    const first = bySlug.get(location.pathname.split('/')[2] ?? '')
    let e: Engine
    try {
      e = new Engine(cv.current, { order: STROLL, photos, reduced: false, onFail })
    } catch {
      onFail()
      return
    }
    eng.current = e
    e.words = area.current
    window.__world = e
    let last = -1
    let lastShot = -2
    let url = 0
    let wasNight = dark(STROLL[first ?? 0] as StateCode)
    e.onFrame = (pos, on, n) => {
      const at = Math.floor(pos)
      const u = pos - at
      if (at !== last) {
        last = at
        setI(at)
        sound.current?.at(STROLL[at] as StateCode)
        clearTimeout(url)
        url = window.setTimeout(() => {
          if (location.pathname === '/' || location.pathname.startsWith('/walk'))
            history.replaceState(history.state, '', at || u > 0.2 ? `/walk/${slug(STROLL[at] as StateCode)}` : '/')
        }, 500)
      }
      if (e.night !== wasNight) {
        wasNight = e.night
        setNight(wasNight)
      }
      const live = n === -2 ? -2 : on > 0.55 ? n : -1
      if (live !== lastShot) {
        lastShot = live
        setShot(live)
      }
      if (words.current) {
        const show = Math.min(1, Math.max(0, (u - 0.03) / 0.06)) * Math.min(1, Math.max(0, (PHOTO_FROM - 0.02 - u) / 0.06))
        words.current.style.opacity = String(show)
        words.current.style.transform = `translate3d(${((0.16 - u) * 36).toFixed(1)}px,0,0)`
        words.current.style.visibility = show > 0.01 ? 'visible' : 'hidden'
      }
      if (cap.current) cap.current.style.opacity = n === -2 ? '' : String(Math.min(1, Math.max(0, (on - 0.6) / 0.3)))
    }
    let start = first ? first + 0.14 : 0.085
    began.current = () => {
      // The match is out, and he sets off by himself, for a good few steps. Then he waits for you.
      if (Math.abs(window.scrollY / screens() - start) > 0.01) return
      const t0 = performance.now()
      const from = start
      const go = (t: number) => {
        const k = Math.min(1, (t - t0) / 6500)
        const y = from + 0.17 * (1 - (1 - k) ** 1.6)
        if (!eng.current || Math.abs(window.scrollY / screens() - start) > 0.01) return
        start = y
        window.scrollTo(0, y * screens())
        if (k < 1) requestAnimationFrame(go)
      }
      requestAnimationFrame(go)
    }
    window.scrollTo(0, start * screens())
    e.start(start, true).then(() => setReady(true), onFail)
    const scroll = () => {
      const y = window.scrollY / screens()
      e.to(y)
      if (Math.abs(y - start) > 0.05) setMoved(true)
    }
    window.addEventListener('scroll', scroll, { passive: true })
    // Back means back to the state he was in before the jump, not away from here.
    const pop = () => {
      const n = location.pathname === '/' ? 0 : bySlug.get(location.pathname.split('/')[2] ?? '')
      if (n != null) jump(n, 0.14)
    }
    window.addEventListener('popstate', pop)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('scroll', scroll)
      history.scrollRestoration = 'auto'
      clearTimeout(url)
      e.dispose()
      eng.current = null
    }
  }, [photos, onFail, jump])

  // Let him walk: the page scrolls itself, slows for photographs, and stops the moment a hand touches it.
  useEffect(() => {
    if (!auto) return
    let id = 0
    let t0 = performance.now()
    let y = window.scrollY
    const step = (t: number) => {
      const dt = Math.min(0.05, (t - t0) / 1000)
      t0 = t
      const u = (y / screens()) % 1
      y += dt * innerHeight * stroll(u)
      window.scrollTo(0, y)
      if (y >= document.documentElement.scrollHeight - innerHeight - 2) setAuto(false)
      else id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    const stop = () => setAuto(false)
    window.addEventListener('wheel', stop, { passive: true })
    window.addEventListener('touchmove', stop, { passive: true })
    window.addEventListener('keydown', stop)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchmove', stop)
      window.removeEventListener('keydown', stop)
    }
  }, [auto])

  useEffect(() => () => sound.current?.close(), [])
  const toggleSound = () => {
    if (loud) sound.current?.off()
    else {
      sound.current ??= new Sound()
      sound.current.at(code)
      sound.current.on()
    }
    setLoud(!loud)
  }

  const latin = s.own === s.name
  return (
    <main
      className={`world ${night && !pic ? 'is-night' : ''} ${pic ? 'on-photo' : ''}`}
      style={
        {
          '--w-key': s.inks.key,
          '--w-hot': s.inks.hot,
          '--w-sky': s.inks.sky,
          '--w-deep': s.inks.deep,
          height: `calc(${STROLL.length * SEG} * 100lvh + 200lvh)`,
        } as CSSProperties
      }
    >
      <canvas ref={cv} className="world-canvas" />
      {pic && <button type="button" className="open-pic" aria-label={`See all of: ${pic.title}`} onClick={() => setFull(pic)} />}
      <div className="world-ui" inert={!struck}>
        <header className="world-top">
          <button type="button" className="brand" onClick={() => jump(0)}>
            <Walker size={44} walking={auto} />
            <span>
              Aawara
              <br />
              Traveller
            </span>
          </button>
          <button type="button" className="pill" aria-pressed={loud} onClick={toggleSound}>
            {loud ? 'Sound on' : 'Sound'}
          </button>
        </header>

        <div ref={words} className="arrive">
          <h1 ref={name} lang={s.lang} className="own">
            {s.own}
          </h1>
          <div className="slip">
            {!latin && <p className="eng">{s.name}</p>}
            <p className="says">{p.line}</p>
            <p className="spot">{p.spot}</p>
          </div>
        </div>

        <figcaption
          ref={cap}
          className={`cap ${pic && sideOf(pic) > 0 ? 'flip' : ''} ${shot === -2 ? 'late' : ''}`}
          aria-live="off"
          style={{ opacity: 0 }}
        >
          {shot === -2 && <span>A photograph is on its way. The line is slow here.</span>}
          {pic && (
            <>
              <b>{pic.title}</b>
              <span>{pic.place}</span>
              <small>
                <a href={pic.page} target="_blank" rel="noreferrer">
                  {pic.author}, {pic.licence}
                </a>
              </small>
            </>
          )}
        </figcaption>

        {!moved && (
          <p className="hint">
            28 states. One person walking.
            <br />
            <b>Scroll, and he walks.</b>
          </p>
        )}
        <nav className="world-foot" aria-label="Walk">
          <button type="button" className="pill" aria-pressed={auto} onClick={() => setAuto(!auto)}>
            {auto ? 'Wait' : 'Let him walk'}
          </button>
          <button type="button" className="matchbox" onClick={() => setBox(true)}>
            <span>
              <i>{STROLL.length - 1 - i}</i> left
            </span>
            <b>Which state is yours?</b>
          </button>
        </nav>
      </div>
      {i === STROLL.length - 1 && <End onPick={() => setBox(true)} />}
      <Strike
        ready={ready}
        onLight={() => eng.current?.printNow()}
        onDone={() => {
          setStruck(true)
          began.current()
        }}
        short={Boolean(sessionStorage.getItem('aw.struck')) || i > 0}
      />
      {full && <Whole photo={full} onClose={() => setFull(null)} />}
      {box && (
        <Box
          here={code}
          trail={trail}
          onClose={() => setBox(false)}
          onPick={(c) => {
            setBox(false)
            setAuto(false)
            history.pushState({ in: true }, '', `/walk/${slug(c)}`)
            jump(STROLL.indexOf(c))
          }}
          onShare={async (c) => {
            const f = await makeLabel(c)
            await shareOrSave(f, f.name, `${STATES[c].name}. Mine. ${location.origin}/walk/${slug(c)}`)
          }}
          onStill={onStill}
        />
      )}
    </main>
  )
}
