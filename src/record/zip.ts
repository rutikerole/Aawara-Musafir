import { crcOf } from './sha'

/**
 * The smallest ZIP that every computer opens: files are stored as they are, not squeezed. Photographs and films are squeezed already.
 * Each file is read once to count it and is then only pointed at, so the whole box never sits in memory.
 */
export interface ZipFile {
  name: string
  blob: Blob
  /** Written into the ZIP as the time of the file, in IST. */
  at: number
}
/** The old ZIP format counts to 4 GB. Boxes stay well below. */
export const ZIP_LIMIT = 3.5e9
const IST = 5.5 * 3600_000

const dos = (ms: number): [number, number] => {
  const d = new Date(ms + IST)
  const y = Math.max(1980, d.getUTCFullYear())
  return [
    (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
    ((y - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  ]
}
const head = (size: number, fill: (v: DataView) => void, name: Uint8Array) => {
  const b = new Uint8Array(size + name.length)
  fill(new DataView(b.buffer))
  b.set(name, size)
  return b
}

export async function zip(files: ZipFile[], onFile: (n: number) => void = () => {}, stopped: () => boolean = () => false): Promise<Blob> {
  const parts: BlobPart[] = []
  const list: BlobPart[] = []
  let at = 0
  let listed = 0
  for (const [n, f] of files.entries()) {
    if (stopped()) throw new DOMException('Stopped', 'AbortError')
    onFile(n)
    const name = new TextEncoder().encode(f.name)
    const crc = await crcOf(f.blob)
    const [time, date] = dos(f.at)
    const common = (v: DataView, o: number) => {
      v.setUint16(o, 20, true) // version needed
      v.setUint16(o + 2, 0x0800, true) // names are UTF-8
      v.setUint16(o + 4, 0, true) // stored
      v.setUint16(o + 6, time, true)
      v.setUint16(o + 8, date, true)
      v.setUint32(o + 10, crc, true)
      v.setUint32(o + 14, f.blob.size, true)
      v.setUint32(o + 18, f.blob.size, true)
      v.setUint16(o + 22, name.length, true)
    }
    const local = head(
      30,
      (v) => {
        v.setUint32(0, 0x04034b50, true)
        common(v, 4)
      },
      name,
    )
    const start = at
    const entry = head(
      46,
      (v) => {
        v.setUint32(0, 0x02014b50, true)
        v.setUint16(4, 20, true)
        common(v, 6)
        v.setUint32(42, start, true)
      },
      name,
    )
    parts.push(local, f.blob)
    list.push(entry)
    at += local.length + f.blob.size
    listed += entry.length
    if (at + listed > 4.2e9) throw new Error('Too much for one box.')
  }
  onFile(files.length)
  const end = head(
    22,
    (v) => {
      v.setUint32(0, 0x06054b50, true)
      v.setUint16(8, files.length, true)
      v.setUint16(10, files.length, true)
      v.setUint32(12, listed, true)
      v.setUint32(16, at, true)
    },
    new Uint8Array(),
  )
  return new Blob([...parts, ...list, end], { type: 'application/zip' })
}

/** Deals the files into as few boxes as the format allows, never tearing one apart and keeping their order. */
export function deal<T extends { size: number }>(files: T[], limit = ZIP_LIMIT): T[][] {
  const out: T[][] = [[]]
  let room = limit
  for (const f of files) {
    if (f.size > room && (out.at(-1) as T[]).length) {
      out.push([])
      room = limit
    }
    ;(out.at(-1) as T[]).push(f)
    room -= f.size
  }
  return out
}
