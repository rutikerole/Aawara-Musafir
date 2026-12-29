/** x, y, width, height on the screen. */
export type Box = [number, number, number, number]
export type Measure = (text: string, size: number, weight: number) => number

export const overlap = (a: Box, b: Box) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1]
const holds = (a: Box, b: Box) => b[0] >= a[0] && b[1] >= a[1] && b[0] + b[2] <= a[0] + a[2] && b[1] + b[3] <= a[1] + a[3]

/** The part of the screen that is free, and what already lies on it. */
export class Room {
  readonly taken: Box[] = []
  /** Better not covered, like the way he walks. Only asked for with `clear`. */
  readonly shy: Box[] = []
  constructor(readonly area: Box) {}
  free(b: Box, inside = true) {
    return (!inside || holds(this.area, b)) && !this.taken.some((t) => overlap(t, b))
  }
  clear(b: Box) {
    return !this.shy.some((t) => overlap(t, b))
  }
  take(...b: Box[]) {
    this.taken.push(...b)
  }
}

/** Two lines at most. What does not fit ends in a dot-dot-dot, never in the middle of nothing. */
export function wrap(text: string, max: number, size: number, weight: number, measure: Measure, lines = 2): string[] {
  const out: string[] = []
  let line = ''
  const words = text.split(' ')
  while (words.length) {
    const w = words[0] as string
    const next = line ? `${line} ${w}` : w
    if (measure(next, size, weight) <= max || !line) {
      line = next
      words.shift()
      if (measure(line, size, weight) > max) {
        while (line.length > 3 && measure(`${line}…`, size, weight) > max) line = line.slice(0, -1).trimEnd()
        line = `${line}…`
        if (out.length + 1 >= lines) words.length = 0
      }
    } else {
      if (out.length + 1 >= lines) {
        let s = `${line} ${words.join(' ')}`
        while (s.length > 3 && measure(`${s}…`, size, weight) > max) s = s.slice(0, -1).trimEnd()
        line = `${s}…`
        break
      }
      out.push(line)
      line = ''
    }
  }
  if (line) out.push(line)
  return out
}

/** Places around a mark where its name may stand, best first. dx and dy are the corner of the name, from the mark. */
export function around(w: number, h: number, rx: number, ry: number, gap = 4): [number, number][] {
  return [
    [rx + gap, -h / 2],
    [-rx - gap - w, -h / 2],
    [-w / 2, ry + gap],
    [-w / 2, -ry - gap - h],
    [rx + gap, ry * 0.4],
    [-rx - gap - w, ry * 0.4],
    [rx + gap, -ry * 0.4 - h],
    [-rx - gap - w, -ry * 0.4 - h],
    [-w * 0.2, ry + gap],
    [-w * 0.8, ry + gap],
    [-w * 0.2, -ry - gap - h],
    [-w * 0.8, -ry - gap - h],
  ]
}

export interface Along {
  text: string
  x: number
  y: number
  turn: number
  /** Small boxes that follow the slanted name, so two names can lie close without touching. */
  boxes: Box[]
}
/**
 * A place on a street where its name can lie: nearly straight, long enough, upright, and nothing in the way.
 * `p` is on the screen.
 */
export function along(text: string, p: number[], width: number, size: number, room: Room): Along | undefined {
  const need = width + size
  const n = p.length / 2
  if (n < 2) return
  const gone = [0]
  for (let i = 1; i < n; i++)
    gone.push(
      (gone[i - 1] as number) +
        Math.hypot((p[i * 2] as number) - (p[i * 2 - 2] as number), (p[i * 2 + 1] as number) - (p[i * 2 - 1] as number)),
    )
  const all = gone[n - 1] as number
  if (all < need) return
  const spot = (d: number): [number, number, number] => {
    let i = 1
    while (i < n - 1 && (gone[i] as number) < d) i++
    const u = (d - (gone[i - 1] as number)) / ((gone[i] as number) - (gone[i - 1] as number) || 1)
    const [ax, ay] = [p[i * 2 - 2] as number, p[i * 2 - 1] as number]
    return [ax + ((p[i * 2] as number) - ax) * u, ay + ((p[i * 2 + 1] as number) - ay) * u, i]
  }
  const step = Math.max(18, (all - need) / 14)
  const starts: number[] = []
  for (let d = 0; d <= all - need; d += step) starts.push(d)
  // From the middle of the street outwards.
  starts.sort((a, b) => Math.abs(a - (all - need) / 2) - Math.abs(b - (all - need) / 2))
  for (const d of starts) {
    const [ax, ay, i0] = spot(d)
    const [bx, by, i1] = spot(d + need)
    const L = Math.hypot(bx - ax, by - ay)
    if (L < need * 0.97) continue
    let bent = false
    for (let i = i0; i < i1 && !bent; i++)
      bent = Math.abs((by - ay) * ((p[i * 2] as number) - ax) - (bx - ax) * ((p[i * 2 + 1] as number) - ay)) / L > size * 0.32
    if (bent) continue
    const [x, y] = [(ax + bx) / 2, (ay + by) / 2]
    let turn = Math.atan2(by - ay, bx - ax)
    if (turn > Math.PI / 2) turn -= Math.PI
    if (turn < -Math.PI / 2) turn += Math.PI
    const side = size * 1.15
    const parts = Math.max(1, Math.ceil(width / side))
    const boxes: Box[] = []
    for (let k = 0; k < parts; k++) {
      const o = parts > 1 ? -width / 2 + side / 2 + ((width - side) * k) / (parts - 1) : 0
      boxes.push([x + Math.cos(turn) * o - side / 2, y + Math.sin(turn) * o - side / 2, side, side])
    }
    if (boxes.every((b) => room.free(b))) return { text, x, y, turn, boxes }
  }
  return
}
