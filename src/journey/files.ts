import type { Worker } from 'tesseract.js'
import { istDate } from '../core/clock'

/**
 * Takes the words out of whatever he has: a photo, a PDF, a Word file, a calendar, plain text.
 * All of it happens on this phone. Only the reading programme itself is fetched, from this same site.
 */
export type Tell = (done: number, say: string) => void
export interface Words {
  /** One text, or two tries at the same picture: whoever reads them takes the better one. */
  tries: string[]
  /** Read by eye, so letters can be wrong. */
  picture: boolean
  note?: string
}
/** Something we can say plainly. */
export class CannotRead extends Error {}

const PDF_PAGES = 6
const MOST = 30 * 1024 * 1024
const stop = (s: AbortSignal) => {
  if (s.aborted) throw new DOMException('Stopped', 'AbortError')
}
const needsSignal = () =>
  new CannotRead(
    navigator.onLine
      ? 'The part that reads pictures did not load. Try again, or type the places.'
      : 'There is no signal. The first photo or PDF needs it once, to fetch the part that reads. Your plan itself stays on this phone. Text works without a signal.',
  )

/** `enough` counts the places in a text: with too few, a picture is looked at a second time in another way. */
export async function wordsOf(file: File, enough: (text: string) => number, tell: Tell, signal: AbortSignal): Promise<Words> {
  if (!file.size) throw new CannotRead('This file is empty.')
  if (file.size > MOST) throw new CannotRead('This file is larger than 30 MB. Make a screenshot of the plan and add that.')
  const name = file.name.toLowerCase()
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const is = (...b: number[]) => b.every((x, i) => head[i] === x)
  if (is(0x25, 0x50, 0x44, 0x46) || file.type === 'application/pdf' || name.endsWith('.pdf')) return pdf(file, enough, tell, signal)
  if (is(0x50, 0x4b)) {
    if (!name.endsWith('.docx') && !file.type.includes('wordprocessingml'))
      throw new CannotRead('I cannot open this kind of file. Save it as PDF, or make a screenshot of it.')
    return { tries: [docx(await part(file, 'word/document.xml'))], picture: false }
  }
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/.test(name)) {
    const read = await reader(tell, signal, 0, 1)
    try {
      return { ...(await picture(file, enough, read)), picture: true }
    } finally {
      await read.end()
    }
  }
  const text = await file.text()
  if (text.includes('\u0000')) throw new CannotRead('I cannot open this kind of file. Save it as PDF, or make a screenshot of it.')
  if (text.startsWith('BEGIN:VCALENDAR')) return { tries: [calendar(text)], picture: false }
  if (/<(html|body|p|div|table)\b/i.test(text))
    return {
      tries: [
        new DOMParser().parseFromString(text.replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, '\n$&'), 'text/html').body.textContent ??
          '',
      ],
      picture: false,
    }
  return { tries: [text], picture: false }
}

/* ---------- pictures ---------- */
interface Reader {
  read: (c: HTMLCanvasElement, sparse: boolean) => Promise<string>
  /** How many looks there will be, so that the match burns evenly. */
  parts: (n: number) => void
  end: () => Promise<unknown>
}
type Tess = typeof import('tesseract.js')
async function reader(tell: Tell, signal: AbortSignal, from: number, to: number): Promise<Reader> {
  const at = (k: number, say: string) => tell(from + (to - from) * k, say)
  at(0.02, 'Fetching the part that reads')
  let lib: Tess
  try {
    const url = '/ocr/tesseract.js'
    const m = (await import(/* @vite-ignore */ url)) as Tess & { default?: Tess }
    lib = m.default ?? m
  } catch {
    throw needsSignal()
  }
  stop(signal)
  let part = 0
  let parts = 1
  let worker: Worker
  try {
    worker = await new Promise<Worker>((ok, no) => {
      // A worker that cannot start says so only here, and would otherwise never answer.
      lib
        .createWorker('eng', 1, {
          workerPath: '/ocr/worker.min.js',
          corePath: '/ocr',
          langPath: '/ocr',
          workerBlobURL: false,
          gzip: true,
          // The browser keeps the file itself. A second copy in a database of its own would only fill the phone.
          cacheMethod: 'none',
          errorHandler: no,
          logger: (m: { status: string; progress: number }) => {
            if (m.status === 'recognizing text') at(0.35 + (0.65 * (part + m.progress)) / parts, 'Reading')
            else at(0.05 + 0.28 * (m.status.includes('language') ? 0.5 + m.progress / 2 : m.progress / 2), 'Fetching the part that reads')
          },
        })
        .then(ok, no)
    })
  } catch {
    throw needsSignal()
  }
  const end = () => worker.terminate().catch(() => {})
  signal.addEventListener('abort', end, { once: true })
  if (signal.aborted) {
    await end()
    stop(signal)
  }
  return {
    parts: (n) => {
      parts = n
    },
    end,
    read: async (c, sparse) => {
      await worker.setParameters({
        tessedit_pageseg_mode: (sparse ? '11' : '3') as never,
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
        debug_file: '/dev/null',
      } as never)
      // He held the phone a little crooked: that is put straight first.
      const job = worker.recognize(c, { rotateAuto: !sparse })
      const out = await Promise.race([
        job,
        new Promise<never>((_, no) =>
          signal.addEventListener('abort', () => no(new DOMException('Stopped', 'AbortError')), { once: true }),
        ),
      ])
      part++
      return out.data.text
    },
  }
}

