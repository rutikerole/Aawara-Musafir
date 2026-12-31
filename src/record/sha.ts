/** SHA-256 and CRC-32 counted a piece at a time, so that a film of half a gigabyte never sits in the memory of the phone. */
const K = new Uint32Array(64)
{
  // The first 32 bits of the fractional parts of the cube roots of the first 64 primes.
  let n = 0
  for (let p = 2; n < 64; p++) {
    let prime = true
    for (let d = 2; d * d <= p; d++) if (p % d === 0) prime = false
    if (prime) K[n++] = (Math.cbrt(p) % 1) * 2 ** 32
  }
}
export class Sha256 {
  private h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19])
  private w = new Uint32Array(64)
  private rest = new Uint8Array(64)
  private have = 0
  private size = 0

  private block(b: Uint8Array, at: number) {
    const { w, h } = this
    for (let i = 0; i < 16; i++, at += 4)
      w[i] = ((b[at] as number) << 24) | ((b[at + 1] as number) << 16) | ((b[at + 2] as number) << 8) | (b[at + 3] as number)
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15] as number
      const y = w[i - 2] as number
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)
      w[i] = ((w[i - 16] as number) + s0 + (w[i - 7] as number) + s1) | 0
    }
    let [a, b1, c, d, e, f, g, i7] = h as unknown as [number, number, number, number, number, number, number, number]
    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const t1 = (i7 + s1 + ((e & f) ^ (~e & g)) + (K[i] as number) + (w[i] as number)) | 0
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const t2 = (s0 + ((a & b1) ^ (a & c) ^ (b1 & c))) | 0
      i7 = g
      g = f
      f = e
      e = (d + t1) | 0
      d = c
      c = b1
      b1 = a
      a = (t1 + t2) | 0
    }
    const add = [a, b1, c, d, e, f, g, i7]
    for (let i = 0; i < 8; i++) h[i] = ((h[i] as number) + (add[i] as number)) | 0
  }
  add(b: Uint8Array): this {
    this.size += b.length
    let at = 0
    if (this.have) {
      const n = Math.min(64 - this.have, b.length)
      this.rest.set(b.subarray(0, n), this.have)
      this.have += n
      at = n
      if (this.have < 64) return this
      this.block(this.rest, 0)
      this.have = 0
    }
    for (; at + 64 <= b.length; at += 64) this.block(b, at)
    this.rest.set(b.subarray(at))
    this.have = b.length - at
    return this
  }
  hex(): string {
    const bits = this.size * 8
    const end = new Uint8Array(this.have < 56 ? 64 - this.have : 128 - this.have)
    end[0] = 0x80
    new DataView(end.buffer).setUint32(end.length - 8, Math.floor(bits / 2 ** 32))
    new DataView(end.buffer).setUint32(end.length - 4, bits >>> 0)
    this.add(end)
    return [...this.h].map((x) => x.toString(16).padStart(8, '0')).join('')
  }
}

const TABLE = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
/** Goes on from the last value; the first one is 0. */
export function crc32(b: Uint8Array, before = 0): number {
  let c = ~before
  for (let i = 0; i < b.length; i++) c = (TABLE[(c ^ (b[i] as number)) & 255] as number) ^ (c >>> 8)
  return ~c >>> 0
}

const PIECE = 2 * 1024 * 1024
/** Reads a file from front to back, one piece at a time, and lets the screen breathe between two pieces. */
export async function* pieces(blob: Blob): AsyncGenerator<Uint8Array> {
  for (let at = 0; at < blob.size; at += PIECE) yield new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer())
}
export async function shaOf(blob: Blob): Promise<string> {
  const h = new Sha256()
  for await (const p of pieces(blob)) h.add(p)
  return h.hex()
}
export async function crcOf(blob: Blob): Promise<number> {
  let c = 0
  for await (const p of pieces(blob)) c = crc32(p, c)
  return c
}
