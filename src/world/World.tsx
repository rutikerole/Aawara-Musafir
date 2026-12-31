import { type CSSProperties, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import { shareOrSave, useTitle } from '../ui/kit'
import { step as arrive, useOver, usePath } from '../ui/router'
import { Walker } from '../ui/Walker'
import { Begin } from './Begin'
import { Box, toEnd } from './Box'
import { Credits } from './Credits'
import type { Engine, PhotoRef } from './engine'
import { makeLabel } from './label'
import { canMove, chosenStill, flatPrint } from './moves'
import { type Photo, photoUrl, sideOf, WALK, walkOf } from './photos'
import { PLACES, STROLL } from './places'
import { Strike } from './Strike'
import { bestOf, stroll, wordsAt } from './shots'
import { Sound } from './sound'
import { loadTrail, type Trail } from './trail'
import './world.css'

/** The map of India at the end is big and far away: it comes when he is nearly there. */
const End = lazy(() => import('./End').then((m) => ({ default: m.End })))
/** Whoever walks does not need the light version, and the other way round. */
const Prints = lazy(() => import('./Prints').then((m) => ({ default: m.Prints })))

declare global {
  interface Window {
    __world?: Engine
  }
}
/** Screens of scrolling that one state is worth. */
export const SEG = 4
/** What a hand on the page looks like. */
const HANDS = ['touchstart', 'wheel', 'keydown', 'pointerdown'] as const
const screens = () => innerHeight * SEG
export const slug = (c: StateCode) => STATES[c].name.toLowerCase().replace(/[^a-z]+/g, '-')
const bySlug = new Map(STROLL.map((c, i) => [slug(c), i]))
const dark = (c: StateCode) => {
  const h = PLACES[c].hour
  return Boolean(PLACES[c].moon) || h > 17.9 || h < 5.6
}

const save = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {}
}

