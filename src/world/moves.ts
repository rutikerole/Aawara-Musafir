import land from '../data/land.json'

/** Does he walk here, or does he hold still? Asked before the heavy half of the world is sent for. */
export function canMove(): boolean {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false
  try {
    const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    if (!g) return false
    g.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
/** Heights from the satellites, the part for one place only. Sent for together with the walk, not after it. */
const asked = new Map<string, Promise<Uint8Array>>()
export function heights(code: string): Promise<Uint8Array> {
  const size = land.cols * land.rows
  const at = land.codes.indexOf(code) * size
  let p = asked.get(code)
  if (!p) {
    p = fetch('/land.bin', { headers: { Range: `bytes=${at}-${at + size - 1}` } })
      .then((r) => r.arrayBuffer())
      .then((b) => new Uint8Array(b))
    p.catch(() => asked.delete(code))
    asked.set(code, p)
  }
  return p
}
export const chosenStill = () => {
  try {
    return localStorage.getItem('aw.still') === '1'
  } catch {
    return false
  }
}

/** The first paint lies over everything until something better is really there. */
const boot = () => document.getElementById('boot')
const early = () => (window as { __boot?: { show: () => void; hide: () => void } }).__boot
export const flatPrint = {
  /** True when the line was slow and the flat print of the place is on the screen already. */
  get shown() {
    return Boolean(boot()?.classList.contains('on'))
  },
  /** The match takes over: a quick line never shows the flat print. */
  under() {
    early()?.hide()
    boot()?.classList.add('under')
  },
  show() {
    boot()?.classList.remove('under')
    early()?.show()
  },
  open() {
    boot()?.classList.add('open')
    setTimeout(() => boot()?.remove(), 850)
  },
  gone() {
    early()?.hide()
    boot()?.remove()
  },
}
