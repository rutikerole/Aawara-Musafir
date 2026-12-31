import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import { onInk } from './ink'

export type Pen = CanvasRenderingContext2D
export const PAPER = '#fff6df'
export const INK = '#1a1020'
export const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image()
    i.onload = () => ok(i)
    i.onerror = no
    i.src = src
  })
export const letters = (codes: StateCode[]) =>
  Promise.all([
    ...codes.map((c) => document.fonts.load('800 100px Own', STATES[c].own)),
    document.fonts.load('700 60px Anek', 'Aawara 0123456789'),
    document.fonts.load('60px Yatra', 'Aawara Musafir'),
  ]).catch(() => {})

/** Fills the frame, cut evenly. */
export function cover(
  g: Pen,
  img: CanvasImageSource,
  iw: number,
  ih: number,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1,
  low = 0.5,
) {
  const k = Math.max(w / iw, h / ih) * zoom
  g.save()
  g.beginPath()
  g.rect(x, y, w, h)
  g.clip()
  g.drawImage(img, x + (w - iw * k) / 2, y + (h - ih * k) * low, iw * k, ih * k)
  g.restore()
}
/** The largest letters that still fit. Returns their size. */
export function squeeze(g: Pen, text: string, width: number, max: number, min: number, font: (px: number) => string): number {
  let px = max
  g.font = font(px)
  const w = g.measureText(text).width
  if (w > width) px = Math.max(min, Math.floor((px * width) / w))
  g.font = font(px)
  return px
}
/** Halftone: dots that grow towards the bottom, or away from it. */
export function dots(g: Pen, x: number, y: number, w: number, h: number, ink: string, step: number, from = 0, to = 0.62) {
  g.fillStyle = ink
  g.beginPath()
  let odd = 0
  for (let py = y; py <= y + h; py += step * 0.87, odd ^= 1) {
    const r = step * (from + (to - from) * ((py - y) / h))
    if (r < 0.4) continue
    for (let px = x + (odd ? step / 2 : 0); px <= x + w; px += step) {
      g.moveTo(px + r, py)
      g.arc(px, py, r, 0, 7)
    }
  }
  g.fill()
}

const P = (d: string) => new Path2D(d)
const BODY = [
  'M60 36 Q79 34 80 53 Q81 74 65 76 L56 74 Z',
  'M39 38 Q50 31 62 37 L61 62 L64 86 Q50 92 37 85 L41 60 Z',
  'M43 30 L55 30 L56 41 L43 41 Z',
  'M37 21 Q36 9 48 8 Q60 8 60 20 Q60 32 49 33 Q40 33 39 27 L34.5 25.5 Z',
  'M33 14 Q47 0 62 11 L66 16 L58 18 Q46 13 36 19 Z',
  'M55 34 Q66 33 72 41 L69 45 Q62 39 53 41 Z',
]
/** The same aawara as everywhere, joint by joint. `t` in seconds makes him walk; without it he stands in mid-step. Height h, feet at y. */
export function walker(g: Pen, x: number, y: number, h: number, ink: string, t?: number) {
  const k = h / 140
  const turn = (cx: number, cy: number, deg: number, f: () => void) => {
    g.save()
    g.translate(cx, cy)
    g.rotate((deg * Math.PI) / 180)
    g.translate(-cx, -cy)
    f()
    g.restore()
  }
  const s = t === undefined ? 0 : Math.sin((t / 1.1) * Math.PI * 2)
  const leg = t === undefined ? 0 : 1
  g.save()
  g.translate(x, y - h + 7 * k)
  g.scale(k, k)
  g.fillStyle = ink
  turn(51, 80, leg * (-14 - 24 * s), () => {
    g.fill(P('M46 78 L56 78 L62 103 L53 106 Z'))
    turn(58, 102, leg * -11 * (1 + s), () => {
      g.fill(P('M53.5 101 L62 101 L74 125 L66 129 Z'))
      g.fill(P('M66 124 L74 122 L82 128 L70 134 Z'))
    })
  })
  g.save()
  g.translate(0, leg * -Math.abs(s) * 2)
  for (const d of BODY) g.fill(P(d))
  turn(69, 31, 8, () => {
    g.beginPath()
    g.roundRect(55, 25, 29, 12, 6)
    g.fill()
  })
  g.restore()
  turn(47, 80, leg * (-14 + 24 * s), () => {
    g.fill(P('M41 78 L52 78 L46 105 L36 104 Z'))
    turn(41, 102, leg * -11 * (1 - s), () => {
      g.fill(P('M36.4 101 L45.6 102 L39 127 L31 126 Z'))
      g.fill(P('M31 122 L39 124 L38 132 L21 132 Q22 127 31 126 Z'))
    })
  })
  turn(46, 44, leg * 4 * s, () => {
    g.fill(P('M43 41 Q50 39 51 46 L42 64 L25 63 L25 56 L37 56 Z'))
    g.fill(P('M23.5 34 L27 33.4 L17.4 133 L14 133 Z'))
  })
  g.restore()
}

