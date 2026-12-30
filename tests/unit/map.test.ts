import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { kmBetween, project } from '../../src/atlas/project'
import { packLine, readLine } from '../../src/companion/map/code'
import { type Pane, streetView } from '../../src/companion/map/frame'
import { overlap } from '../../src/companion/map/label'
import { type Laid, layout, type Stopping } from '../../src/companion/map/layout'
import { exitSide, nearest, toDegrees, toMetres, townAt, townOf, Walks } from '../../src/companion/map/town'
import { type Scene, sceneAt, townName } from '../../src/companion/map/where'
import { istDate, istTime, istToMs } from '../../src/core/clock'
import {
  buildPlan,
  focusAt,
  isOver,
  landing,
  type Moment,
  moments,
  nightAt,
  type PlanOp,
  repairs,
  setOption,
  sleepsIn,
  throughTo,
  waysOn,
  whereAt,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'
import { sheet, streetsTrip } from '../map-kit'

const REAL = 'private/trip.json'
const packs: [string, TripPack][] = [
  ['the made-up trip', fixture()],
  ['the made-up trip with streets', streetsTrip()],
]
if (existsSync(REAL)) packs.push(['the real trip', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])

const MIN = 60_000
const HOUR = 60 * MIN
const none = new Set<string>()
const when = (n: number) => `${istDate(n).slice(5)} ${istTime(n)}`

/** The same facts the page gets. */
function told(pack: TripPack, now: number, ops: PlanOp[] = []) {
  const plan = buildPlan(pack, ops)
  const line = moments(pack, plan, { now, done: none })
  const today = istDate(now)
  const phase = today < pack.startDate ? ('before' as const) : isOver(plan, line, now, none) ? ('after' as const) : ('during' as const)
  return { pack, plan, line, now, today, done: none, focus: focusAt(line, now, none), phase }
}
/** What the buttons, the card and the words in the corner really leave free, read off the page. */
const PANES: [string, Pane][] = [
  [
    '390x844',
    {
      w: 390,
      h: 776,
      area: [0, 0, 390, 470],
      boxes: [
        [4, 2, 206, 82],
        [326, 352, 66, 118],
      ],
    },
  ],
  [
    '360x640',
    {
      w: 360,
      h: 572,
      area: [0, 0, 360, 262],
      boxes: [
        [4, 2, 196, 72],
        [236, 200, 120, 60],
      ],
    },
  ],
  [
    '844x390',
    {
      w: 844,
      h: 322,
      area: [350, 0, 494, 322],
      boxes: [
        [356, 2, 240, 80],
        [778, 200, 66, 118],
      ],
    },
  ],
  [
    '1440x860',
    {
      w: 1440,
      h: 790,
      area: [0, 0, 1440, 790],
      boxes: [
        [4, 2, 240, 82],
        [10, 450, 410, 330],
        [1360, 660, 80, 130],
      ],
    },
  ],
]
/** Wide letters: a little wider than the real ones, so what fits here fits there. */
const measure = (s: string, size: number, weight: number) => s.length * size * (weight > 700 ? 0.54 : 0.5)

function look(t: ReturnType<typeof told>, pane: Pane, em = 1): { scene: Scene; laid: Laid } {
  const scene = sceneAt(t)
  const from = scene.start?.at
  const all = t.pack.streets
  const view = streetView(pane, scene.goals, from)
  if (!view || !from) throw new Error('nowhere to look')
  const aim = scene.goals.find((g) => g.id === scene.aim)
  const here = townAt(all, from)
  const towns = Object.values(all ?? {})
    .map(townOf)
    .filter((x) => kmBetween(x.at, from) < 12)
  const walk = here && aim ? new Walks(here, from).to(aim.at) : undefined
  const path = walk?.path.flatMap((_, i, p) => {
    if (i % 2 || !here) return []
    const [x, y] = project(...toDegrees(here, p[i] as number, p[i + 1] as number))
    return [(x - view.x) * view.k + pane.w / 2, (y - view.y) * view.k + pane.h / 2]
  })
  const stops: Stopping[] = t.plan.days.flatMap((d) =>
    d.type === 'trip' && d.date === t.today
      ? d.src.timeline.flatMap((i) =>
          i.lat != null && i.lng != null
            ? [{ at: [i.lat, i.lng] as [number, number], name: i.place || i.text, kind: i.kind, past: false }]
            : [],
        )
      : [],
  )
  return { scene, laid: layout({ scene, towns, view, ...pane, em, measure, stops, ...(aim ? { aim } : {}), ...(path ? { path } : {}) }) }
}

describe('the street file', () => {
  it('comes back as it was packed', () => {
    const p = [0, 0, 5, -7, -1200, 940, -1201, 941, 16, 15, -16, -15, 90_000, -90_000]
    expect(readLine(packLine(p))).toEqual(p)
    expect(readLine('')).toEqual([])
  })
})

describe('the way on foot', () => {
  const t = townOf(sheet([20, 78]))
  const p = (x: number, y: number) => toDegrees(t, x, y)
  it('follows the streets and is never shorter than the straight line', () => {
    const w = new Walks(t, p(-450, 450)).to(p(450, 900))
    expect(w.path.length).toBeGreaterThan(4)
    expect(w.metres).toBeGreaterThanOrEqual(Math.hypot(900, 450))
    expect(w.metres).toBeLessThan(1500)
    expect(w.by[0]).toMatch(/Street|Road/)
  })
  it('does not cross the tracks except on the bridge', () => {
    const w = new Walks(t, p(-450, 300)).to(p(-450, -300))
    // 600 m as the crow flies, but the bridge is more than a kilometre away.
    expect(w.metres).toBeGreaterThan(2000)
  })
  it('does not step over the tracks to a street that is close, but on the other side', () => {
    // He stands beside the rails, and the streets of both sides are equally near.
    expect(new Walks(t, p(-450, 10)).to(p(-450, -300)).metres).toBeGreaterThan(2000)
  })
  it('a station opens to both sides, and says which one', () => {
    const at = p(0, 0)
    const up = new Walks(t, at).to(p(150, 750))
    const down = new Walks(t, at).to(p(150, -750))
    expect(up.metres).toBeLessThan(1200)
    expect(down.metres).toBeLessThan(1200)
    expect(exitSide(t, at, up)).toBe('north')
    expect(exitSide(t, at, down)).toBe('south')
  })
  it('without a known street it is the straight line, and it says so', () => {
    const w = new Walks(t, p(0, 0)).to(p(9000, 9000))
    expect(w.path).toEqual([])
    expect(w.metres).toBeCloseTo(Math.hypot(9000, 9000), 0)
  })
  it('a hospital that takes anybody comes before a nearer one for eyes', () => {
    expect(nearest(t, 'h', p(0, 0))?.m.name).toBe('Town Hospital')
    expect(nearest(t, 'h', p(0, 0), 1)?.m.name).toBe('Bright Eye Hospital')
  })
  it('goes there and back between metres and degrees', () => {
    const [x, y] = toMetres(t, toDegrees(t, 321, -654))
    expect(x).toBeCloseTo(321, 3)
    expect(y).toBeCloseTo(-654, 3)
  })
})

for (const [name, pack] of packs)
  describe(`the close map on ${name}`, () => {
    const plan = buildPlan(pack, [])
    const dates = plan.days.map((d) => d.date)
    const line = moments(pack, plan)
    /** Every evening, and the minute after every journey: that is when he opens it. */
    const times = [
      ...dates.map((d) => istToMs(d, '20:15')),
      ...line.flatMap((m) => (m.leg && !m.cannot ? [m.end + MIN] : [])),
      ...dates.map((d) => istToMs(d, '12:00')),
      ...dates.map((d) => istToMs(d, '04:00')),
    ].filter((x) => x < istToMs(plan.finish, '21:00'))

    it('shows a station or stop, tonight, and what leaves next, on every evening and after every arrival', () => {
      const bad: string[] = []
      for (const now of times) {
        const t = told(pack, now)
        if (t.phase !== 'during') continue
        for (const [size, pane] of PANES) {
          const { scene, laid } = look(t, pane)
          const say = (s: string) => bad.push(`${when(now)} ${size}: ${s}`)
          // Two journeys from one station share its board.
          const has = (id: string) => {
            const g = scene.goals.find((x) => x.id === id)
            return laid.things.some((x) => x.goal?.id === id || (g && x.goal && x.look === 'board' && kmBetween(x.goal.at, g.at) < 0.2))
          }
          if (!scene.start) say('nobody knows where he is')
          if (scene.start?.how === 'plan' && !laid.things.some((x) => x.look === 'you')) say('he is not in the picture')
          for (const g of scene.goals) if (!g.vague && !has(g.id)) say(`${g.id} is not in the picture and nothing points to it`)
          const night = nightAt(t.pack, t.plan, t.line, now, none)
          if (
            night &&
            !scene.goals.some((g) => g.id === 'bed') &&
            !scene.night &&
            !/sleep on board/.test(scene.goals.map((g) => g.say).join())
          )
            say('no word about tonight')
          if (!laid.things.some((x) => x.look === 'board' || x.goal) && scene.goals.some((g) => !g.vague)) say('no station and no stop')
        }
      }
      expect(bad.slice(0, 20).join('\n')).toBe('')
    })

    it('no word lies on another word, also in large letters', () => {
      const bad: string[] = []
      for (const now of times) {
        const t = told(pack, now)
        if (!sceneAt(t).start) continue
        for (const em of [1, 1.5])
          for (const [size, pane] of PANES) {
            const { laid } = look(t, pane, em)
            const named = laid.things.flatMap((x) => [x.box, ...(x.words ? [x.words] : [])].map((b) => ({ id: x.id, look: x.look, b })))
            for (let i = 0; i < named.length; i++)
              for (let j = i + 1; j < named.length; j++) {
                const [a, b] = [named[i], named[j]]
                // The dot of a station may lie under his feet. Words and signs never may.
                if (
                  a &&
                  b &&
                  a.id !== b.id &&
                  !(a.look === 'board' && a.b[2] === 12) &&
                  !(b.look === 'board' && b.b[2] === 12) &&
                  overlap(a.b, b.b)
                )
                  bad.push(`${when(now)} ${size} ${em}: ${a.id} on ${b.id}`)
              }
            for (const x of named)
              for (const b of pane.boxes)
                if (x.look !== 'board' && overlap(x.b, b)) bad.push(`${when(now)} ${size}: ${x.id} under the buttons`)
          }
      }
      expect(bad.slice(0, 20).join('\n')).toBe('')
    })

    it('at four in the morning it marks the bed he lies in, not only the next one', () => {
      const bad: string[] = []
      let seen = 0
      for (const now of times.filter((n) => istTime(n) >= '03:00' && istTime(n) < '07:00')) {
        const t = told(pack, now)
        const scene = sceneAt(t)
        const last = nightAt(pack, t.plan, line, now - 6 * HOUR)
        if (scene.riding || !scene.start || last?.kind !== 'bed' || !last.day?.stay?.lat || /^(your )?berth/i.test(last.day.stay.area))
          continue
        const bed = last.day.stay
        const at = [bed.lat, bed.lng] as [number, number]
        const here = scene.start.at
        if (Math.hypot(at[0] - here[0], at[1] - here[1]) > 0.02) continue
        seen++
        if (!scene.goals.some((g) => g.glyph === 'bed' && Math.hypot(g.at[0] - at[0], g.at[1] - at[1]) < 1e-6)) bad.push(when(now))
      }
      expect(bad).toEqual([])
      expect(seen).toBeGreaterThan(0)
    })

    it('between two trains the second one stands on the map', () => {
      let seen = 0
      for (const m of line) {
        if (!m.leg) continue
        for (const w of waysOn(pack, m.leg, m.date, m.start + 10 * MIN, { option: 0, later: 0 })) {
          const ops = setOption([], m.leg.id, w.option, w.later) as PlanOp[]
          const c = told(pack, m.start, ops).line.find((x) => x.leg?.id === m.leg?.id)?.change
          if (!c?.leaves || c.gone || c.leaves - c.at < 40 * MIN) continue
          const t = told(pack, c.at + 20 * MIN, ops)
          if (t.phase !== 'during' || whereAt(t.line, t.now, none).spot !== c.spot) continue
          const ride = sceneAt(t).goals.find((g) => g.id === 'ride')
          expect(ride?.head, `${m.leg.id} ${w.o.name}`).toContain(istTime(c.leaves))
          seen++
        }
      }
      if (name === 'the real trip') expect(seen).toBeGreaterThan(2)
    })

    it('after a missed journey it never shows a place he does not reach', () => {
      const bad: string[] = []
      let seen = 0
      for (const m of line) {
        if (!m.leg) continue
        const after = m.start + 10 * MIN
        const ways = waysOn(pack, m.leg, m.date, after, { option: 0, later: 0 })
        const all: PlanOp[][] = ways.map((w) => setOption([], m.leg?.id ?? '', w.option, w.later) as PlanOp[])
        all.push([{ kind: 'delay', id: 'x', legId: m.leg.id, mins: 16 * 60, from: 'start' }])
        for (const ops of all)
          for (const later of [0, 5, 14, 26]) {
            const now = after + later * HOUR
            const t = told(pack, now, ops)
            if (t.phase !== 'during') continue
            const s = sceneAt(t)
            const w = whereAt(t.line, now, none)
            const spot =
              w.riding?.leg && w.riding.option
                ? landing(throughTo(w.riding).leg ?? w.riding.leg, throughTo(w.riding).option ?? w.riding.option)
                : w.spot
            if (!s.start || spot?.lat == null || spot.lng == null) continue
            seen++
            const real: [number, number] = [spot.lat, spot.lng]
            const say = (x: string) => bad.push(`${m.leg?.id} ${JSON.stringify(ops[0])} @ ${when(now)}: ${x}`)
            const change = w.riding?.change && w.riding.change.at > now
            if (!change && kmBetween(s.start.at, real) > 40) say(`he stands in ${s.start.name}, but he is in ${spot.name}`)
            for (const g of s.goals) if (kmBetween(g.at, s.start.at) > 40) say(`${g.name} is in another town`)
            const night = nightAt(pack, t.plan, t.line, now, none)
            const bed = s.goals.find((g) => g.id === 'bed')
            if (bed && !night) say('a bed from nowhere')
            if (
              bed &&
              night?.kind === 'bed' &&
              night.spot.lat != null &&
              kmBetween(bed.at, [night.spot.lat, night.spot.lng as number]) > 40
            )
              say(`the bed is in ${bed.name}, but the night is in ${night.spot.name}`)
            if (night?.kind === 'bed' && night.spot.lat != null && !change && !bed) {
              if (kmBetween(s.start.at, [night.spot.lat, night.spot.lng as number]) < 5)
                say('he sleeps in this town, and the map shows no bed')
            }
            if (bed?.soft && night?.kind === 'bed') {
              // The same room as on every other page: where the planner puts it, in the planner's words.
              const room = night.day?.stay?.lat != null ? night.day.stay : night.spot
              if (kmBetween(bed.at, [room.lat as number, room.lng as number]) > 0.01)
                say(`the bed is not where the planner has it: ${bed.name}`)
              const says = sleepsIn(night).replace(/ (Junction|Jn)$/, ' station')
              if (!/^same room/i.test(says) && bed.name !== says) say(`the bed is called ${bed.name}, and elsewhere ${says}`)
            }
            const ride = s.goals.find((g) => g.id === 'ride')
            // Still to leave and before the broken one: a whole ride, or the second half of one he is changing in.
            const ahead = (x: Moment) => x.start > now || (x.change?.leaves ?? 0) > now
            if (ride && s.stuck && !t.line.some((x) => x.leg && x.n < (s.stuck?.n ?? 0) && ahead(x)))
              say('a journey after one that is out of reach')
          }
      }
      expect(seen).toBeGreaterThan(20)
      expect([...new Set(bad)].slice(0, 20).join('\n')).toBe('')
    })
  })

/** One night train over two journeys: he stays in his berth past the big station. */
function through(): TripPack {
  const p = fixture()
  Object.assign(p.legs[4]?.primary ?? {}, { number: '95555', dep: '21:00', arr: '05:50', arrDayOffset: 1, runs: 'daily' })
  Object.assign(p.legs[5]?.primary ?? {}, { number: '95555', dep: '06:00', arr: '11:55', runs: 'daily' })
  const step = { mins: 60, confidence: 'single' as const, sourceIds: ['t1'] }
  const [d, e] = [p.days[4], p.days[5]] as [TripPack['days'][number], TripPack['days'][number]]
  d.timeline = [{ at: '21:00', kind: 'move', text: 'Take the train', legId: 'T5', ...step, mins: 530 }]
  e.timeline = [{ at: '06:00', kind: 'move', text: 'Stay in your berth', legId: 'T6', ...step, mins: 355 }]
  return p
}
describe('a train that goes on after a stop', () => {
  for (const [name, pack] of [['the made-up trip', through()], ...packs.slice(2)] as [string, TripPack][])
    it(`he is told to get down at its end, never at the stop in between, on ${name}`, () => {
      const plan = buildPlan(pack, [])
      const joined = moments(pack, plan).filter((m) => m.on)
      expect(joined.length).toBeGreaterThan(0)
      for (const m of joined) {
        const last = throughTo(m)
        const goal = landing(last.leg as never, last.option as never).name
        const on = m.on?.start ?? m.end
        for (const now of [m.end - 10 * MIN, m.end, on - MIN, on, on + 10 * MIN]) {
          const s = sceneAt(told(pack, now))
          expect(s.start, when(now)).toMatchObject({ name: goal, how: 'ahead' })
          expect(s.riding?.till, when(now)).toContain(istTime(last.end))
          expect(s.boards.map((b) => b.name)).not.toContain(landing(m.leg as never, m.option as never).name)
        }
        // Before it leaves, it is a train to its end.
        const ride = sceneAt(told(pack, m.start - 30 * MIN)).goals.find((g) => g.id === 'ride')
        expect(ride?.head).toContain(townName(last.leg?.to ?? ''))
      }
    })
})

const real = packs[2]?.[1]
describe.skipIf(!real)('the packed streets of the real trip', () => {
  const pack = real as TripPack
  const all = pack.streets
  it('every place of the trip that is on a map has streets around it', () => {
    const bare = pack.days.flatMap((d) =>
      [...d.timeline.filter((i) => i.kind !== 'move'), ...(d.stay ? [d.stay] : [])]
        .filter((i) => i.lat != null && i.lng != null && !townAt(all, [i.lat as number, i.lng as number]))
        .map(() => d.day),
    )
    expect([...new Set(bare)]).toEqual([])
  })
  it('the way from the station to the bed is a sane one', () => {
    const bad: string[] = []
    const plan = buildPlan(pack, [])
    for (const m of moments(pack, plan)) {
      if (!m.leg) continue
      const s = sceneAt(told(pack, m.end + MIN))
      const bed = s.goals.find((g) => g.id === 'bed')
      const tn = s.start && townAt(all, s.start.at)
      if (!bed || !s.start || !tn || townAt(all, bed.at) !== tn) continue
      const air = kmBetween(s.start.at, bed.at) * 1000
      const w = new Walks(tn, s.start.at).to(bed.at)
      if (air > 60 && !w.path.length) bad.push(`day ${m.leg.day}: no way`)
      if (w.metres < air * 0.98 || w.metres > air * 2.6 + 350)
        bad.push(`day ${m.leg.day}: ${Math.round(w.metres)} m for ${Math.round(air)} m`)
    }
    expect(bad.join('\n')).toBe('')
  })
  it('stays small', () => {
    expect(JSON.stringify(pack.streets).length).toBeLessThan(900_000)
  })
})

/** Ill at nine, the taxi to the airport was written for a quarter to nine. He is in bed, and the map must say so. */
it.each(packs)('%s: on a day of rest the map does not stand at the station he did not go to', (_, pack) => {
  const line = moments(pack, buildPlan(pack, []))
  for (const m of line) {
    if (!m.leg || !m.option?.dep || m.day.day < 2) continue
    const at = m.start - 90 * MIN
    if (whereAt(line, at, none).riding) continue
    for (const r of repairs(pack, [], { lostDays: 1, reason: 'ill', at }).slice(0, 1)) {
      const now = at + 3 * HOUR
      const t = told(pack, now, r.ops)
      const next = t.line.find((x) => x.leg && x.start > now)
      const from = m.option.from
      if (!next || next.start - now < 14 * HOUR || t.focus.stuck || from.lat == null || from.lng == null) continue
      const bed = nightAt(pack, t.plan, t.line, now, none)
      const s = sceneAt(t).start
      if (bed?.kind !== 'bed' || !bed.day?.stay?.lat || !bed.day.stay.lng || !s) continue
      if (kmBetween([from.lng, from.lat], [bed.day.stay.lng, bed.day.stay.lat]) < 8) continue
      expect(kmBetween(s.at, [from.lng, from.lat]), `${m.leg.id} ${m.date}`).toBeGreaterThan(3)
    }
  }
})
