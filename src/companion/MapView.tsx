import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { INDIA, ISLANDS, kmBetween, project, unitsPerKm } from '../atlas/project'
import { STATES } from '../atlas/states'
import { istToMs, prettyDate } from '../core/clock'
import { arrival, departure, legsOn, nightAt, optionOf, sits } from '../core/planner'
import type { StateCode, Streets, TripDay } from '../core/types'
import { toast } from '../ui/kit'
import { link } from '../ui/router'
import { useTrip } from './store'

interface Stop {
  day: number
  date: string
  x: number
  y: number
  at: [number, number]
  name: string
  title: string
  states: StateCode[]
  left: boolean
  here: boolean
}
interface Seg {
  a: [number, number]
  b: [number, number]
  fly: boolean
  done: boolean
  now: boolean
}
interface Spot {
  x: number
  y: number
  at: [number, number]
  text: string
  place: string
  kind: string
  date: string
}
interface View {
  x: number
  y: number
  k: number
}
const PAPER = '#fff3d6'
const MAX = 1100
/** About two kilometres across a phone: he sees the next few streets. */
const NEAR = 620
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()

const paths = new Map<string, Path2D>()
const shape = (id: string, d: string) => {
  let p = paths.get(id)
  if (!p) {
    p = new Path2D(d)
    paths.set(id, p)
  }
  return p
}
let relief: HTMLImageElement | null = null

/** The print of a state he has walked, and the frame it hangs in: the outline of the state itself. */
const prints = new Map<string, { img: HTMLImageElement; box: DOMRect }>()
function printOf(id: string, d: string, ready: () => void) {
  const have = prints.get(id)
  if (have) return have.img.complete && have.img.naturalWidth ? have : null
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  svg.append(path)
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
  document.body.append(svg)
  const box = path.getBBox()
  svg.remove()
  const img = new Image()
  img.onload = ready
  img.src = `/prints/${id}.webp`
  prints.set(id, { img, box })
  return null
}

/** From far away, nights that lie on top of each other become one mark. It opens into all of them. */
function heaps(stops: Stop[], k: number): Stop[][] {
  if (k >= 1.1) return []
  const out: Stop[][] = []
  for (const s of stops) {
    // Measured from the first night of the pile, so a long row of towns never becomes one mark.
    const h = out.find(([o]) => o && Math.hypot((o.x - s.x) * k, (o.y - s.y) * k) < 18)
    if (h) h.push(s)
    else out.push([s])
  }
  return out.filter((h) => h.length > 2).map((h) => h.sort((a, b) => a.day - b.day))
}

