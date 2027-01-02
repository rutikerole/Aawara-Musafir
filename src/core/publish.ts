import { istDate, istToMs } from './clock'
import type { JournalRow } from './db'
import { entered, type Plan } from './planner'
import type { StateCode } from './types'

/** What a stranger may see. Built field by field from nothing, so a new private field can never leak by default. */
export interface PublicPage {
  n: number
  states: StateCode[]
  title: string
  text: string
  photos: { src: string; caption: string }[]
}
export interface PublicTrail {
  format: 'aawara-trail'
  updatedOn: string
  /** Places already left, oldest first. Never dates, stay areas, trains or what comes next. */
  walked: StateCode[]
  pages: PublicPage[]
}

/** He must have been gone from the state for a full day before anyone can learn he was there. */
export const HOLD_HOURS = 24

export function leftStates(plan: Plan, at: number): StateCode[] {
  const lastDate = new Map<StateCode, string>()
  for (const d of plan.days) if (d.type === 'trip') for (const s of d.src.states) lastDate.set(s, d.date)
  return [...lastDate]
    .filter(([s, date]) => entered(plan).includes(s) && at >= istToMs(date, '00:00') + (24 + HOLD_HOURS) * 3600_000)
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([s]) => s)
}

export function mayPublish(e: JournalRow, plan: Plan, at: number): { ok: boolean; why: string } {
  if (!e.text.trim() && !e.photos.length) return { ok: false, why: 'This page is empty.' }
  const left = leftStates(plan, at)
  const still = e.states.filter((s) => !left.includes(s))
  if (still.length)
    return { ok: false, why: 'Not yet. Pages open a full day after you have left the state, so nobody can work out where you are.' }
  return { ok: true, why: '' }
}

export function toPublicPage(e: JournalRow, n: number, photoUrl: (fileId: string) => string | undefined): PublicPage {
  return {
    n,
    states: [...e.states],
    title: e.title,
    text: e.text,
    photos: e.photos.flatMap((p) => {
      const src = photoUrl(p.fileId)
      return src ? [{ src, caption: p.caption }] : []
    }),
  }
}

export function makeTrail(entries: JournalRow[], plan: Plan, at: number, photoUrl: (fileId: string) => string | undefined): PublicTrail {
  const pages = entries
    .filter((e) => e.publishedAt !== null && mayPublish(e, plan, at).ok)
    .sort((a, b) => a.day - b.day)
    .map((e, i) => toPublicPage(e, i + 1, photoUrl))
  return { format: 'aawara-trail', updatedOn: istDate(at), walked: leftStates(plan, at), pages }
}

/** Things people paste into a diary without thinking. Warn before they go public. */
export function privacyWarnings(s: string): string[] {
  const w: string[] = []
  if (/\b\d{10}\b/.test(s.replace(/[\s-]/g, (c) => (c === '-' ? '' : ' ')))) w.push('a 10-digit number: a PNR or phone number?')
  if (/\b\d{4}\s?\d{4}\s?\d{4}\b/.test(s)) w.push('a 12-digit number: an Aadhaar number?')
  if (/\b(tomorrow|kal|next stop|day after|tonight i am at|staying at)\b/i.test(s))
    w.push('where you will be next, or where you are staying')
  if (/[\w.]+@[\w.]+/.test(s)) w.push('an email or UPI address')
  return w
}
