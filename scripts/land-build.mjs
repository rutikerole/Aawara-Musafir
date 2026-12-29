// The view from each place, cut from real elevation: 96 columns across, 40 rows into the distance, one byte each.
import fs from 'node:fs'
import { PLACES } from '../src/world/places.ts'
import { pool, sampler } from './dem.mjs'
export const COLS = 96,
  ROWS = 40
const R = 6371,
  rad = Math.PI / 180,
  codes = Object.keys(PLACES).sort()
const out = Buffer.alloc(codes.length * COLS * ROWS),
  meta = {}
/** Rows bunch up near the viewer, like perspective does. Must match land.ts. */
export const depthAt = (r, far) => 1.2 + (far - 1.2) * (r / (ROWS - 1)) ** 1.7
await pool(
  codes.map((code, ci) => async () => {
    const p = PLACES[code],
      a = p.look * rad,
      pts = []
    const cos = Math.cos(p.lat * rad)
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const fwd = depthAt(r, p.far),
          side = (c / (COLS - 1) - 0.5) * p.wide * (0.55 + 0.45 * (fwd / p.far))
        const n = fwd * Math.cos(a) - side * Math.sin(a),
          e = fwd * Math.sin(a) + side * Math.cos(a)
        pts.push([p.lng + e / (R * rad * cos), p.lat + n / (R * rad)])
      }
    const xs = pts.map((q) => q[0]),
      ys = pts.map((q) => q[1])
    const z = p.far > 70 ? 9 : p.far > 45 ? 10 : 11
    const h = await sampler(z, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
    const H = pts.map((q) => Math.max(0, h(...q)))
    const lo = Math.min(...H),
      hi = Math.max(...H)
    H.forEach((v, i) => {
      out[ci * COLS * ROWS + i] = Math.round(((v - lo) / Math.max(1, hi - lo)) * 255)
    })
    meta[code] = [Math.round(lo), Math.round(hi)]
  }),
  6,
)
fs.writeFileSync('public/land.bin', out)
// The first place comes alone, so that nobody waits for the hills of the other 27.
fs.mkdirSync('public/land', { recursive: true })
codes.forEach((c, i) => {
  fs.writeFileSync(`public/land/${c}.bin`, out.subarray(i * COLS * ROWS, (i + 1) * COLS * ROWS))
})
fs.writeFileSync('src/data/land.json', JSON.stringify({ cols: COLS, rows: ROWS, codes, range: meta }))
console.log(out.length, 'bytes', JSON.stringify(meta))
