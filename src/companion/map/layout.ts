import { kmBetween, project, unitsPerKm } from '../../atlas/project'
import { LAND, SIGN } from './glyph'
import { type Along, along, around, type Box, type Measure, Room, wrap } from './label'
import { type Mark, nearest, type Town, toDegrees } from './town'
import { type Goal, glyphOf, type Scene, shortName } from './where'

type At = [number, number]
export interface View {
  x: number
  y: number
  k: number
}
/** A stop of today's page: a sight, a meal, a counter. */
export interface Stopping {
  at: At
  name: string
  kind: string
  past: boolean
}
export type Look = 'you' | 'bed' | 'board' | 'pin' | 'sign' | 'land' | 'edge'
/** One thing drawn at street level. `x`, `y` is where its point lay on the screen when it was laid out. */
export interface Thing {
  id: string
  look: Look
  /** Map units. */
  at: At
  x: number
  y: number
  box: Box
  glyph?: string
  kind?: string
  size: number
  lines?: { text: string; size: number; weight: number }[]
  words?: Box
  goal?: Goal
  mark?: Mark
  strong?: boolean
  past?: boolean
  turn?: number
}
export interface Laid {
  things: Thing[]
  streets: (Along & { size: number; main: boolean })[]
  /** Every box that was given away, for the test that nothing overlaps. */
  boxes: Box[]
}
export interface Ask {
  scene: Scene
  towns: Town[]
  view: View
  w: number
  h: number
  /** What the buttons and the card leave free. */
  area: Box
  em: number
  measure: Measure
  stops: Stopping[]
  /** What he chose in the card. */
  aim?: Goal
  /** Where he is, if the phone knows it better than the plan. */
  me?: At
  /** The way he walks, on the screen. Names step aside for it where they can. */
  path?: number[]
  /** Buttons and words of the page that lie on the map. */
  boxes?: Box[]
}

export const kmText = (km: number) => (km < 0.995 ? `${Math.max(1, Math.round(km * 100)) * 10} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`)
/** What is always looked for: one of each, the nearest. */
export const NEED = ['p', 'a', 'w', 'c', 'h'] as const

/**
 * Decides what stands where on the close map. No drawing and no phone needed, so a test can lay out every night of the trip.
 * The order of the lines below is the order of importance: what comes first gets its place first.
 */
