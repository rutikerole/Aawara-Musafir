import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { INDIA, ISLANDS, project } from '../atlas/project'
import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import { chosenStill } from '../world/moves'
import { TOWNS, type Town } from './atlas'
import type { Halt, Thread } from './route'

/**
 * The plan as a red thread over the map, a match stuck in at every place. He pulls out a match and sticks it in elsewhere,
 * or pulls the thread itself over to a new town. The old way stays as a pale line until the change is saved.
 */
interface Box {
  x: number
  y: number
  w: number
  h: number
}
interface Pin extends Halt {
  px: number
  py: number
  n: number
}
type Hold =
  | { kind: 'pin'; pin: Pin; x: number; y: number }
  | { kind: 'thread'; after: Pin | null; before: Pin; x: number; y: number }
  | { kind: 'pan'; box: Box }
type Target = { town: Town } | { pin: Pin } | { fire: true } | null

export interface Moved {
  onTap: (h: Halt) => void
  onSwap: (h: Halt, town: string) => void
  onTrade: (a: Halt, b: Halt) => void
  onRemove: (h: Halt) => void
  onAdd: (town: string, after: Halt | null, before: Halt) => void
}

const FULL: Box = { x: -14, y: -14, w: INDIA.w + 28, h: INDIA.h + 28 }
const PLACES = TOWNS.map((t) => ({ t, p: project(t.lat, t.lng) }))
const same = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.abs(a.lat - b.lat) + Math.abs(a.lng - b.lng) < 0.02
const way = (l: [number, number][]) => (l.length > 1 ? `M${l.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}` : '')
/** How far a point lies from a piece of the thread. */
function off(x: number, y: number, a: [number, number], b: [number, number]) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len)) : 0
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
}

