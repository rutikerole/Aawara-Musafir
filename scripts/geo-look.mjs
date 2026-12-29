// Draws the boundary file on its own so it can be checked by eye against the Survey of India map.
import fs from 'node:fs'
import sharp from 'sharp'

const [, , f, out, x0 = 67, y0 = 6, x1 = 98.5, y1 = 37.8] = process.argv
const g = JSON.parse(fs.readFileSync(f))
const W = 1500,
  k = Math.cos((22 * Math.PI) / 180),
  s = W / ((x1 - x0) * k),
  H = Math.round((y1 - y0) * s)
const hue = (i) => `hsl(${(i * 67) % 360} 60% 72%)`
const path = (r) => `M${r.map(([x, y]) => `${((x - x0) * k * s).toFixed(1)} ${((y1 - y) * s).toFixed(1)}`).join('L')}Z`
const polys = (ge) => (ge.type === 'Polygon' ? [ge.coordinates] : ge.coordinates)
let b = ''
g.features.forEach((ft, i) => {
  b += `<path d="${polys(ft.geometry)
    .map((p) => p.map(path).join(''))
    .join('')}" fill="${hue(i)}" stroke="#222" stroke-width="1.4" fill-rule="evenodd"/>`
})
g.features.forEach((ft) => {
  const big = polys(ft.geometry).sort((a, c) => c[0].length - a[0].length)[0][0]
  const xs = big.map((p) => p[0]),
    ys = big.map((p) => p[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2
  b += `<text x="${(cx - x0) * k * s}" y="${(y1 - cy) * s}" font-size="15" text-anchor="middle" font-family="Arial">${(ft.properties.ST_NM ?? ft.properties.code ?? '').replace('&', '+')}</text>`
})
await sharp(
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#eef"/>${b}</svg>`,
  ),
)
  .png()
  .toFile(out)