/** Upright matches side by side, the struck ones burnt. */
export function matches(g: Pen, x: number, y: number, w: number, h: number, n: number, burnt: number, hot: string) {
  const step = w / n
  const thick = Math.min(step * 0.3, h * 0.08)
  for (let i = 0; i < n; i++) {
    const cx = x + step * (i + 0.5)
    const done = i < burnt
    g.fillStyle = '#e3bd7c'
    g.fillRect(cx - thick / 2, y + h * (done ? 0.55 : 0.2), thick, h * (done ? 0.45 : 0.8))
    if (done) {
      g.strokeStyle = '#17110f'
      g.lineWidth = thick
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(cx, y + h * 0.56)
      g.quadraticCurveTo(cx, y + h * 0.18, cx + thick * 1.5, y + h * 0.1)
      g.stroke()
      g.fillStyle = hot
      g.beginPath()
      g.arc(cx, y + h * 0.6, thick * 0.9, 0, 7)
      g.fill()
    } else {
      g.fillStyle = '#e5341f'
      g.beginPath()
      g.ellipse(cx, y + h * 0.16, thick * 1.15, thick * 1.7, 0, 0, 7)
      g.fill()
    }
  }
}
/** The striking side of the box. */
export function rough(g: Pen, x: number, y: number, w: number, h: number) {
  g.fillStyle = '#3b1f1a'
  g.fillRect(x, y, w, h)
  g.save()
  g.beginPath()
  g.rect(x, y, w, h)
  g.clip()
  dots(g, x, y + 4, w, h, '#150a0c', 12, 0.3, 0.3)
  g.restore()
}
export function stamp(g: Pen, cx: number, cy: number, code: StateCode, small: string, size: number, k = 1) {
  const s = STATES[code]
  const on = onInk(s.inks.hot, s.inks.key)
  g.save()
  g.translate(cx, cy)
  g.rotate(-0.17)
  g.scale(k, k)
  const own = (px: number) => `800 ${px}px Own, Anek, system-ui`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const px = squeeze(g, s.own, size * 0.86, size * 0.3, 12, own)
  const w = Math.max(size * 0.62, g.measureText(s.own).width + size * 0.2)
  const h = size * 0.52
  g.fillStyle = s.inks.hot
  g.fillRect(-w / 2, -h / 2, w, h)
  g.strokeStyle = on
  g.lineWidth = size * 0.014
  g.strokeRect(-w / 2 + size * 0.03, -h / 2 + size * 0.03, w - size * 0.06, h - size * 0.06)
  g.fillStyle = on
  g.font = own(px)
  g.fillText(s.own, 0, -h * 0.1)
  g.font = `700 ${size * 0.095}px Anek, system-ui`
  g.fillText(small, 0, h * 0.27)
  g.restore()
}
