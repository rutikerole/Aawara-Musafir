import type { Streets } from '../../core/types'
import { readLine, type Sheet } from './code'

type At = [number, number]
export interface Way {
  cls: number
  name: string
  p: number[]
}
export interface Mark {
  kind: string
  x: number
  y: number
  name: string
}
/** One town, unpacked. Everything in metres east and north of `at`. */
export interface Town {
  at: At
  spots: [number, number, number][]
  ways: Way[]
  water: number[][]
  parks: number[][]
  pois: Mark[]
  marks: Mark[]
}
export type AnyStreets = Record<string, Sheet | Streets> | undefined

const isSheet = (s: Sheet | Streets): s is Sheet => 'ways' in s
const shapes = (s: string) => (s ? s.split(' ').map(readLine) : [])
const mark = ([kind, x, y, name]: [string, number, number, string]): Mark => ({ kind, x, y, name })
const read = new WeakMap<object, Town>()
/** A phone may still hold a trip file from before the towns were joined, so both kinds are understood. */
export function townOf(s: Sheet | Streets): Town {
  const had = read.get(s)
  if (had) return had
  const t: Town = isSheet(s)
    ? {
        at: s.at,
        spots: s.spots,
        ways: s.ways.flatMap((text, cls) =>
          text
            ? text.split(' ').map((w) => {
                const i = w.indexOf(':')
                return { cls, name: i < 0 ? '' : (s.names[Number(w.slice(0, i))] ?? ''), p: readLine(w.slice(i + 1)) }
              })
            : [],
        ),
        water: shapes(s.water),
        parks: shapes(s.park),
        pois: s.pois.map(mark),
        marks: s.marks.map(mark),
      }
    : {
        at: s.at,
        spots: [[0, 0, 1100]],
        ways: s.roads.map(([cls, p]) => ({ cls, name: '', p })),
        water: s.water,
        parks: [],
        pois: s.pois.map(mark),
        marks: [],
      }
  read.set(s, t)
  return t
}
const RAD = Math.PI / 180
export function toMetres(t: { at: At }, p: At): At {
  return [(p[1] - t.at[1]) * 111_320 * Math.cos(t.at[0] * RAD), (p[0] - t.at[0]) * 110_574]
}
export function toDegrees(t: { at: At }, x: number, y: number): At {
  return [t.at[0] + y / 110_574, t.at[1] + x / (111_320 * Math.cos(t.at[0] * RAD))]
}
/** The town whose small streets reach this place, if any was packed. */
export function townAt(all: AnyStreets, p: At, slack = 250): Town | undefined {
  let best: { d: number; s: Sheet | Streets } | undefined
  for (const s of Object.values(all ?? {})) {
    const [x, y] = toMetres(s, p)
    for (const [a, b, r] of isSheet(s) ? s.spots : [[0, 0, 1100]]) {
      const d = Math.hypot(x - (a as number), y - (b as number)) - (r as number)
      if (d < slack && (!best || d < best.d)) best = { d, s }
    }
  }
  return best && townOf(best.s)
}

// ---------- the way on foot ----------

/** What a metre of each kind of street costs a tired person with a bag: not the highway, not the dark footpath. */
const COST = [0, 1.45, 1.05, 1, 1.08, 1.4]
interface Edge {
  to: number
  m: number
  cost: number
  way: number
}
interface Net {
  xy: number[]
  next: Edge[][]
}
const nets = new WeakMap<Town, Net>()
function netOf(t: Town): Net {
  const had = nets.get(t)
  if (had) return had
  const ids = new Map<number, number>()
  const net: Net = { xy: [], next: [] }
  const id = (x: number, y: number) => {
    const k = (x + 100_000) * 262_144 + y + 100_000
    let i = ids.get(k)
    if (i === undefined) {
      i = net.next.length
      ids.set(k, i)
      net.xy.push(x, y)
      net.next.push([])
    }
    return i
  }
  t.ways.forEach((w, way) => {
    if (!w.cls) return
    let a = id(w.p[0] as number, w.p[1] as number)
    for (let i = 2; i < w.p.length; i += 2) {
      const b = id(w.p[i] as number, w.p[i + 1] as number)
      const m = Math.hypot((w.p[i] as number) - (w.p[i - 2] as number), (w.p[i + 1] as number) - (w.p[i - 1] as number))
      const cost = m * (COST[w.cls] ?? 1.4)
      net.next[a]?.push({ to: b, m, cost, way })
      net.next[b]?.push({ to: a, m, cost, way })
      a = b
    }
  })
  nets.set(t, net)
  return net
}
interface Foot {
  x: number
  y: number
  d: number
  way: number
  a: number
  b: number
}
const crosses = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) => {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px))
  return side(ax, ay, bx, by, cx, cy) !== side(ax, ay, bx, by, dx, dy) && side(cx, cy, dx, dy, ax, ay) !== side(cx, cy, dx, dy, bx, by)
}
/** The streets he can step onto from here, nearest first. Nobody walks over the tracks, but a station has a bridge to both sides. */
function feet(t: Town, [px, py]: At): Foot[] {
  const net = netOf(t)
  const out: Foot[] = []
  for (let a = 0; a < net.next.length; a++) {
    const ax = net.xy[a * 2] as number
    const ay = net.xy[a * 2 + 1] as number
    for (const e of net.next[a] as Edge[]) {
      if (e.to < a) continue
      const dx = (net.xy[e.to * 2] as number) - ax
      const dy = (net.xy[e.to * 2 + 1] as number) - ay
      const u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
      const [x, y] = [ax + dx * u, ay + dy * u]
      const d = Math.hypot(px - x, py - y)
      if (d < 260) out.push({ x, y, d, way: e.way, a, b: e.to })
    }
  }
  const rails = t.ways.filter((w) => !w.cls)
  const near = out.sort((p, q) => p.d - q.d).slice(0, 60)
  const bridge = t.pois.some((m) => m.kind === 's' && Math.hypot(m.x - px, m.y - py) < 260)
  const over = (f: Foot) =>
    rails.some((r) => {
      for (let i = 2; i < r.p.length; i += 2)
        if (crosses(px, py, f.x, f.y, r.p[i - 2] as number, r.p[i - 1] as number, r.p[i] as number, r.p[i + 1] as number)) return true
      return false
    })
  const here: Foot[] = []
  const there: Foot[] = []
  for (const f of near) (over(f) ? there : here).push(f)
  if (!bridge) return (here.length ? here : there).slice(0, 12)
  return [...here.slice(0, 8), ...there.slice(0, 8).map((f) => ({ ...f, d: f.d + 60 }))].sort((p, q) => p.d - q.d)
}
export interface Walk {
  metres: number
  /** The streets he follows, metres in the town. Empty when the map knows no way: then `metres` is the straight line. */
  path: number[]
  /** Names of the streets on the way, in order. */
  by: string[]
}
/**
 * All ways on foot from one place, over the packed streets. The search runs once, and only when he asks from a new place;
 * after that every goal is cheap.
 */
