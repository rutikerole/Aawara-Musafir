import { INDIA, ISLANDS, project, unitsPerKm } from '../../atlas/project'
import { STATES } from '../../atlas/states'
import type { StateCode } from '../../core/types'
import { GLYPH, LAND, SIGN } from './glyph'
import type { Laid, Thing, View } from './layout'
import type { Town } from './town'

type G = CanvasRenderingContext2D
export const PAPER = '#fff3d6'
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()

export interface Ink {
  night: boolean
  fg: string
  sea: string
  key: string
  mark: string
  deep: string
  /** The way on foot and tonight's area. The same red everywhere: the colour of some states is the colour of a road. */
  way: string
  /** The paper of the country map. */
  blank: string
  halo: string
}
let ink: { of: string; ink: Ink } | null = null
/** Reading the colours of the page costs time, so it happens once for each light and each state. */
export function inks(): Ink {
  const root = document.documentElement
  const of = `${root.dataset.light}|${root.getAttribute('style') ?? ''}|${root.className}`
  if (ink?.of === of) return ink.ink
  const night = root.dataset.light === 'night'
  const key = night ? '#0b1026' : css('--key')
  const now: Ink = {
    night,
    fg: css('--fg'),
    sea: css('--bg'),
    key,
    mark: css('--mark'),
    deep: night ? '#000' : css('--deep'),
    way: night ? '#ffb31a' : '#dd3a10',
    blank: night ? '#26305a' : PAPER,
    halo: night ? '#131a40' : PAPER,
  }
  ink = { of, ink: now }
  return now
}

const paths = new Map<string, Path2D>()
export const shape = (id: string, d: string) => {
  let p = paths.get(id)
  if (!p) {
    p = new Path2D(d)
    paths.set(id, p)
  }
  return p
}
export const relief: { img: HTMLImageElement | null } = { img: null }

/** The print of a state he has walked, and the frame it hangs in: the outline of the state itself. */
const prints = new Map<string, { img: HTMLImageElement; box: DOMRect; ready: boolean }>()
/** Only a picture that is already unpacked is drawn: eleven at once, unpacked while drawing, held the map for a third of a second. */
function printOf(id: string, d: string, flying: boolean, ready: () => void) {
  const have = prints.get(id)
  if (have) return have.ready ? have : null
  if (flying) return null
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  svg.append(path)
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
  document.body.append(svg)
  const box = path.getBBox()
  svg.remove()
  const img = new Image()
  const print = { img, box, ready: false }
  prints.set(id, print)
  img.src = `/prints/${id}.webp`
  img.decode().then(
    () => {
      print.ready = true
      ready()
    },
    () => prints.delete(id),
  )
  return null
}

const ramp = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)))
/** From here on the outline of the country is too coarse to be true, and the street sheet takes over. */
export const STREET = 120

/** The country: paper, inks, relief, borders. `g` is in map units. */
export function country(g: G, v: View, walked: ReadonlySet<StateCode>, c: Ink, flying: boolean, again: () => void) {
  const px = 1 / v.k
  // The misregistered second plate, one step off, like a cheap label.
  g.save()
  g.translate(3.2 * px, 3.6 * px)
  g.fillStyle = c.deep
  for (const [id, s] of Object.entries(INDIA.states)) g.fill(shape(id, s.d))
  g.restore()
  const pale = 1 - 0.45 * ramp(v.k, 5, 12)
  for (const [id, s] of Object.entries(INDIA.states)) {
    const p = shape(id, s.d)
    const on = walked.has(id as StateCode)
    g.fillStyle = c.blank
    if (!on || pale < 1) g.fill(p)
    if (!on) continue
    g.globalAlpha = pale
    g.fillStyle = STATES[id as StateCode].inks.land
    g.fill(p)
    g.globalAlpha = 1
    // A walked state seen whole is its own print. Closer in, the land is worth more than the picture.
    const seen = ramp(v.k, 1.2, 1.7) * (1 - ramp(v.k, 1.9, 2.8))
    const pic = seen > 0 ? printOf(id, s.d, flying, again) : null
    if (pic) {
      const { img, box } = pic
      const f = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight)
      g.save()
      g.clip(p)
      g.globalAlpha = seen * (c.night ? 0.7 : 0.95)
      g.drawImage(
        img,
        box.x + (box.width - img.naturalWidth * f) / 2,
        box.y + (box.height - img.naturalHeight * f) * 0.7,
        img.naturalWidth * f,
        img.naturalHeight * f,
      )
      g.restore()
    }
  }
  g.fillStyle = c.blank
  for (const s of INDIA.territories) g.fill(shape(s.n, s.d))
  const r = relief.img
  if (r?.complete && r.naturalWidth) {
    g.save()
    g.globalCompositeOperation = 'multiply'
    g.imageSmoothingQuality = 'high'
    g.globalAlpha = (c.night ? 0.75 : 0.85) * (1 - 0.75 * ramp(v.k, 6, 40))
    g.drawImage(r, 0, 0, INDIA.w, INDIA.h)
    g.restore()
  }
  g.lineJoin = 'round'
  g.strokeStyle = c.night ? 'rgba(253,240,208,.34)' : c.key
  g.globalAlpha = c.night ? 1 : 0.62
  g.lineWidth = 1.1 * px
  for (const [id, s] of Object.entries(INDIA.states)) g.stroke(shape(id, s.d))
  for (const s of INDIA.territories) g.stroke(shape(s.n, s.d))
  g.globalAlpha = 1
  // Lakshadweep and the far Andaman islands: never smaller than a mark you can see.
  for (const [x, y] of ISLANDS) {
    g.beginPath()
    g.arc(x, y, Math.max(2 * px, 0.35), 0, 7)
    g.fillStyle = c.blank
    g.fill()
    g.stroke()
  }
}

