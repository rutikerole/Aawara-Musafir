import { istDate } from './clock'
import type { MoneyRow } from './db'

export const TAGS = ['Travel', 'Bed', 'Food', 'Local', 'Permit', 'Other'] as const
export interface MoneyView {
  spent: number
  today: number
  left: number
  /** What can be spent per remaining day without going over. */
  perDayLeft: number
  /** Positive = ahead of plan (under budget). */
  ahead: number
  byTag: [string, number][]
}
export function readMoney(rows: MoneyRow[], budget: number, totalDays: number, dayNo: number, at: number): MoneyView {
  const today = istDate(at)
  const spent = rows.reduce((n, r) => n + r.amount, 0)
  const t = rows.filter((r) => istDate(r.at) === today).reduce((n, r) => n + r.amount, 0)
  const day = Math.min(Math.max(dayNo, 0), totalDays)
  const daysLeft = Math.max(1, totalDays - Math.max(day, 1) + 1)
  // What today was worth. If more than that is already gone, the days after it have to share what is left.
  const share = (budget - (spent - t)) / daysLeft
  const tags = new Map<string, number>()
  for (const r of rows) tags.set(r.tag, (tags.get(r.tag) ?? 0) + r.amount)
  return {
    spent,
    today: t,
    left: budget - spent,
    perDayLeft: Math.max(0, Math.round(t > share ? (budget - spent) / Math.max(1, daysLeft - 1) : share)),
    ahead: Math.round((budget / totalDays) * day - spent),
    byTag: [...tags].sort((a, b) => b[1] - a[1]),
  }
}
export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
