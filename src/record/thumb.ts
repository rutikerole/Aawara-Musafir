import type { ProofRow } from '../core/shelf'

const small = async (src: CanvasImageSource, w: number, h: number, long = 640) => {
  if (!w || !h) return null
  const k = Math.min(1, long / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  const pen = c.getContext('2d')
  if (!pen) return null
  pen.drawImage(src, 0, 0, c.width, c.height)
  return new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.82))
}
/** Opens a film silently and waits until it has a picture to show. Null when this browser cannot play it. */
export function openFilm(blob: Blob, at = 0.4, patience = 7000): Promise<{ v: HTMLVideoElement; close: () => void } | null> {
  const v = document.createElement('video')
  const url = URL.createObjectURL(blob)
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  const close = () => {
    v.pause()
    v.removeAttribute('src')
    v.load()
    URL.revokeObjectURL(url)
  }
  return new Promise((ok) => {
    const no = () => {
      clearTimeout(late)
      close()
      ok(null)
    }
    const late = setTimeout(no, patience)
    v.onerror = no
    v.onloadeddata = () => {
      v.onseeked = () => {
        clearTimeout(late)
        ok({ v, close })
      }
      v.currentTime = Math.min(at, Number.isFinite(v.duration) ? v.duration / 2 : at)
    }
    v.src = url
  })
}
export async function thumbOf(blob: Blob, kind: ProofRow['kind']): Promise<Blob | null> {
  try {
    if (kind === 'photo') {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
      const out = await small(bmp, bmp.width, bmp.height)
      bmp.close()
      return out
    }
    const film = await openFilm(blob)
    if (!film) return null
    const out = await small(film.v, film.v.videoWidth, film.v.videoHeight)
    film.close()
    return out
  } catch {
    return null
  }
}
