/** Everything in the trip happens in Indian Standard Time, whatever the phone's time zone says. */
const IST_MS = 5.5 * 3600_000
const DAY_MS = 86_400_000
export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const REHEARSAL_KEY = 'aawara.rehearsal'

/** Rehearsal shifts the whole app to another moment, so the trip can be tried out at home. */
export function rehearsalOffset(): number {
  try {
    const v = Number(sessionStorage.getItem(REHEARSAL_KEY))
    return Number.isFinite(v) ? v : 0
  } catch {
    return 0
  }
}
export function setRehearsal(at: number | null) {
  try {
    if (at === null) sessionStorage.removeItem(REHEARSAL_KEY)
    else sessionStorage.setItem(REHEARSAL_KEY, String(at - Date.now()))
  } catch {
    /* storage blocked: rehearsal is a luxury */
  }
}
export const now = () => Date.now() + rehearsalOffset()

// The plan asks for the same few weeks thousands of times, so each day is worked out once.
const starts = new Map<string, number>()
const names = new Map<number, string>()
const two = (n: number) => (n < 10 ? `0${n}` : `${n}`)

/** "2026-12-31" + "14:15" in IST -> epoch ms */
export function istToMs(date: string, time = '00:00'): number {
  let day = starts.get(date)
  if (day === undefined) {
    const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
    day = Date.UTC(y, m - 1, d) - IST_MS
    if (starts.size < 1000) starts.set(date, day)
  }
  const [hh = 0, mm = 0] = time.split(':').map(Number)
  return day + hh * 3600_000 + mm * 60_000
}

export function istDate(ms: number): string {
  const n = Math.floor((ms + IST_MS) / DAY_MS)
  let name = names.get(n)
  if (name === undefined) {
    name = new Date(ms + IST_MS).toISOString().slice(0, 10)
    if (names.size < 1000) names.set(n, name)
  }
  return name
}
export function istTime(ms: number): string {
  const min = Math.floor((ms + IST_MS) / 60_000)
  if (!Number.isFinite(min)) throw new RangeError('Invalid time value')
  const day = ((min % 1440) + 1440) % 1440
  return `${two(Math.floor(day / 60))}:${two(day % 60)}`
}
export function istHour(ms: number): number {
  const d = new Date(ms + IST_MS)
  return d.getUTCHours() + d.getUTCMinutes() / 60
}
export function addDays(date: string, n: number): string {
  return istDate(istToMs(date, '12:00') + n * DAY_MS)
}
export function daysBetween(a: string, b: string): number {
  return Math.round((istToMs(b, '12:00') - istToMs(a, '12:00')) / DAY_MS)
}
export function dowOf(date: string): (typeof DOW)[number] {
  return DOW[(new Date(istToMs(date, '12:00') + IST_MS).getUTCDay() + 6) % 7] as (typeof DOW)[number]
}
export function prettyDate(date: string): string {
  const [, m = 1, d = 1] = date.split('-').map(Number)
  return `${dowOf(date)} ${d} ${MONTHS[m - 1]}`
}
export function duration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`
  const d = Math.floor(h / 24)
  const rh = h % 24
  return rh ? `${d} d ${rh} h` : `${d} ${d === 1 ? 'day' : 'days'}`
}

/** Trip day for a moment: 0 or less before the start, 1..n during, above n after. */
export function tripDay(ms: number, startDate: string): number {
  return daysBetween(startDate, istDate(ms)) + 1
}
export function isNight(ms: number): boolean {
  const h = istHour(ms)
  return h < 6.25 || h >= 18.25
}