export function MapView() {
  const t = useTrip()
  const cv = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const fly = useRef<{ from: View; to: View; t0: number } | null>(null)
  const raf = useRef(0)
  const fingers = useRef(new Map<number, [number, number]>())
  const moved = useRef(0)
  const [pick, setPick] = useState<{ type: 'stop'; stop: Stop } | { type: 'spot'; spot: Spot } | null>(null)
  const [me, setMe] = useState<{ at: [number, number]; acc: number } | null>(null)
  /** 0 the whole country, 1 a day, 2 the streets. */
  const [level, setLevel] = useState(0)

  const { stops, segs, spots, walked } = useMemo(() => {
    const stops: Stop[] = []
    const spots: Spot[] = []
    const segs: Seg[] = []
    const walked = new Set<StateCode>()
    for (const d of t.plan.days) {
      if (d.type !== 'trip') continue
      const s: TripDay = d.src
      const left = d.date < t.today
      if (left || d.date === t.today) for (const c of s.states) walked.add(c)
      const base =
        s.stay?.lat != null && s.stay.lng != null ? s.stay : [...s.timeline].reverse().find((i) => i.lat != null && i.lng != null)
      if (base?.lat != null && base.lng != null) {
        const [x, y] = project(base.lat, base.lng)
        stops.push({
          day: s.day,
          date: d.date,
          x,
          y,
          at: [base.lat, base.lng],
          // A berth is not a place. On the map such a night stands where he got on.
          name: /berth|train|\bbus\b/i.test(s.base)
            ? (legsOn(t.pack, s, t.plan)
                .map((l) => optionOf(l, t.plan).from.name)
                .at(-1) ?? s.base)
            : s.base,
          title: s.title,
          states: s.states,
          left,
          here: d.date === t.today,
        })
      }
      for (const i of s.timeline) {
        if (i.lat == null || i.lng == null || i.kind === 'sleep') continue
        const [x, y] = project(i.lat, i.lng)
        spots.push({ x, y, at: [i.lat, i.lng], text: i.text, place: i.place || i.text, kind: i.kind, date: d.date })
      }
      for (const leg of legsOn(t.pack, s, t.plan)) {
        const o = optionOf(leg, t.plan)
        const on = sits(t.plan, d, leg)
        if (o.from.lat == null || o.from.lng == null || o.to.lat == null || o.to.lng == null) continue
        const go = departure(o, on) ?? istToMs(on, '12:00')
        const end = arrival(o, on) ?? go + 3 * 36e5
        segs.push({
          a: project(o.from.lat, o.from.lng),
          b: project(o.to.lat, o.to.lng),
          fly: o.mode === 'flight',
          done: end <= t.now,
          now: go <= t.now && t.now < end,
        })
      }
    }
    return { stops, segs, spots, walked }
  }, [t.plan, t.pack, t.today, t.now])
  const here = stops.find((s) => s.here) ?? (t.phase === 'after' ? stops.at(-1) : stops[0])

  const again = useRef<() => void>(() => {})
  const draw = useCallback(() => {
    raf.current = 0
    const c = cv.current
    const g = c?.getContext('2d')
    const v0 = view.current
    if (!c || !g || !v0) return
    if (fly.current) {
      const f = fly.current
      const u = Math.min(1, (performance.now() - f.t0) / 650)
      const e = 1 - (1 - u) ** 3
      const lk = Math.log(f.from.k) + (Math.log(f.to.k) - Math.log(f.from.k)) * e
      const k = Math.exp(lk)
      const w = f.to.k === f.from.k ? e : (k - f.from.k) / (f.to.k - f.from.k)
      const s = f.to.k > f.from.k ? 1 - (1 - w) ** 1.6 : w
      view.current = { k, x: f.from.x + (f.to.x - f.from.x) * s, y: f.from.y + (f.to.y - f.from.y) * s }
      if (u >= 1) {
        view.current = f.to
        fly.current = null
      } else raf.current = requestAnimationFrame(draw)
    }
    const v = view.current as View
    const dpr = c.width / c.clientWidth
    const W = c.clientWidth
    const H = c.clientHeight
    const px = 1 / v.k
    const fg = css('--fg')
    const night = document.documentElement.dataset.light === 'night'
    const sea = css('--bg')
    const key = night ? '#0b1026' : css('--key')
    const line = css('--mark')
    const blank = night ? '#26305a' : PAPER
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.fillStyle = sea
    g.fillRect(0, 0, W, H)
    g.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * (W / 2 - v.x * v.k), dpr * (H / 2 - v.y * v.k))
    // the misregistered second plate, one step off, like a cheap label
    g.save()
    g.translate(3.2 * px, 3.6 * px)
    g.fillStyle = night ? '#000' : css('--deep')
    for (const [id, s] of Object.entries(INDIA.states)) g.fill(shape(id, s.d))
    g.restore()
    const deep = v.k > 9
    for (const [id, s] of Object.entries(INDIA.states)) {
      const p = shape(id, s.d)
      const on = walked.has(id as StateCode)
      g.fillStyle = on ? STATES[id as StateCode].inks.land : blank
      g.globalAlpha = on && deep ? 0.55 : 1
      if (on && deep) {
        g.save()
        g.globalAlpha = 1
        g.fillStyle = blank
        g.fill(p)
        g.restore()
      }
      g.fill(p)
      g.globalAlpha = 1
      // Closer in, a walked state is its own print. It steps back again where the streets begin.
      const seen = on ? Math.min(1, Math.max(0, (v.k - 1.3) / 1.2)) * Math.min(1, Math.max(0, (40 - v.k) / 20)) : 0
      const pic = seen > 0 ? printOf(id, s.d, () => again.current()) : null
      if (pic) {
        const { img, box } = pic
        const f = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight)
        g.save()
        g.clip(p)
        g.globalAlpha = seen * (night ? 0.7 : 0.95)
        g.drawImage(
          img,
          box.x + (box.width - img.naturalWidth * f) / 2,
          box.y + (box.height - img.naturalHeight * f) * 0.7,
          img.naturalWidth * f,
          img.naturalHeight * f,
        )
        g.restore()
      }
    }
    g.fillStyle = blank
    for (const s of INDIA.territories) g.fill(shape(s.n, s.d))
    if (relief?.complete && relief.naturalWidth) {
      g.save()
      g.globalCompositeOperation = 'multiply'
      g.imageSmoothingQuality = 'high'
      g.globalAlpha = Math.max(0, (night ? 0.75 : 0.85) - Math.max(0, v.k - 1.5) / 14)
      g.drawImage(relief, 0, 0, INDIA.w, INDIA.h)
      g.restore()
    }
    g.lineJoin = 'round'
    g.strokeStyle = night ? 'rgba(253,240,208,.34)' : key
    g.globalAlpha = night ? 1 : 0.62
    g.lineWidth = 1.1 * px
    for (const [id, s] of Object.entries(INDIA.states)) g.stroke(shape(id, s.d))
    for (const s of INDIA.territories) g.stroke(shape(s.n, s.d))
    g.globalAlpha = 1
    // Lakshadweep and the far Andaman islands: never smaller than a mark you can see
    for (const [x, y] of ISLANDS) {
      g.beginPath()
      g.arc(x, y, Math.max(2 * px, 0.35), 0, 7)
      g.fillStyle = blank
      g.fill()
      g.stroke()
    }

    // Streets where he sleeps and around the stations he changes at. Only what is on the screen.
    if (v.k > 26)
      for (const s of Object.values(t.pack.streets ?? {}) as Streets[]) {
        const [x, y] = project(...s.at)
        const r = 2.5 * unitsPerKm(s.at[0])
        if (Math.abs(x - v.x) < r + W / 2 / v.k && Math.abs(y - v.y) < r + H / 2 / v.k) streets(g, s, v, W, H, night, key)
      }

    // the road
    const road = (s: Seg) => {
      g.beginPath()
      g.moveTo(...s.a)
      const dx = s.b[0] - s.a[0]
      const dy = s.b[1] - s.a[1]
      const bend = s.fly ? 0.2 : 0.07
      const side = dx >= 0 ? 1 : -1
      g.quadraticCurveTo((s.a[0] + s.b[0]) / 2 + dy * bend * side, (s.a[1] + s.b[1]) / 2 - dx * bend * side, ...s.b)
    }
    g.lineCap = 'round'
    for (const s of segs) {
      if (s.done || s.now) continue
      road(s)
      g.strokeStyle = night ? '#fdf0d0' : key
      g.lineWidth = 2.4 * px
      g.setLineDash(s.fly ? [1 * px, 7 * px] : [7 * px, 6 * px])
      g.stroke()
    }
    g.setLineDash([])
    for (const s of segs) {
      if (!s.done && !s.now) continue
      road(s)
      g.strokeStyle = blank
      g.lineWidth = 7 * px
      g.stroke()
      g.strokeStyle = line
      g.lineWidth = 4 * px
      g.stroke()
    }
    // words and marks live in screen space so they never blur or shrink
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const S = (x: number, y: number): [number, number] => [(x - v.x) * v.k + W / 2, (y - v.y) * v.k + H / 2]
    // The count in the corner is there first.
    const taken: [number, number, number, number][] = [[0, 0, 130, 74]]
    const free = (x: number, y: number, w: number, h: number) => {
      if (taken.some(([a, b, c2, d]) => x < a + c2 && x + w > a && y < b + d && y + h > b)) return false
      taken.push([x, y, w, h])
      return true
    }
    const word = (
      s: string,
      x: number,
      y: number,
      size: number,
      weight = 700,
      ink = night ? '#fdf0d0' : key,
      force = false,
      halo = night ? '#0b1026' : blank,
    ) => {
      g.font = `${weight} ${size}px Anek, system-ui, sans-serif`
      const w = g.measureText(s).width
      if (!free(x - 2, y - size, w + 4, size + 5) && !force) return
      g.lineWidth = 4
      g.strokeStyle = halo
      g.lineJoin = 'round'
      g.strokeText(s, x, y)
      g.fillStyle = ink
      g.fillText(s, x, y)
    }
    const order = [...stops].sort((a, b) => Number(b.here) - Number(a.here))
    const piled = heaps(stops, v.k)
    for (const h of piled) {
      const [x, y] = S(h.reduce((n, o) => n + o.x, 0) / h.length, h.reduce((n, o) => n + o.y, 0) / h.length)
      const [a, b] = [h[0]?.day ?? 0, h.at(-1)?.day ?? 0]
      const says = b - a === h.length - 1 ? `${a}–${b}` : `${h.length} days`
      g.font = '800 13px Anek, system-ui, sans-serif'
      const w = g.measureText(says).width + 20
      g.beginPath()
      g.roundRect(x - w / 2, y - 13, w, 26, 13)
      g.fillStyle = h.every((o) => o.left) ? line : night ? '#fdf0d0' : blank
      g.fill()
      g.lineWidth = 2
      g.strokeStyle = night ? '#0b1026' : key
      g.stroke()
      g.fillStyle = h.every((o) => o.left) ? (night ? '#1a0f08' : '#fff') : key
      g.textAlign = 'center'
      g.fillText(says, x, y + 4.6)
      g.textAlign = 'left'
      taken.push([x - w / 2, y - 13, w, 26])
    }
    for (const s of order) {
      if (!s.here && piled.some((h) => h.includes(s))) continue
      const [x, y] = S(s.x, s.y)
      if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue
      // Where days lie on top of each other, the later ones are a plain dot until he comes closer.
      const wide = v.k < 1.1 ? 7.5 : 11
      const tight =
        !s.here && order.some((o) => o !== s && (o.here || o.day < s.day) && Math.hypot((o.x - s.x) * v.k, (o.y - s.y) * v.k) < wide * 1.5)
      // Two nights in one town are one mark.
      if (tight && order.some((o) => o.day < s.day && Math.hypot((o.x - s.x) * v.k, (o.y - s.y) * v.k) < 6)) continue
      const r = s.here ? 0 : tight ? 4 : wide
      if (r) {
        g.beginPath()
        g.arc(x, y, r, 0, 7)
        g.fillStyle = s.left ? line : night ? '#fdf0d0' : blank
        g.fill()
        g.lineWidth = 2
        g.strokeStyle = night ? '#0b1026' : key
        g.stroke()
        g.fillStyle = s.left ? (night ? '#1a0f08' : '#fff') : key
        g.font = `800 ${v.k < 1.1 ? 9.5 : 12}px Anek, system-ui, sans-serif`
        g.textAlign = 'center'
        if (!tight) g.fillText(String(s.day), x, y + (v.k < 1.1 ? 3.4 : 4.3))
        g.textAlign = 'left'
      }
      taken.push([x - r, y - r, r * 2, r * 2])
    }
    if (here) {
      const [x, y] = S(here.x, here.y)
      walker(g, x, y, night ? '#fdf0d0' : key, line)
      taken.push([x - 16, y - 46, 36, 50])
    }
    for (const s of order) {
      const [x, y] = S(s.x, s.y)
      if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue
      if (v.k > 0.62 || s.here) word(s.name, x + (s.here ? 20 : 15), y + 5, s.here ? 16 : 14, s.here ? 800 : 650)
    }
    if (v.k < 9)
      for (const [id, s] of Object.entries(INDIA.states)) {
        const [x, y] = S(...(s.c as [number, number]))
        const n = v.k > 1.5 ? STATES[id as StateCode].name : id
        g.font = `600 ${v.k > 1.5 ? 14 : 11}px Anek, system-ui, sans-serif`
        const w = g.measureText(n).width
        g.globalAlpha = 0.72
        word(n, x - w / 2, y + 4, v.k > 1.5 ? 14 : 11, 600, fg, false, 'transparent')
        g.globalAlpha = 1
      }
    if (v.k > 26)
      for (const s of spots) {
        const [x, y] = S(s.x, s.y)
        if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue
        g.beginPath()
        g.arc(x, y, 6, 0, 7)
        g.fillStyle = s.kind === 'eat' ? '#2c8f56' : s.kind === 'move' ? (night ? '#fdf0d0' : key) : line
        g.fill()
        g.lineWidth = 2
        g.strokeStyle = blank
        g.stroke()
        const short = s.place.length > 30 ? `${s.place.slice(0, 28)}…` : s.place
        word(short, x + 10, y + 5, 13, 650)
      }
    if (me) {
      const [mx, myy] = project(...me.at)
      const [x, y] = S(mx, myy)
      g.beginPath()
      g.arc(x, y, Math.max(10, (me.acc / 1000) * unitsPerKm(me.at[0]) * v.k), 0, 7)
      g.fillStyle = 'rgba(28,110,242,.18)'
      g.fill()
      g.beginPath()
      g.arc(x, y, 7, 0, 7)
      g.fillStyle = '#1c6ef2'
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#fff'
      g.stroke()
    }
    // scale: the only honest way to say near or far
    const lat = 22
    const km = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((n) => n * unitsPerKm(lat) * v.k < 96) ?? 0.1
    const len = km * unitsPerKm(lat) * v.k
    g.fillStyle = fg
    g.fillRect(16, H - 20, len, 3)
    g.font = '700 12px Anek, system-ui, sans-serif'
    g.fillText(km < 1 ? `${km * 1000} m` : `${km} km`, 16, H - 26)
  }, [stops, segs, spots, walked, me, here, t.pack.streets])

  const paint = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(draw)
  }, [draw])
  again.current = paint

  const fit = useCallback((): View => {
    const c = cv.current
    const W = c?.clientWidth ?? 390
    const H = c?.clientHeight ?? 700
    return { x: INDIA.w / 2, y: INDIA.h / 2, k: Math.min(W / (INDIA.w + 30), H / (INDIA.h + 60)) }
  }, [])
  const levelOf = useCallback((k: number) => (k > 200 ? 2 : k > fit().k * 1.6 ? 1 : 0), [fit])
  const fitMe = useCallback(
    (to: View) => {
      if (!view.current) return
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      if (still) view.current = to
      else fly.current = { from: view.current, to, t0: performance.now() }
      setLevel(levelOf(to.k))
      cancelAnimationFrame(raf.current)
      raf.current = requestAnimationFrame(draw)
    },
    [draw, levelOf],
  )

  useEffect(() => {
    if (!relief) {
      relief = new Image()
      relief.src = '/relief.webp'
    }
    relief.addEventListener('load', paint)
    document.fonts?.ready.then(paint)
    const c = cv.current
    if (!c) return
    const size = () => {
      const dpr = Math.min(2, devicePixelRatio || 1)
      c.width = Math.round(c.clientWidth * dpr)
      c.height = Math.round(c.clientHeight * dpr)
      if (!view.current) view.current = fit()
      paint()
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(c)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * 0.0022), e.offsetX, e.offsetY)
    }
    const zoom = (f: number, px: number, py: number) => {
      const v = view.current
      if (!v) return
      const k = Math.min(MAX, Math.max(fit().k * 0.85, v.k * f))
      const dx = px - c.clientWidth / 2
      const dy = py - c.clientHeight / 2
      view.current = { k, x: v.x + dx / v.k - dx / k, y: v.y + dy / v.k - dy / k }
      setLevel(levelOf(k))
      paint()
    }
    c.addEventListener('wheel', wheel, { passive: false })
    return () => {
      ro.disconnect()
      relief?.removeEventListener('load', paint)
      c.removeEventListener('wheel', wheel)
      cancelAnimationFrame(raf.current)
      raf.current = 0
    }
  }, [paint, fit, levelOf])

  const spotAt = (e: PointerEvent) => {
    const r = (cv.current as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as [number, number]
  }
  const down = (e: PointerEvent) => {
    ;(e.target as Element).setPointerCapture(e.pointerId)
    fingers.current.set(e.pointerId, spotAt(e))
    fly.current = null
    if (fingers.current.size === 1) moved.current = 0
  }
  const move = (e: PointerEvent) => {
    const old = fingers.current.get(e.pointerId)
    const v = view.current
    const c = cv.current
    if (!old || !v || !c) return
    const p = spotAt(e)
    const list = [...fingers.current]
    if (list.length === 1) {
      moved.current += Math.hypot(p[0] - old[0], p[1] - old[1])
      view.current = { ...v, x: v.x - (p[0] - old[0]) / v.k, y: v.y - (p[1] - old[1]) / v.k }
    } else {
      moved.current = 99
      const other = list.find(([id]) => id !== e.pointerId)?.[1] ?? p
      const d0 = Math.hypot(old[0] - other[0], old[1] - other[1]) || 1
      const d1 = Math.hypot(p[0] - other[0], p[1] - other[1]) || 1
      const m0 = [(old[0] + other[0]) / 2, (old[1] + other[1]) / 2] as const
      const m1 = [(p[0] + other[0]) / 2, (p[1] + other[1]) / 2] as const
      const k = Math.min(MAX, Math.max(fit().k * 0.85, (v.k * d1) / d0))
      const wx = v.x + (m0[0] - c.clientWidth / 2) / v.k
      const wy = v.y + (m0[1] - c.clientHeight / 2) / v.k
      view.current = { k, x: wx - (m1[0] - c.clientWidth / 2) / k, y: wy - (m1[1] - c.clientHeight / 2) / k }
      setLevel(levelOf(k))
    }
    fingers.current.set(e.pointerId, p)
    paint()
  }
  const up = (e: PointerEvent) => {
    const p = fingers.current.get(e.pointerId)
    fingers.current.delete(e.pointerId)
    const v = view.current
    const c = cv.current
    if (!p || !v || !c || moved.current > 9 || fingers.current.size) return
    const at = (o: { x: number; y: number }) =>
      Math.hypot((o.x - v.x) * v.k + c.clientWidth / 2 - p[0], (o.y - v.y) * v.k + c.clientHeight / 2 - p[1])
    const near = <T extends { x: number; y: number }>(list: T[]) => [...list].sort((a, b) => at(a) - at(b))[0]
    const spot = v.k > 26 ? near(spots) : undefined
    const stop = near(stops)
    const pile = stop && at(stop) < 34 ? heaps(stops, v.k).find((h) => h.includes(stop)) : undefined
    if (pile) return fitMe(frame(pile, 0.7))
    if (spot && at(spot) < 26) setPick({ type: 'spot', spot })
    else if (stop && at(stop) < 34) setPick({ type: 'stop', stop })
    else setPick(null)
  }

  const frame = (all: { x: number; y: number }[], part = 0.62): View => {
    const [x0, x1] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x))]
    const [y0, y1] = [Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y))]
    const W = cv.current?.clientWidth ?? 390
    const H = cv.current?.clientHeight ?? 700
    return {
      x: (x0 + x1) / 2,
      y: (y0 + y1) / 2,
      k: Math.min(150, Math.max(1.2, Math.min((W * part) / (x1 - x0 || 0.01), (H * 0.5) / (y1 - y0 || 0.01)))),
    }
  }
  /** The whole of one day in one look: where it starts, what is in it, where he sleeps. */
  const whole = (s: Stop): View => {
    const v = frame([s, ...spots.filter((p) => p.date === s.date)])
    return { ...v, k: Math.max(2.4, v.k) }
  }
  /** Down to the street of the next thing, close enough to walk by. */
  const street = (): View | null => {
    const next = [t.focus.next, t.focus.current].find((m) => m?.item.lat != null && m.item.lng != null)?.item
    const p = next?.lat != null && next.lng != null ? project(next.lat, next.lng) : here ? [here.x, here.y] : null
    return p ? { x: p[0] as number, y: p[1] as number, k: NEAR } : null
  }
  const watch = useRef(0)
  useEffect(() => () => navigator.geolocation?.clearWatch(watch.current), [])
  const locate = () => {
    if (me) {
      fitMe({ x: project(...me.at)[0], y: project(...me.at)[1], k: Math.max(view.current?.k ?? 1, NEAR) })
      return
    }
    if (!navigator.geolocation) return toast('This phone will not share its position.')
    toast('Looking for you. This works without signal, outdoors.')
    let first = true
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        const at: [number, number] = [p.coords.latitude, p.coords.longitude]
        setMe({ at, acc: p.coords.accuracy })
        if (first) fitMe({ x: project(...at)[0], y: project(...at)[1], k: NEAR })
        first = false
      },
      (e) => toast(e.code === 1 ? 'Location is switched off for this app.' : 'No position yet. Go outside and try again.'),
      { enableHighAccuracy: true, timeout: 45_000, maximumAge: 30_000 },
    )
  }
  // The three places he may need from where he stands, nearest facts first.
  const around = useMemo(() => {
    if (!me) return []
    const out: { what: string; name: string; at: [number, number] }[] = []
    const next = t.focus.next ?? t.focus.current
    if (next?.item.lat != null && next.item.lng != null)
      out.push({ what: 'Next', name: next.item.place || next.item.text, at: [next.item.lat, next.item.lng] })
    const night = nightAt(t.pack, t.plan, t.line, t.now, t.done)
    const bed = night?.kind === 'bed' ? night.day?.stay : undefined
    if (bed?.lat != null && bed.lng != null) out.push({ what: 'Tonight', name: bed.area, at: [bed.lat, bed.lng] })
    let best: { d: number; name: string; at: [number, number] } | undefined
    for (const s of Object.values(t.pack.streets ?? {}) as Streets[]) {
      if (kmBetween(me.at, s.at as [number, number]) > 30) continue
      const lat = 1 / 111_320
      const lng = lat / Math.cos((s.at[0] * Math.PI) / 180)
      for (const [kind, x, y, name] of s.pois) {
        if (kind !== 'h') continue
        const at: [number, number] = [s.at[0] + y * lat, s.at[1] + x * lng]
        const d = kmBetween(me.at, at)
        if (!best || d < best.d) best = { d, name: name || 'Hospital', at }
      }
    }
    if (best) out.push({ what: 'Hospital', name: best.name, at: best.at })
    return out
  }, [me, t.focus, t.pack, t.plan, t.line, t.now, t.done])
  const away = (at: [number, number]) => {
    const d = me ? kmBetween(me.at, at) : 0
    return d < 1 ? `${Math.round(d * 100) * 10} m` : `${d.toFixed(d < 20 ? 1 : 0)} km`
  }
  const sel = pick?.type === 'stop' ? pick.stop : pick?.type === 'spot' ? pick.spot : null
  const far = sel && me ? kmBetween(me.at, sel.at) : null
  const hasStreets = pick?.type === 'stop' && t.pack.streets?.[pick.stop.day]

  return (
    <main className="map">
      <h1 className="sr">Map</h1>
      <canvas
        ref={cv}
        role="img"
        aria-label={`Map of India. ${walked.size} states walked, ${t.plan.states.length - walked.size} ahead.${here ? ` He is at ${here.name}.` : ''}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={(e) => fingers.current.delete(e.pointerId)}
      />
      <p className="map-count">
        <b>{walked.size}</b> of {t.plan.states.length}
      </p>
      <div className="map-tools">
        {level > 0 && (
          <button type="button" onClick={() => fitMe(fit())}>
            All India
          </button>
        )}
        {level === 1 && here ? (
          <button
            type="button"
            onClick={() => {
              const to = street()
              if (to) fitMe(to)
            }}
          >
            Streets
          </button>
        ) : (
          here && (
            <button type="button" onClick={() => fitMe(whole(here))}>
              {t.phase === 'before' ? 'The start' : t.phase === 'after' ? 'The end' : 'Today'}
            </button>
          )
        )}
        <button type="button" onClick={locate}>
          {me ? 'Me' : 'Find me'}
        </button>
      </div>
      {!pick && level > 0 && around.length > 0 && (
        <section className="map-card near">
          {around.map((a) => (
            <a key={a.what} href={`geo:${a.at.join(',')}?q=${a.at.join(',')}(${encodeURIComponent(a.name)})`}>
              <small>{a.what}</small>
              <b>{a.name}</b>
              <span>{away(a.at)}</span>
            </a>
          ))}
          <p className="dim">Straight line. The walk is longer. Tap one for directions.</p>
        </section>
      )}
      {pick?.type === 'stop' && (
        <section className="map-card">
          <p className="dim">
            Day {pick.stop.day} · {prettyDate(pick.stop.date)}
            {far !== null && ` · ${far < 1 ? `${Math.round(far * 1000)} m` : `${far.toFixed(far < 20 ? 1 : 0)} km`} from you`}
          </p>
          <h2>{pick.stop.name}</h2>
          {pick.stop.states.at(-1) && (
            <img className="map-print" src={`/prints/${pick.stop.states.at(-1)}.webp`} alt="" width={600} height={800} />
          )}
          <p>{pick.stop.title}</p>
          <div className="row">
            <a {...link(`/plan/${pick.stop.day}`)} className="btn main">
              Open the day
            </a>
            <button type="button" className="btn" onClick={() => fitMe({ x: pick.stop.x, y: pick.stop.y, k: 150 })}>
              {hasStreets ? 'Streets' : 'Closer'}
            </button>
            <a className="btn" href={`geo:${pick.stop.at.join(',')}?q=${pick.stop.at.join(',')}(${encodeURIComponent(pick.stop.name)})`}>
              Maps app
            </a>
          </div>
        </section>
      )}
      {pick?.type === 'spot' && (
        <section className="map-card">
          <h2>{pick.spot.place}</h2>
          <p>{pick.spot.text}</p>
          <div className="row">
            <a className="btn" href={`geo:${pick.spot.at.join(',')}?q=${pick.spot.at.join(',')}(${encodeURIComponent(pick.spot.place)})`}>
              Maps app
            </a>
          </div>
        </section>
      )}
    </main>
  )
}

/** Real streets around one place, from OpenStreetMap, packed in the trip so they open without signal. */
function streets(g: CanvasRenderingContext2D, s: Streets, v: View, W: number, H: number, night: boolean, key: string) {
  const [ox, oy] = project(s.at[0], s.at[1])
  if (Math.abs(ox - v.x) * v.k > W + 900 || Math.abs(oy - v.y) * v.k > H + 900) return
  const u = unitsPerKm(s.at[0]) / 1000
  const wide = [0, 13, 9, 6.5, 4, 2.4] as const
  const trace = (pts: number[]) => {
    g.beginPath()
    for (let i = 0; i < pts.length; i += 2) g[i ? 'lineTo' : 'moveTo'](ox + (pts[i] as number) * u, oy - (pts[i + 1] as number) * u)
  }
  g.save()
  g.lineJoin = 'round'
  g.lineCap = 'round'
  for (const p of s.water) {
    trace(p)
    g.fillStyle = night ? '#16407a' : '#8cc7d6'
    g.fill()
  }
  for (const pass of [0, 1])
    for (const [cls, pts] of s.roads) {
      if (cls === 0) {
        if (!pass) continue
        trace(pts)
        g.strokeStyle = key === '#0b1026' ? '#8e97c0' : key
        g.lineWidth = 3 * u
        g.setLineDash([9 * u, 7 * u])
        g.stroke()
        g.setLineDash([])
        continue
      }
      trace(pts)
      const w = Math.max((wide[cls as 1] ?? 3) * u, (cls < 3 ? 2 : 1) / v.k)
      g.lineWidth = pass ? w : w + 3 / v.k
      g.strokeStyle = pass
        ? night
          ? cls < 3
            ? '#e2b660'
            : '#7c86b4'
          : cls < 3
            ? '#ffc861'
            : '#ffffff'
        : night
          ? '#0b1026'
          : 'rgba(31,18,48,.4)'
      g.stroke()
    }
  g.restore()
  if (v.k < 70) return
  const MARK: Record<string, [string, string]> = {
    h: ['+', '#d02030'],
    p: ['Rx', '#1b8a4b'],
    a: ['₹', '#2a4fb0'],
    s: ['ST', '#1f1230'],
    b: ['B', '#1f1230'],
    w: ['W', '#2b7f96'],
    c: ['P', '#24478f'],
  }
  // Hospitals first. A mark or a name that would sit on another one waits until he comes closer.
  const taken: [number, number, number, number][] = []
  const free = (x: number, y: number, w: number, h: number) => {
    if (taken.some(([a, b, c, d]) => x < a + c && x + w > a && y < b + d && y + h > b)) return false
    taken.push([x, y, w, h])
    return true
  }
  const first = 'hspcabw'
  for (const [kind, x, y, name] of [...s.pois].sort((a, b) => first.indexOf(a[0]) - first.indexOf(b[0]))) {
    const m = MARK[kind]
    if (!m) continue
    const X = (ox + x * u - v.x) * v.k
    const Y = (oy - y * u - v.y) * v.k
    if (Math.abs(X) > W || Math.abs(Y) > H || !free(X - 9, Y - 9, 18, 18)) continue
    g.save()
    g.translate(ox + x * u, oy - y * u)
    g.scale(1 / v.k, 1 / v.k)
    g.beginPath()
    g.arc(0, 0, 9, 0, 7)
    g.fillStyle = m[1]
    g.fill()
    g.fillStyle = '#fff'
    g.font = '800 11px Anek, system-ui, sans-serif'
    g.textAlign = 'center'
    g.fillText(m[0], 0, 4)
    g.font = '600 12px Anek, system-ui, sans-serif'
    const long = name && name.length > 26 ? `${name.slice(0, 24)}…` : name
    const wide = long ? g.measureText(long).width : 0
    if (long && v.k > (kind === 'h' ? 150 : 420) && free(X - wide / 2 - 3, Y + 11, wide + 6, 15)) {
      g.lineWidth = 3
      g.strokeStyle = night ? '#0b1026' : PAPER
      g.strokeText(long, 0, 22)
      g.fillStyle = night ? '#fdf0d0' : m[1]
      g.fillText(long, 0, 22)
    }
    g.restore()
  }
}

const BODY = [
  'M41 78 L52 78 L46 105 L36 104 Z M36.4 101 L45.6 102 L39 127 L31 126 Z M31 122 L39 124 L38 132 L21 132 Q22 127 31 126 Z',
  'M46 78 L56 78 L62 103 L53 106 Z M53.5 101 L62 101 L74 125 L66 129 Z M66 124 L74 122 L82 128 L70 134 Z',
  'M60 36 Q79 34 80 53 Q81 74 65 76 L56 74 Z M39 38 Q50 31 62 37 L61 62 L64 86 Q50 92 37 85 L41 60 Z M43 30 L55 30 L56 41 L43 41 Z',
  'M37 21 Q36 9 48 8 Q60 8 60 20 Q60 32 49 33 Q40 33 39 27 L34.5 25.5 Z M33 14 Q47 0 62 11 L66 16 L58 18 Q46 13 36 19 Z',
  'M43 41 Q50 39 51 46 L42 64 L25 63 L25 56 L37 56 Z M23.5 34 L27 33.4 L17.4 133 L14 133 Z',
]
let body: Path2D | null = null
/** The same walker as everywhere, standing on the spot, with a halo so he is found at a glance. */
function walker(g: CanvasRenderingContext2D, x: number, y: number, ink: string, mark: string) {
  body ??= new Path2D(BODY.join(' '))
  g.save()
  g.translate(x, y)
  g.beginPath()
  g.arc(0, 0, 7, 0, 7)
  g.fillStyle = mark
  g.fill()
  g.lineWidth = 2
  g.strokeStyle = ink
  g.stroke()
  g.scale(-0.34, 0.34)
  g.translate(-46, -136)
  g.lineWidth = 14
  g.lineJoin = 'round'
  g.strokeStyle = PAPER
  g.stroke(body)
  g.fillStyle = '#1f1230'
  g.fill(body)
  g.restore()
}
