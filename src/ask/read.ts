import { CannotRead, linesIn, type Tell } from '../journey/files'
import type { Line } from './types'

/** A picture he shows, made upright and small enough, and every word on it with its place. All of it happens on this phone. */
export interface Shot {
  /** At most 1600 pixels. This one is shown, and this one could be sent. */
  canvas: HTMLCanvasElement
  /** In pixels of `canvas`. Empty: nothing could be read. */
  lines: Line[]
  /** A file with words in it, such as a PDF from a shop: nothing had to be guessed. */
  sharp: boolean
}
export const EDGE = 1600

/** Draws what he chose. A PDF shows its first page. */
export async function open(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new CannotRead('This phone cannot open this kind of picture. Make a screenshot of it and show me that.')
  })
  const k = Math.min(1, EDGE / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * k))
  c.height = Math.max(1, Math.round(bmp.height * k))
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.imageSmoothingQuality = 'high'
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c
}
export async function read(file: File, tell: Tell, signal: AbortSignal): Promise<Shot> {
  return linesIn(file, open, tell, signal)
}

/** What covers a place on the picture: whole, black, and part of the picture itself, so nobody can lift it off. */
export function cover(
  from: HTMLCanvasElement,
  boxes: { x: number; y: number; w: number; h: number }[],
  rubs: number[][] = [],
  /** If given, all of it is black but these places. */
  open?: { x: number; y: number; w: number; h: number }[],
): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = from.width
  c.height = from.height
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = '#14081f'
  if (open) {
    g.fillRect(0, 0, c.width, c.height)
    for (const o of open) {
      const [x, y] = [Math.max(0, Math.floor(o.x)), Math.max(0, Math.floor(o.y))]
      const [w, h] = [Math.min(c.width - x, Math.ceil(o.w)), Math.min(c.height - y, Math.ceil(o.h))]
      if (w > 0 && h > 0) g.drawImage(from, x, y, w, h, x, y, w, h)
    }
  } else g.drawImage(from, 0, 0)
  for (const b of boxes) g.fillRect(b.x, b.y, b.w, b.h)
  g.strokeStyle = '#14081f'
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.lineWidth = Math.max(18, Math.max(c.width, c.height) / 34)
  for (const r of rubs) {
    g.beginPath()
    g.moveTo(r[0] as number, r[1] as number)
    for (let i = 2; i < r.length; i += 2) g.lineTo(r[i] as number, r[i + 1] as number)
    if (r.length === 2) g.lineTo((r[0] as number) + 0.1, r[1] as number)
    g.stroke()
  }
  return c
}
/** A new JPEG made from the pixels alone. Place, time and name of the camera stay behind with the file. */
export const jpeg = (c: HTMLCanvasElement): Promise<string> =>
  new Promise((ok, no) =>
    c.toBlob(
      (b) => {
        if (!b) return no(new Error('no picture'))
        const r = new FileReader()
        r.onload = () => ok(String(r.result).split(',')[1] ?? '')
        r.onerror = () => no(r.error)
        r.readAsDataURL(b)
      },
      'image/jpeg',
      0.82,
    ),
  )
