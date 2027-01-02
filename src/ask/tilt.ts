/**
 * How many degrees the lines of a page fall to the right, from the grey picture alone. On a train nobody holds the phone straight,
 * and the part that reads gives up at about five degrees. 0: it is straight, or nobody can tell.
 */
export const MOST = 15
export function tiltOf(grey: ArrayLike<number>, w: number, h: number): number {
  // Ink is what is darker than the place around it. So a shadow or the edge of a table does not count.
  const sum = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += grey[y * w + x] as number
      sum[(y + 1) * (w + 1) + x + 1] = (sum[y * (w + 1) + x + 1] as number) + row
    }
  }
  const at = (x: number, y: number) => sum[y * (w + 1) + x] as number
  const R = 9
  const ink: number[] = []
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [x0, y0, x1, y1] = [Math.max(0, x - R), Math.max(0, y - R), Math.min(w, x + R + 1), Math.min(h, y + R + 1)]
      const mean = (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / ((x1 - x0) * (y1 - y0))
      if ((grey[y * w + x] as number) < mean - 14) ink.push(x - w / 2, y)
    }
  if (ink.length < 600) return 0
  const room = Math.ceil((w / 2) * Math.tan((MOST * Math.PI) / 180)) + 2
  const rows = new Float64Array(h + 2 * room)
  /** Looked at along the lines, full rows and empty gaps follow each other sharply. */
  const score = (deg: number) => {
    rows.fill(0)
    const k = Math.tan((deg * Math.PI) / 180)
    for (let i = 0; i < ink.length; i += 2) {
      const r = Math.round((ink[i + 1] as number) - k * (ink[i] as number)) + room
      rows[r] = (rows[r] as number) + 1
    }
    let n = 0
    for (let i = 1; i < rows.length; i++) n += ((rows[i] as number) - (rows[i - 1] as number)) ** 2
    return n
  }
  let best = 0
  let top = score(0)
  const straight = top
  const all: number[] = []
  const look = (deg: number) => {
    const s = score(deg)
    if (s > top) [best, top] = [deg, s]
    return s
  }
  for (let d = -MOST; d <= MOST; d += 0.5) all.push(look(d))
  const near = best
  for (let d = near - 0.4; d <= near + 0.41; d += 0.1) look(d)
  const usual = all.sort((a, b) => a - b)[all.length >> 1] as number
  return Math.abs(best) >= 0.5 && Math.abs(best) < MOST && top > 1.12 * straight && top > 1.4 * usual ? Math.round(best * 10) / 10 : 0
}
