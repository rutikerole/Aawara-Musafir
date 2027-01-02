import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { INDIA, kmBetween, project, unitsPerKm } from '../atlas/project'
import { STATES } from '../atlas/states'
import { istDate, istTime, istToMs, prettyDate } from '../core/clock'
import { dayLink, dayNumber } from '../core/days'
import { unsaid } from '../core/glance'
import { goodFor } from '../core/held'
import {
  arrival,
  departure,
  focusAt,
  goalOf,
  isBerth,
  landing,
  legsOn,
  lostTrack,
  nightAt,
  nightDate,
  optionOf,
  sits,
  throughTo,
} from '../core/planner'
import type { StateCode, TripDay } from '../core/types'
import { toast } from '../ui/kit'
import { link } from '../ui/router'
import { BARE, type Dot, dot, FAR_KM, frame as frameOf, NEAR, streetView } from './map/frame'
import { GLYPH, SIGN } from './map/glyph'
import { country, groundOf, type Ink, inks, relief, STREET, soft, streets, thing, town, walker, way } from './map/ink'
import type { Box } from './map/label'
import { kmText, type Laid, layout, NEED, type Stopping, type Thing, type View } from './map/layout'
import { bearing, exitSide, minutes, nearest, streetAt, type Town, toDegrees, townAt, townOf, Walks, wind } from './map/town'
import { type Goal, sceneAt, shortName } from './map/where'
import { mapsUrl, ShowDriver } from './Now'
import { useTrip } from './store'

type At = [number, number]
interface Stop {
  day: number
  date: string
  x: number
  y: number
  at: At
  name: string
  title: string
  states: StateCode[]
  left: boolean
  here: boolean
}
interface Seg {
  a: At
  b: At
  fly: boolean
  done: boolean
  now: boolean
  /** The day he sets out on it. */
  date: string
  /** The towns at its two ends. */
  names: [string, string]
}
interface Spot {
  x: number
  y: number
  at: At
  text: string
  place: string
  kind: string
  date: string
  past: boolean
}
const MAX = 1500
/** Further than this nobody should walk with a bag, so the kilometres count and not the minutes. */
const BAG_KM = 2.8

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
const bend = (s: Seg): At => {
  const dx = s.b[0] - s.a[0]
  const dy = s.b[1] - s.a[1]
  const f = (s.fly ? 0.2 : 0.07) * (dx >= 0 ? 1 : -1)
  return [(s.a[0] + s.b[0]) / 2 + dy * f, (s.a[1] + s.b[1]) / 2 - dx * f]
}

/** A picture of the slow part, a little larger than the screen. While a finger moves the map, only the picture moves. */
const layer: { cv: HTMLCanvasElement | null; v: View | null; key: string } = { cv: null, v: null, key: '' }
const SPARE = 180

