// Elevation from the open Terrain Tiles set (SRTM, GMTED and others, via AWS Open Data). Fetches in parallel, keeps a disk cache.
import fs from 'node:fs'
import sharp from 'sharp'

const DIR = '.cache/dem'
fs.mkdirSync(DIR, { recursive: true })
export const tx = (lng, z) => ((lng + 180) / 360) * 2 ** z
export const ty = (lat, z) => {
  const r = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z
}
const mem = new Map()
export async function tile(z, x, y) {
  const k = `${z}-${x}-${y}`
  if (mem.has(k)) return mem.get(k)
  const job = (async () => {
    const f = `${DIR}/${k}.png`
    if (!fs.existsSync(f))
      for (let i = 0; ; i++) {
        try {
          const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, {
            signal: AbortSignal.timeout(15000),
          })
          if (!r.ok) throw new Error(r.status)
          fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()))
          break
        } catch (e) {
          if (i > 3) throw e
        }
      }
    const { data, info } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const h = new Float32Array(65536)
    for (let i = 0; i < 65536; i++)
      h[i] = data[i * info.channels] * 256 + data[i * info.channels + 1] + data[i * info.channels + 2] / 256 - 32768
    return h
  })()
  mem.set(k, job)
  return job
}
export async function pool(jobs, n = 24) {
  const it = jobs[Symbol.iterator]()
  await Promise.all(
    Array.from({ length: n }, async () => {
      for (const j of it) await j()
    }),
  )
}
/** Bilinear height sampler over a lat/lng box at zoom z. All tiles are loaded first. */
export async function sampler(z, w, s, e, n) {
  const x0 = Math.floor(tx(w, z)),
    x1 = Math.floor(tx(e, z)),
    y0 = Math.floor(ty(n, z)),
    y1 = Math.floor(ty(s, z))
  const T = new Map()
  const jobs = []
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(async () => T.set(`${x},${y}`, await tile(z, x, y)))
  await pool(jobs)
  const at = (px, py) => {
    const x = Math.floor(px / 256),
      y = Math.floor(py / 256)
    const t = T.get(`${Math.min(x1, Math.max(x0, x))},${Math.min(y1, Math.max(y0, y))}`)
    return t[((((py % 256) + 256) % 256) | 0) * 256 + ((((px % 256) + 256) % 256) | 0)]
  }
  return (lng, lat) => {
    const px = tx(lng, z) * 256 - 0.5,
      py = ty(lat, z) * 256 - 0.5,
      i = Math.floor(px),
      j = Math.floor(py),
      u = px - i,
      v = py - j
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  }
}
