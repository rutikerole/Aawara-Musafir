/** A photo as the permit forms want it: 35 by 45 millimetres, and a file of 20 to 50 KB. */
export const FORM = { w: 413, h: 531, least: 21_000, most: 48_000 }

export interface Cut {
  /** 1 is as much of the picture as the shape allows. */
  near: number
  /** Where the middle lies, from 0 to 1 of what can still be moved. */
  x: number
  y: number
}

/** The piece of the picture that goes into the form, in its own pixels. */
export function piece(w: number, h: number, c: Cut) {
  const k = Math.min(w / FORM.w, h / FORM.h) / c.near
  const [sw, sh] = [FORM.w * k, FORM.h * k]
  return { x: (w - sw) * c.x, y: (h - sh) * c.y, w: sw, h: sh }
}

/** The best quality that is still small enough. A very plain picture is made larger until the file is big enough. */
export async function fitting(make: (quality: number, scale: number) => Promise<Blob | null>): Promise<Blob | null> {
  for (const scale of [1, 1.5, 2, 3]) {
    let best: Blob | null = null
    for (let q = 0.96; q > 0.2; q -= 0.06) {
      const b = await make(q, scale)
      if (b && b.size <= FORM.most) {
        best = b
        break
      }
    }
    if (best && best.size >= FORM.least) return best
    if (!best) return null
  }
  return null
}

export function paint(cv: HTMLCanvasElement, img: ImageBitmap, c: Cut, scale = 1) {
  cv.width = Math.round(FORM.w * scale)
  cv.height = Math.round(FORM.h * scale)
  const g = cv.getContext('2d')
  if (!g) return false
  const p = piece(img.width, img.height, c)
  g.fillStyle = '#fff'
  g.fillRect(0, 0, cv.width, cv.height)
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, p.x, p.y, p.w, p.h, 0, 0, cv.width, cv.height)
  return true
}