export function layout(q: Ask): Laid {
  const { scene, view: v, em, measure, area } = q
  const room = new Room(area)
  room.take(...(q.boxes ?? []))
  const path = q.path ?? []
  for (let i = 2; i < path.length; i += 2) {
    const [ax, ay, bx, by] = [path[i - 2], path[i - 1], path[i], path[i + 1]] as [number, number, number, number]
    const n = Math.min(80, Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 12)))
    for (let k = 0; k <= n; k++) room.shy.push([ax + ((bx - ax) * k) / n - 3, ay + ((by - ay) * k) / n - 3, 6, 6])
  }
  const things: Thing[] = []
  const toScreen = (m: At): At => [(m[0] - v.x) * v.k + q.w / 2, (m[1] - v.y) * v.k + q.h / 2]
  const onScreen = (p: At) => toScreen(project(p[0], p[1]))
  const ppk = unitsPerKm(scene.start?.at[0] ?? 22) * v.k
  const inArea = ([x, y]: At, pad = 0) =>
    x > area[0] + pad && y > area[1] + pad && x < area[0] + area[2] - pad && y < area[1] + area[3] - pad
  const sign = (n: number) => Math.round(n * Math.min(em, 1.5))

  /** Gives a thing its words, at the best side that is free. */
  const words = (t: Thing, lines: { text: string; size: number; weight: number }[], gap = 4, pad = 0): boolean => {
    const w = Math.max(...lines.map((l) => measure(l.text, l.size, l.weight))) + pad * 2
    const h = lines.reduce((n, l) => n + l.size * 1.18, 0) + pad * 1.4
    const cx = t.box[0] + t.box[2] / 2
    const cy = t.box[1] + t.box[3] / 2
    const spots = around(w, h, t.box[2] / 2, t.box[3] / 2, gap).map(([dx, dy]): Box => [cx + dx, cy + dy, w, h])
    const open = spots.filter((b) => room.free(b))
    const b = open.find((x) => room.clear(x)) ?? open[0]
    if (!b) return false
    room.take(b)
    t.lines = lines
    t.words = b
    return true
  }
  /** On its point, or as close beside it as there is room. A stem ties it to the point. */
  const aside = (r: number): At[] => [
    [0, 0],
    ...[r + 6, r + 26, r + 50].flatMap((d): At[] => [
      [d, 0],
      [-d, 0],
      [0, d],
      [0, -d],
      [d, d * 0.8],
      [-d, d * 0.8],
      [d, -d * 0.8],
      [-d, -d * 0.8],
    ]),
  ]
  const fold = (text: string, max: number, size: number, weight: number, n = 2) =>
    wrap(text, max * em, size * em, weight, measure, n).map((x) => ({ text: x, size: size * em, weight }))

  // ---------- he himself ----------
  const me = q.me ?? (scene.start?.how === 'plan' ? scene.start.at : undefined)
  if (me) {
    const [x, y] = onScreen(me)
    if (inArea([x, y])) {
      const box: Box = [x - 16, y - 46, 34, 53]
      room.take(box)
      things.push({ id: 'you', look: 'you', at: project(...me), x, y, box, size: 46 })
    }
  }

  // ---------- where he sleeps ----------
  const goals = [...scene.goals]
  if (q.aim && !goals.some((g) => g.id === q.aim?.id && kmBetween(g.at, q.aim.at) < 0.02)) goals.push(q.aim)
  const bed = goals.find((g) => g.id === 'bed')
  const ride = goals.find((g) => g.id === 'ride' && !g.vague)
  const bedAtStation = bed && !bed.soft
  if (bed && !bedAtStation) {
    const [x, y] = onScreen(bed.at)
    const r = sign(30)
    if (inArea([x, y], 4))
      for (const [dx, dy] of aside(r)) {
        const box: Box = [x + dx - r / 2, y + dy - r / 2, r, r]
        if (!room.free(box)) continue
        room.take(box)
        const t: Thing = { id: 'bed', look: 'bed', at: project(...bed.at), x, y, box, size: r, glyph: 'bed', goal: bed, strong: true }
        things.push(t)
        const head = { text: bed.head, size: 12.5 * em, weight: 650 }
        for (const max of [190, 140, 110]) if (words(t, [head, ...fold(shortName(bed.name), max, 15, 800)], 5)) break
        break
      }
  }

  // ---------- stations, with what leaves from them ----------
  const boards = scene.boards
    .map((b) => ({ ...b, goal: [ride, bedAtStation ? bed : undefined].find((g) => g && kmBetween(b.at, g.at) < 0.2) }))
    .sort((a, b) => Number(Boolean(b.goal)) - Number(Boolean(a.goal)))
  if (ride && !boards.some((b) => b.goal)) boards.unshift({ at: ride.at, name: ride.name, mode: 'train', goal: ride })
  for (const b of boards) {
    const at = b.goal?.at ?? b.at
    const [x, y] = onScreen(at)
    if (!inArea([x, y], 2)) continue
    const t: Thing = {
      id: `board ${b.name}`,
      look: 'board',
      at: project(...at),
      x,
      y,
      box: [x - 6, y - 6, 12, 12],
      size: 12,
      glyph: b.goal?.glyph ?? glyphOf(b.mode),
      ...(b.goal ? { goal: b.goal, strong: true } : {}),
    }
    const name = shortName(b.name)
    const tries = b.goal
      ? [
          ...[180, 135, 105].map((max) => [...fold(name, max, 15, 800), ...fold(b.goal?.head ?? '', max, 13, 650)]),
          ...[160, 105].map((max) => fold(b.goal?.head ?? '', max, 14, 750)),
        ]
      : [170, 120].map((max) => fold(name, max, 14, 800))
    // The board carries its own sign, so the words leave room for it on the left.
    const g = 20 * em
    const cx = x
    const cy = y
    const fits = tries.flatMap((lines) => {
      const w = Math.max(...lines.map((l) => measure(l.text, l.size, l.weight))) + g + 18
      const h = Math.max(g + 8, lines.reduce((n, l) => n + l.size * 1.18, 0) + 9)
      // It may stand a little apart, because a stem ties it to its point.
      return (b.goal ? [6, 24, 46] : [6])
        .flatMap((gap) => around(w, h, 18, 12, gap))
        .map(([dx, dy]): Box => [cx + dx, cy + dy, w, h])
        .filter((box) => room.free(box))
        .map((box) => ({ box, lines }))
    })
    const best = fits.find((f) => room.clear(f.box)) ?? fits[0]
    if (best) {
      room.take(best.box)
      t.lines = best.lines
      t.words = best.box
    }
    if (t.words || b.goal) {
      things.push(t)
      if (room.free(t.box)) room.take(t.box)
    }
  }

  // ---------- today's places, and the one he chose ----------
  const pin = (id: string, at: At, glyph: string, kind: string, lines: () => Thing['lines'][], o: Partial<Thing>) => {
    const [x, y] = onScreen(at)
    if (!inArea([x, y], 2)) return
    const r = sign(o.strong ? 28 : 21)
    for (const [dx, dy] of o.strong ? aside(r) : [[0, 0]]) {
      const box: Box = [x + (dx as number) - r / 2, y + (dy as number) - r / 2, r, r]
      if (!room.free(box)) continue
      room.take(box)
      const t: Thing = { id, look: 'pin', at: project(...at), x, y, box, size: r, glyph, kind, ...o }
      things.push(t)
      for (const l of lines()) if (l && words(t, l)) break
      return
    }
  }
  const special = goals.filter((g) => g.id === 'place' || g.id === 'other')
  for (const g of special)
    pin(
      g.id,
      g.at,
      g.glyph,
      g.id,
      () => [170, 120].map((max) => [...(g.head ? [{ text: g.head, size: 12.5 * em, weight: 650 }] : []), ...fold(g.name, max, 15, 800)]),
      { goal: g, strong: true },
    )

  const from = me ?? scene.start?.at
  // ---------- what lies outside ----------
  const edge = (g: Goal) => {
    const p = onScreen(g.at)
    if (inArea(p, 4)) return
    const far = from ? ` ${kmText(kmBetween(from, g.at))}` : ''
    const size = 13 * em
    const h = Math.max(32, size * 1.9)
    const c: At = [area[0] + area[2] / 2, area[1] + area[3] / 2]
    const [dx, dy] = [p[0] - c[0], p[1] - c[1]]
    const says =
      g.id === 'bed'
        ? ['Tonight', 'Bed']
        : g.id === 'ride'
          ? [g.head.replace(/ to .*/, ''), g.head.replace(/ (train|bus|flight|shared|cab|ferry|ride)\b.*/, '')]
          : [g.name.length > 20 ? `${g.name.slice(0, 18).trimEnd()}…` : g.name, `${g.name.slice(0, 9).trimEnd()}…`]
    for (const s of says) {
      const text = s + far
      const w = measure(text, size, 750) + 44
      const [rx, ry] = [area[2] / 2 - w / 2 - 1, area[3] / 2 - h / 2 - 1]
      const f = Math.min(rx / Math.abs(dx || 1), ry / Math.abs(dy || 1))
      const flat = Math.abs(dx) * ry > Math.abs(dy) * rx
      // On the edge where it lies. If that is full, further along the edge, and then a little inside.
      for (let i = 0; i < 12 * 41; i++) {
        const [row, k] = [Math.floor(i / 41) * 20, i % 41]
        const move = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 20
        const hold = (n: number, most: number) => Math.max(-most, Math.min(most, n))
        const mx = hold(flat ? Math.sign(dx) * (rx - row) : dx * f + move, rx)
        const my = hold(flat ? dy * f + move : Math.sign(dy) * (ry - row), ry)
        const [x, y] = [c[0] + mx, c[1] + my]
        const box: Box = [x - w / 2, y - h / 2, w, h]
        if (!room.free(box)) continue
        room.take(box)
        things.push({
          id: `edge ${g.id}`,
          look: 'edge',
          at: project(...g.at),
          x,
          y,
          box,
          size: h,
          goal: g,
          turn: Math.atan2(dy, dx),
          lines: [{ text, size, weight: 750 }],
        })
        return
      }
    }
  }
  for (const g of goals) if (!g.vague) edge(g)

  // ---------- the nearest chemist, cash, water, police and hospital ----------
  const towns = q.towns
  const closest = new Set<Mark>()
  const poi = (t: Town, m: Mark, big: boolean) => {
    const s = SIGN[m.kind]
    if (!s) return
    const at = toDegrees(t, m.x, m.y)
    const [x, y] = onScreen(at)
    if (!inArea([x, y], 6)) return
    // One station has one sign.
    if ('sbu'.includes(m.kind) && boards.some((b) => kmBetween(b.at, at) < 0.3)) return
    if (goals.some((g) => g.id === 'other' && kmBetween(g.at, at) < 0.02)) return
    const r = sign(big ? 24 : 17)
    const box: Box = [x - r / 2, y - r / 2, r, r]
    if (!room.free([box[0] - 1, box[1] - 1, r + 2, r + 2]) || (!big && !room.clear(box))) return
    room.take(box)
    const t2: Thing = {
      id: `${m.kind}${m.x}_${m.y}`,
      look: 'sign',
      at: project(...at),
      x,
      y,
      box,
      size: r,
      glyph: s.glyph,
      kind: m.kind,
      mark: m,
      strong: big,
    }
    things.push(t2)
    return t2
  }
  const near: { t: Town; m: Mark }[] = []
  if (from)
    for (const k of NEED) {
      const best = towns.map((t) => ({ t, n: nearest(t, k, from) })).filter((x) => x.n)
      best.sort((a, b) => (a.n?.metres ?? 0) - (b.n?.metres ?? 0))
      const hit = best[0]
      if (hit?.n && hit.n.metres < 4000) {
        near.push({ t: hit.t, m: hit.n.m })
        closest.add(hit.n.m)
      }
    }
  const named = (m: Mark) => m.name || (SIGN[m.kind]?.say ?? '')
  if (ppk > 45)
    for (const { t, m } of near) {
      const s = poi(t, m, true)
      if (s && ppk > 80) for (const max of [130, 95]) if (words(s, fold(named(m), max, 12.5, 700))) break
    }
  for (const s of q.stops) {
    if (goals.some((g) => g.id !== 'bed' && kmBetween(g.at, s.at) < 0.12)) continue
    if (boards.some((b) => kmBetween(b.at, s.at) < 0.15)) continue
    if (bed && kmBetween(bed.at, s.at) < 0.12) continue
    pin(
      `stop ${s.name}`,
      s.at,
      s.kind === 'eat' ? 'eat' : s.kind === 'see' ? 'see' : 'step',
      s.kind,
      () => [150, 105].map((max) => fold(s.name, max, 13, 700)),
      { past: s.past },
    )
  }

  // ---------- names of the streets ----------
  const streets: Laid['streets'] = []
  const used: [string, number, number][] = []
  const name = (cls: (c: number) => boolean, size: number, weight: number, most: number) => {
    const list: { name: string; p: number[]; long: number; cls: number }[] = []
    for (const t of towns) {
      const u = unitsPerKm(t.at[0]) / 1000
      const [ox, oy] = project(...t.at)
      for (const w of t.ways) {
        if (!w.name || !cls(w.cls)) continue
        // Only the part that is on the screen, or the name would wait outside.
        let run: number[] = []
        const end = () => {
          if (run.length > 3) {
            let long = 0
            for (let i = 2; i < run.length; i += 2)
              long += Math.hypot((run[i] as number) - (run[i - 2] as number), (run[i + 1] as number) - (run[i - 1] as number))
            list.push({ name: w.name, p: run, long, cls: w.cls })
          }
          run = []
        }
        for (let i = 0; i < w.p.length; i += 2) {
          const [x, y] = toScreen([ox + (w.p[i] as number) * u, oy - (w.p[i + 1] as number) * u])
          if (x > -30 && y > -30 && x < q.w + 30 && y < q.h + 30) run.push(x, y)
          else end()
        }
        end()
      }
    }
    list.sort((a, b) => a.cls - b.cls || b.long - a.long)
    let n = 0
    for (const l of list) {
      if (n >= most) break
      if (used.some(([s, x, y]) => s === l.name && Math.hypot(x - (l.p[0] as number), y - (l.p[1] as number)) < 420)) continue
      const text = l.name.length > 30 ? `${l.name.slice(0, 28)}…` : l.name
      const a = along(text, l.p, measure(text, size, weight), size, room)
      if (!a) continue
      room.take(...a.boxes)
      used.push([l.name, a.x, a.y])
      streets.push({ ...a, size, main: l.cls < 3 })
      n++
    }
  }
  if (ppk > 60) name((c) => c === 1 || c === 2, 13 * em, 700, 9)
  if (ppk > 110) name((c) => c === 3, 12.5 * em, 650, 7)

  // ---------- things to steer by ----------
  const land = (most: number) => {
    let n = 0
    for (const t of towns)
      for (const m of t.marks) {
        if (n >= most) return
        const l = LAND[m.kind]
        const at = toDegrees(t, m.x, m.y)
        const [x, y] = onScreen(at)
        if (!l || !inArea([x, y], 8) || things.some((o) => o.goal && kmBetween(o.goal.at, at) < 0.08)) continue
        const r = sign(17)
        const box: Box = [x - r / 2, y - r / 2, r, r]
        if (!room.free(box)) continue
        room.take(box)
        const thing: Thing = {
          id: `${m.kind}${m.x}_${m.y}`,
          look: 'land',
          at: project(...at),
          x,
          y,
          box,
          size: r,
          glyph: l.glyph,
          kind: m.kind,
          mark: m,
        }
        // A sign to steer by without a name is no help.
        if ([120, 85].some((max) => words(thing, fold(m.name, max, 12.5, 600), 2))) {
          things.push(thing)
          n++
        } else room.taken.pop()
      }
  }
  if (ppk > 110) land(ppk > 260 ? 16 : 9)

  // ---------- all the others ----------
  if (ppk > 110) {
    const rest: Thing[] = []
    for (const k of ['s', 'b', 'u', 'h', 'p', 'a', 'w', 'c', 't', 'k'])
      for (const t of towns)
        for (const m of t.pois) {
          if (m.kind !== k || closest.has(m)) continue
          const s = poi(t, m, false)
          if (s) rest.push(s)
        }
    if (ppk > 150) for (const s of rest) if (s.mark?.name) words(s, fold(s.mark.name, 115, 12, 600), 3)
  }
  if (ppk > 230) name((c) => c > 3, 12 * em, 600, 14)

  return { things, streets, boxes: room.taken }
}