export class Walks {
  private readonly p: At
  private readonly start: Foot[]
  private readonly cost: Float64Array
  private readonly back: Int32Array
  private readonly via: Int32Array
  private readonly known = new Map<string, Walk>()
  constructor(
    readonly t: Town,
    readonly from: At,
  ) {
    const net = netOf(t)
    const n = net.next.length
    this.p = toMetres(t, from)
    this.start = feet(t, this.p)
    this.cost = new Float64Array(n).fill(Number.POSITIVE_INFINITY)
    this.back = new Int32Array(n).fill(-1)
    this.via = new Int32Array(n).fill(-1)
    const heap: [number, number][] = []
    const put = (c: number, i: number) => {
      let k = heap.length
      heap.push([c, i])
      while (k > 0) {
        const up = (k - 1) >> 1
        if ((heap[up] as [number, number])[0] <= c) break
        heap[k] = heap[up] as [number, number]
        heap[up] = [c, i]
        k = up
      }
    }
    const first = () => {
      const top = heap[0] as [number, number]
      const last = heap.pop() as [number, number]
      if (!heap.length) return top
      let k = 0
      for (;;) {
        let c = 2 * k + 1
        if (c >= heap.length) break
        if (c + 1 < heap.length && (heap[c + 1] as [number, number])[0] < (heap[c] as [number, number])[0]) c++
        if ((heap[c] as [number, number])[0] >= last[0]) break
        heap[k] = heap[c] as [number, number]
        k = c
      }
      heap[k] = last
      return top
    }
    const reach = (i: number, c: number, from: number, way: number) => {
      if (c >= (this.cost[i] as number)) return
      this.cost[i] = c
      this.back[i] = from
      this.via[i] = way
      put(c, i)
    }
    this.start.forEach((f, k) => {
      for (const i of [f.a, f.b]) reach(i, this.foot(f, i), -2 - k, f.way)
    })
    while (heap.length) {
      const [c, i] = first()
      if (c > (this.cost[i] as number)) continue
      for (const e of net.next[i] as Edge[]) reach(e.to, c + e.cost, i, e.way)
    }
  }
  /** From the door to the street and along it to its next corner. */
  private foot(f: Foot, i: number) {
    const { xy } = netOf(this.t)
    const m = Math.hypot(f.x - (xy[i * 2] as number), f.y - (xy[i * 2 + 1] as number))
    return f.d * 1.6 + m * (COST[this.t.ways[f.way]?.cls ?? 5] ?? 1.4)
  }
  to(goal: At): Walk {
    const key = `${goal}`
    const had = this.known.get(key)
    if (had) return had
    const w = this.find(goal)
    this.known.set(key, w)
    return w
  }
  private find(goal: At): Walk {
    const { t, p } = this
    const q = toMetres(t, goal)
    const straight: Walk = { metres: Math.hypot(p[0] - q[0], p[1] - q[1]), path: [], by: [] }
    if (straight.metres < 40 || !this.start.length) return straight
    let best: { c: number; f: Foot; i: number } | undefined
    for (const f of feet(t, q))
      for (const i of [f.a, f.b]) {
        const c = (this.cost[i] as number) + this.foot(f, i)
        if (c < (best?.c ?? Number.POSITIVE_INFINITY)) best = { c, f, i }
      }
    if (!best) return straight
    const steps: number[] = []
    let at = best.i
    while (at >= 0) {
      steps.push(at)
      at = this.back[at] as number
    }
    steps.reverse()
    const { xy } = netOf(t)
    const f0 = this.start[-2 - at] as Foot
    const path = [p[0], p[1], f0.x, f0.y]
    const names: { n: string; m: number }[] = []
    let metres = Math.hypot(f0.x - p[0], f0.y - p[1])
    let [x, y] = [f0.x, f0.y]
    const step = (nx: number, ny: number, way: number) => {
      const m = Math.hypot(nx - x, ny - y)
      if (!m) return
      metres += m
      path.push(nx, ny)
      const n = t.ways[way]?.name ?? ''
      const last = names.at(-1)
      if (last?.n === n) last.m += m
      else names.push({ n, m })
      x = nx
      y = ny
    }
    steps.forEach((i, k) => {
      step(xy[i * 2] as number, xy[i * 2 + 1] as number, k ? (this.via[i] as number) : f0.way)
    })
    step(best.f.x, best.f.y, best.f.way)
    metres += Math.hypot(q[0] - x, q[1] - y)
    path.push(q[0], q[1])
    const long = names.filter((s) => s.n && s.m > 70)
    const top = [...long].sort((a, b) => b.m - a.m).slice(0, 3)
    return { metres, path, by: [...new Set(long.filter((s) => top.includes(s)).map((s) => s.n))] }
  }
}
/** The street he stands on, if it has a name. */
export function streetAt(t: Town, p: At): string | undefined {
  const f = feet(t, toMetres(t, p)).find((x) => x.d < 45 && t.ways[x.way]?.name)
  return f && t.ways[f.way]?.name
}
/** With a bag, after a day on trains, across Indian traffic. */
export const minutes = (metres: number) => Math.max(1, Math.round(metres / 70))

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const
/** Degrees clockwise from north. */
export function bearing(from: At, to: At): number {
  const x = (to[1] - from[1]) * Math.cos(((from[0] + to[0]) / 2) * RAD)
  return (Math.atan2(x, to[0] - from[0]) / RAD + 360) % 360
}
export const wind = (deg: number) => WINDS[Math.round(deg / 45) % 8] as string