/** The whole photograph, uncut. The walk crops it to the screen; this does not. */
function Whole({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useOver(onClose)
  useLayoutEffect(() => {
    const d = box.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={box}
      className="whole"
      aria-label={photo.title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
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
      <button type="button" className="pill" onClick={onClose}>
        Back to the walk
      </button>
    </dialog>
  )
}

export default function World() {
  const path = usePath()
  const [still, setStill] = useState(() => chosenStill() || !canMove())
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
  const thanks = path.startsWith('/credits')
  useEffect(() => {
    if (thanks) flatPrint.gone()
  }, [thanks])
  if (thanks) return <Credits />
  return still ? (
    <Suspense fallback={null}>
      <Prints low={low} onMove={canMove() ? () => choose(false) : undefined} />
    </Suspense>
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
  const bar = useRef<HTMLElement>(null)
  const foot = useRef<HTMLElement>(null)
  const ahead = useRef<HTMLSpanElement>(null)
  const sound = useRef<Sound | null>(null)
  const began = useRef<() => void>(() => {})
  const lit = useRef<(printed: boolean) => void>(() => {})
  const [ready, setReady] = useState(false)
  const [struck, setStruck] = useState(false)
  const [i, setI] = useState(() => bySlug.get(location.pathname.split('/')[2] ?? '') ?? 0)
  const [shot, setShot] = useState(-1)
  const [box, setBox] = useState(false)
  const [full, setFull] = useState<Photo | null>(null)
  const [loud, setLoud] = useState(false)
  const [auto, setAuto] = useState(false)
  const walks = useRef(false)
  walks.current = auto
  /** While he looks at a picture or into the box, the road waits. */
  const looks = useRef(false)
  looks.current = Boolean(full) || box
  const [moved, setMoved] = useState(() => flatPrint.moved)
  /** Came by a friend's link: first the name of the place, then how to go on. Never both on top of the picture. */
  const [linked] = useState(() => bySlug.has(location.pathname.split('/')[2] ?? ''))
  const [told, setTold] = useState(false)
  /** Where the page is while he walks by himself. */
  const road = useRef(0)
  /** The line is slow and his flat print holds the place. It turns under the thumb already, and the buttons work. */
  const [flat, setFlat] = useState(() => flatPrint.shown)
  const thin = flat && !struck
  const [trail, setTrail] = useState<Trail | null>(null)
  const area = useRef({ right: 0, bottom: 0 })
  const code = STROLL[i] as StateCode
  const [night, setNight] = useState(() => dark(code))
  const s = STATES[code]
  const p = PLACES[code]
  const pics = walkOf(code)
  const pic = shot >= 0 ? pics[shot] : undefined
  useTitle(i > 0 || moved ? s.name : '')

  /** Tells the camera where the page's own things lie. */
  const clear = useCallback((e: Engine) => {
    const upright = innerWidth < innerHeight
    // On an upright screen a photograph hangs below the logo and the Sound button, never under them.
    e.roof = upright ? ((bar.current?.getBoundingClientRect().bottom ?? 0) + 2) / innerHeight : 0
    // On a wide one he walks to the right of whatever lies at the bottom left.
    const low = [...(foot.current?.querySelectorAll('button') ?? [])].map((b) => b.getBoundingClientRect())
    const ends = low.filter((r) => r.top > innerHeight / 2 && r.left < innerWidth / 3).map((r) => r.right)
    // Not laid out at the moment: what was measured before still holds.
    if (upright) e.desk = 0
    else if (low.some((r) => r.width)) e.desk = Math.max(0, ...ends) / innerWidth
  }, [])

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
      if (eng.current) {
        eng.current.words = area.current
        clear(eng.current)
      }
    }
    fit()
    el.dataset.of = code
    // Another typeface came with the end of the slow start: measured again.
    el.dataset.thin = String(thin)
    document.fonts.ready.then(fit)
    document.fonts.addEventListener('loadingdone', fit)
    window.addEventListener('resize', fit)
    return () => {
      document.fonts.removeEventListener('loadingdone', fit)
      window.removeEventListener('resize', fit)
    }
  }, [code, thin, clear])

  // The photograph keeps clear of its caption, however many lines that takes.
  useLayoutEffect(() => {
    const c = cap.current
    if (!pic || !c || !eng.current) return
    eng.current.room =
      c.dataset.at === 'road' && innerWidth < innerHeight ? (innerHeight - c.getBoundingClientRect().top + 6) / innerHeight : 0
  }, [pic])

  // The letters of the places next door are fetched and cut before he gets there. Without them the browser
  // searches every typeface of the phone at the border, and he stumbles.
  useEffect(() => {
    if (!struck) return
    let gone = false
    const get = async (c: StateCode | undefined) => {
      if (!c || gone) return
      const { own, lang } = STATES[c]
      await document.fonts.load(`800 72px Own`, own).catch(() => {})
      const el = ahead.current
      if (gone || !el) return
      el.lang = lang
      el.textContent = own
    }
    const id = setTimeout(() => get(STROLL[i + 1]).then(() => get(STROLL[i - 1])), 500)
    return () => {
      gone = true
      clearTimeout(id)
    }
  }, [i, struck])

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
    // Walking by himself he would pull the page straight back to where he was.
    setAuto(false)
    if (flatPrint.shown) return flatPrint.go(n)
    window.scrollTo(0, (n + u) * innerHeight * SEG)
    eng.current?.to(n + u, true)
    eng.current?.printAgain()
  }, [])

  useEffect(() => {
    loadTrail().then(setTrail)
    if (!cv.current) return
    history.scrollRestoration = 'manual'
    const first = bySlug.get(location.pathname.split('/')[2] ?? '')
    const canvas = cv.current
    let e: Engine | null = null
    let left = false
    let last = -1
    let lastShot = -2
    let url = 0
    let wasNight = dark(STROLL[first ?? 0] as StateCode)
    const onFrame: Engine['onFrame'] = (pos, on, n) => {
      if (!e) return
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
        const [comes, to] = wordsAt(STROLL[at] as StateCode)
        // Before the very first step there is no border he could have come over: the name is simply there.
        const from = at ? comes : -1
        // On a slow line the walk begins in its best moment. His first steps are his own: the name stays until the thumb moves him.
        const held = rest < 0 ? 0 : Math.max(0, Math.min(1, 1.6 - Math.abs(pos - start) / 0.03))
        const show = Math.max(held, Math.min(1, Math.max(0, (u - from) / 0.04)) * Math.min(1, Math.max(0, 1 - (u - to) / 0.025)))
        // On an upright screen the name lies over the picture. Read once, it steps aside for the thing he came for, and stays away while he is here.
        const gone = readFrom && at === readAt ? Math.min(1, Math.max(0, (performance.now() - readFrom - 5200) / 600)) : 0
        if (gone === 1) setTold(true)
        const shown = show * (1 - gone)
        words.current.style.opacity = String(shown)
        words.current.style.transform = `translate3d(${((0.16 - u) * 36).toFixed(1)}px,0,0)`
        words.current.style.visibility = shown > 0.01 ? 'visible' : 'hidden'
      }
      if (cap.current && live >= 0) {
        // Where the photograph leaves a strip of his world, its caption stands in the strip, against the picture's edge.
        const [x0, x1] = e.box
        const c = cap.current
        c.dataset.at = x1 - x0 > 0.98 || innerWidth < innerHeight ? 'road' : x0 > 1 - x1 ? 'left' : 'right'
        c.style.setProperty('--x0', `${(x0 * 100).toFixed(2)}vw`)
        c.style.setProperty('--x1', `${((1 - x1) * 100).toFixed(2)}vw`)
      }
      if (cap.current) cap.current.style.opacity = n === -2 ? '' : String(Math.min(1, Math.max(0, (on - 0.6) / 0.3)))
    }
    let start = first ? first + 0.14 : 0.085
    let rest = -1
    /** Since when he can read the name, and of which place. */
    let readFrom = 0
    let readAt = -1
    // A flat print shows the best moment of its place, and one swipe turns one print. The walk begins where the pile lies open.
    const here = () => {
      const n = flatPrint.at
      return n < 0 ? window.scrollY / screens() : n + bestOf(STROLL[n] as StateCode)
    }
    if (flatPrint.shown) start = here()
    // In the first place of all he goes on until it has got up.
    let goes = first ? 0.17 : 0.255
    lit.current = (printed) => {
      if (!e) return
      if (!printed) return e.printNow()
      // Nobody has turned a print yet: the walk begins where it begins for everybody, and the dune gets up before his eyes.
      if (!flatPrint.moved && !first && flatPrint.at === 0 && !walks.current && window.scrollY < 0.12 * screens()) start = 0.085
      else {
        // A few steps, not past the moment he came for.
        goes = 0.03
        // The flat print shows its best moment. The live one starts in the same one, fully inked.
        start = here()
        rest = start
      }
      flatPrint.still()
      window.scrollTo(0, start * screens())
      road.current = window.scrollY
      e.to(start, true)
      e.printAll()
    }
    began.current = () => {
      // Sent off over the flat prints already: then the page is moving him, and nobody else may.
      if (walks.current) return
      // The match is out, and he sets off by himself, for a good few steps. Then he waits for you.
      if (Math.abs(window.scrollY / screens() - start) > 0.01) return
      const t0 = performance.now()
      const from = start
      // The moment a hand is on the page he follows the hand. Setting the page himself at the same time would swallow the first swipes.
      let hand = false
      const stop = () => {
        hand = true
        for (const k of HANDS) window.removeEventListener(k, stop)
      }
      for (const k of HANDS) window.addEventListener(k, stop, { passive: true })
      let put = window.scrollY
      if (innerWidth < innerHeight && (first || rest >= 0)) {
        readFrom = t0
        readAt = Math.floor(start)
      }
      // Whoever opens a friend's link must learn where he is: the name stays until the thumb moves him.
      if (first) rest = start
      const go = (t: number) => {
        const k = Math.min(1, (t - t0) / 8500)
        const y = from + goes * (1 - (1 - k) ** 1.6)
        if (!eng.current || hand || Math.abs(window.scrollY - put) > 2) return stop()
        start = y
        window.scrollTo(0, y * screens())
        put = window.scrollY
        if (k < 1) requestAnimationFrame(go)
        else stop()
      }
      requestAnimationFrame(go)
    }
    if (!flatPrint.shown) window.scrollTo(0, start * screens())
    // The name on the button is that of the print on top, also when he turned it before this page was awake.
    const slow = () => {
      setFlat(flatPrint.shown)
      if (flatPrint.shown) setI(flatPrint.at)
    }
    if (flatPrint.shown) slow()
    window.addEventListener('aw-flat', slow)
    import('./World3D')
      .then(async ({ Engine }) => {
        if (left) return
        e = new Engine(canvas, { order: STROLL, photos, reduced: false, onFail })
        eng.current = e
        e.words = area.current
        clear(e)
        e.onFrame = onFrame
        window.__world = e
        if (flatPrint.shown) start = here()
        await e.start(start, true)
        if (!left) setReady(true)
      })
      .catch(() => !left && onFail())
    const scroll = () => {
      const y = here()
      e?.to(y)
      // Whoever has turned a print has understood, and needs no word about scrolling.
      if (flatPrint.moved) setMoved(true)
      if (!e || flatPrint.shown) setI(Math.min(STROLL.length - 1, Math.floor(y)))
      // Whoever goes back to the very top is told again what this is.
      if (y < 0.03) setMoved(false)
      else if (!flatPrint.shown && Math.abs(y - start) > 0.05) setMoved(true)
    }
    window.addEventListener('scroll', scroll, { passive: true })
    // Back means back to the state he was in before the jump, not away from here.
    const pop = () => {
      const n = location.pathname === '/' ? 0 : bySlug.get(location.pathname.split('/')[2] ?? '')
      if (n != null && n !== Math.floor(window.scrollY / screens())) jump(n, 0.14)
    }
    window.addEventListener('popstate', pop)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('aw-flat', slow)
      history.scrollRestoration = 'auto'
      clearTimeout(url)
      left = true
      e?.dispose()
      eng.current = null
    }
  }, [photos, onFail, jump, clear])

  // Let him walk: the page scrolls itself, slows for photographs, and stops the moment a hand touches it.
  useEffect(() => {
    if (!auto) return
    let id = 0
    let t0 = performance.now()
    road.current = window.scrollY
    const step = (t: number) => {
      const dt = Math.min(0.05, (t - t0) / 1000)
      t0 = t
      if (looks.current) {
        id = requestAnimationFrame(step)
        return
      }
      const at = Math.min(STROLL.length - 1, Math.floor(road.current / screens()))
      road.current += dt * innerHeight * stroll(STROLL[at] as StateCode, road.current / screens() - at)
      window.scrollTo(0, road.current)
      if (road.current >= document.documentElement.scrollHeight - innerHeight - 2) setAuto(false)
      else id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    const stop = () => setAuto(false)
    window.addEventListener('wheel', stop, { passive: true })
    window.addEventListener('touchmove', stop, { passive: true })
    const key = () => looks.current || stop()
    const ground = cv.current
    ground?.addEventListener('pointerdown', stop)
    window.addEventListener('keydown', key)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchmove', stop)
      ground?.removeEventListener('pointerdown', stop)
      window.removeEventListener('keydown', key)
    }
  }, [auto])

  // To the next state and back with the arrow keys, wherever nothing else needs them.
  useEffect(() => {
    if (!struck || box || full) return
    const key = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      const n = i + by
      if (!by || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || n < 0 || n >= STROLL.length) return
      e.preventDefault()
      setAuto(false)
      jump(n)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [struck, box, full, i, jump])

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
      className={`world ${night && !pic ? 'is-night' : ''} ${pic ? 'on-photo' : ''} ${thin ? 'thin' : ''}`}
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
      <div className="world-ui" inert={!struck && !flat}>
        <header ref={bar} className="world-top">
          <button type="button" className="brand" onClick={() => jump(0)}>
            <Walker size={44} walking={auto} />
            <span>
              Aawara
              <br />
              Musafir
            </span>
          </button>
          <button type="button" className="pill tone" aria-label={loud ? 'Sound on' : 'Sound'} aria-pressed={loud} onClick={toggleSound}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
              <path
                d={loud ? 'M15 9c1.6 1.8 1.6 4.2 0 6M17.6 6.6c3 3.2 3 7.6 0 10.8' : 'm15.5 9.5 5 5m0-5-5 5'}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              />
            </svg>
          </button>
          <Begin />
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

        <span ref={ahead} className="ahead" aria-hidden="true" />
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

        {!moved && shot === -1 && (
          <p className={linked ? `hint ${told ? 'high' : 'wait'}` : 'hint'}>
            <span>28 states. One real person walking.</span>
            <b>Scroll, and he walks.</b>
          </p>
        )}
        <nav ref={foot} className="world-foot" aria-label="Walk">
          <button type="button" className="pill" aria-pressed={auto} onClick={() => setAuto(!auto)}>
            {auto ? 'Wait' : 'Let him walk'}
          </button>
          <button type="button" className="matchbox" onClick={() => setBox(true)}>
            <span>
              <em>{s.name}</em>, {i + 1} of {STROLL.length}
            </span>
            <b>Which state is yours?</b>
          </button>
        </nav>
      </div>
      {i >= STROLL.length - 2 && (
        <Suspense fallback={null}>
          <End onPick={() => setBox(true)} />
        </Suspense>
      )}
      <Strike
        ready={ready}
        onLight={(printed) => lit.current(printed)}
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
            arrive(`/walk/${slug(c)}`)
            jump(STROLL.indexOf(c))
          }}
          onShare={async (c) => {
            const f = await makeLabel(c)
            await shareOrSave(f, f.name, `${STATES[c].name}. Mine. ${location.origin}/walk/${slug(c)}`)
          }}
          onStill={onStill}
          onEnd={() => {
            setBox(false)
            setAuto(false)
            if (flatPrint.shown) jump(STROLL.length - 1)
            else toEnd()
          }}
        />
      )}
    </main>
  )
}
