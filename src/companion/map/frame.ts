import { kmBetween, project } from '../../atlas/project'
import { type Box, overlap } from './label'
import type { View } from './layout'
import type { Goal } from './where'

type At = [number, number]
/** About a kilometre and a half across a phone: he sees the next few streets. */
export const NEAR = 700
/** Without streets: about a hundred kilometres across, so that the land still says something. */
export const BARE = 14
/** Further than this one map cannot hold both ends and still show streets. */
export const FAR_KM = 4.5

/** The map on the screen, what the buttons and the card leave of it, and the words in its corner. */
export interface Pane {
  w: number
  h: number
  area: Box
  boxes: Box[]
}
export interface Dot {
  x: number
  y: number
}
export const dot = (at: At): Dot => {
  const [x, y] = project(...at)
  return { x, y }
}

/** The view that holds all the points in the free part of the screen, and none of them behind a button or the words. */
export function frame(p: Pane, list: Dot[], part = 0.62, most = 150, least = 1.2): View {
  const { w, h } = p
  const [x0, x1] = [Math.min(...list.map((p) => p.x)), Math.max(...list.map((p) => p.x))]
  const [y0, y1] = [Math.min(...list.map((p) => p.y)), Math.max(...list.map((p) => p.y))]
  const fitIn = ([left, top, wide, high]: Box): View => {
    // The walker is 50 pixels high, and the scale lies at the bottom.
    const tall = Math.max(60, high * Math.min(0.8, part + 0.1) - 40)
    const k = Math.min(most, Math.max(least, Math.min((wide * part) / (x1 - x0 || 0.001), tall / (y1 - y0 || 0.001))))
    return {
      k,
      x: (x0 + x1) / 2 - (left + wide / 2 - w / 2) / k,
      y: (y0 + y1) / 2 - (top + high / 2 + 8 - h / 2) / k,
    }
  }
  const hidden = (v: View) =>
    list.filter((d) => {
      const [x, y] = [(d.x - v.x) * v.k + w / 2, (d.y - v.y) * v.k + h / 2]
      return p.boxes.some((b) => overlap([x - 18, y - 48, 36, 56], b))
    }).length
  // For every box that lies on the map: leave it, or cut off its row, or cut off its column.
  let rooms: Box[] = [p.area]
  for (const b of p.boxes)
    rooms = rooms.flatMap((r) => {
      const [bx, by] = [b[0] + b[2] / 2 > r[0] + r[2] / 2, b[1] + b[3] / 2 > r[1] + r[3] / 2]
      const row: Box = by ? [r[0], r[1], r[2], b[1] - r[1]] : [r[0], b[1] + b[3], r[2], r[1] + r[3] - b[1] - b[3]]
      const col: Box = bx ? [r[0], r[1], b[0] - r[0], r[3]] : [b[0] + b[2], r[1], r[0] + r[2] - b[0] - b[2], r[3]]
      return [r, row, col].filter((x) => x === r || (x[2] > 110 && x[3] > 110))
    })
  let best: { v: View; bad: number } | undefined
  for (const r of rooms) {
    const v = fitIn(r)
    const bad = hidden(v)
    if (!best || bad < best.bad || (bad === best.bad && v.k > best.v.k * 1.02)) best = { v, bad }
  }
  return best?.v ?? fitIn(p.area)
}

/**
 * Down to the streets. Everything he can walk to is in the picture, and a lone dot never is.
 * Where no streets are saved (`bare`) it stops higher up: hills, borders and the line of the trip say more than an empty page.
 */
export function streetView(p: Pane, goals: Goal[], start?: At, bare = false): View | undefined {
  const list = goals.filter((g) => !g.vague).map((g) => g.at)
  const from = start ?? list[0]
  if (!from) return
  return frame(p, [from, ...list.filter((a) => kmBetween(a, from) <= FAR_KM)].map(dot), 0.58, bare ? BARE : NEAR, bare ? 5 : 60)
}