export function Board({
  thread,
  halts,
  tied,
  only,
  on,
}: {
  thread: Thread
  /** The plan as it would be now. */
  halts: Halt[]
  /** Keys of the places that hang on a ticket. */
  tied: ReadonlySet<string>
  /** Zoom to these places. */
  only?: string[] | undefined
  on: Moved
}) {
  const el = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 360, h: 380 })
  useLayoutEffect(() => {
    const d = el.current
    if (!d) return
    const o = new ResizeObserver(() => setSize({ w: d.clientWidth || 360, h: d.clientHeight || 380 }))
    o.observe(d)
    return () => o.disconnect()
  }, [])
  /** The box always has the shape of the window, so nothing is ever pulled out of shape. */
  const shaped = (b: Box): Box => {
    const r = size.w / size.h
    return b.w / b.h > r
      ? { x: b.x, y: b.y - (b.w / r - b.h) / 2, w: b.w, h: b.w / r }
      : { x: b.x - (b.h * r - b.w) / 2, y: b.y, w: b.h * r, h: b.h }
  }
  const pins = useMemo(() => {
    let n = 0
    return halts.map((h): Pin => {
      const [px, py] = project(h.lat, h.lng)
      return { ...h, px, py, n: h.home ? 0 : ++n }
    })
  }, [halts])
  const home = useMemo(() => (thread.from ? project(thread.from.lat, thread.from.lng) : null), [thread.from])
  const fit = (keys?: string[]): Box => {
    const l: [number, number][] = pins.filter((p) => (keys ? keys.includes(p.key) : true)).map((p) => [p.px, p.py])
    if (!keys && home) l.push(home)
    if (!l.length) return shaped(FULL)
    const xs = l.map((p) => p[0])
    const ys = l.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    // The heads of the matches and the buttons take room at the top, the names at the sides.
    const [side, top, foot] = [46, 92, 30]
    const u = Math.max(
      (x1 - x0) / Math.max(60, size.w - 2 * side),
      (y1 - y0) / Math.max(60, size.h - top - foot),
      (keys ? 45 : 120) / size.w,
    )
    return {
      x: (x0 + x1) / 2 - (size.w / 2) * u,
      y: (y0 + y1) / 2 - ((size.h + top - foot) / 2) * u,
      w: size.w * u,
      h: size.h * u,
    }
  }
  /** His road never leaves the window: the middle of it stays close to his places. */
  const near = (b: Box): Box => {
    const l = [...pins.map((p): [number, number] => [p.px, p.py]), ...(home ? [home] : [])]
    if (!l.length) return b
    const mid = (v: number, side: number, all: number[]) =>
      Math.min(Math.max(...all) + side * 0.3, Math.max(Math.min(...all) - side * 0.3, v + side / 2)) - side / 2
    return {
      ...b,
      x: mid(
        b.x,
        b.w,
        l.map((p) => p[0]),
      ),
      y: mid(
        b.y,
        b.h,
        l.map((p) => p[1]),
      ),
    }
  }
  /** Places close together, and home far away: then it opens on the places, or the matches would stand on top of each other. */
  const look = (() => {
    if (only) return only
    const l = pins.filter((p) => !p.home)
    if (l.length < 2 || !home) return undefined
    const wide = (q: [number, number][]) =>
      Math.max(...[0, 1].map((i) => Math.max(...q.map((p) => p[i] as number)) - Math.min(...q.map((p) => p[i] as number))))
    const own = l.map((p): [number, number] => [p.px, p.py])
    return wide(own) * 4 < wide([...own, home]) ? l.map((p) => p.key) : undefined
  })()
  const [box, setBox] = useState<Box>(() => fit(look))
  const now = useRef(box)
  now.current = box
  const run = useRef(0)
  const glide = (to: Box) => {
    cancelAnimationFrame(run.current)
    if (chosenStill()) return setBox(to)
    const from = now.current
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 420)
      const e = 1 - (1 - k) ** 3
      setBox({
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
        w: from.w + (to.w - from.w) * e,
        h: from.h + (to.h - from.h) * e,
      })
      if (k < 1) run.current = requestAnimationFrame(tick)
    }
    run.current = requestAnimationFrame(tick)
  }
  // It looks at the right part when it opens, when the window changes its shape, and when a place outside comes in.
  const key = `${size.w}x${size.h}|${look?.join() ?? ''}`
  const seen = useRef('')
  useEffect(() => {
    if (seen.current === key) return
    const first = !seen.current
    seen.current = key
    if (first) setBox(fit(look))
    else glide(fit(look))
  })
  useEffect(() => () => cancelAnimationFrame(run.current), [])

  /** Map units in one pixel. */
  const u = box.w / size.w
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = el.current?.getBoundingClientRect()
    return [e.clientX - (r?.left ?? 0), e.clientY - (r?.top ?? 0)]
  }
  const toMap = (x: number, y: number): [number, number] => [box.x + x * u, box.y + y * u]
  const toPx = (x: number, y: number): [number, number] => [(x - box.x) / u, (y - box.y) / u]

  const [hold, setHold] = useState<Hold | null>(null)
  const [target, setTarget] = useState<Target>(null)
  /** He pulls at a place that cannot move. */
  const [stuck, setStuck] = useState<Pin | null>(null)
  const fingers = useRef(new Map<number, [number, number]>())
  const begun = useRef<{ x: number; y: number; far: boolean; pin: Pin | null; pinch: number; box: Box } | null>(null)
  const free = pins.filter((p) => p.when === 'next' && !p.home)

  const nearPin = (x: number, y: number, list: Pin[], within: number) => {
    let best: Pin | null = null
    let d = within
    for (const p of list) {
      const [a, b] = toPx(p.px, p.py)
      // The head of the match stands above the place itself. Either may be touched.
      const q = Math.min(Math.hypot(a - x, b - y), Math.hypot(a - x, b - 20 - y))
      if (q < d) {
        d = q
        best = p
      }
    }
    return best
  }
  const nearThread = (x: number, y: number): { after: Pin | null; before: Pin } | null => {
    let best: { after: Pin | null; before: Pin } | null = null
    let d = 20
    for (const [i, p] of pins.entries()) {
      if (p.when !== 'next') continue
      const prev = pins[i - 1] ?? null
      const a = prev ? toPx(prev.px, prev.py) : home && toPx(...home)
      if (!a) continue
      const q = off(x, y, a, toPx(p.px, p.py))
      if (q < d) {
        d = q
        best = { after: prev, before: p }
      }
    }
    return best
  }
  /** What he would let go on, for a match held a little above the finger. */
  const under = (x: number, y: number, held: Hold): Target => {
    if (held.kind === 'pan') return null
    const top = y - LIFT
    // The fire burns at the foot of the screen, under the finger. The match itself is then still above it, so no town lies under the fire.
    if (held.kind === 'pin' && y + (el.current?.getBoundingClientRect().top ?? 0) > innerHeight - FIRE) return { fire: true }
    if (held.kind === 'pin') {
      const p = nearPin(
        x,
        top,
        free.filter((q) => q.key !== held.pin.key),
        20,
      )
      if (p && !same(p, held.pin)) return { pin: p }
    }
    let best: Town | null = null
    let d = 46
    for (const { t, p } of PLACES) {
      const [a, b] = toPx(p[0], p[1])
      const q = Math.hypot(a - x, b - top)
      if (q < d) {
        d = q
        best = t
      }
    }
    if (best && held.kind === 'pin' && same(best, held.pin)) return null
    return best ? { town: best } : null
  }
  const down = (e: React.PointerEvent) => {
    if (e.button > 0) return
    const [x, y] = at(e)
    fingers.current.set(e.pointerId, [x, y])
    e.currentTarget.setPointerCapture?.(e.pointerId)
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()] as [[number, number], [number, number]]
      begun.current = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: true, pin: null, pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), box }
      setHold(null)
      setTarget(null)
      return
    }
    cancelAnimationFrame(run.current)
    begun.current = { x, y, far: false, pin: nearPin(x, y, pins, 30), pinch: 0, box }
  }
  const move = (e: React.PointerEvent) => {
    const b = begun.current
    if (!b || !fingers.current.has(e.pointerId)) return
    const [x, y] = at(e)
    fingers.current.set(e.pointerId, [x, y])
    if (b.pinch && fingers.current.size === 2) {
      const [p, q] = [...fingers.current.values()] as [[number, number], [number, number]]
      const k = Math.max(0.15, b.pinch / Math.max(20, Math.hypot(p[0] - q[0], p[1] - q[1])))
      zoomFrom(b.box, k, b.x, b.y, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
      return
    }
    if (!b.far) {
      if (Math.hypot(x - b.x, y - b.y) < 8) return
      b.far = true
      const pull = b.pin ? null : nearThread(b.x, b.y)
      if (b.pin && b.pin.when === 'next' && !b.pin.home) {
        navigator.vibrate?.(14)
        setHold({ kind: 'pin', pin: b.pin, x, y })
      } else if (pull) {
        navigator.vibrate?.(14)
        setHold({ kind: 'thread', ...pull, x, y })
      } else {
        if (b.pin) setStuck(b.pin)
        setHold({ kind: 'pan', box: b.box })
      }
      return
    }
    if (!hold) return
    if (hold.kind === 'pan') {
      const k = hold.box.w / size.w
      setBox(near({ ...hold.box, x: hold.box.x - (x - b.x) * k, y: hold.box.y - (y - b.y) * k }))
      return
    }
    const h = { ...hold, x, y }
    setHold(h)
    const t = under(x, y, h)
    if (sign(t) !== sign(target)) {
      if (t) navigator.vibrate?.(6)
      setTarget(t)
    }
  }
  const up = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId)
    const b = begun.current
    if (fingers.current.size) return
    begun.current = null
    const [h, t] = [hold, target]
    setHold(null)
    setTarget(null)
    setStuck(null)
    if (e.type === 'pointercancel' || !b) return
    if (!b.far) {
      if (b.pin) on.onTap(b.pin)
      return
    }
    if (!h || h.kind === 'pan' || !t) return
    navigator.vibrate?.([10, 40, 16])
    if (h.kind === 'pin') {
      if ('fire' in t) on.onRemove(h.pin)
      else if ('pin' in t) on.onTrade(h.pin, t.pin)
      else on.onSwap(h.pin, t.town.name)
    } else if ('town' in t) on.onAdd(t.town.name, h.after, h.before)
  }
  // One finger up or down over the empty map scrolls the page, as everywhere. On a match or on the thread it pulls. Two fingers move the map.
  const grabs = useRef<(x: number, y: number) => boolean>(() => false)
  grabs.current = (x, y) => Boolean(nearPin(x, y, pins, 30) ?? nearThread(x, y))
  useEffect(() => {
    const d = el.current
    if (!d) return
    const f = (e: TouchEvent) => {
      const r = d.getBoundingClientRect()
      const a = e.touches[0]
      if (a && (e.touches.length > 1 || grabs.current(a.clientX - r.left, a.clientY - r.top))) e.preventDefault()
    }
    d.addEventListener('touchstart', f, { passive: false })
    return () => d.removeEventListener('touchstart', f)
  }, [])
  const zoomFrom = (from: Box, k: number, x0: number, y0: number, x: number, y: number) => {
    const w = Math.min(FULL.w * 1.5, Math.max(38, from.w * k))
    const q = w / from.w
    const s = from.w / size.w
    setBox(near({ x: from.x + x0 * s - x * s * q, y: from.y + y0 * s - y * s * q, w, h: from.h * q }))
  }
  const zoom = (k: number) => glide({ x: box.x + (box.w * (1 - k)) / 2, y: box.y + (box.h * (1 - k)) / 2, w: box.w * k, h: box.h * k })
  useEffect(() => {
    const d = el.current
    if (!d) return
    const f = (e: WheelEvent) => {
      // On a laptop the page scrolls as always. With Ctrl, or two fingers on the pad, the map comes closer.
      if (!e.ctrlKey) return
      e.preventDefault()
      const r = d.getBoundingClientRect()
      const b = now.current
      const k = Math.exp(e.deltaY / 240)
      const w = Math.min(FULL.w * 1.5, Math.max(38, b.w * k))
      const q = w / b.w
      const [fx, fy] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
      setBox({ x: b.x + b.w * fx * (1 - q), y: b.y + b.h * fy * (1 - q), w, h: b.h * q })
    }
    d.addEventListener('wheel', f, { passive: false })
    return () => d.removeEventListener('wheel', f)
  }, [])

  // ---------- drawing ----------
  const land = useMemo(
    () => (
      <g className="j-land">
        {INDIA.territories.map((t) => (
          <path key={t.n} d={t.d} />
        ))}
        {ISLANDS.map(([x, y]) => (
          <circle key={`${x}`} cx={x} cy={y} r="3" />
        ))}
      </g>
    ),
    [],
  )
  const codes = [...new Set(halts.filter((h) => !h.home).flatMap((h) => h.states))].join()
  const states = useMemo(() => {
    const mine = new Set(codes.split(',') as StateCode[])
    return (
      <g className="j-land">
        {Object.entries(INDIA.states).map(([c, s]) => (
          <path key={c} d={s.d} style={mine.has(c as StateCode) ? { fill: STATES[c as StateCode].inks.land } : undefined} />
        ))}
      </g>
    )
  }, [codes])
  const old = useMemo(() => way([...(home ? [home] : []), ...thread.halts.map((h) => project(h.lat, h.lng))]), [thread, home])
  const start: [number, number][] = home ? [home] : []
  const walked = pins.filter((p) => p.when !== 'next')
  const ahead = pins.filter((p) => p.when === 'next')
  const all = way([...start, ...pins.map((p): [number, number] => [p.px, p.py])])
  const last = walked.at(-1)
  const held = hold && hold.kind !== 'pan' ? hold : null
  const tip = held ? toMap(held.x, held.y - LIFT) : null
  const drop: [number, number] | null =
    target && 'town' in target
      ? project(target.town.lat, target.town.lng)
      : target && 'pin' in target
        ? [target.pin.px, target.pin.py]
        : null
  /** The two ends the thread is held by while he pulls. */
  const ends = held
    ? held.kind === 'thread'
      ? [held.after ? ([held.after.px, held.after.py] as [number, number]) : home, [held.before.px, held.before.py] as [number, number]]
      : (() => {
          const i = pins.findIndex((p) => p.key === held.pin.key)
          const [a, b] = [pins[i - 1], pins[i + 1]]
          return [a ? ([a.px, a.py] as [number, number]) : home, b ? ([b.px, b.py] as [number, number]) : null]
        })()
    : []
  /** Names where there is room for them. The ones that come next go first. */
  const names = useMemo(() => {
    const out: { key: string; x: number; y: number; end: boolean; text: string }[] = []
    const used: [number, number, number, number][] = pins.map((p) => {
      const [x, y] = [(p.px - box.x) / u, (p.py - box.y) / u]
      return [x - 13, y - 34, x + 13, y + 4]
    })
    const list = [
      ...pins.filter((p) => p.when === 'here'),
      ...pins.filter((p) => p.when === 'next'),
      ...pins.filter((p) => p.when === 'past'),
    ]
    const said = new Set<string>()
    for (const p of list) {
      if (said.has(p.town)) continue
      const [x, y] = [(p.px - box.x) / u, (p.py - box.y) / u]
      if (x < 0 || y < 14 || x > size.w || y > size.h) continue
      const w = p.town.length * 7.6 + 6
      for (const end of x + 18 + w > size.w ? [true, false] : [false, true]) {
        const r: [number, number, number, number] = end ? [x - 17 - w, y - 30, x - 14, y - 10] : [x + 14, y - 30, x + 17 + w, y - 10]
        if (r[0] < 0 || r[2] > size.w) continue
        if (used.some((q) => q !== used[pins.indexOf(p)] && r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue
        used.push(r)
        said.add(p.town)
        out.push({ key: p.key, x: end ? x - 16 : x + 16, y: y - 15, end, text: p.town })
        break
      }
    }
    return out
  }, [pins, box, u, size])
  /** The names of the towns round the match he holds, so that he can choose with his eyes. */
  const close: { text: string; x: number; y: number; end: boolean }[] = []
  if (held && tip) {
    const used: [number, number][] = []
    for (const q of PLACES.map(({ t, p }) => ({ t, d: Math.hypot(p[0] - tip[0], p[1] - tip[1]) / u, at: toPx(p[0], p[1]) }))
      .filter((q) => q.d < 130)
      .sort((a, b) => a.d - b.d)) {
      const [x, y] = q.at
      if (close.length === 7) break
      if (x < 4 || y < 90 || x > size.w - 4 || y > size.h - 6) continue
      if (names.some((m) => m.text === q.t.name) || used.some(([a, b]) => Math.abs(b - y) < 15 && Math.abs(a - x) < 96)) continue
      used.push([x, y])
      const end = x > size.w - 90
      close.push({ text: q.t.name, x: end ? x - 6 : x + 6, y: y - 6, end })
    }
  }
  const word = !held
    ? stuck
      ? `${stuck.town}: ${stuck.home ? 'this is the way home' : stuck.when === 'here' ? 'you are here, so it stays' : 'this lies behind you'}`
      : ''
    : !target
      ? held.kind === 'pin'
        ? 'Let go over a town'
        : 'Pull it to a town'
      : 'fire' in target
        ? `Leave out ${held.kind === 'pin' ? held.pin.town : ''}`
        : 'pin' in target
          ? `Change places with ${target.pin.town}`
          : held.kind === 'pin'
            ? `${target.town.name} instead of ${held.pin.town}`
            : `Add ${target.town.name}`

  return (
    <div className="b-map" data-hold={held?.kind}>
      <div
        ref={el}
        className="b-touch"
        role="img"
        aria-label={`Map of your road with ${pins.length} places. Everything on it can also be done in the list below.`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} aria-hidden="true" preserveAspectRatio="none">
          {land}
          {states}
          {old !== all && <path className="b-old" d={old} style={{ strokeWidth: 2.5 * u, strokeDasharray: `${2 * u} ${7 * u}` }} />}
          <path className="b-way" d={all} key={all} pathLength="1" style={{ strokeWidth: 4 * u }} />
          {last && (
            <path
              className="b-way burnt"
              d={way([...start, ...walked.map((p): [number, number] => [p.px, p.py])])}
              style={{ strokeWidth: 4 * u }}
            />
          )}
          {held && tip && (
            <g className="b-pull" style={{ strokeWidth: 3.5 * u }}>
              {ends.map((e, i) => e && <path key={`${i ? 'b' : 'a'}`} d={way([e, tip])} />)}
            </g>
          )}
          {held &&
            PLACES.filter(({ p }) => p[0] > box.x && p[0] < box.x + box.w && p[1] > box.y && p[1] < box.y + box.h).map(({ t, p }) => (
              <circle key={t.name} className="b-town" cx={p[0]} cy={p[1]} r={2.6 * u} />
            ))}
          {drop && <circle className="b-drop" cx={drop[0]} cy={drop[1]} r={15 * u} style={{ strokeWidth: 3 * u }} />}
          {home && <circle className="b-home" cx={home[0]} cy={home[1]} r={5 * u} style={{ strokeWidth: 2.5 * u }} />}
          {[...walked, ...[...ahead].reverse()].map((p) => (
            <Match key={p.key} p={p} u={u} tied={tied.has(p.key)} away={held?.kind === 'pin' && held.pin.key === p.key} />
          ))}
          {held && tip && (
            <g transform={`translate(${tip[0]} ${tip[1]}) scale(${u * 1.25})`} className="b-held">
              <Stick color={held.kind === 'pin' ? STATES[held.pin.code].inks.hot : 'var(--red)'} n={held.kind === 'pin' ? held.pin.n : 0} />
            </g>
          )}
        </svg>
        {close.map((n) => (
          <span
            key={`t${n.text}`}
            className={n.end ? 'b-name b-far end' : 'b-name b-far'}
            style={{ transform: `translate(${n.x}px, ${n.y}px)` }}
          >
            {n.text}
          </span>
        ))}
        {names.map((n) => (
          <span key={n.key} className={n.end ? 'b-name end' : 'b-name'} style={{ transform: `translate(${n.x}px, ${n.y}px)` }}>
            {n.text}
          </span>
        ))}
      </div>
      {(held || stuck) && (
        <p className="b-word" data-on={Boolean(target)}>
          {word}
        </p>
      )}
      {held?.kind === 'pin' && (
        <p className="b-fire" data-on={Boolean(target && 'fire' in target)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 0-4 0-7 2-10z" fill="currentColor" />
          </svg>
          Leave it out
        </p>
      )}
      {!held && (
        <div className="b-zoom">
          <button type="button" aria-label="Closer" onClick={() => zoom(0.6)}>
            +
          </button>
          <button type="button" aria-label="Farther" onClick={() => zoom(1.6)}>
            −
          </button>
          <button type="button" aria-label="The whole road" onClick={() => glide(fit())}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" strokeWidth="2.6" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}
/** The match is held above the finger, so he sees where it goes. */
const LIFT = 46
const FIRE = 54
const sign = (t: Target) => (!t ? '' : 'town' in t ? t.town.name : 'pin' in t ? t.pin.key : 'fire')

function Match({ p, u, tied, away }: { p: Pin; u: number; tied: boolean; away: boolean }) {
  return (
    <g transform={`translate(${p.px} ${p.py}) scale(${u})`} className={`b-pin ${p.when}${away ? ' away' : ''}`}>
      {p.when === 'past' ? (
        <circle r="4.5" className="b-ash" />
      ) : p.home ? (
        <path d="M-9 1V-8L0-16 9-8V1z" className="b-house" />
      ) : (
        <Stick color={STATES[p.code].inks.hot} n={p.n} here={p.when === 'here'} />
      )}
      {tied && <path className="b-knot" d="M-7 6c5-5 9-5 14 0M-7 0c5 5 9 5 14 0" />}
    </g>
  )
}
function Stick({ color, n, here }: { color: string; n: number; here?: boolean }) {
  return (
    <>
      <path d="M0 1V-12" className="b-wood" />
      {here && <circle cy="-21" r="16" className="b-glow" />}
      <circle cy="-21" r="11" fill={color} className="b-head" />
      {n > 0 && (
        <text y="-16.6" className="b-no">
          {n}
        </text>
      )}
    </>
  )
}
