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
  let p = asked.get(code)
  if (!p) {
    // A file of its own for every place: not every server hands out a piece of a large one.
    p = fetch(`/land/${code}.bin`)
      .then((r) => (r.ok ? r.arrayBuffer() : new ArrayBuffer(0)))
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
const early = () =>
  (window as { __boot?: { show: () => void; hide: () => void; moved: boolean; at: () => number; go: (n: number) => void } }).__boot
/** The walk has taken over: whatever still fades out on top has no say any more. */
let over = false
export const flatPrint = {
  /** True when the line was slow and the flat print of the place is on the screen already. */
  get shown() {
    return !over && Boolean(boot()?.classList.contains('on'))
  },
  /** True when somebody has turned the prints already, while the walk was still on its way. */
  get moved() {
    return Boolean(this.shown && early()?.moved)
  },
  /** Which state's print lies on top, while one does. */
  get at() {
    return this.shown ? (early()?.at() ?? 0) : -1
  },
  /** Lays another state's print on top. */
  go(n: number) {
    early()?.go(n)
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
  /** The walk is under it now, and the page belongs to him. */
  still() {
    over = true
    early()?.hide()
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
