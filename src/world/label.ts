import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'

const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image()
    i.onload = () => ok(i)
    i.onerror = no
    i.src = src
  })
/** A matchbox label at sticker size, made on the phone, ready to send. */
export async function makeLabel(c: StateCode): Promise<File> {
  const s = STATES[c]
  const [img] = await Promise.all([
    load(`/prints/${c}.webp`),
    document.fonts.load(`800 120px Own`, s.own),
    document.fonts.load('120px Yatra', 'Aawara'),
  ])
  const W = 1080
  const H = 1440
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const g = cv.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = '#fff6df'
  g.fillRect(0, 0, W, H)
  const m = 44
  const ph = 1100
  const k = Math.max((W - m * 2) / img.width, ph / img.height)
  g.save()
  g.beginPath()
  g.rect(m, m, W - m * 2, ph)
  g.clip()
  g.drawImage(img, m + (W - m * 2 - img.width * k) / 2, m + (ph - img.height * k) * 0.6, img.width * k, img.height * k)
  g.restore()
  g.strokeStyle = s.inks.key
  g.lineWidth = 10
  g.strokeRect(m, m, W - m * 2, ph)
  g.fillStyle = s.inks.key
  g.textBaseline = 'alphabetic'
  let size = 150
  do {
    size -= 4
    g.font = `800 ${size}px Own, Anek, system-ui`
  } while (g.measureText(s.own).width > W - m * 2 - 20 && size > 50)
  g.fillText(s.own, m, 1290)
  g.font = '44px Yatra, Anek, system-ui'
  g.fillText(s.own === s.name ? 'Aawara Traveller' : `${s.name}   Aawara Traveller`, m, 1378)
  g.fillStyle = s.inks.hot
  g.fillRect(W - m - 150, 1352, 150, 26)
  const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.92))
  if (!b) throw new Error('The label could not be made.')
  return new File([b], `aawara-${s.name.toLowerCase().replace(/\s+/g, '-')}.jpg`, { type: 'image/jpeg' })
}