/** All streets of one kind are one line for the pen: twelve strokes for a town instead of two thousand. */
interface Plates {
  patch: Path2D
  water: Path2D
  park: Path2D
  cls: Path2D[]
}
const plates = new WeakMap<Town, Plates>()
function platesOf(t: Town): Plates {
  const had = plates.get(t)
  if (had) return had
  const line = (to: Path2D, p: number[], close = false) => {
    for (let i = 0; i < p.length; i += 2) to[i ? 'lineTo' : 'moveTo'](p[i] as number, -(p[i + 1] as number))
    if (close) to.closePath()
  }
  const out: Plates = { patch: new Path2D(), water: new Path2D(), park: new Path2D(), cls: [0, 1, 2, 3, 4, 5].map(() => new Path2D()) }
  for (const [x, y, r] of t.spots) {
    out.patch.moveTo(x + r + 130, -y)
    out.patch.arc(x, -y, r + 130, 0, 7)
  }
  for (const p of t.water) line(out.water, p, true)
  for (const p of t.parks) line(out.park, p, true)
  for (const w of t.ways) line(out.cls[w.cls] as Path2D, w.p)
  plates.set(t, out)
  return out
}
const home = new WeakMap<Town, string>()
/** The flat ground around a town: the colour of its state, thinned with paper. */
export function groundOf(g: G, t: Town | undefined, c: Ink): string {
  if (c.night) return '#10163a'
  if (!t) return c.blank
  const had = home.get(t)
  if (had) return had
  const [x, y] = project(...t.at)
  g.save()
  g.setTransform(1, 0, 0, 1, 0, 0)
  const id = Object.entries(INDIA.states).find(([i, s]) => g.isPointInPath(shape(i, s.d), x, y))?.[0] as StateCode | undefined
  g.restore()
  const tint = id ? `color-mix(in oklab, ${STATES[id].inks.land} 34%, ${PAPER})` : PAPER
  home.set(t, tint)
  return tint
}

