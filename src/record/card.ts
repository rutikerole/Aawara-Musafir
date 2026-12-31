import { STATES } from '../atlas/states'
import { istDate, prettyDate } from '../core/clock'
import type { Proof } from './book'
import { cover, dots, INK, letters, PAPER, rough, squeeze, stamp, walker } from './draw'

/** One upright picture for a story: his photograph is the label of the matchbox. */
export async function makeCard(r: Proof, place: string, count: string): Promise<{ name: string; blob: Blob }> {
  const s = STATES[r.code]
  const [bmp] = await Promise.all([createImageBitmap(r.blob, { imageOrientation: 'from-image' }), letters([r.code])])
  const W = 1080
  const H = 1920
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const g = cv.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = s.inks.sky
  g.fillRect(0, 0, W, H)
  g.fillStyle = s.inks.hot
  g.beginPath()
  g.arc(800, 470, 250, 0, 7)
  g.fill()
  dots(g, 0, 1180, W, H - 1180, s.inks.land, 30, 0, 0.7)
  g.fillStyle = s.inks.deep
  g.fillRect(0, 1690, W, H - 1690)
  dots(g, 0, 1600, W, 90, s.inks.deep, 22, 0.1, 0.62)

  // The name, as people there write it.
  g.textBaseline = 'alphabetic'
  const own = (px: number) => `800 ${px}px Own, Anek, system-ui`
  squeeze(g, s.own, W - 150, 210, 60, own)
  g.lineJoin = 'round'
  g.strokeStyle = s.inks.sky
  g.lineWidth = 26
  g.strokeText(s.own, 72, 300)
  g.fillStyle = s.inks.key
  g.fillText(s.own, 72, 300)

  // The box, a little askew, with a thick side.
  g.save()
  g.translate(W / 2, 950)
  g.rotate(-0.021)
  g.translate(-W / 2, -950)
  const x = 72
  const y = 400
  const w = W - 144
  const h = 1010
  g.fillStyle = 'rgb(20 10 25 / 0.3)'
  g.fillRect(x + 22, y + 30, w, h + 92)
  rough(g, x, y + h, w, 78)
  g.fillStyle = PAPER
  g.fillRect(x, y, w, h)
  cover(g, bmp, bmp.width, bmp.height, x + 30, y + 30, w - 60, h - 60, 1, 0.42)
  g.strokeStyle = s.inks.key
  g.lineWidth = 9
  g.strokeRect(x + 30, y + 30, w - 60, h - 60)
  g.strokeRect(x, y, w, h + 78)
  g.restore()
  bmp.close()
  stamp(g, 800, 1395, r.code, prettyDate(istDate(r.at)).slice(4), 430)

  // Where and when, on a slip of paper.
  const line = place || s.name
  g.font = '800 62px Anek, system-ui'
  g.textAlign = 'left'
  const px = squeeze(g, line, 600, 62, 34, (n) => `800 ${n}px Anek, system-ui`)
  const first = g.measureText(line).width
  const under = `${place ? `${s.name}, ` : ''}${prettyDate(istDate(r.at))}`
  g.font = '600 40px Anek, system-ui'
  const wide = Math.min(660, Math.max(first, g.measureText(under).width))
  g.save()
  g.translate(72, 1530)
  g.rotate(-0.018)
  g.fillStyle = PAPER
  g.fillRect(0, 0, wide + 64, 142)
  g.fillStyle = INK
  g.font = `800 ${px}px Anek, system-ui`
  g.fillText(line, 32, 68)
  g.font = '600 40px Anek, system-ui'
  g.fillText(under, 32, 118, wide)
  g.restore()

  walker(g, 790, 1846, 190, PAPER)
  g.fillStyle = PAPER
  g.font = '62px Yatra, Anek, system-ui'
  g.fillText('Aawara Musafir', 72, 1800)
  g.font = '700 42px Anek, system-ui'
  g.fillText(`${count} states, one photo and one reel each`, 72, 1856, 700)
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.92))
  if (!blob) throw new Error('no card')
  return { name: `aawara-${s.name.toLowerCase().replace(/\s+/g, '-')}-card.jpg`, blob }
}
