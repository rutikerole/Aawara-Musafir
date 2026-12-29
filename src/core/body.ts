import { istDate, istHour } from './clock'
import type { BodyRow } from './db'

export type Pace = 'go' | 'easy' | 'stop' | 'unknown'
export interface BodyReading {
  pace: Pace
  say: string
  why: string[]
  sleepAvg: number | null
  lastSleep: number | null
  waterToday: number
  mealsToday: number
  energy: number | null
  ill: boolean
}

const DAY = 86_400_000
const WATER_GOAL = 8

/** Sleep per calendar day of waking. Two naps logged on one day add up. */
export function sleepByDay(rows: BodyRow[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const r of rows) if (r.kind === 'sleep') m.set(istDate(r.at), (m.get(istDate(r.at)) ?? 0) + r.value)
  return m
}

/**
 * The part of the app that is allowed to say no. Short sleep adds up over nights, so it looks at three,
 * and being ill overrules everything.
 */
export function readBody(rows: BodyRow[], at: number): BodyReading {
  const today = istDate(at)
  const recent = rows.filter((r) => r.at <= at && r.at > at - 4 * DAY)
  const nights = [0, 1, 2].map((i) => sleepByDay(recent).get(istDate(at - i * DAY))).filter((h): h is number => h !== undefined)
  const sleepAvg = nights.length ? nights.reduce((a, b) => a + b, 0) / nights.length : null
  const lastSleep = sleepByDay(recent).get(today) ?? sleepByDay(recent).get(istDate(at - DAY)) ?? null
  const latest = (k: BodyRow['kind']) => recent.filter((r) => r.kind === k).sort((a, b) => b.at - a.at)[0]
  const energyRow = latest('energy')
  const energy = energyRow && energyRow.at > at - 18 * 3600_000 ? energyRow.value : null
  const illRow = latest('ill')
  const ill = Boolean(illRow && illRow.value > 0)
  const todayRows = recent.filter((r) => istDate(r.at) === today)
  const sum = (k: BodyRow['kind']) => todayRows.filter((r) => r.kind === k).reduce((n, r) => n + r.value, 0)
  const waterToday = Math.max(0, sum('water'))
  const mealsToday = Math.max(0, sum('meal'))

  const why: string[] = []
  let pace: Pace = 'go'
  const worse = (p: 'easy' | 'stop', reason: string) => {
    why.push(reason)
    if (p === 'stop' || pace === 'go') pace = p
  }
  if (ill) worse('stop', 'You said you are ill.')
  if (nights.length >= 2 && sleepAvg !== null && sleepAvg < 5)
    worse('stop', `${sleepAvg.toFixed(1)} h of sleep a night over ${nights.length} nights.`)
  else if (sleepAvg !== null && sleepAvg < 6) worse('easy', `${sleepAvg.toFixed(1)} h of sleep a night lately.`)
  if (lastSleep !== null && lastSleep < 3) worse('stop', `Only ${lastSleep} h last night.`)
  else if (lastSleep !== null && lastSleep < 5) worse('easy', `${lastSleep} h last night.`)
  if (energy !== null && energy <= 1) worse(lastSleep !== null && lastSleep < 6 ? 'stop' : 'easy', 'Energy is on the floor.')
  else if (energy === 2) worse('easy', 'Energy is low.')
  const hour = istHour(at)
  if (hour > 15 && waterToday < 3) worse('easy', `${waterToday} of ${WATER_GOAL} glasses of water so far.`)
  if (hour > 14.5 && mealsToday === 0 && todayRows.length) worse('easy', 'No meal logged today.')
  if (!recent.length) pace = 'unknown'

  const say = {
    go: 'You are fine to go on.',
    easy: 'Go gently today. Skip one thing.',
    stop: 'Stop here today. A state can wait, you cannot.',
    unknown: 'How did you sleep?',
  }[pace as Pace]
  return { pace, say, why, sleepAvg, lastSleep, waterToday, mealsToday, energy, ill }
}