/** Real streets, from OpenStreetMap, packed in the trip so they open without signal. `g` is in map units. */
export function town(g: G, t: Town, v: View, c: Ink, seen: number) {
  const p = platesOf(t)
  const [ox, oy] = project(...t.at)
  const u = unitsPerKm(t.at[0]) / 1000
  /** Pixels in one metre. */
  const s = v.k * u
  const night = c.night
  g.save()
  g.translate(ox, oy)
  g.scale(u, u)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.globalAlpha = seen
  g.fillStyle = night ? '#1b2352' : PAPER
  // The paper ends softly: outside of it only the main roads are drawn.
  g.shadowColor = g.fillStyle
  g.shadowBlur = s > 0.05 ? 60 : 0
  g.fill(p.patch)
  g.shadowBlur = 0
  g.shadowColor = 'transparent'
  g.globalAlpha = 1
  g.fillStyle = night ? '#20493f' : '#cfe2a6'
  g.fill(p.park)
  g.fillStyle = night ? '#17457f' : '#9ad2e2'
  g.fill(p.water)
  if (s > 0.1) {
    g.strokeStyle = night ? '#2a62a8' : '#4f9db5'
    g.lineWidth = 1 / s
    g.stroke(p.water)
  }
  const wide = [0, 17, 14, 10, 6.5, 3.2]
  const least = s > 0.1 ? [0, 5.2, 4.6, 3.2, 1.7, 1] : s > 0.03 ? [0, 2.8, 2.2, 1.1, 0.7, 0.4] : [0, 1.8, 1.3, 0.7, 0, 0]
  const show = s > 0.055 ? 5 : s > 0.02 ? 4 : s > 0.012 ? 3 : 2
  const w = (cls: number) => Math.max((wide[cls] as number) * s, least[cls] as number) / s
  const edge = s > 0.1 ? 2.2 / s : s > 0.03 ? 1.2 / s : 0
  g.strokeStyle = night ? '#0a0f2b' : 'rgba(31,18,48,.42)'
  if (edge)
    for (let cls = show; cls > 0; cls--) {
      g.lineWidth = w(cls) + edge
      g.stroke(p.cls[cls] as Path2D)
    }
  const fill = night
    ? ['', '#a3add9', '#98a2d2', '#7680b6', '#525d99', '#434d86']
    : ['', '#ffb83f', '#ffc55a', '#fff0b8', '#ffffff', '#f6ecdc']
  // A thin line without an edge needs a darker ink to be seen on paper.
  const thin = night
    ? ['', '#8d97c9', '#8d97c9', '#626ca3', '#465089', '#3a447a']
    : ['', '#d98a1f', '#d98a1f', '#b59a86', '#c5b3a4', '#d5c7b8']
  for (let cls = show; cls > 0; cls--) {
    g.lineWidth = w(cls)
    g.strokeStyle = (edge ? fill : thin)[cls] as string
    g.stroke(p.cls[cls] as Path2D)
  }
  // The railway: a dark line with white sleepers, as on every printed map of India.
  if (s > 0.012) {
    const r = Math.max(1.2, Math.min(4, 5 * s)) / s
    g.lineCap = 'butt'
    g.globalAlpha = s > 0.07 ? 1 : 0.55
    g.strokeStyle = night ? '#aab3dc' : c.key
    g.lineWidth = r
    g.stroke(p.cls[0] as Path2D)
    if (s > 0.06) {
      g.strokeStyle = night ? '#1b2352' : PAPER
      g.lineWidth = r * 0.5
      g.setLineDash([9 / s, 9 / s])
      g.stroke(p.cls[0] as Path2D)
      g.setLineDash([])
    }
    g.globalAlpha = 1
  }
  g.restore()
}

// ---------- marks and words, in screen pixels ----------

export const font = (size: number, weight: number) => `${weight} ${size}px Anek, system-ui, sans-serif`
const signs = new Map<string, Path2D>()
const glyph = (g: G, id: string, x: number, y: number, size: number, color: string) => {
  let p = signs.get(id)
  if (!p) {
    p = new Path2D(GLYPH[id] ?? '')
    signs.set(id, p)
  }
  g.save()
  g.translate(x - size / 2, y - size / 2)
  g.scale(size / 24, size / 24)
  g.fillStyle = color
  g.fill(p, 'evenodd')
  g.restore()
}
const plate = (g: G, x: number, y: number, w: number, h: number, r: number, fill: string, line: string, thick: number) => {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fillStyle = fill
  g.fill()
  if (thick) {
    g.lineWidth = thick
    g.strokeStyle = line
    g.stroke()
  }
}
const say = (g: G, t: Thing, dx: number, dy: number, color: string, halo: string | null, pad = 0, shift = 0) => {
  if (!t.words || !t.lines) return
  let y = t.words[1] + dy + pad * 0.7
  g.lineJoin = 'round'
  for (const l of t.lines) {
    g.font = font(l.size, l.weight)
    y += l.size * 1.18
    const x = t.words[0] + dx + pad + shift
    // Words left of a mark lean towards it.
    const right = !pad && t.words[0] + t.words[2] <= t.box[0] + 1
    g.textAlign = right ? 'right' : 'left'
    const at = right ? t.words[0] + dx + t.words[2] : x
    if (halo) {
      g.lineWidth = 4.5
      g.strokeStyle = halo
      g.strokeText(l.text, at, y - l.size * 0.27)
    }
    g.fillStyle = color
    g.fillText(l.text, at, y - l.size * 0.27)
  }
  g.textAlign = 'left'
}

/** The soft circle of tonight: an area, never a house. */
export function soft(g: G, x: number, y: number, r: number, c: Ink) {
  const f = g.createRadialGradient(x, y, r * 0.2, x, y, r)
  const a = c.night
    ? ['rgba(255,179,26,.42)', 'rgba(255,179,26,.26)', 'rgba(255,179,26,0)']
    : ['rgba(221,58,16,.34)', 'rgba(221,58,16,.22)', 'rgba(221,58,16,0)']
  f.addColorStop(0, a[0] as string)
  f.addColorStop(0.68, a[1] as string)
  f.addColorStop(1, a[2] as string)
  g.beginPath()
  g.arc(x, y, r, 0, 7)
  g.fillStyle = f
  g.fill()
}