export function Sign({ glyph, paper, ink, round }: { glyph: string; paper: string; ink: string; round?: boolean }) {
  return (
    <svg className="sign" viewBox="0 0 34 34" aria-hidden="true">
      <rect x="1" y="1" width="32" height="32" rx={round ? 16 : 7} fill={paper} />
      <path d={GLYPH[glyph]} fill={ink} fillRule="evenodd" transform="translate(6.5 6.5) scale(.875)" />
    </svg>
  )
}
const Arrow = ({ deg }: { deg: number }) => (
  <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${Math.round(deg)}deg)` }}>
    <path d="M12 2l7.500 18L12 15.500 4.500 20z" fill="currentColor" />
  </svg>
)

type Pick = { type: 'stop'; stop: Stop } | { type: 'spot'; spot: Spot } | null

type Here = { lat?: number | null; lng?: number | null }
export function MapView() {
  const t = useTrip()
  const cv = useRef<HTMLCanvasElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLElement>(null)
  const head = useRef<HTMLParagraphElement>(null)
  const zoomer = useRef<HTMLDivElement>(null)
  const view = useRef<View | null>(null)
  const fly = useRef<{ from: View; to: View; t0: number } | null>(null)
  const raf = useRef(0)
  const laid = useRef<{ l: Laid; k: number; x: number; y: number; key: object } | null>(null)
  const rest = useRef(0)
  const fingers = useRef(new Map<number, At>())
  const moved = useRef(0)
  const lastTap = useRef<{ at: number; p: At } | null>(null)
  const slide = useRef<{ p: At; y: number } | null>(null)
  const [pick, setPick] = useState<Pick>(null)
  const [me, setMe] = useState<{ at: At; acc: number } | null>(null)
  const [gps, setGps] = useState<'off' | 'looking' | 'on' | 'denied' | 'lost'>('off')
  /** 0 the whole country, 1 a day, 2 the streets. */
  const [level, setLevel] = useState(0)
  /** The streets of another evening, when he looks ahead. */
  const [ahead, setAhead] = useState<{ day: number; at: number } | null>(null)
  /** What he tapped. Without a tap the map shows the way to what comes first. */
  const [chosen, setChosen] = useState<Goal | Goal['id'] | null>(null)
  const [skip, setSkip] = useState(0)
  const [driver, setDriver] = useState<TripDay | null>(null)

  const night = useMemo(() => nightAt(t.pack, t.plan, t.line, t.now, t.done), [t.pack, t.plan, t.line, t.now, t.done])
  const { stops, segs, spots, walked } = useMemo(() => {
    const stops: Stop[] = []
    const spots: Spot[] = []
    const segs: Seg[] = []
    const walked = new Set<StateCode>()
    const tonight = nightDate(t.now)
    for (const d of t.plan.days) {
      if (d.type !== 'trip') continue
      const s: TripDay = d.src
      const left = d.date < t.today
      // Today's states one by one, as he reaches them. A state he only sees tonight is not behind him at noon.
      const reached = (c: StateCode) =>
        left || t.line.some((m) => m.day.day === s.day && m.item.state === c && m.start <= t.now && !m.cannot)
      if (d.date <= t.today) for (const c of s.states) if (reached(c)) walked.add(c)
      const base =
        s.stay?.lat != null && s.stay.lng != null ? s.stay : [...s.timeline].reverse().find((i) => i.lat != null && i.lng != null)
      // Tonight is where he really sleeps. After a missed train that is not what the page of the day says.
      const real =
        d.date !== tonight
          ? undefined
          : night?.kind === 'bed'
            ? night.day?.stay?.lat != null
              ? { ...night.day.stay, name: night.day === s ? s.base : night.day.base }
              : night.spot
            : night?.kind === 'ride'
              ? night.m.option?.from
              : undefined
      const spot = real?.lat != null && real.lng != null ? real : base
      if (spot?.lat != null && spot.lng != null) {
        const [x, y] = project(spot.lat, spot.lng)
        const name =
          real && spot === real && (night?.kind !== 'bed' || !/berth|train|\bbus\b/i.test(real.name))
            ? real.name
            : // A berth is not a place. On the map such a night stands where he got on.
              /berth|train|\bbus\b/i.test(s.base)
              ? (legsOn(t.pack, s, t.plan)
                  .map((l) => optionOf(l, t.plan).from.name)
                  .at(-1) ?? s.base)
              : s.base
        stops.push({
          day: s.day,
          date: d.date,
          x,
          y,
          at: [spot.lat, spot.lng],
          name: name.replace(/, [^,]*on your ticket$/, ''),
          title: s.title,
          states: s.states,
          left,
          here: d.date === t.today,
        })
      }
      for (const i of s.timeline) {
        if (i.lat == null || i.lng == null || i.kind === 'sleep') continue
        const [x, y] = project(i.lat, i.lng)
        const past = istToMs(d.date, i.at) + (i.mins ?? 45) * 60_000 < t.now
        spots.push({ x, y, at: [i.lat, i.lng], text: i.text, place: i.place || i.text, kind: i.kind, date: d.date, past })
      }
      for (const leg of legsOn(t.pack, s, t.plan)) {
        const o = optionOf(leg, t.plan)
        const on = sits(t.plan, d, leg)
        const to = landing(leg, o)
        if (o.from.lat == null || o.from.lng == null || to.lat == null || to.lng == null) continue
        const go = departure(o, on) ?? istToMs(on, '12:00')
        const end = arrival(o, on) ?? go + 3 * 36e5
        const m = t.line.find((x) => x.leg?.id === leg.id)
        // With a change on the way the line goes by there, not straight over it.
        const via = m?.change
        const legs: [Here, Here, number, number][] =
          via?.spot.lat != null && via.spot.lng != null
            ? [
                [o.from, via.spot, m?.start ?? go, via.at],
                [via.spot, to, via.leaves ?? via.at, m?.end ?? end],
              ]
            : [[o.from, to, m?.start ?? go, m?.end ?? end]]
        for (const [a, b, off, on] of legs) {
          if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) continue
          segs.push({
            a: project(a.lat, a.lng),
            b: project(b.lat, b.lng),
            fly: o.mode === 'flight',
            done: on <= t.now && !m?.cannot,
            now: off <= t.now && t.now < on && !m?.cannot,
            date: istDate(off),
            names: [a, b].map((x) => shortName((x as { name?: string }).name ?? '')) as [string, string],
          })
        }
      }
    }
    return { stops, segs, spots, walked }
  }, [t.plan, t.pack, t.today, t.now, t.line, night])
  // Where he was too short it is coloured, but it does not count. Otherwise it says "25 of 23".
  const counted = useMemo(() => t.plan.states.filter((c) => walked.has(c)).length, [t.plan, walked])
  const here = stops.find((s) => s.here) ?? (t.phase === 'after' ? stops.at(-1) : stops[0])

  // ---------- the facts of the close map ----------
  const scene = useMemo(() => {
    if (!ahead) return sceneAt(t)
    return sceneAt({ ...t, bookings: undefined, now: ahead.at, today: istDate(ahead.at), focus: focusAt(t.line, ahead.at, t.done) })
  }, [t, ahead])
  const all = t.pack.streets
  const mine = me && !ahead ? me : null
  /** Where the way begins: the phone's own word, or the plan's. Small steps do not start a new search. */
  const spotRef = useRef<At | null>(null)
  if (!mine) spotRef.current = null
  else if (!spotRef.current || kmBetween(spotRef.current, mine.at) > 0.03) spotRef.current = mine.at
  const from: At | undefined = spotRef.current ?? scene.start?.at
  const fromKey = from ? `${from}` : ''
  const ground = useMemo(() => {
    const p = fromKey ? (fromKey.split(',').map(Number) as At) : undefined
    const at = p && townAt(all, p)
    return { town: at, walks: at && p ? new Walks(at, p) : undefined }
  }, [all, fromKey])
  const wayTo = useCallback(
    (to: At) => {
      if (!from) return null
      const inTown = ground.walks && townAt(all, to) === ground.town
      const w = inTown ? ground.walks?.to(to) : undefined
      const km = (w?.metres ?? 0) > 0 && w ? w.metres / 1000 : kmBetween(from, to)
      return { km, known: Boolean(w?.path.length), w, deg: bearing(from, to), foot: km <= BAG_KM }
    },
    [all, from, ground],
  )
  const goal: Goal | undefined =
    chosen && typeof chosen === 'object' ? chosen : (scene.goals.find((g) => g.id === (chosen ?? scene.aim)) ?? scene.goals[0])
  const road = goal ? wayTo(goal.at) : null
  /** Drawn from the station to the bed even when he is not there yet. */
  const line = useMemo(() => {
    if (!goal || !from || !road || road.km < 0.05) return null
    if (road.known && road.w && ground.town) {
      const tn = ground.town
      const u = unitsPerKm(tn.at[0]) / 1000
      const [ox, oy] = project(...tn.at)
      return { known: true, p: road.w.path.map((n, i) => (i % 2 ? oy - n * u : ox + n * u)) }
    }
    return { known: false, p: [...project(...from), ...project(...goal.at)] }
  }, [goal, from, road, ground.town])

  const stopping = useMemo((): Stopping[] => {
    const out: Stopping[] = []
    for (const s of spots) {
      if (/station|junction|airport|bus stand|terminal/i.test(s.place) && s.kind !== 'see' && s.kind !== 'eat') continue
      const had = out.find((o) => kmBetween(o.at, s.at) < 0.06)
      if (had) had.past &&= s.past
      else out.push({ at: s.at, name: s.place, kind: s.kind, past: s.past })
    }
    for (const s of stops) if (!s.here) out.push({ at: s.at, name: `Night ${s.day}`, kind: 'sleep', past: s.left })
    return out
  }, [spots, stops])

  const standing = scene.riding ?? null
  const again = useRef<() => void>(() => {})

  /** What the buttons and the card leave free, and the boxes that lie inside of it. */
  const free = useCallback((): { area: Box; boxes: Box[]; scale: At } => {
    const c = cv.current
    if (!c) return { area: [0, 0, 390, 700], boxes: [], scale: [14, 690] }
    const o = c.getBoundingClientRect()
    const box = (e: Element | null): Box | null => {
      if (!e) return null
      const r = e.getBoundingClientRect()
      return r.width ? [r.left - o.left, r.top - o.top, r.width, r.height] : null
    }
    const area: Box = [0, 0, o.width, o.height]
    const boxes: Box[] = []
    const d = box(dock.current)
    if (d) {
      if (d[2] > o.width * 0.75) area[3] = Math.min(area[3], d[1])
      else if (d[3] > o.height * 0.6) {
        area[0] = d[0] + d[2]
        area[2] = o.width - area[0]
      } else boxes.push(d)
    }
    for (const e of [head.current, zoomer.current]) {
      const b = box(e)
      if (b) boxes.push([b[0] - 6, b[1] - 6, b[2] + 12, b[3] + 12])
    }
    const aside = d && boxes.includes(d) ? d[0] + d[2] : area[0]
    return { area, boxes, scale: [aside + 14, area[1] + area[3] - 10] }
  }, [])

  const bedStop = night?.kind === 'bed' ? stops.find((x) => x.date === nightDate(t.now)) : undefined
  /** Where the ride he sits in, or the next one within a day, takes him. From far away this is the one name he looks for. */
  const toward = useMemo(() => {
    const m = t.line.find((x) => x.leg && x.option && !x.cannot && !t.done.has(x.key) && x.end > t.now && x.start < t.now + 24 * 3600_000)
    if (!m?.leg || !m.option || t.phase !== 'during') return undefined
    const to = landing(m.leg, m.option)
    if (to.lat == null || to.lng == null) return undefined
    const [x, y] = project(to.lat, to.lng)
    return { x, y, name: shortName(m.option === m.leg.primary ? m.leg.to : to.name) }
  }, [t.line, t.done, t.now, t.phase])
  const draw = useCallback(() => {
    raf.current = 0
    const c = cv.current
    const g = c?.getContext('2d')
    if (!c || !g || !view.current) return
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
      }
      raf.current = requestAnimationFrame(draw)
    }
    const v = view.current as View
    const dpr = c.width / c.clientWidth
    const W = c.clientWidth
    const H = c.clientHeight
    const ink = inks()
    const px = 1 / v.k
    const busy = Boolean(fly.current) || fingers.current.size > 0
    const towns: Town[] = []
    if (v.k > 9)
      for (const s of Object.values(all ?? {})) {
        const [x, y] = project(...s.at)
        const r = 9 * unitsPerKm(s.at[0])
        if (Math.abs(x - v.x) < r + W / 2 / v.k && Math.abs(y - v.y) < r + H / 2 / v.k) towns.push(townOf(s))
      }
    base(g, v, W, H, dpr, busy, `${ink.night}|${ink.sea}|${[...walked].join()}|${relief.img?.complete}`, (b, bv, bw, bh) => {
      paintBase(b, bv, bw, bh, dpr, walked, ink, towns, Boolean(fly.current), () => {
        layer.key = ''
        again.current()
      })
    })

    // The road of the whole trip. Between streets a straight red line would look like a way to walk.
    const roads = 1 - Math.min(1, Math.max(0, (v.k - 70) / 90))
    if (roads > 0) {
      g.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * (W / 2 - v.x * v.k), dpr * (H / 2 - v.y * v.k))
      g.globalAlpha = roads
      const trace = (s: Seg) => {
        // There and back is one road: both start at the same end, or their dashes fill each other's gaps.
        const [a, b] = s.a[0] < s.b[0] ? [s.a, s.b] : [s.b, s.a]
        g.beginPath()
        g.moveTo(...a)
        g.quadraticCurveTo(...bend(s), ...b)
      }
      g.lineCap = 'round'
      for (const s of segs) {
        if (s.done || s.now) continue
        trace(s)
        const soon = s.date === t.today
        if (soon) {
          // Today's own ride lies on a pale band, so that it is found among all the others.
          g.setLineDash([])
          g.strokeStyle = ink.night ? '#0b1026' : ink.blank
          g.lineWidth = 9 * px
          g.stroke()
        }
        g.strokeStyle = soon ? ink.mark : ink.night ? '#fdf0d0' : ink.key
        g.lineWidth = (soon ? 4.5 : 2.4) * px
        g.setLineDash(s.fly ? [1 * px, 7 * px] : [7 * px, 6 * px])
        g.stroke()
      }
      g.setLineDash([])
      for (const s of segs) {
        if (!s.done && !s.now) continue
        trace(s)
        g.strokeStyle = ink.blank
        g.lineWidth = 7 * px
        g.stroke()
        g.strokeStyle = ink.mark
        g.lineWidth = 4 * px
        g.stroke()
      }
      g.globalAlpha = 1
    }

    // Words and marks live in screen space so they never blur or shrink.
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const S = (x: number, y: number): At => [(x - v.x) * v.k + W / 2, (y - v.y) * v.k + H / 2]
    const em = Math.min(1.5, Math.max(1, Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 18 || 1))
    const measure = (s: string, size: number, weight: number) => {
      g.font = `${weight} ${size}px Anek, system-ui, sans-serif`
      return g.measureText(s).width
    }
    const seat = standing
      ? (() => {
          const [a, b] = [project(...standing.from), project(...standing.to)]
          const s = segs.find((x) => Math.hypot(x.a[0] - a[0], x.a[1] - a[1]) + Math.hypot(x.b[0] - b[0], x.b[1] - b[1]) < 0.01)
          const m = s ? bend(s) : ([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as At)
          const u = standing.part
          return [0, 1].map((i) => (1 - u) ** 2 * (a[i] as number) + 2 * u * (1 - u) * (m[i] as number) + u * u * (b[i] as number)) as At
        })()
      : null

    // For the tests: where he stands on the screen.
    const stands = seat ?? (from ? project(...from) : here ? [here.x, here.y] : null)
    c.dataset.you = stands
      ? S(...(stands as At))
          .map(Math.round)
          .join()
      : ''
    if (v.k > 60) {
      const e = line
      const bed = scene.goals.find((x) => x.soft)
      if (bed?.soft) {
        const [x, y] = S(...project(...bed.at))
        soft(g, x, y, Math.max(38, (bed.soft / 1000) * unitsPerKm(bed.at[0]) * v.k * 1.35), ink)
      }
      if (e) {
        const p = e.p.map((n, i) => (i % 2 ? (n - v.y) * v.k + H / 2 : (n - v.x) * v.k + W / 2))
        way(g, p, e.known, ink)
      }
      if (me) ring(g, S(...project(...me.at)), (me.acc / 1000) * unitsPerKm(me.at[0]) * v.k)
      const key = stopping
      const old = laid.current
      const stale =
        !old || old.key !== key || Math.abs(old.k / v.k - 1) > 0.004 || Math.hypot(old.x - v.x, old.y - v.y) * v.k > (busy ? 1e9 : 1)
      if (stale && !busy) {
        const { area, boxes, scale } = free()
        const l = layout({
          scene,
          towns,
          view: v,
          w: W,
          h: H,
          area,
          em,
          measure,
          stops: stopping,
          aim: goal,
          me: mine?.at,
          path: e?.p.map((n, i) => (i % 2 ? (n - v.y) * v.k + H / 2 : (n - v.x) * v.k + W / 2)),
          boxes: [...boxes, [scale[0] - 14, scale[1] - 24 * em, 205 * em, 24 * em + 10]],
        })
        laid.current = { l, k: v.k, x: v.x, y: v.y, key }
        // For the tests: what was put where.
        c.dataset.things = l.things.map((x) => x.id).join('|')
      }
      const now = laid.current
      // While two fingers change the scale, names would run into each other. They come back at rest.
      if (now && Math.abs(now.k / v.k - 1) < 0.25) {
        const [dx, dy] = [(now.x - v.x) * v.k, (now.y - v.y) * v.k]
        if (Math.abs(now.k / v.k - 1) < 0.004) streets(g, now.l, dx, dy, ink)
        for (const th of [...now.l.things].reverse()) if (th.look !== 'edge' || !busy) thing(g, th, S, ink)
      } else if (from) walker(g, ...S(...project(...from)), ink.night ? '#fdf0d0' : ink.key, ink.mark)
      if (standing && !me) {
        const [x, y] = S(...(seat as At))
        if (x > 0 && y > 0 && x < W && y < H) walker(g, x, y, ink.night ? '#fdf0d0' : ink.key, ink.mark)
      }
    } else {
      const drawn = far(g, {
        v,
        W,
        H,
        S,
        ink,
        stops,
        spots,
        seat: seat ?? (from ? project(...from) : here ? [here.x, here.y] : null),
        here,
        bed: bedStop,
        toward,
        // Every town of today's rides has its name, also one where he only changes trains.
        ends:
          t.phase === 'during'
            ? segs
                .filter((s) => s.date === t.today || s.now)
                .flatMap((s) => [s.a, s.b].map((p, i) => ({ x: p[0], y: p[1], name: s.names[i] ?? '' })))
            : [],
        ...(standing && scene.start ? { to: scene.start.name } : {}),
        ...(!standing && scene.town && t.phase === 'during' ? { town: scene.town } : {}),
        me,
        scale: free().scale,
        boxes: free().boxes,
      })
      c.dataset.names = drawn.names
      c.dataset.hidden = drawn.hidden
    }

    // Scale: the only honest way to say near or far. In a town it also speaks of minutes.
    const lat = scene.start?.at[0] ?? 22
    const unit = unitsPerKm(v.k > 60 ? lat : 22) * v.k
    const km = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05].find((n) => n * unit < 96) ?? 0.05
    const [x0, y0] = free().scale
    const label = km < 1 ? `${km * 1000} m` : `${km} km`
    const says = v.k > 60 && km <= 2 ? `${label}, ${minutes(km * 1000)} min` : label
    g.font = `700 ${12.5 * em}px Anek, system-ui, sans-serif`
    g.lineJoin = 'round'
    g.strokeStyle = v.k > 60 ? ink.halo : ink.sea
    g.lineWidth = 4
    g.strokeText(says, x0, y0 - 8)
    g.strokeRect(x0, y0 - 3, km * unit, 3)
    g.fillStyle = v.k > 60 ? (ink.night ? '#fdf0d0' : ink.key) : ink.fg
    g.fillText(says, x0, y0 - 8)
    c.dataset.k = v.k.toFixed(2)
    if (v.k > 60) {
      // Whoever draws from OpenStreetMap says so on the map.
      const w = g.measureText(says).width
      g.font = `600 ${10 * em}px Anek, system-ui, sans-serif`
      g.strokeText('© OpenStreetMap', x0 + w + 10, y0 - 8)
      g.globalAlpha = 0.8
      g.fillText('© OpenStreetMap', x0 + w + 10, y0 - 8)
      g.globalAlpha = 1
    }
    g.fillRect(x0, y0 - 3, km * unit, 3)
    g.fillRect(x0, y0 - 6, 2, 6)
    g.fillRect(x0 + km * unit - 2, y0 - 6, 2, 6)
  }, [
    stops,
    segs,
    spots,
    walked,
    me,
    mine,
    here,
    all,
    scene,
    standing,
    stopping,
    goal,
    line,
    from,
    free,
    t.phase,
    t.today,
    bedStop,
    toward,
  ])

  const paint = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(draw)
  }, [draw])
  again.current = paint
  // Other facts, other marks.
  useEffect(() => {
    laid.current = null
    paint()
  }, [paint])

  const fit = useCallback((): View => {
    const c = cv.current
    const W = c?.clientWidth ?? 390
    const H = c?.clientHeight ?? 700
    return { x: INDIA.w / 2, y: INDIA.h / 2, k: Math.min(W / (INDIA.w + 30), H / (INDIA.h + 60)) }
  }, [])
  /** Where the streets begin. A wide street view may begin a little earlier than usual. */
  const door = useRef(200)
  const levelOf = useCallback((k: number) => (k > door.current ? 2 : k > fit().k * 1.6 ? 1 : 0), [fit])
  const first = useRef(false)
  const fitMe = useCallback(
    (to: View, lv?: number) => {
      if (!view.current) return
      door.current = lv === 2 ? Math.min(200, to.k * 0.7) : 200
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      // The first look is for a tired eye: no flight, only the streets.
      if (still || first.current) view.current = to
      else fly.current = { from: view.current, to, t0: performance.now() }
      setLevel(lv ?? levelOf(to.k))
      cancelAnimationFrame(raf.current)
      raf.current = requestAnimationFrame(draw)
    },
    [draw, levelOf],
  )

  useEffect(() => {
    if (!relief.img) {
      relief.img = new Image()
      relief.img.src = '/relief.webp'
    }
    const img = relief.img
    img.addEventListener('load', paint)
    document.fonts?.ready.then(() => {
      laid.current = null
      paint()
    })
    const c = cv.current
    if (!c) return
    const bar = document.querySelector<HTMLElement>('.tabs')
    const size = () => {
      const page = c.parentElement
      // The bar with the names grows with the letters.
      if (page && bar) page.style.bottom = `${bar.offsetHeight}px`
      const dpr = Math.min(2, devicePixelRatio || 1)
      c.width = Math.round(c.clientWidth * dpr)
      c.height = Math.round(c.clientHeight * dpr)
      laid.current = null
      if (!view.current) view.current = fit()
      if (page) page.dataset.big = String(Number.parseFloat(getComputedStyle(document.documentElement).fontSize) > 25)
      paint()
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(c)
    if (dock.current) ro.observe(dock.current)
    if (bar) ro.observe(bar)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomAt(Math.exp(-e.deltaY * 0.0022), e.offsetX, e.offsetY)
    }
    const zoomAt = (f: number, px: number, py: number) => {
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
      img.removeEventListener('load', paint)
      c.removeEventListener('wheel', wheel)
      cancelAnimationFrame(raf.current)
      raf.current = 0
    }
  }, [paint, fit, levelOf])

  // ---------- fingers ----------
  const spotAt = (e: PointerEvent): At => {
    const r = (cv.current as HTMLCanvasElement).getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  /** Zooms on one point of the screen and keeps it under the finger. */
  const zoomTo = (f: number, [px, py]: At, glide = false) => {
    // Two quick taps on a button are two steps, not one and a half.
    const v = (glide && fly.current?.to) || view.current
    const c = cv.current
    if (!v || !c) return
    const k = Math.min(MAX, Math.max(fit().k * 0.85, v.k * f))
    const dx = px - c.clientWidth / 2
    const dy = py - c.clientHeight / 2
    const to = { k, x: v.x + dx / v.k - dx / k, y: v.y + dy / v.k - dy / k }
    if (glide) return fitMe(to, level === 2 && k > door.current ? 2 : undefined)
    view.current = to
    setLevel(levelOf(k))
    paint()
  }
  const zoomBy = (f: number) => {
    const { area } = free()
    const v = fly.current?.to ?? view.current
    // From the whole country the button goes to him, not to the middle of India.
    const him = f > 1 && v && from && levelOf(v.k) === 0 ? dot(from) : undefined
    if (v && him) return fitMe({ k: Math.max(v.k * f, fit().k * 1.7), x: him.x, y: him.y })
    zoomTo(f, [area[0] + area[2] / 2, area[1] + area[3] / 2], true)
  }
  const down = (e: PointerEvent) => {
    ;(e.target as Element).setPointerCapture(e.pointerId)
    const p = spotAt(e)
    fingers.current.set(e.pointerId, p)
    fly.current = null
    clearTimeout(rest.current)
    if (fingers.current.size === 1) {
      moved.current = 0
      const l = lastTap.current
      // A second tap that stays down zooms with the thumb alone: up is out, down is in.
      slide.current = l && e.timeStamp - l.at < 320 && Math.hypot(l.p[0] - p[0], l.p[1] - p[1]) < 44 ? { p, y: p[1] } : null
    } else slide.current = null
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
      if (slide.current) {
        if (moved.current > 9) zoomTo(Math.exp((p[1] - old[1]) * 0.011), slide.current.p)
      } else view.current = { ...v, x: v.x - (p[0] - old[0]) / v.k, y: v.y - (p[1] - old[1]) / v.k }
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
  const lift = (e: PointerEvent) => {
    fingers.current.delete(e.pointerId)
    paint()
  }
  const up = (e: PointerEvent) => {
    const p = fingers.current.get(e.pointerId)
    lift(e)
    const v = view.current
    const c = cv.current
    const twice = slide.current
    slide.current = null
    if (!p || !v || !c || moved.current > 9 || fingers.current.size) return
    if (twice) {
      lastTap.current = null
      return zoomTo(2.2, p, true)
    }
    lastTap.current = { at: e.timeStamp, p }
    if (v.k > 60) {
      const hit =
        laid.current &&
        touched(laid.current.l.things, p, (x, y) => [(x - v.x) * v.k + c.clientWidth / 2, (y - v.y) * v.k + c.clientHeight / 2])
      if (hit) choose(hit)
      return
    }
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
  const choose = (h: Thing) => {
    if (h.goal) {
      setChosen(h.goal.id === 'other' ? h.goal : h.goal.id)
      if (h.look === 'edge') look(h.goal)
      return
    }
    if (!h.mark && h.look !== 'pin' && h.look !== 'board') return
    const s = h.mark ? SIGN[h.mark.kind] : undefined
    const at = h.mark ? markAt(h.mark) : degrees(h.at)
    if (!at) return
    setChosen({
      id: 'other',
      at,
      head: h.mark?.name ? (s?.say ?? '') : '',
      name: h.mark ? h.mark.name || (s?.say ?? 'This place') : h.id.replace(/^(stop|board) /, ''),
      ...(s && h.mark ? { need: h.mark.kind } : {}),
      glyph: h.glyph ?? 'step',
    })
  }
  const markAt = (m: { x: number; y: number }): At | undefined => {
    for (const s of Object.values(all ?? {})) {
      const tn = townOf(s)
      if (tn.pois.includes(m as never) || tn.marks.includes(m as never)) return toDegrees(tn, m.x, m.y)
    }
    return
  }

  // ---------- where to look ----------
  const pane = () => ({ ...free(), w: cv.current?.clientWidth ?? 390, h: cv.current?.clientHeight ?? 700 })
  const frame = (list: Dot[], part?: number, most?: number, least?: number): View => frameOf(pane(), list, part, most, least)
  /** The whole of one day in one look: where he is, what is in it, where he sleeps. */
  const whole = (s: Stop): View => {
    // On board he is somewhere between two towns. A picture of the day without him in it is of no use.
    const r = s.here && !ahead ? scene.riding : undefined
    const [a, b] = r ? [dot(r.from), dot(r.to)] : []
    const him = r && a && b ? [{ x: a.x + (b.x - a.x) * r.part, y: a.y + (b.y - a.y) * r.part }] : []
    const day = [s, ...him, ...(from && s.here ? [dot(from)] : []), ...spots.filter((p) => p.date === s.date)]
    const rides = segs.filter((x) => x.date === s.date).flatMap((x) => [x.a, x.b].map(([x, y]) => ({ x, y })))
    // A travelling day is its rides, from where he stands to where the last one ends. Nothing more, or half the picture is sea.
    if (rides.length) return frame([...day, ...rides], 0.7, 260, 0.9)
    const v = frame(day, 0.62, 260, 2.4)
    // So far out that he sees whole states: then the next town belongs in it too.
    const next = stops[stops.indexOf(s) + 1]
    return v.k < 40 && next ? frame([...day, next], 0.62, 260, 1.8) : v
  }
  const down2 = () => {
    const v = streetView(pane(), scene.goals, from, !ground.town)
    if (v) fitMe(v, 2)
  }
  const look = (g: Goal) => {
    const near = from && kmBetween(from, g.at) <= FAR_KM
    const bare = !ground.town && !townAt(all, g.at)
    fitMe(frame([...(near && from ? [dot(from)] : []), dot(g.at)], 0.62, bare ? BARE : NEAR, bare ? 5 : 60), 2)
  }
  // The card changes the room for the map, so the picture is framed once more when it stands.
  const opened = useRef(false)
  const streetNow = useRef(down2)
  streetNow.current = down2
  const waiting = useRef<1 | 2 | 0>(0)
  const openStreets = () => {
    setPick(null)
    setChosen(null)
    setLevel(2)
    waiting.current = 2
  }
  const openDay = () => {
    setPick(null)
    setAhead(null)
    setChosen(null)
    setLevel(1)
    waiting.current = 1
  }
  useEffect(() => {
    if (!waiting.current || level !== waiting.current) return
    waiting.current = 0
    if (level === 2) streetNow.current()
    else if (here) fitMe(whole(here), 1)
    first.current = false
  })
  // In a town he opens the map to see the streets. On the way, the country.
  const inTown = t.phase === 'during' && scene.start?.how === 'plan' && Boolean(ground.town)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    if (inTown) {
      setLevel(2)
      first.current = true
      waiting.current = 2
    }
  }, [inTown])

  // ---------- finding him ----------
  const close = level === 2 && !pick
  const closeRef = useRef(close)
  closeRef.current = close
  const watch = useRef(0)
  useEffect(() => () => navigator.geolocation?.clearWatch(watch.current), [])
  const seen = useRef(down2)
  seen.current = down2
  const locate = () => {
    setAhead(null)
    setPick(null)
    if (me) {
      const most = townAt(all, me.at) ? Math.max(NEAR, Math.min(view.current?.k ?? 1, MAX)) : BARE
      fitMe(frame([dot(me.at)], 0.62, most), 2)
      return
    }
    if (!navigator.geolocation) {
      setGps('denied')
      return toast('This phone will not share its position.')
    }
    setGps('looking')
    // Beside the streets there is a line for it. A message on top would hide the way.
    if (!close) toast('Looking for you. This works without signal, outdoors.')
    navigator.geolocation.clearWatch(watch.current)
    let first = true
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        const at: At = [p.coords.latitude, p.coords.longitude]
        setMe({ at, acc: p.coords.accuracy })
        setGps('on')
        if (first) {
          setLevel(2)
          setChosen(null)
          waiting.current = 2
        }
        first = false
      },
      (e) => {
        setGps(e.code === 1 ? 'denied' : 'lost')
        if (!closeRef.current) toast(e.code === 1 ? 'Location is switched off for this app.' : 'No position yet. Go outside and try again.')
      },
      { enableHighAccuracy: true, timeout: 45_000, maximumAge: 30_000 },
    )
  }

  // ---------- what he may need ----------
  const needs = useMemo(() => {
    if (!from || !ground.town) return []
    const tn = ground.town
    return NEED.flatMap((want) => {
      const n = nearest(tn, want, from)
      const metres = n ? (ground.walks?.to(n.at).metres ?? n.metres) : Number.POSITIVE_INFINITY
      // Most banks have a machine at the door. One close by beats a sure one far away, but it is called a bank.
      const bank = want === 'a' && metres > 700 ? nearest(tn, 'k', from) : undefined
      const there = bank ? (ground.walks?.to(bank.at).metres ?? bank.metres) : Number.POSITIVE_INFINITY
      if (there < metres * 0.6 && there < 3500) return [{ k: 'k', metres: there }]
      return metres < 3500 ? [{ k: want as string, metres }] : []
    })
  }, [from, ground])
  const none = NEED.filter((k) => !needs.some((n) => n.k === k || (k === 'a' && n.k === 'k')))
  const word = (k: string) => (k === 'a' ? 'ATM' : (SIGN[k]?.say ?? '').toLowerCase())
  /** There is one on this map, only not within a walk. That is not the same as none. */
  const away = none.filter((k) => from && ground.town && nearest(ground.town, k, from)).map(word)
  const missing = none.map(word).filter((w) => !away.includes(w))
  const need = (k: string) => {
    if (!from || !ground.town) return
    const again2 = typeof chosen === 'object' && chosen?.need === k
    const turn = again2 ? skip + 1 : 0
    const n = nearest(ground.town, k, from, turn)
    if (!n) return
    setSkip(turn)
    const say = SIGN[k]?.say ?? ''
    const g: Goal = {
      id: 'other',
      at: n.at,
      need: k,
      head: n.m.name ? say : turn ? 'Another one' : 'The nearest',
      name: n.m.name || say,
      glyph: SIGN[k]?.glyph ?? 'step',
    }
    setChosen(g)
    look(g)
  }

  const eveningOf = (s: Stop) => {
    const last = t.line.filter((m) => m.leg && !m.cannot && istDate(m.end) === s.date).at(-1)
    const at = last && Number(istTime(last.end).slice(0, 2)) >= 12 ? last.end + 60_000 : istToMs(s.date, '20:00')
    return { day: s.day, at }
  }
  // One thing he asked for is all he wants to read. The rest comes back with one tap.
  const rows = typeof chosen === 'object' && chosen ? [chosen] : scene.goals
  useEffect(() => {
    if (chosen !== undefined) card.current?.scrollTo(0, 0)
  }, [chosen])
  const { stuck } = t.focus
  /** The hotel he has saved for that night. Its street is not known, only the part of the town. */
  const inn = (g: { id: string }) => {
    const day = g.id === 'bed' ? (ahead?.day ?? (night?.kind === 'bed' ? night.day?.day : undefined)) : undefined
    const bed = day === undefined ? undefined : t.beds.get(day)
    const date = t.plan.days.find((d) => d.type === 'trip' && d.src.day === day)?.date
    const on = ahead ? date : nightDate(t.now)
    return bed?.name && on && goodFor(bed, on, date) ? bed : undefined
  }
  const tonight =
    night?.kind === 'ride'
      ? `on the ${night.m.option?.mode === 'bus' ? 'bus' : night.m.option?.mode === 'flight' ? 'plane' : 'train'} to ${shortName(throughTo(night.m).leg?.to ?? goalOf(night.m))}`
      : night?.kind === 'bed'
        ? shortName(night.day && !isBerth(night.day) ? night.day.base : night.spot.name)
        : ''
  const sel = pick?.type === 'stop' ? pick.stop : pick?.type === 'spot' ? pick.spot : null
  const farOff = sel && me ? kmBetween(me.at, sel.at) : null
  const street = ground.town && from && mine ? streetAt(ground.town, from) : undefined
  const lost = mine && scene.start && kmBetween(mine.at, scene.start.at) > 40 ? kmBetween(mine.at, scene.start.at) : 0
  const title = mine ? (street ? `On ${street}` : 'You are here') : shortName(scene.start?.name ?? here?.name ?? '')
  /** Waitlisted, and he has not said yet if he is on it. */
  const maybe = scene.riding && unsaid(t.line, t.bookings, t.now, t.done) === scene.riding.m
  const under = ahead
    ? scene.riding
      ? `Day ${ahead.day}: you get off here at ${scene.riding.till}`
      : `Day ${ahead.day}, ${istTime(ahead.at)}, by the plan`
    : mine
      ? mine.acc > 400
        ? `Only roughly: within ${kmText(mine.acc / 1000)}`
        : `Your phone says so, within ${Math.max(5, Math.round(mine.acc / 5) * 5)} m`
      : scene.start?.how === 'ahead'
        ? `${maybe ? 'If they let you on: y' : 'Y'}ou get off here at ${scene.riding?.till}`
        : scene.start?.how === 'last'
          ? 'The last place I am sure of'
          : t.phase === 'before'
            ? 'It starts here'
            : lostTrack(t.focus, t.now)
              ? 'I lost track of you. This is the plan'
              : 'You are here, by the plan'
  const words =
    goal && road
      ? `${goal.head}: ${goal.name}, ${road.foot ? `${minutes(road.km * 1000)} minutes on foot` : kmText(road.km)}, ${wind(road.deg)}.`
      : ''

  return (
    <main className="map" data-level={level}>
      <h1 className="sr">Map</h1>
      <canvas
        ref={cv}
        role="img"
        aria-label={
          close
            ? `Street map. ${title}. ${under}. ${words}`
            : `Map of India. ${counted} states walked, ${t.plan.states.length - counted} ahead.${here ? ` He is at ${here.name}.` : ''}`
        }
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={lift}
      />
      {close ? (
        <p className="map-where" ref={head}>
          <b>{title}</b>
          <small>{under}</small>
        </p>
      ) : (
        <p className={`map-count${level > 0 ? ' plate' : ''}`} ref={head}>
          <b>{counted}</b> of {t.plan.states.length} states
          {scene.riding && scene.start && t.phase === 'during' && (
            <small>
              {maybe ? 'If they let you on: ' : 'On the way to '}
              {shortName(scene.start.name)}, {scene.riding.till}
            </small>
          )}
          {!scene.riding && scene.town && t.phase === 'during' && (
            <small>
              In {scene.town}
              {scene.next && `. ${scene.next}`}
            </small>
          )}
          {scene.asked && <small>Were you let on? Say it on the first screen.</small>}
          {t.phase === 'during' && !ahead && !stuck && !scene.asked && tonight && <small className="tonight">Tonight: {tonight}</small>}
        </p>
      )}
      <div className="map-dock" ref={dock}>
        <div className="map-zoom" ref={zoomer}>
          <button type="button" aria-label="Closer" onClick={() => zoomBy(2)}>
            +
          </button>
          <button type="button" aria-label="Further away" onClick={() => zoomBy(0.5)}>
            −
          </button>
        </div>
        <div className="map-tools" ref={tools}>
          {level > 0 ? (
            <button
              type="button"
              onClick={() => {
                setPick(null)
                setAhead(null)
                fitMe(fit())
              }}
            >
              All India
            </button>
          ) : (
            <span aria-current="true">All India</span>
          )}
          {here &&
            (level === 1 ? (
              <span aria-current="true">{t.phase === 'before' ? 'The start' : t.phase === 'after' ? 'The end' : 'Today'}</span>
            ) : (
              <button type="button" onClick={openDay}>
                {t.phase === 'before' ? 'The start' : t.phase === 'after' ? 'The end' : 'Today'}
              </button>
            ))}
          {level === 2 ? (
            <span aria-current="true">Streets</span>
          ) : (
            (level === 1 || ground.town) &&
            from && (
              <button type="button" onClick={openStreets}>
                Streets
              </button>
            )
          )}
          <button type="button" className="find" onClick={locate} aria-busy={gps === 'looking'}>
            {me ? 'Me' : gps === 'looking' ? 'Looking' : 'Find me'}
          </button>
        </div>
        {close && (
          <section className="map-near" ref={card} aria-label="Around you">
            {gps === 'looking' && !me && (
              <p className="map-note" role="status">
                <b>Looking for you.</b> This works without signal, outdoors.
              </p>
            )}
            {gps === 'denied' && !me && (
              <p className="map-note" role="status">
                <b>Location is off for this app.</b> The map shows where the plan says you are. To switch it on: phone settings, apps, your
                browser, permissions, location.
              </p>
            )}
            {gps === 'lost' && !me && (
              <p className="map-note" role="status">
                <b>No position yet.</b> Stand outside, away from the roof. I keep looking. Until then this is where the plan says you are.
              </p>
            )}
            {lost > 0 && (
              <p className="map-note" role="status">
                <b>You are {kmText(lost)} from where the plan thinks.</b> If something broke, tell me on the first screen.
              </p>
            )}
            {scene.asked && (
              <a className="map-note red" {...link('/go')}>
                <b>Were you let on?</b> Say it on the first screen. Until then I do not know where you are.
              </a>
            )}
            {scene.stuck?.option && scene.stuck.start - t.now < 48 * 3_600_000 && (
              <a className="map-note red" {...link('/go')}>
                <b>
                  {scene.stuck.leg?.from} to {scene.stuck.leg?.to} is out of reach.
                </b>{' '}
                Choose what still goes.
              </a>
            )}
            <ul>
              {rows.map((g) => {
                const r = wayTo(g.at)
                const on = g === goal
                const near = r && r.km < 0.06
                // The plan gave the station's own point for "near the station". Its minutes are the better answer.
                const about = near && g.soft && scene.boards.some((b) => kmBetween(b.at, g.at) < 0.06)
                const back = SIGN[g.need ?? '']
                return (
                  <li key={g.id + g.at.join()} data-on={on}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setChosen(g.id === 'other' ? g : g.id)
                        look(g)
                      }}
                    >
                      <Sign
                        glyph={g.glyph}
                        round={back?.round}
                        paper={
                          back?.paper ??
                          (g.id === 'ride' ? '#ffd21f' : g.id === 'bed' ? 'var(--way)' : g.glyph === 'eat' ? '#12804a' : 'var(--fg)')
                        }
                        ink={
                          back?.ink ??
                          (g.id === 'ride' ? '#1f1230' : g.id === 'bed' ? 'var(--on-way)' : g.glyph === 'eat' ? '#fff' : 'var(--bg)')
                        }
                      />
                      <span className="what">
                        {g.head && <small>{g.head}</small>}
                        <b>{inn(g)?.name ?? shortName(g.name)}</b>
                        {inn(g) && <small>{shortName(g.name)}</small>}
                      </span>
                      {about && (
                        <span className="far">
                          <b>{g.walk ? `${g.walk} min` : 'Near'}</b>
                          <small>{g.walk ? 'near here' : 'ask the way'}</small>
                        </span>
                      )}
                      {r && !about && !g.vague && (
                        <span className="far">
                          <b>{near ? (inn(g) ? 'Near' : 'Here') : r.foot ? `${minutes(r.km * 1000)} min` : kmText(r.km)}</b>
                          {!near && (
                            <small>
                              <Arrow deg={r.deg} />
                              {r.foot ? kmText(r.km) : r.known ? 'by road' : 'straight line'}
                              <i className="sr"> {wind(r.deg)}</i>
                            </small>
                          )}
                        </span>
                      )}
                    </button>
                    {on && (
                      <p className="how">
                        {g.say && <span>{g.say} </span>}
                        {r && !g.vague && (!near || (about && g.tip)) && (
                          <span>{(r.km > BAG_KM || about) && g.tip ? `${g.tip} ` : hint(r, ground.town, from, !mine)}</span>
                        )}
                        {!g.vague && (
                          <a href={mapsUrl(g.at[0], g.at[1])} target="_blank" rel="noreferrer">
                            Maps app
                          </a>
                        )}
                        {g.id === 'other' && (
                          <button
                            type="button"
                            onClick={() => {
                              setChosen(null)
                              seen.current()
                            }}
                          >
                            Back
                          </button>
                        )}
                        {g.id === 'bed' && night?.kind === 'bed' && night.day?.showDriver && !ahead && (
                          <button type="button" onClick={() => setDriver(night.kind === 'bed' ? (night.day ?? null) : null)}>
                            Show the driver
                          </button>
                        )}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
            {scene.night && <p className="map-note">{scene.night}</p>}
            {ground.town ? (
              <div className="needs">
                {needs.map(({ k, metres }) => {
                  const s = SIGN[k]
                  if (!s) return null
                  return (
                    <button key={k} type="button" aria-pressed={typeof chosen === 'object' && chosen?.need === k} onClick={() => need(k)}>
                      <Sign glyph={s.glyph} paper={s.paper} ink={s.ink} round={s.round} />
                      <small>{s.say}</small>
                      <b>{kmText(metres / 1000)}</b>
                    </button>
                  )
                })}
                {none.length > 0 && (
                  <p style={{ gridColumn: `span ${none.length}` }}>
                    {away.length > 0 && `More than 3 km on foot: ${away.join(', ')}. `}
                    {missing.length > 0 && `Not mapped: ${missing.join(', ')}`}
                  </p>
                )}
              </div>
            ) : (
              <p className="map-note">No streets are saved for this place. Places, distances and directions are right.</p>
            )}
          </section>
        )}
      </div>
      {pick?.type === 'stop' && (
        <section className="map-card">
          <p className="dim">
            Day {dayNumber(t.plan, pick.stop.date)} · {prettyDate(pick.stop.date)}
            {farOff !== null && ` · ${kmText(farOff)} from you`}
          </p>
          <h2>{pick.stop.name}</h2>
          {pick.stop.states.at(-1) && (
            <img className="map-print" src={`/prints/${pick.stop.states.at(-1)}.webp`} alt="" width={600} height={800} />
          )}
          <p>{pick.stop.title}</p>
          <div className="row">
            <a {...link(dayLink(pick.stop.date))} className="btn main">
              Open the day
            </a>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setAhead(pick.stop.here ? null : eveningOf(pick.stop))
                openStreets()
              }}
            >
              Streets
            </button>
            <a className="btn" href={mapsUrl(pick.stop.at[0], pick.stop.at[1])} target="_blank" rel="noreferrer">
              Maps app
            </a>
          </div>
          <a {...link('/change')} className="btn wide">
            Change the plan from here
          </a>
        </section>
      )}
      {pick?.type === 'spot' && (
        <section className="map-card">
          <h2>{pick.spot.place}</h2>
          <p>{pick.spot.text}</p>
          <div className="row">
            <a className="btn" href={mapsUrl(pick.spot.at[0], pick.spot.at[1])} target="_blank" rel="noreferrer">
              Maps app
            </a>
          </div>
        </section>
      )}
      {driver && <ShowDriver day={driver} onClose={() => setDriver(null)} />}
    </main>
  )
}

type Way = { km: number; known: boolean; w?: { metres: number; path: number[]; by: string[] }; deg: number; foot: boolean }
/** The way in words. If the map knows none, it says that this is only a direction. */
function hint(r: Way, tn: Town | undefined, from: At | undefined, atStation: boolean): string {
  if (!r.known || !r.w || !tn || !from)
    return r.foot
      ? `Go ${wind(r.deg)}. This is a straight line, the walk is longer. Ask the way. `
      : `It lies to the ${wind(r.deg)}. The road is longer than this line.${r.km < 30 ? ' Take an auto or a cab.' : ''} `
  const side = atStation ? exitSide(tn, from, r.w) : undefined
  return `${side ? `Your way starts on the ${side} side of the tracks. ` : ''}${r.w.by.length ? `By ${r.w.by.join(', then ')}. ` : `Go ${wind(r.deg)}, as the map shows. `}`
}

const degrees = ([x, y]: At): At => {
  // The other way round than project(): map units back to a place, for a tap.
  const [x0, y0] = project(0, 0)
  const [x1] = project(0, 1)
  const lng = (x - x0) / (x1 - x0)
  const r = 180 / Math.PI
  const lat = r * (2 * Math.atan(Math.exp(((y0 - y) / (x1 - x0)) * (1 / r))) - Math.PI / 2)
  return [lat, lng]
}

/** The thing under the thumb. A thumb is 44 pixels wide, a sign is not. */
function touched(list: Thing[], p: At, S: (x: number, y: number) => At): Thing | undefined {
  let best: { d: number; t: Thing } | undefined
  for (const t of list) {
    if (t.look === 'you') continue
    const [x, y] = t.look === 'edge' ? [t.x, t.y] : S(...t.at)
    const [dx, dy] = [x - t.x, y - t.y]
    for (const b of [t.box, t.words]) {
      if (!b) continue
      const cx = Math.max(b[0] + dx - p[0], 0, p[0] - b[0] - dx - b[2])
      const cy = Math.max(b[1] + dy - p[1], 0, p[1] - b[1] - dy - b[3])
      const d = Math.hypot(cx, cy) + (t.goal ? 0 : t.mark && t.look === 'land' ? 6 : 3)
      if (d < 22 && (!best || d < best.d)) best = { d, t }
    }
  }
  return best?.t
}

function base(
  g: CanvasRenderingContext2D,
  v: View,
  W: number,
  H: number,
  dpr: number,
  busy: boolean,
  key: string,
  paint: (g: CanvasRenderingContext2D, v: View, W: number, H: number) => void,
) {
  const w = W + 2 * SPARE
  const h = H + 2 * SPARE
  layer.cv ??= document.createElement('canvas')
  const cv = layer.cv
  const full = `${key}|${w}|${h}|${dpr}`
  const old = layer.key === full ? layer.v : null
  const f = old ? v.k / old.k : 0
  /** Where the middle of the picture lies on the screen now. */
  const cx = old ? (old.x - v.x) * v.k : 0
  const cy = old ? (old.y - v.y) * v.k : 0
  const covers = old && Math.abs(cx) + W / 2 <= (w / 2) * f && Math.abs(cy) + H / 2 <= (h / 2) * f
  const good = busy ? covers && f > 0.6 && f < 1.9 : covers && f === 1
  if (!good) {
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
    }
    const b = cv.getContext('2d')
    if (!b) return
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    paint(b, v, w, h)
    layer.v = v
    layer.key = full
  }
  const o = layer.v as View
  const s = v.k / o.k
  g.setTransform(1, 0, 0, 1, 0, 0)
  const x = ((o.x - v.x) * v.k + W / 2 - (w / 2) * s) * dpr
  const y = ((o.y - v.y) * v.k + H / 2 - (h / 2) * s) * dpr
  g.imageSmoothingQuality = 'medium'
  // At the same scale the picture sits on whole pixels, or it would look out of focus.
  if (s === 1) g.drawImage(cv, Math.round(x), Math.round(y))
  else g.drawImage(cv, x, y, cv.width * s, cv.height * s)
}

function paintBase(
  g: CanvasRenderingContext2D,
  v: View,
  W: number,
  H: number,
  dpr: number,
  walked: ReadonlySet<StateCode>,
  ink: Ink,
  towns: Town[],
  flying: boolean,
  again: () => void,
) {
  g.fillStyle = ink.sea
  g.fillRect(0, 0, W, H)
  const flat = Math.min(1, Math.max(0, (v.k - 55) / (STREET - 55)))
  const map = () => g.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * (W / 2 - v.x * v.k), dpr * (H / 2 - v.y * v.k))
  if (flat < 1) {
    map()
    country(g, v, walked, ink, flying, again)
  }
  if (flat > 0) {
    const near = [...towns].sort((a, b) => {
      const d = (t: Town) => {
        const [x, y] = project(...t.at)
        return Math.hypot(x - v.x, y - v.y)
      }
      return d(a) - d(b)
    })[0]
    g.fillStyle = groundOf(g, near, ink)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.globalAlpha = flat
    g.fillRect(0, 0, W, H)
    g.globalAlpha = 1
  }
  map()
  const seen = Math.min(1, Math.max(0, (v.k - 9) / 9))
  for (const t of towns) town(g, t, v, ink, seen)
}

/** Blue like every phone draws it: the ring is how sure the phone is. */
function ring(g: CanvasRenderingContext2D, [x, y]: At, r: number) {
  g.beginPath()
  g.arc(x, y, Math.max(16, r), 0, 7)
  g.fillStyle = 'rgba(28,110,242,.2)'
  g.fill()
  g.lineWidth = 2
  g.strokeStyle = 'rgba(28,110,242,.75)'
  g.stroke()
}

/** Everything that is written on the map of the country and of one day. */
function far(
  g: CanvasRenderingContext2D,
  o: {
    v: View
    W: number
    H: number
    S: (x: number, y: number) => At
    ink: Ink
    stops: Stop[]
    spots: Spot[]
    seat: At | null
    here?: Stop
    /** Where he sleeps tonight. */
    bed?: Stop
    /** The town the next ride goes to. */
    toward?: { x: number; y: number; name: string }
    ends: { x: number; y: number; name: string }[]
    /** On the way: the place where he gets down. */
    to?: string
    /** Standing still: the town he is in. */
    town?: string
    me: { at: At; acc: number } | null
    scale: At
    boxes: Box[]
  },
): { names: string; hidden: string } {
  const { v, W, H, S, ink, stops, spots, seat, here, me } = o
  const { night, key, blank, mark, fg } = ink
  // The count in the corner is there first.
  const taken: Box[] = [
    [0, 0, 130, 74],
    ...(o.to || o.town ? [[0, 66, Math.min(W, 330), 24] as Box] : []),
    [o.scale[0] - 14, o.scale[1] - 26, 124, 36],
    // No name under a button.
    ...o.boxes,
  ]
  const open = (x: number, y: number, w: number, h: number) =>
    !taken.some(([a, b, c2, d]) => x < a + c2 && x + w > a && y < b + d && y + h > b)
  const free = (x: number, y: number, w: number, h: number) => open(x, y, w, h) && taken.push([x, y, w, h]) > 0
  const said: [string, number, number][] = []
  const word = (
    s: string,
    x: number,
    y: number,
    size: number,
    weight = 700,
    color = night ? '#fdf0d0' : key,
    halo = night ? '#0b1026' : blank,
    /** The width of its mark. A word that would leave the screen stands on the other side of it. */
    mark = 0,
  ) => {
    g.font = `${weight} ${size}px Anek, system-ui, sans-serif`
    const w = g.measureText(s).width
    if (mark) {
      // Its mark is off the screen, or the same name already stands beside the same place.
      const m = x - mark / 2
      if (
        m < 0 ||
        m > W ||
        y < 0 ||
        y > H ||
        said.some((q) => (q[0].startsWith(s) || s.startsWith(q[0])) && Math.hypot(q[1] - m, q[2] - y) < 60)
      )
        return
      said.push([s, m, y])
      // Right of its mark, left of it, under it, above it: the first place where the whole word is on the screen and on nothing else.
      const mid = Math.max(4, Math.min(W - 4 - w, x - mark / 2 - w / 2))
      const spot = [
        [x, y],
        [x - w - mark, y],
        [mid, y + mark / 2 + 6],
        [mid, y - (mark > 34 ? 56 : mark / 2 + 10)],
      ].find(([a, b]) => (a as number) >= 3 && (a as number) + w <= W - 3 && free((a as number) - 2, (b as number) - size, w + 4, size + 5))
      if (!spot) return
      x = spot[0] as number
      y = spot[1] as number
    } else if (!free(x - 2, y - size, w + 4, size + 5)) return
    g.lineWidth = 4
    g.strokeStyle = halo
    g.lineJoin = 'round'
    g.strokeText(s, x, y)
    g.fillStyle = color
    g.fillText(s, x, y)
  }
  const w0 = seat && S(...seat)
  if (w0) taken.push([w0[0] - 16, w0[1] - 46, 36, 54])
  const order = [...stops].sort((a, b) => Number(b.here) - Number(a.here))
  const piled = heaps(stops, v.k)
  /** Marks that lie on a single day after all: for the tests. */
  const hidden: string[] = []
  for (const h of piled) {
    let [x, y] = S(h.reduce((n, s) => n + s.x, 0) / h.length, h.reduce((n, s) => n + s.y, 0) / h.length)
    const [a, b] = [h[0]?.day ?? 0, h.at(-1)?.day ?? 0]
    const says = b - a === h.length - 1 ? `${a}–${b}` : `${h.length} days`
    g.font = '800 13px Anek, system-ui, sans-serif'
    const w = g.measureText(says).width + 20
    // He stands in front of his own days, so the mark steps down from under his feet.
    if (w0 && Math.abs(x - w0[0]) < w / 2 + 18 && y > w0[1] - 60 && y < w0[1] + 22) y = w0[1] + 24
    // On a small screen two piles may meet, or a pile and a single day. The pile makes room.
    const places = [
      [0, 0],
      [0, 28],
      [0, -28],
      [w * 0.6, -20],
      [-w * 0.6, -20],
      [w * 0.6, 20],
      [w, 0],
      [-w, 0],
      [w * 0.7, 28],
      [0, -40],
      [0, 42],
      [w * 0.3, -44],
      [w * 0.2, 46],
    ].filter(([a, b]) => {
      const left = x + (a as number) - w / 2
      const off = x > 0 && x < W && (left < 4 || left + w > W - 4)
      // Only a look. Whoever takes every place he tries has none left to choose from.
      return !off && open(left, y + (b as number) - 13, w, 26)
    })
    const single = stops.filter((s) => !piled.some((q) => q.includes(s))).map((s) => S(s.x, s.y))
    const hides = ([a, b]: number[]) =>
      single.filter(([sx, sy]) => Math.abs(sx - x - (a as number)) < w / 2 + 8 && Math.abs(sy - y - (b as number)) < 21).length
    const spot = places.reduce<number[] | undefined>((best, p) => (!best || hides(p) < hides(best) ? p : best), undefined)
    if (spot) {
      x += spot[0] as number
      y += spot[1] as number
      taken.push([x - w / 2, y - 13, w, 26])
      if (hides([0, 0])) hidden.push(says)
    }
    g.beginPath()
    g.roundRect(x - w / 2, y - 13, w, 26, 13)
    g.fillStyle = h.every((s) => s.left) ? mark : night ? '#fdf0d0' : blank
    g.fill()
    g.lineWidth = 2
    g.strokeStyle = night ? '#0b1026' : key
    g.stroke()
    g.fillStyle = h.every((s) => s.left) ? (night ? '#1a0f08' : '#fff') : key
    g.textAlign = 'center'
    g.fillText(says, x, y + 4.6)
    g.textAlign = 'left'
  }
  for (const s of order) {
    if (piled.some((h) => h.includes(s))) continue
    const [x, y] = S(s.x, s.y)
    if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue
    // Under his feet there is already his own mark.
    if (w0 && Math.hypot(x - w0[0], y - w0[1]) < 24) continue
    // Where days lie on top of each other, the later ones are a plain dot until he comes closer.
    const wide = v.k < 1.1 ? 7.5 : 11
    const tight = order.some((p) => p !== s && p.day < s.day && Math.hypot((p.x - s.x) * v.k, (p.y - s.y) * v.k) < wide * 1.5)
    // Two nights in one town are one mark.
    if (tight && order.some((p) => p.day < s.day && Math.hypot((p.x - s.x) * v.k, (p.y - s.y) * v.k) < 6)) continue
    if (s === o.bed && !tight) {
      g.beginPath()
      g.roundRect(x - 17, y - 14, 34, 28, 9)
      g.fillStyle = night ? '#fdf0d0' : key
      g.fill()
      g.lineWidth = 2.5
      g.strokeStyle = night ? '#0b1026' : blank
      g.stroke()
      g.save()
      g.translate(x - 11, y - 11)
      g.scale(22 / 24, 22 / 24)
      g.fillStyle = night ? '#0b1026' : blank
      g.fill(new Path2D(GLYPH.bed))
      g.restore()
      taken.push([x - 18, y - 15, 36, 30])
      continue
    }
    const r = tight ? 4 : wide
    g.beginPath()
    g.arc(x, y, r, 0, 7)
    g.fillStyle = s.left ? mark : night ? '#fdf0d0' : blank
    g.fill()
    g.lineWidth = 2
    g.strokeStyle = night ? '#0b1026' : key
    g.stroke()
    g.fillStyle = s.left ? (night ? '#1a0f08' : '#fff') : key
    g.font = `800 ${v.k < 1.1 ? 9.5 : 12}px Anek, system-ui, sans-serif`
    g.textAlign = 'center'
    if (!tight) g.fillText(String(s.day), x, y + (v.k < 1.1 ? 3.4 : 4.3))
    g.textAlign = 'left'
    taken.push([x - r, y - r, r * 2, r * 2])
  }
  if (w0) {
    walker(g, w0[0], w0[1], night ? '#fdf0d0' : key, mark)
    // From far away the town he is going to carries its own name. Twice is once too often.
    const name = o.to
      ? v.k > 0.62 || !o.toward
        ? `To ${shortName(o.to)}`
        : ''
      : o.town
        ? o.town
        : here && Math.hypot((here.x - (seat as At)[0]) * v.k, (here.y - (seat as At)[1]) * v.k) < 30
          ? here.name
          : ''
    if (name) word(name, w0[0] + 20, w0[1] + 5, 16, 800, undefined, undefined, 40)
  }
  // The two names he looks for at any distance: where the next ride ends, and where the bed is.
  for (const e of [o.toward, o.bed]) {
    if (!e) continue
    const [x, y] = S(e.x, e.y)
    if (w0 && Math.hypot(x - w0[0], y - w0[1]) < 5) continue
    const name = e.name.replace(/ Junction$| \(.*\)$/g, '')
    if (v.k > 0.62) word(name, x + 15, y + 5, 15, 800, undefined, undefined, 30)
    else if (x > 0 && y > 0 && x < W && y < H && !said.some((q) => q[0] === name)) {
      // The whole country on a phone: his days lie close together there. The name stands where there is room, on a thread.
      g.font = '800 14px Anek, system-ui, sans-serif'
      const w = g.measureText(name).width
      const spot = [26, 40, 56, 74, 94, 116]
        .flatMap((r) => [0, 30, -30, 180, 150, 210, 60, -60, 120, 240, 90, 270].map((deg) => [r, (deg * Math.PI) / 180] as const))
        .map(([r, a]) => {
          const [cx, cy] = [x + Math.cos(a) * r, y + Math.sin(a) * r]
          return { cx, cy, left: Math.cos(a) > 0.3 ? cx : Math.cos(a) < -0.3 ? cx - w : cx - w / 2 }
        })
        .find((p) => p.left > 4 && p.left + w < W - 4 && free(p.left - 3, p.cy - 10, w + 6, 20))
      if (!spot) continue
      said.push([name, x, y])
      for (const [color, wide] of [
        [night ? '#0b1026' : blank, 5],
        [night ? '#fdf0d0' : key, 2],
      ] as const) {
        g.strokeStyle = color
        g.lineWidth = wide
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(spot.cx, spot.cy)
        g.stroke()
      }
      g.lineWidth = 4
      g.lineJoin = 'round'
      g.strokeStyle = night ? '#0b1026' : blank
      g.strokeText(name, spot.left, spot.cy + 5)
      g.fillStyle = night ? '#fdf0d0' : key
      g.fillText(name, spot.left, spot.cy + 5)
    }
  }
  if (v.k > 0.62)
    for (const e of o.ends) {
      const [x, y] = S(e.x, e.y)
      // His own mark, or that of a night in the same town, has its name already.
      if (!e.name || x < 0 || y < 0 || x > W || y > H || (w0 && Math.hypot(x - w0[0], y - w0[1]) < 26)) continue
      if (order.some((s) => Math.hypot((s.x - e.x) * v.k, (s.y - e.y) * v.k) < 16)) continue
      g.beginPath()
      g.arc(x, y, 6, 0, 7)
      g.fillStyle = night ? '#fdf0d0' : blank
      g.fill()
      g.lineWidth = 2.5
      g.strokeStyle = night ? '#0b1026' : key
      g.stroke()
      taken.push([x - 7, y - 7, 14, 14])
      word(e.name, x + 12, y + 5, 15, 750, undefined, undefined, 24)
    }
  for (const s of order) {
    const [x, y] = S(s.x, s.y)
    if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue
    if (v.k > 0.62) word(s.name.replace(/ Junction$/, ''), x + 15, y + 5, 14, 650, undefined, undefined, 30)
  }
  if (v.k > 26)
    for (const s of spots) {
      const [x, y] = S(s.x, s.y)
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue
      if (!free(x - 7, y - 7, 14, 14)) continue
      g.beginPath()
      g.arc(x, y, 6, 0, 7)
      g.fillStyle = s.kind === 'eat' ? '#2c8f56' : s.kind === 'move' ? (night ? '#fdf0d0' : key) : mark
      g.fill()
      g.lineWidth = 2
      g.strokeStyle = blank
      g.stroke()
      word(s.place.length > 30 ? `${s.place.slice(0, 28)}…` : s.place, x + 10, y + 5, 13, 650, undefined, undefined, 20)
    }
  if (v.k < 26)
    for (const [id, s] of Object.entries(INDIA.states)) {
      const [x, y] = S(...(s.c as At))
      const n = v.k > 1.5 ? STATES[id as StateCode].name : id
      const size = v.k > 1.5 ? 14 : 11
      g.font = `600 ${size}px Anek, system-ui, sans-serif`
      const w = g.measureText(n).width
      g.globalAlpha = 0.72
      word(n, x - w / 2, y + 4, size, 600, fg, 'transparent')
      g.globalAlpha = 1
    }
  if (me) {
    const at = S(...project(...me.at))
    ring(g, at, (me.acc / 1000) * unitsPerKm(me.at[0]) * v.k)
    g.beginPath()
    g.arc(at[0], at[1], 7, 0, 7)
    g.fillStyle = '#1c6ef2'
    g.fill()
    g.lineWidth = 3
    g.strokeStyle = '#fff'
    g.stroke()
  }
  // For the tests: which towns have their name.
  return { names: said.map((q) => q[0]).join('|'), hidden: hidden.join('|') }
}
