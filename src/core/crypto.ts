const enc = new TextEncoder()
const dec = new TextDecoder()
type Bytes = Uint8Array<ArrayBuffer>

export const toB64u = (b: Uint8Array) => {
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const fromB64u = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n))
export async function sha256(data: Bytes | ArrayBuffer): Promise<string> {
  return toB64u(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
}

const importKey = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])

/** iv (12) + AES-256-GCM ciphertext. A wrong key or a changed byte fails loudly, never half-opens. */
export async function seal(raw: Bytes, data: Bytes): Promise<Bytes> {
  const iv = randomBytes(12)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(raw), data))
  const out = new Uint8Array(12 + ct.length)
  out.set(iv)
  out.set(ct, 12)
  return out
}
export async function unseal(raw: Bytes, box: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.slice(0, 12) }, await importKey(raw), box.slice(12)))
}

async function pipe(data: Bytes, t: CompressionStream | DecompressionStream): Promise<Bytes> {
  const body = new Response(data).body
  if (!body) throw new Error('no stream')
  return new Uint8Array(await new Response(body.pipeThrough(t as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer())
}
export const gzip = (b: Bytes) => pipe(b, new CompressionStream('gzip'))
export const gunzip = (b: Bytes) => pipe(b, new DecompressionStream('gzip'))
export const utf8 = (s: string): Bytes => enc.encode(s) as Bytes
export const text = (b: Uint8Array) => dec.decode(b)

// ---------- recovery code: 20 letters and digits you can copy onto paper ----------

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export function newRecoveryCode(): string {
  const s = Array.from(randomBytes(20), (b) => ALPHABET[b & 31]).join('')
  return s.replace(/(.{5})(?=.)/g, '$1-')
}
/** Forgives what handwriting does: O/0, I/L/1, spaces, dashes, lower case. */
export const cleanCode = (s: string) =>
  s
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/[^0-9A-Z]/g, '')
export async function keyFromCode(code: string, salt: Bytes): Promise<Bytes> {
  const base = await crypto.subtle.importKey('raw', utf8(cleanCode(code)), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200_000 }, base, 256))
}