/** The way on foot. Known streets are a full line, a guess is only a row of dashes with an arrow. */
export function way(g: G, p: number[], known: boolean, c: Ink) {
  if (p.length < 4) return
  const line = () => {
    g.beginPath()
    for (let i = 0; i < p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](p[i] as number, p[i + 1] as number)
  }
  g.save()
  g.lineJoin = 'round'
  g.lineCap = 'round'
  line()
  g.strokeStyle = c.night ? '#0a0f2b' : '#fff'
  g.lineWidth = known ? 10 : 7
  if (!known) g.setLineDash([9, 11])
  g.stroke()
  line()
  g.strokeStyle = c.way
  g.lineWidth = known ? 5.5 : 3.6
  g.stroke()
  g.setLineDash([])
  g.restore()
}

export function streets(g: G, l: Laid, dx: number, dy: number, c: Ink) {
  g.textAlign = 'center'
  g.lineJoin = 'round'
  for (const s of l.streets) {
    g.save()
    g.translate(s.x + dx, s.y + dy)
    g.rotate(s.turn)
    g.font = font(s.size, s.main ? 700 : 600)
    g.lineWidth = 4.5
    g.strokeStyle = c.night ? '#131a40' : s.main ? '#ffe3a8' : '#fffaf0'
    g.strokeText(s.text, 0, s.size * 0.33)
    g.fillStyle = c.night ? '#e6e3f6' : '#43305c'
    g.fillText(s.text, 0, s.size * 0.33)
    g.restore()
  }
  g.textAlign = 'left'
}

/** Draws one thing. `S` says where its point is now. */
export function thing(g: G, t: Thing, S: (x: number, y: number) => [number, number], c: Ink) {
  const [px, py] = t.look === 'edge' ? [t.x, t.y] : S(...t.at)
  const [dx, dy] = [px - t.x, py - t.y]
  const [bx, by] = [t.box[0] + dx, t.box[1] + dy]
  const mx = bx + t.box[2] / 2
  const my = by + t.box[3] / 2
  const text = c.night ? '#fdf0d0' : c.key
  const stem = () => {
    if (Math.hypot(mx - px, my - py) < 6) return
    g.beginPath()
    g.moveTo(px, py)
    g.lineTo(mx, my)
    g.strokeStyle = c.night ? '#fdf0d0' : c.key
    g.lineWidth = 2
    g.stroke()
    g.beginPath()
    g.arc(px, py, 3.5, 0, 7)
    g.fillStyle = c.night ? '#fdf0d0' : c.key
    g.fill()
  }
  if (t.look === 'you') walker(g, px, py, c.night ? '#fdf0d0' : c.key, c.mark)
  else if (t.look === 'bed') {
    stem()
    plate(g, bx, by, t.box[2], t.box[3], 7, c.way, c.night ? '#0a0f2b' : '#fff', 2.5)
    glyph(g, 'bed', mx, my, t.size * 0.68, c.night ? '#1a0f08' : '#fff')
    say(g, t, dx, dy, text, c.halo)
  } else if (t.look === 'board') {
    // Every station of India has its name in black on a yellow board.
    if (t.words) {
      const [x, y, w, h] = [t.words[0] + dx, t.words[1] + dy, t.words[2], t.words[3]]
      g.beginPath()
      g.moveTo(px, py)
      g.lineTo(Math.min(Math.max(px, x + 8), x + w - 8), Math.min(Math.max(py, y + 8), y + h - 8))
      g.strokeStyle = '#1f1230'
      g.lineWidth = 3
      g.stroke()
      plate(g, x + 1, y + 1, w - 2, h - 2, 4, '#ffd21f', '#1f1230', t.strong ? 2.5 : 1.8)
      const s = Math.min(24, (h - 8) * 0.8, (20 * (t.lines?.[0]?.size ?? 14)) / 14)
      glyph(g, t.glyph ?? 'train', x + 7 + s / 2, y + h / 2, s, '#1f1230')
      const all = (t.lines ?? []).reduce((n, l) => n + l.size * 1.18, 0)
      let ty = y + (h - all) / 2
      for (const l of t.lines ?? []) {
        g.font = font(l.size, l.weight)
        ty += l.size * 1.18
        g.fillStyle = '#1f1230'
        g.fillText(l.text, x + 13 + s, ty - l.size * 0.27)
      }
    }
    g.beginPath()
    g.arc(px, py, 5.5, 0, 7)
    g.fillStyle = '#ffd21f'
    g.fill()
    g.lineWidth = 3
    g.strokeStyle = '#1f1230'
    g.stroke()
  } else if (t.look === 'pin') {
    stem()
    const own = SIGN[t.goal?.need ?? '']
    const paper = own?.paper ?? (t.glyph === 'eat' ? '#12804a' : c.night ? '#fdf0d0' : c.key)
    const on = own?.ink ?? (t.glyph === 'eat' ? '#fff' : c.night ? '#1a0f08' : '#ffd79a')
    g.globalAlpha = t.past ? 0.6 : 1
    g.beginPath()
    g.arc(mx, my, t.size / 2, 0, 7)
    g.fillStyle = paper
    g.fill()
    g.lineWidth = 2
    g.strokeStyle = c.night ? '#0a0f2b' : '#fff'
    g.stroke()
    glyph(g, t.glyph ?? 'step', mx, my, t.size * 0.62, on)
    g.globalAlpha = 1
    say(g, t, dx, dy, text, c.halo)
  } else if (t.look === 'sign') {
    const s = SIGN[t.kind ?? '']
    if (!s) return
    plate(g, bx, by, t.box[2], t.box[3], t.strong ? 6 : 4.5, s.paper, c.night ? '#0a0f2b' : '#fff', t.strong ? 2 : 1.4)
    glyph(g, s.glyph, mx, my, t.size * 0.7, s.ink)
    say(g, t, dx, dy, text, c.halo)
  } else if (t.look === 'land') {
    const l = LAND[t.kind ?? '']
    if (!l) return
    const color = c.night ? l.night : l.day
    glyph(g, l.glyph, mx, my, t.size, color)
    say(g, t, dx, dy, color, c.halo)
  } else if (t.look === 'edge') {
    const h = t.box[3]
    plate(g, bx, by, t.box[2], h, h / 2, c.night ? '#fdf0d0' : c.key, c.night ? '#0a0f2b' : '#fff', 2)
    const on = c.night ? '#1a0f08' : '#fff'
    g.save()
    g.translate(bx + h / 2 + 2, my)
    g.rotate(t.turn ?? 0)
    g.beginPath()
    g.moveTo(9, 0)
    g.lineTo(-4, -7)
    g.lineTo(-1, 0)
    g.lineTo(-4, 7)
    g.closePath()
    g.fillStyle = on
    g.fill()
    g.restore()
    const l = t.lines?.[0]
    if (l) {
      g.font = font(l.size, l.weight)
      g.fillStyle = on
      g.fillText(l.text, bx + h / 2 + 16, my + l.size * 0.34)
    }
  }
}

