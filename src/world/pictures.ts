import { LinearFilter, Texture } from 'three'
import type { PhotoRef } from './engine'

interface Need {
  ref: PhotoRef
  sharp: boolean
}
interface Kept {
  tex: Texture
  sharp: boolean
}
const small = (r: PhotoRef) => r.url.replace('-l.webp', '-s.webp')

let helper: Worker | null | undefined
let asked = 0
const waiting = new Map<number, (img: ImageBitmap | null) => void>()
const ask = (blob: Blob, w: number, h: number) =>
  new Promise<ImageBitmap | null>((ok) => {
    if (helper === undefined) {
      try {
        helper = new Worker(new URL('./unpack.ts', import.meta.url), { type: 'module' })
        helper.onmessage = (e: MessageEvent<{ id: number; img: ImageBitmap | null }>) => {
          waiting.get(e.data.id)?.(e.data.img)
          waiting.delete(e.data.id)
        }
        helper.onerror = () => {
          helper = null
          for (const f of waiting.values()) f(null)
          waiting.clear()
        }
      } catch {
        helper = null
      }
    }
    if (!helper) return ok(null)
    waiting.set(++asked, ok)
    helper.postMessage({ id: asked, blob, w, h })
  })
/** Unpacked away from the main thread, no larger than the screen can show, so a picture never costs a step. */
async function unpack(blob: Blob, ref: PhotoRef, rows: number): Promise<ImageBitmap | HTMLImageElement> {
  const h = Math.min(ref.h, Math.round(rows))
  const img = await ask(blob, Math.round((h * ref.w) / ref.h), h)
  if (img) return img
  // Older phones open it the old way.
  const old = new Image()
  old.src = URL.createObjectURL(blob)
  await old.decode()
  return old
}

/**
 * The photographs of the walk. What he looks at now is fetched first, one at a time,
 * and a request for something he has left is dropped, so a thin line carries only what counts.
 */
export class Pictures {
  private kept = new Map<string, Kept>()
  private busy: { url: string; key: string; stop: AbortController } | null = null
  private came: { key: string; sharp: boolean; img: ImageBitmap | HTMLImageElement } | null = null
  private bad = new Map<string, number>()
  /** True once a small copy has come fast: only then are large ones worth asking for. */
  quick = false
  /** How many rows of the picture the screen can show. */
  rows = 1200

  get(ref: PhotoRef | undefined): Texture | null {
    return (ref && this.kept.get(ref.url)?.tex) ?? null
  }

  /** Called on every frame with what is needed, most urgent first. */
  want(list: Need[]) {
    const now = performance.now()
    let next: { url: string; key: string; ref: PhotoRef; sharp: boolean } | null = null
    const all = new Set<string>()
    for (const { ref, sharp } of list) {
      const have = this.kept.get(ref.url)
      const large = sharp && this.quick && ref.url.endsWith('-l.webp')
      const url = !have ? small(ref) : large && !have.sharp ? ref.url : ''
      if (!url || (this.bad.get(url) ?? 0) > now || this.came?.key === ref.url) continue
      all.add(url)
      next ??= { url, key: ref.url, ref, sharp: url === ref.url }
    }
    if (this.busy) {
      const first = next && next.key === list[0]?.ref.url && !next.sharp
      if (all.has(this.busy.url) && (!first || this.busy.url === next?.url)) return
      this.busy.stop.abort()
      this.busy = null
    }
    if (next && !this.came) this.fetch(next)
    if (this.kept.size > 5) {
      const old = [...this.kept.keys()].find((k) => !list.some((n) => n.ref.url === k))
      if (old) {
        this.kept.get(old)?.tex.dispose()
        this.kept.delete(old)
      }
    }
  }

  private async fetch(n: { url: string; key: string; ref: PhotoRef; sharp: boolean }) {
    const job = { url: n.url, key: n.key, stop: new AbortController() }
    this.busy = job
    const asked = performance.now()
    try {
      const r = await fetch(n.url, { signal: job.stop.signal, priority: 'high' })
      if (!r.ok) throw new Error(String(r.status))
      const b = await r.blob()
      if (!n.sharp) this.quick = performance.now() - asked < 700
      const img = await unpack(b, n.ref, this.rows)
      if (this.busy !== job) return
      this.came = { key: n.key, sharp: n.sharp, img }
    } catch {
      // Without signal only the small copy is on the phone, and it stays. Ask again a little later.
      if (this.busy === job) this.bad.set(n.url, performance.now() + 4000)
    } finally {
      if (this.busy === job) this.busy = null
    }
  }

  /** Hands one finished picture to the graphics chip. True if it did, so nothing else heavy shares that frame. */
  land(load: (t: Texture) => void): boolean {
    const c = this.came
    if (!c) return false
    this.came = null
    const tex = new Texture(c.img)
    tex.colorSpace = ''
    tex.generateMipmaps = false
    tex.minFilter = LinearFilter
    // The shader turns it the right way up: a bitmap cannot be flipped on the way to the chip.
    tex.flipY = false
    tex.needsUpdate = true
    load(tex)
    if ('close' in c.img) c.img.close()
    else URL.revokeObjectURL(c.img.src)
    this.kept.get(c.key)?.tex.dispose()
    this.kept.set(c.key, { tex, sharp: c.sharp })
    return true
  }

  dispose() {
    this.busy?.stop.abort()
    this.busy = null
    for (const k of this.kept.values()) k.tex.dispose()
    this.kept.clear()
  }
}