/** Grey, as large as reading needs, and with the full range from black to white. */
function prepare(src: CanvasImageSource, w: number, h: number, flip = false): HTMLCanvasElement {
  const long = Math.max(w, h)
  // Twice as large reads best, measured on lists, maps, screenshots and crooked photos.
  const k = Math.min(long < 900 ? 3 : 2, 2600 / long)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, 0, 0, c.width, c.height)
  const px = g.getImageData(0, 0, c.width, c.height)
  const d = px.data
  const count = new Uint32Array(256)
  let sum = 0
  for (let i = 0; i < d.length; i += 4) {
    const v = ((d[i] as number) * 77 + (d[i + 1] as number) * 151 + (d[i + 2] as number) * 28) >> 8
    d[i] = v
    count[v] = (count[v] as number) + 1
    sum += v
  }
  const n = d.length / 4
  const cut = (share: number) => {
    let a = 0
    for (let v = 0; v < 256; v++) {
      a += count[v] as number
      if (a >= n * share) return v
    }
    return 255
  }
  const lo = cut(0.001)
  const hi = Math.max(lo + 40, cut(0.999))
  // White letters on a dark ground are turned round.
  const dark = sum / n < 105 !== flip
  for (let i = 0; i < d.length; i += 4) {
    let v = Math.min(255, Math.max(0, (((d[i] as number) - lo) * 255) / (hi - lo)))
    if (dark) v = 255 - v
    d[i] = v
    d[i + 1] = v
    d[i + 2] = v
  }
  g.putImageData(px, 0, 0)
  return c
}
/** Twice: once as a page with lines and columns, once as words strewn over a map. Each sees what the other misses. */
async function twice(c: HTMLCanvasElement, read: Reader, enough: (t: string) => number): Promise<[string, string]> {
  const page = await read.read(c, false)
  enough(page)
  const strewn = await read.read(c, true)
  enough(strewn)
  return [page, strewn]
}
async function picture(file: Blob, enough: (t: string) => number, read: Reader): Promise<{ tries: string[] }> {
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(file)
  } catch {
    throw new CannotRead('This phone cannot open this kind of picture. Make a screenshot of it and add that.')
  }
  try {
    read.parts(2)
    return { tries: await twice(prepare(bmp, bmp.width, bmp.height), read, enough) }
  } finally {
    bmp.close()
  }
}