const BODY = [
  'M41 78 L52 78 L46 105 L36 104 Z M36.4 101 L45.6 102 L39 127 L31 126 Z M31 122 L39 124 L38 132 L21 132 Q22 127 31 126 Z',
  'M46 78 L56 78 L62 103 L53 106 Z M53.5 101 L62 101 L74 125 L66 129 Z M66 124 L74 122 L82 128 L70 134 Z',
  'M60 36 Q79 34 80 53 Q81 74 65 76 L56 74 Z M39 38 Q50 31 62 37 L61 62 L64 86 Q50 92 37 85 L41 60 Z M43 30 L55 30 L56 41 L43 41 Z',
  'M37 21 Q36 9 48 8 Q60 8 60 20 Q60 32 49 33 Q40 33 39 27 L34.5 25.5 Z M33 14 Q47 0 62 11 L66 16 L58 18 Q46 13 36 19 Z',
  'M43 41 Q50 39 51 46 L42 64 L25 63 L25 56 L37 56 Z M23.5 34 L27 33.4 L17.4 133 L14 133 Z',
]
let body: Path2D | null = null
/** The same walker as everywhere, standing on the spot, with a halo so he is found at a glance. */
export function walker(g: G, x: number, y: number, ink: string, mark: string) {
  body ??= new Path2D(BODY.join(' '))
  g.save()
  g.translate(x, y)
  g.beginPath()
  g.arc(0, 0, 7, 0, 7)
  g.fillStyle = mark
  g.fill()
  g.lineWidth = 2
  g.strokeStyle = ink
  g.stroke()
  g.scale(-0.34, 0.34)
  g.translate(-46, -136)
  g.lineWidth = 14
  g.lineJoin = 'round'
  g.strokeStyle = PAPER
  g.stroke(body)
  g.fillStyle = '#1f1230'
  g.fill(body)
  g.restore()
}
