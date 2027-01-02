/**
 * The part that reads pictures is too big for everybody to fetch, and useless if it is only fetched in the moment he stands before a board
 * without signal. So it comes quietly the first time he opens Ask with a network, and stays.
 */
/** Named after the version of tesseract.js, here and in sw.js. */
export const EYES = 'ocr-7.0.0'
const simd = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]
const relaxed = [
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11,
]
const can = (code: number[]) => {
  try {
    return WebAssembly.validate(new Uint8Array(code))
  } catch {
    return false
  }
}
/** The same choice as tesseract.js makes: what this phone can count with. */
const core = () => `/ocr/tesseract-core-${can(relaxed) ? 'relaxedsimd-' : can(simd) ? 'simd-' : ''}lstm.wasm.js`
export const eyes = () => ['/ocr/tesseract.js', '/ocr/worker.min.js', '/ocr/eng.traineddata.gz', core()]

const missing = async () => {
  const c = await caches.open(EYES)
  const have = await Promise.all(eyes().map((u) => c.match(u)))
  return eyes().filter((_, i) => !have[i])
}
/** True when a picture can be read without signal. */
export const seesAlone = () =>
  missing().then(
    (l) => !l.length,
    () => false,
  )
/** One file after the other, so that it never stands in the way of what he is doing. Breaks off without a word: the next visit goes on. */
export async function openEyes(signal: AbortSignal): Promise<void> {
  const line = (navigator as { connection?: { saveData?: boolean } }).connection
  if (!navigator.onLine || line?.saveData || !navigator.serviceWorker?.controller) return
  try {
    for (const u of await missing()) await (await fetch(u, { signal, priority: 'low' } as RequestInit)).arrayBuffer()
  } catch {
    /* no signal, or he went on */
  }
}