/** A station has two sides. The one where his way begins, or nothing if the tracks are not on the map. */
export function exitSide(t: Town, from: At, w: Walk): string | undefined {
  if (w.path.length < 6) return
  const [px, py] = toMetres(t, from)
  let near: { d: number; x: number; y: number; dx: number; dy: number } | undefined
  for (const r of t.ways)
    if (!r.cls)
      for (let i = 2; i < r.p.length; i += 2) {
        const [ax, ay] = [r.p[i - 2] as number, r.p[i - 1] as number]
        const [dx, dy] = [(r.p[i] as number) - ax, (r.p[i + 1] as number) - ay]
        const u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
        const d = Math.hypot(px - ax - dx * u, py - ay - dy * u)
        if (d < 220 && (!near || d < near.d)) near = { d, x: ax + dx * u, y: ay + dy * u, dx, dy }
      }
  if (!near) return
  const L = Math.hypot(near.dx, near.dy) || 1
  const off = (x: number, y: number) => ((near.dx * (y - near.y) - near.dy * (x - near.x)) / L) as number
  // Where he is after a few minutes says which door he took. Anything close to the tracks says nothing.
  let gone = 0
  for (let i = 2; i < w.path.length; i += 2) {
    gone += Math.hypot((w.path[i] as number) - (w.path[i - 2] as number), (w.path[i + 1] as number) - (w.path[i - 1] as number))
    if (gone < 160) continue
    const o = off(w.path[i] as number, w.path[i + 1] as number)
    if (Math.abs(o) < 45) return
    const s = Math.sign(o)
    return wind(((Math.atan2(-near.dy * s, near.dx * s) / RAD + 360) % 360) as number)
  }
  return
}

/** What he may need in the night, nearest first. */
export function nearest(t: Town, kind: string, from: At, skip = 0): { m: Mark; at: At; metres: number } | undefined {
  const [x, y] = toMetres(t, from)
  const poor = (m: Mark) =>
    kind !== 'h'
      ? 0
      : /\b(eye|dental|teeth|homeo\w*|ayur\w*|maternity|veterinary|animal|skin|physio\w*|ivf|fertility|clinic|child\w*|blood|cardio\w*|heart|neuro\w*|cancer|onco\w*|diagnos\w*|lab\w*|scan\w*|x-?ray|kidney|dialysis|ortho\w*|ent)\b/i.test(
            m.name,
          )
        ? 5000
        : m.name
          ? 0
          : 600
  const list = t.pois
    .filter((p) => p.kind === kind)
    .map((m) => ({ m, at: toDegrees(t, m.x, m.y), metres: Math.hypot(m.x - x, m.y - y) }))
    .sort((a, b) => a.metres + poor(a.m) - b.metres - poor(b.m))
  return list[skip % (list.length || 1)]
}
