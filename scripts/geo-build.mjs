// Builds the map the app ships: state shapes, a printed relief picture, and heights for the 3D map.
// Boundaries: DataMeet, compiled from Survey of India / Census data (CC BY 2.5 IN). Checked by eye against SoI's 2026 political map.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import sharp from 'sharp'
import { sampler } from './dem.mjs'
export const BOX = { w: 67.6, s: 6.3, e: 97.9, n: 37.4 }
const CODE = {
  Maharashtra: 'MH',
  Goa: 'GA',
  Karnataka: 'KA',
  Kerala: 'KL',
  'Tamil Nadu': 'TN',
  'Andhra Pradesh': 'AP',
  Telangana: 'TG',
  Chhattisgarh: 'CG',
  Odisha: 'OD',
  Jharkhand: 'JH',
  'West Bengal': 'WB',
  Sikkim: 'SK',
  Assam: 'AS',
  Meghalaya: 'ML',
  'Arunachal Pradesh': 'AR',
  Nagaland: 'NL',
  Manipur: 'MN',
  Mizoram: 'MZ',
  Tripura: 'TR',
  Bihar: 'BR',
  'Uttar Pradesh': 'UP',
  Uttarakhand: 'UK',
  'Himachal Pradesh': 'HP',
  Punjab: 'PB',
  Haryana: 'HR',
  Rajasthan: 'RJ',
  Gujarat: 'GJ',
  'Madhya Pradesh': 'MP',
}
execFileSync(
  'npx',
  [
    'mapshaper',
    '.cache/geo/Admin2.shp',
    '-clean',
    '-simplify',
    'visvalingam',
    'weighted',
    'interval=2200',
    'keep-shapes',
    '-o',
    '.cache/geo/states.geojson',
    'format=geojson',
    'precision=0.001',
  ],
  { stdio: 'ignore' },
)
// Finer shapes, only for asking "which state is this place in" when the trip pack is made. Never shipped.
execFileSync(
  'npx',
  [
    'mapshaper',
    '.cache/geo/Admin2.shp',
    '-clean',
    '-simplify',
    'interval=150',
    'keep-shapes',
    '-o',
    '.cache/geo/placed.geojson',
    'format=geojson',
    'precision=0.0001',
  ],
  { stdio: 'ignore' },
)
const g = JSON.parse(fs.readFileSync('.cache/geo/states.geojson'))
const polys = (x) => (!x ? [] : x.type === 'Polygon' ? [x.coordinates] : x.coordinates)
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const mT = merc(BOX.n),
  mB = merc(BOX.s)
const K = Math.PI / 180
// Unit space: x 0..1000 across, y down, Mercator. Everything on the map uses it.
const W = 1000,
  H = Math.round((W * (mT - mB)) / ((BOX.e - BOX.w) * K))
const X = (lng) => ((lng - BOX.w) / (BOX.e - BOX.w)) * W,
  Y = (lat) => ((mT - merc(lat)) / (mT - mB)) * H
const states = {},
  territories = []
for (const f of g.features) {
  const n = f.properties.ST_NM,
    code = CODE[n]
  const area = (r) =>
    Math.abs(
      r.reduce((t, [a, b], i) => {
        const [c, e] = r[(i + 1) % r.length]
        return t + (X(a) * Y(e) - X(c) * Y(b))
      }, 0) / 2,
    )
  const rings = polys(f.geometry).sort((a, b) => area(b[0]) - area(a[0]))
  const keep = rings.filter((p, i) => i < 14 && (area(p[0]) > 0.12 || i < 5))
  // Islands smaller than a pixel are drawn as dots, never left out.
  if (area(rings[0][0]) < 2) {
    territories.push({
      n,
      d: rings
        .slice(0, 12)
        .map((p) => {
          const [a, b] = p[0][0]
          const x = X(a),
            y = Y(b)
          return `M${(x - 1.6).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y - 1.6).toFixed(1)}L${(x + 1.6).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y + 1.6).toFixed(1)}Z`
        })
        .join(''),
    })
    continue
  }
  const d = keep.map((p) => p.map((r) => `M${r.map(([a, b]) => `${X(a).toFixed(1)} ${Y(b).toFixed(1)}`).join('L')}Z`).join('')).join('')
  if (code) {
    const big = polys(f.geometry)
      .map((p) => p[0])
      .sort((a, b) => b.length - a.length)[0]
    let A = 0,
      cx = 0,
      cy = 0
    for (let i = 0; i < big.length - 1; i++) {
      const [x0, y0] = [X(big[i][0]), Y(big[i][1])],
        [x1, y1] = [X(big[i + 1][0]), Y(big[i + 1][1])]
      const c = x0 * y1 - x1 * y0
      A += c
      cx += (x0 + x1) * c
      cy += (y0 + y1) * c
    }
    states[code] = { d, c: [Math.round(cx / (3 * A)), Math.round(cy / (3 * A))] }
  } else territories.push({ n, d })
}
if (Object.keys(states).length !== 28) throw new Error('need 28 states')
fs.mkdirSync('src/data', { recursive: true })
fs.writeFileSync('src/data/india.json', JSON.stringify({ box: BOX, w: W, h: H, states, territories }))
// Mask + relief, drawn as ink: shade tells slope, bands tell height.
const S = 1.6,
  PW = Math.round(W * S),
  PH = Math.round(H * S)