/* ---------- PDF ---------- */
type Pdf = typeof import('pdfjs-dist')
async function pdf(file: File, enough: (t: string) => number, tell: Tell, signal: AbortSignal): Promise<Words> {
  tell(0.05, 'Opening the PDF')
  let lib: Pdf
  try {
    const url = '/ocr/pdf.js'
    lib = (await import(/* @vite-ignore */ url)) as Pdf
  } catch {
    throw needsSignal()
  }
  lib.GlobalWorkerOptions.workerSrc = '/ocr/pdf.worker.js'
  const task = lib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    wasmUrl: '/ocr/wasm/',
    verbosity: 0,
    enableXfa: false,
  } as Parameters<Pdf['getDocument']>[0])
  try {
    let doc: Awaited<typeof task.promise>
    try {
      doc = await task.promise
    } catch (e) {
      if ((e as Error).name === 'PasswordException')
        throw new CannotRead('This PDF is locked with a password. Make a screenshot of the plan and add that.')
      if ((e as Error).name === 'InvalidPDFException')
        throw new CannotRead('This PDF is damaged. Make a screenshot of the plan and add that.')
      throw needsSignal()
    }
    stop(signal)
    const pages = Math.min(doc.numPages, 40)
    let text = ''
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i)
      const words = await page.getTextContent()
      for (const it of words.items) if ('str' in it) text += it.str + (it.hasEOL ? '\n' : '')
      text += '\n'
      page.cleanup()
      stop(signal)
      tell(0.1 + (0.3 * i) / pages, 'Reading the PDF')
    }
    if (text.replace(/[^\p{L}]/gu, '').length > 40 && enough(text) > 0) return { tries: [text], picture: false }
    // A scan: every page is a picture.
    const few = Math.min(doc.numPages, PDF_PAGES)
    const read = await reader(tell, signal, 0.4, 1)
    const seen = ['', '']
    const both = few <= 3
    try {
      read.parts(both ? few * 2 : few)
      for (let i = 1; i <= few; i++) {
        const page = await doc.getPage(i)
        const one = page.getViewport({ scale: 1 })
        const view = page.getViewport({ scale: Math.min(4, 2000 / Math.max(one.width, one.height)) })
        const c = document.createElement('canvas')
        c.width = Math.ceil(view.width)
        c.height = Math.ceil(view.height)
        await page.render({ canvas: c, viewport: view } as Parameters<typeof page.render>[0]).promise
        stop(signal)
        const grey = prepare(c, c.width, c.height)
        if (both) {
          const [a, b] = await twice(grey, read, enough)
          seen[0] += `${a}\n`
          seen[1] += `${b}\n`
        } else seen[0] += `${await read.read(grey, false)}\n`
        enough(seen[0] as string)
        c.width = 0
        page.cleanup()
      }
    } finally {
      await read.end()
    }
    return {
      tries: seen.filter(Boolean).map((x) => `${text}\n${x}`),
      picture: true,
      ...(doc.numPages > few ? { note: `This PDF has ${doc.numPages} scanned pages. I read the first ${few}.` } : {}),
    }
  } finally {
    await task.destroy().catch(() => {})
  }
}

/* ---------- Word and calendar ---------- */
/** One file out of a zip. Only as much of the format as a Word file uses. */
export async function part(file: Blob, want: string): Promise<string> {
  const bad = () => new CannotRead('This Word file cannot be opened. Save it as PDF and add that.')
  const buf = await file.arrayBuffer()
  const v = new DataView(buf)
  let e = buf.byteLength - 22
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw bad()
  let p = v.getUint32(e + 16, true)
  for (let n = v.getUint16(e + 10, true); n > 0 && p + 46 <= buf.byteLength; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) break
    const [way, size, name, extra, note, at] = [
      v.getUint16(p + 10, true),
      v.getUint32(p + 20, true),
      v.getUint16(p + 28, true),
      v.getUint16(p + 30, true),
      v.getUint16(p + 32, true),
      v.getUint32(p + 42, true),
    ]
    if (new TextDecoder().decode(new Uint8Array(buf, p + 46, name)) === want) {
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true)
      const raw = new Blob([new Uint8Array(buf, from, size)])
      if (way === 0) return raw.text()
      if (way !== 8) throw bad()
      const r = raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
      const out: Uint8Array<ArrayBuffer>[] = []
      let all = 0
      for (;;) {
        const { done, value } = await r.read()
        if (done) break
        all += value.byteLength
        // A small file that unfolds without end is no plan.
        if (all > 20 * 1024 * 1024) throw bad()
        out.push(value as Uint8Array<ArrayBuffer>)
      }
      return new Blob(out).text()
    }
    p += 46 + name + extra + note
  }
  throw bad()
}
export const docx = (xml: string) =>
  xml
    .replace(/<w:tab\/>/g, ' ')
    .replace(/<w:br[^>]*>|<\/w:p>/g, '\n')
    .replace(/<\/w:tc>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
/** A calendar as lines: the day, what it says, and where. */
export function calendar(ics: string): string {
  const un = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([\\;,])/g, '$1')
  return ics
    .replace(/\r?\n[ \t]/g, '')
    .split('BEGIN:VEVENT')
    .slice(1)
    .map((e) => {
      const get = (k: string) => un(e.match(new RegExp(`^${k}(?:;[^:\\n]*)?:(.*)$`, 'm'))?.[1]?.trim() ?? '')
      const at = get('DTSTART')
      const m = at.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)Z)?/)
      if (!m) return ''
      const day = m[4]
        ? istDate(Date.UTC(+(m[1] as string), +(m[2] as string) - 1, +(m[3] as string), +m[4], +(m[5] as string)))
        : `${m[1]}-${m[2]}-${m[3]}`
      return `${day} ${get('SUMMARY')}, ${get('LOCATION')}`
    })
    .filter(Boolean)
    .sort()
    .join('\n')
}