const all = [...Object.values(states).map((s) => s.d), ...territories.map((t) => t.d)].join('')
const mask = await sharp(
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#000"/><path d="${all}" fill="#fff"/></svg>`,
  ),
)
  .greyscale()
  .raw()
  .toBuffer()
const hgt = await sampler(7, BOX.w - 0.3, BOX.s - 0.3, BOX.e + 0.3, BOX.n + 0.3)
const lat = (y) => (2 * Math.atan(Math.exp(mT - (y / PH) * (mT - mB))) * 180) / Math.PI - 90,
  lng = (x) => BOX.w + (x / PW) * (BOX.e - BOX.w)
const E = new Float32Array(PW * PH)
for (let y = 0; y < PH; y++) {
  const la = lat(y)
  for (let x = 0; x < PW; x++) E[y * PW + x] = hgt(lng(x), la)
}
const out = Buffer.alloc(PW * PH * 4)
for (let y = 0; y < PH; y++)
  for (let x = 0; x < PW; x++) {
    const i = y * PW + x,
      l = E[y * PW + Math.max(0, x - 1)],
      r = E[y * PW + Math.min(PW - 1, x + 1)],
      u = E[Math.max(0, y - 1) * PW + x],
      d = E[Math.min(PH - 1, y + 1) * PW + x]
    const gain = 1 + 3.2 * Math.exp(-Math.max(l, r, u, d) / 900),
      nx = ((l - r) * gain) / 1500,
      ny = ((u - d) * gain) / 1500,
      k = 1 / Math.hypot(nx, ny, 1)
    const lit = (nx * -0.62 + ny * -0.58 + 0.53) * k // light from the north-west
    const shade = Math.max(0, Math.min(1, 0.53 - lit) * 1.9),
      glow = Math.max(0, lit - 0.6) * 1.3
    const dark = shade > glow
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = dark ? 0 : 255
    out[i * 4 + 3] = Math.round(mask[i] * Math.min(0.8, dark ? shade : glow))
  }
await sharp(out, { raw: { width: PW, height: PH, channels: 4 } })
  .webp({ quality: 58, alphaQuality: 72 })
  .toFile('public/relief.webp')
// Heights for the 3D map: 8 bit, square-root scaled so the plains still have shape. Red = height, green = inside India.
const GW = 360,
  GH = Math.round((GW * H) / W)
const small = Buffer.alloc(GW * GH * 3)
for (let y = 0; y < GH; y++)
  for (let x = 0; x < GW; x++) {
    const sx = Math.min(PW - 1, Math.round(((x + 0.5) / GW) * PW)),
      sy = Math.min(PH - 1, Math.round(((y + 0.5) / GH) * PH))
    const j = (y * GW + x) * 3
    small[j] = Math.round(Math.sqrt(Math.max(0, Math.min(8000, E[sy * PW + sx])) / 8000) * 255)
    small[j + 1] = mask[sy * PW + sx]
  }
await sharp(small, { raw: { width: GW, height: GH, channels: 3 } })
  .png({ compressionLevel: 9 })
  .toFile('public/heights.png')
console.log(
  'map',
  W,
  H,
  'json',
  (fs.statSync('src/data/india.json').size / 1024) | 0,
  'KB, relief',
  (fs.statSync('public/relief.webp').size / 1024) | 0,
  'KB, heights',
  (fs.statSync('public/heights.png').size / 1024) | 0,
  'KB',
)
