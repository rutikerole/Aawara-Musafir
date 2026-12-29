import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  type ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  type Vector4,
  WebGLRenderer,
} from 'three'
import { STATES } from '../atlas/states'
import { istToMs } from '../core/clock'
import type { StateCode } from '../core/types'
import land from '../data/land.json'
import { dice, Kit } from './kit'
import { PLACES } from './places'
import { INK, photoMaterial, printMaterial, setInks, shared, skyMaterial } from './print'
import { type Mover, SCENES, type SceneCtx, type SwarmPath } from './scenes'
import { SHOTS, type Shot, wayAt } from './shots'
import { sunAt } from './sun'
import { makeWalker, type WalkerRig } from './walker'
import { Weather } from './weather'

export const L = 64
/** Width of the dotted cut between two prints, in steps of his road. */
const SEAM = 2.2
/** Which part of a state's share of the scroll is what: walk in, look at photographs, walk out. */
export const PHOTO_FROM = 0.5
export const PHOTO_TO = 0.9
/**
 * Where he is in a state's stretch of road, 0..1. Brisk over the border, slow where the place opens up,
 * so its name lands together with the thing that makes it. `slow` is where he slows down.
 */
const walk = (u: number, { slow = 0.42, stay }: Shot) => {
  const end = stay ? Math.max(0.6, stay[2] + 0.012) : 0.6
  const rest = stay ? [stay[0], stay[2], stay[1], stay[2]] : []
  const line = [0, 0, 0.1, slow, ...rest, PHOTO_FROM, end, PHOTO_TO, end + 0.05, 1, 1]
  let k = 2
  while (k < line.length - 2 && u > (line[k] as number)) k += 2
  const [x0, y0, x1, y1] = line.slice(k - 2, k + 2) as [number, number, number, number]
  return y0 + ((u - x0) / (x1 - x0)) * (y1 - y0)
}
/** Screens a second when he walks by himself: about the same stride everywhere, and time to look at a photograph. */
export const stroll = (u: number) => (u < 0.1 || u > PHOTO_TO ? 0.115 : u < PHOTO_FROM ? 0.23 : 0.13)

export interface PhotoRef {
  url: string
  w: number
  h: number
  focal: [number, number]
  /** Where he stands in front of it: -1 left, 1 right, away from what the picture is about. */
  side: number
}
export interface EngineInput {
  order: StateCode[]
  photos: Partial<Record<StateCode, PhotoRef[]>>
  reduced: boolean
  onFail: () => void
}
interface Built {
  code: StateCode
  group: Group
  movers: { m: Object3D; f: Mover['path'] }[]
  swarms: { m: InstancedMesh; n: number; f: SwarmPath }[]
  ride: boolean
  dispose: () => void
}

const MIDNIGHT = istToMs('2027-01-14', '00:00')
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const POSE = new Matrix4()
const AT = new Vector3()
const BIG = new Vector3()
const SPIN = new Quaternion()
const UP = new Vector3(0, 1, 0)
const uv = <T>(m: Mesh<PlaneGeometry, ShaderMaterial>, name: string) => (m.material.uniforms[name] as { value: T }).value

export class Engine {
  private r: WebGLRenderer
  private scene = new Scene()
  private cam = new PerspectiveCamera(40, 1, 0.3, 260)
  private sky: Mesh<PlaneGeometry, ShaderMaterial>
  private photo: Mesh<PlaneGeometry, ShaderMaterial>
  private built = new Map<number, Built>()
  private heights: Uint8Array | null = null
  private walker: WalkerRig
  private weather: Weather
  private raf = 0
  private last = 0
  private pos = 0
  private goal = 0
  private stride = 0
  private was = new Vector2(1e9, 0)
  private sneezeAt = 0
  /** The part of the screen the words lie on, 0..1 from the left and from the top. The sun keeps clear of it. */
  words = { right: 0, bottom: 0 }
  private clear = { right: 0, bottom: 0 }
  /** True while it is dark where he stands. */
  night = false
  private speed = 0
  private print = 0
  private printing = false
  private dpr = 1
  private slow = 0
  private fast = 0
  private tex = new Map<string, Texture | 'loading'>()
  private sharp = new Set<string>()
  private quick = false
  private shown: Texture | null = null
  private dead = false
  private tilt = new Vector2()
  /** Reports where he is, for the words on top. */
  onFrame: (pos: number, photoOn: number, shot: number) => void = () => {}

  constructor(
    private canvas: HTMLCanvasElement,
    private input: EngineInput,
  ) {
    this.r = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power', alpha: false, stencil: false })
    this.r.outputColorSpace = SRGBColorSpace
    this.r.autoClear = false
    this.r.setClearColor(new Color('#0b1026'))
    canvas.addEventListener('webglcontextlost', this.lost)
    this.sky = new Mesh(new PlaneGeometry(2, 2), skyMaterial())
    this.sky.frustumCulled = false
    this.sky.renderOrder = -10
    this.photo = new Mesh(new PlaneGeometry(2, 2), photoMaterial())
    this.photo.frustumCulled = false
    this.photo.renderOrder = 100
    this.photo.visible = false
    this.walker = makeWalker()
    this.weather = new Weather()
    // The photograph and he are drawn once more on top: the real place opens behind him and he walks on in front of it.
    this.photo.layers.set(1)
    this.walker.group.traverse((o) => o.layers.enable(2))
    this.scene.add(this.sky, this.photo, this.walker.group, this.weather.points)
    const weak = (navigator.hardwareConcurrency ?? 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4
    this.dpr = Math.min(devicePixelRatio || 1, weak ? 1.25 : 1.75)
    this.resize()
    window.addEventListener('resize', this.resize)
    window.addEventListener('pointermove', this.point, { passive: true })
    document.addEventListener('visibilitychange', this.wake)
  }

  async start(pos: number, printIn: boolean) {
    this.pos = this.goal = pos
    this.print = printIn ? 0 : 1
    if (!this.heights) this.heights = new Uint8Array(await (await fetch('/land.bin')).arrayBuffer())
    if (this.dead) return
    this.ensure(true)
    this.last = performance.now()
    this.loop(this.last)
  }
  /** Lets the inks run: the world prints itself in, plate by plate. */
  printNow() {
    this.printing = true
  }
  /** A short re-inking when he turns up somewhere else at once. */
  printAgain() {
    this.print = 0.12
    this.printing = true
  }
  /** pos = state index + how far through that state (0..1). */
  to(pos: number, jump = false) {
    this.goal = clamp(pos, 0, this.input.order.length - 0.0001)
    if (jump) this.pos = this.goal
  }
  get at() {
    return this.pos
  }
  /** Where he is on the screen, in pixels. The tests use it to prove that no word ever covers him. */
  get him() {
    const b = new Box3().setFromObject(this.walker.figure)
    const v = new Vector3()
    const r = { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 }
    for (let k = 0; k < 8; k++) {
      v.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).project(this.cam)
      const x = (v.x * 0.5 + 0.5) * innerWidth
      const y = (0.5 - v.y * 0.5) * innerHeight
      r.left = Math.min(r.left, x)
      r.right = Math.max(r.right, x)
      r.top = Math.min(r.top, y)
      r.bottom = Math.max(r.bottom, y)
    }
    return r
  }

  private lost = (e: Event) => {
    e.preventDefault()
    this.input.onFail()
  }
  private point = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') this.tilt.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5)
  }
  private wake = () => {
    cancelAnimationFrame(this.raf)
    if (document.visibilityState === 'visible' && !this.dead && this.heights) {
      this.last = performance.now()
      this.raf = requestAnimationFrame(this.loop)
    }
  }
  private resize = () => {
    const w = this.canvas.clientWidth || innerWidth
    const h = this.canvas.clientHeight || innerHeight
    this.r.setPixelRatio(this.dpr)
    this.r.setSize(w, h, false)
    this.cam.aspect = w / h
    shared.uRes.value.set(w * this.dpr, h * this.dpr)
    shared.uPitch.value = Math.max(4.5, (Math.min(w, h) < 600 ? 5.2 : 6.4) * this.dpr)
  }

  private wrap = (i: number) => this.input.order[clamp(i, 0, this.input.order.length - 1)] as StateCode

  private terrain(code: StateCode): BufferGeometry {
    const p = PLACES[code]
    const { cols, rows, codes, range } = land as unknown as {
      cols: number
      rows: number
      codes: string[]
      range: Record<string, [number, number]>
    }
    const at = codes.indexOf(code) * cols * rows
    const [lo, hi] = range[code] ?? [0, 1]
    const H = this.heights as Uint8Array
    const h = (r: number, c: number) => lo + ((H[at + r * cols + c] ?? 0) / 255) * (hi - lo)
    let base = 0
    for (let c = 0; c < cols; c++) base += Math.min(h(0, c), h(3, c)) / cols
    const span = L * 2.5
    const perKm = span / p.wide
    const pos = new Float32Array(cols * rows * 3)
    const ink = new Float32Array(cols * rows)
    const sway = new Float32Array(cols * rows)
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        const x = (c / (cols - 1) - 0.5) * span
        const z = -30 - 125 * (r / (rows - 1)) ** 1.35
        const edge = 1 - smooth(L * 0.62, L * 1.2, Math.abs(x))
        const near = smooth(0, 7, r)
        const m = Math.max(0, h(r, c) - base)
        pos.set([x, (m / 1000) * perKm * p.lift * edge * near - 0.35 * (1 - near) - 0.05, z], i * 3)
        ink[i] = p.snowline && h(r, c) > p.snowline ? INK.paper : r > rows * 0.45 ? INK.deep : INK.land
      }
    const idx: number[] = []
    for (let r = 0; r < rows - 1; r++)
      for (let c = 0; c < cols - 1; c++)
        idx.push(r * cols + c, r * cols + c + 1, (r + 1) * cols + c, r * cols + c + 1, (r + 1) * cols + c + 1, (r + 1) * cols + c)
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('ink', new BufferAttribute(ink, 1))
    g.setAttribute('sway', new BufferAttribute(sway, 1))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }

  private make(i: number): Built {
    const code = this.wrap(i)
    const p = PLACES[code]
    const group = new Group()
    group.position.x = (i + 0.5) * L
    const mats: ShaderMaterial[] = []
    const geos: BufferGeometry[] = []
    const mat = (g = -1) => {
      const m = printMaterial({ ground: g })
      mats.push(m)
      return m
    }
    const solid = mat()
    const roam = mat()
    ;(roam.uniforms.uHome as { value: Vector2 }).value.set(i * L, (i + 1) * L)
    const mesh = (g: BufferGeometry, m: ShaderMaterial) => {
      geos.push(g)
      const o = new Mesh(g, m)
      group.add(o)
      return o
    }
    const k = new Kit()
    const movers: Built['movers'] = []
    const swarms: Built['swarms'] = []
    const rnd = dice(code.charCodeAt(0) * 971 + code.charCodeAt(1) * 31)
    let ride = false
    let glow: [number, number, number, number] | null = null
    let groundY = 0
    let groundInk: number = INK.land
    const ctx: SceneCtx = {
      L,
      rnd,
      inst: (make, at) => {
        const kk = new Kit()
        make(kk)
        const g = kk.build()
        geos.push(g)
        const im = new InstancedMesh(g, solid, at.length)
        const q = new Quaternion()
        const up = new Vector3(0, 1, 0)
        at.forEach(([x, y, z, ry = 0, s = 1], n) => {
          im.setMatrixAt(n, new Matrix4().compose(new Vector3(x, y, z), q.setFromAxisAngle(up, ry), new Vector3(s, s, s)))
        })
        im.computeBoundingSphere()
        group.add(im)
      },
      move: (make, path) => {
        const kk = new Kit()
        make(kk)
        movers.push({ m: mesh(kk.build(), roam), f: path })
      },
      swarm: (n, make, path) => {
        const kk = new Kit()
        make(kk)
        const g = kk.build()
        geos.push(g)
        const im = new InstancedMesh(g, solid, n)
        im.frustumCulled = false
        group.add(im)
        swarms.push({ m: im, n, f: path })
      },
      ground: (y, ink) => {
        groundY = y
        groundInk = ink
      },
      ride: () => {
        ride = true
      },
      glow: (x, y, z, r) => {
        glow = [x + group.position.x, y, z, r]
      },
    }
    SCENES[code](k, ctx)
    mesh(k.build(), solid)
    mesh(this.terrain(code), solid)
    const plane = new PlaneGeometry(L + 0.02, 200, 1, 28).rotateX(-Math.PI / 2).translate(0, groundY, -62.5)
    const n = plane.getAttribute('position').count
    plane.setAttribute('ink', new BufferAttribute(new Float32Array(n).fill(groundInk), 1))
    plane.setAttribute('sway', new BufferAttribute(new Float32Array(n), 1))
    mesh(plane, mat(p.ground))
    if (glow) for (const m of mats) (m.uniforms.uGlow as { value: Vector4 }).value.set(...(glow as [number, number, number, number]))
    this.scene.add(group)
    return {
      code,
      group,
      movers,
      swarms,
      ride,
      dispose: () => {
        this.scene.remove(group)
        for (const g of geos) g.dispose()
        for (const m of mats) m.dispose()
        group.traverse((o) => o instanceof InstancedMesh && o.dispose())
      },
    }
  }

  /** Keeps this state and its neighbours built. One new place per frame, so walking never stutters twice. */
  private ensure(all = false) {
    const i = Math.floor(this.pos)
    const near = this.pos - i > 0.5 ? [i, i + 1, i - 1] : [i, i - 1, i + 1]
    for (const n of near) {
      if (n < 0 || n >= this.input.order.length || this.built.has(n)) continue
      // The next place is built while he stands still or a photograph fills the screen, never in the middle of a step.
      if (!all && n === i + 1 && this.pos - i < PHOTO_FROM + 0.05 && this.speed > 0.4) continue
      this.built.set(n, this.make(n))
      if (!all) break
    }
    for (const [n, b] of this.built)
      if (Math.abs(n - i) > 2) {
        b.dispose()
        this.built.delete(n)
      }
  }

  /** The small copy comes first, so a slow line still shows every picture in time. The sharp one replaces it if the line is quick. */
  private texture(ref: PhotoRef | undefined, sharp = false): Texture | null {
    if (!ref) return null
    const t = this.tex.get(ref.url)
    if (t === 'loading') return null
    if (t) {
      if (sharp && this.quick && ref.url.endsWith('-l.webp') && !this.sharp.has(ref.url)) {
        this.sharp.add(ref.url)
        this.fetchPhoto(ref, ref.url)
      }
      return t
    }
    this.tex.set(ref.url, 'loading')
    this.fetchPhoto(ref, ref.url.replace('-l.webp', '-s.webp'))
    return null
  }

  private fetchPhoto(ref: PhotoRef, url: string) {
    const first = url.endsWith('-s.webp')
    const asked = performance.now()
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (this.dead) return
      const x = new Texture(img)
      x.colorSpace = ''
      x.generateMipmaps = false
      x.minFilter = 1006
      x.needsUpdate = true
      const was = this.tex.get(ref.url)
      // Forgotten while its sharp copy was still on the way.
      if (!first && !was) {
        x.dispose()
        return
      }
      this.r.initTexture(x)
      this.tex.set(ref.url, x)
      if (was && was !== 'loading') was.dispose()
      if (first) this.quick = performance.now() - asked < 700
      if (this.tex.size > 6) {
        const old = [...this.tex].find(([k, q]) => q !== 'loading' && k !== ref.url && q !== this.shown)
        if (old) {
          ;(old[1] as Texture).dispose()
          this.tex.delete(old[0])
          this.sharp.delete(old[0])
        }
      }
    }
    // Without signal only the small copy is on the phone, and it stays.
    img.onerror = () => {
      if (first) this.tex.delete(ref.url)
    }
    img.src = url
  }

  /** Left or right in front of a photograph. He changes sides while one picture closes and the next one opens. */
  private side(list: PhotoRef[], u: number) {
    const f = clamp((u - PHOTO_FROM) / (PHOTO_TO - PHOTO_FROM)) * list.length
    const k = Math.min(list.length - 1, Math.floor(f))
    const at = (n: number) => list[n]?.side ?? -1
    if (f - k < 0.12 && k > 0) return mix(at(k - 1), at(k), smooth(-0.12, 0.12, f - k))
    if (f - k > 0.88 && k < list.length - 1) return mix(at(k), at(k + 1), smooth(-0.12, 0.12, f - k - 1))
    return at(k)
  }

  /** The framing where he stands now: each place has its own, and they melt into each other as he crosses the border. */
  private shotAt(i: number, w: number) {
    const s = SHOTS[this.wrap(i)]
    const o = SHOTS[this.wrap(w < 0.5 ? i - 1 : i + 1)]
    const t = w < 0.5 ? smooth(-0.42, 0.42, w) : 1 - smooth(0.58, 1.42, w)
    const m = (k: 'far' | 'up' | 'aim' | 'at' | 'lean') => mix(o[k] ?? 0, s[k] ?? 0, t)
    // Every place has a move of its own: it starts once he has arrived and is undone behind the photographs.
    const go = smooth(0.12, 0.6, w) * (1 - smooth(0.62, 0.95, w))
    const d = s.move ?? {}
    const v = (k: 'far' | 'up' | 'aim' | 'at' | 'lean') => m(k) + (d[k] ?? 0) * go
    return { far: v('far'), up: v('up'), aim: v('aim'), at: v('at'), lean: v('lean'), turn: (d.turn ?? 0) * go }
  }

  /** gone: how much of his time in this place has passed, 0..1. Some places turn from night to day in it. */
  private sunFor(code: StateCode, horizon: number, gone: number, out: Vector3, screen: Vector3): { night: number; moon: boolean } {
    const p = PLACES[code]
    const turns = p.till != null
    const hour = mix(p.hour, p.till ?? p.hour, smooth(0.1, 0.47, gone))
    const s = sunAt(MIDNIGHT + hour * 3_600_000, p.lat, p.lng)
    const rel = (((s.az - p.look + 540) % 360) - 180) / 180
    const a = rel * Math.PI
    const alt = (s.alt * Math.PI) / 180
    // Light on things: true direction, kept a little to the front so faces towards us are never all shadow.
    out.set(Math.sin(a) * Math.cos(alt), Math.max(0.24, Math.sin(alt)) + 0.18, -Math.cos(a) * Math.cos(alt) * 0.55 + 0.42).normalize()
    const night = smooth(2, -7, s.alt)
    // The disc keeps its true side of the sky and its true height, folded into the frame.
    const moon = Boolean(p.moon) || (s.alt < -4 && !turns)
    const low = turns && s.alt < 0 ? horizon + 0.02 + s.alt * 0.03 : clamp(horizon + 0.02 + s.alt * 0.0125, horizon + 0.02, 0.86)
    screen.set(
      clamp(0.5 + rel * 0.95, 0.2, 0.8),
      moon ? clamp(horizon + 0.26, 0.6, 0.84) : low,
      (this.cam.aspect < 1 ? 0.115 : 0.1) * (SHOTS[code].disc ?? 1),
    )
    if (moon) {
      screen.x = 0.7
      // The full moon comes up out of the salt while he crosses it.
      if (code === 'GJ') screen.y = mix(horizon - 0.06, screen.y, smooth(0.08, 0.47, gone))
    }
    // It never hides behind the words: lower on a phone, further right on a desk.
    const tall = this.cam.aspect < 1
    const r = screen.z * Math.min(1, this.cam.aspect * 1.25)
    const top = 1 - this.clear.bottom
    if (tall) screen.y = Math.min(screen.y, top - r * 1.1)
    else {
      const under = smooth(-0.04, 0.02, screen.y + r - top)
      screen.x = mix(screen.x, Math.min(0.88, Math.max(screen.x, this.clear.right + (r / this.cam.aspect) * 1.2)), under)
    }
    return { night, moon }
  }

  private loop = (t: number) => {
    if (this.dead) return
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(0.05, (t - this.last) / 1000)
    this.pace(t - this.last)
    this.last = t
    this.frame(dt, t / 1000)
  }

  /** Watches real frame times and trades sharpness for smoothness, never the other way for long. */
  private pace(ms: number) {
    if (ms > 200) return
    if (ms > 24) this.slow++
    else if (ms < 18) this.fast++
    if (this.slow + this.fast < 90) return
    const max = Math.min(devicePixelRatio || 1, 1.75)
    if (this.slow > 40 && this.dpr > 0.8) this.dpr = Math.max(0.8, this.dpr * 0.84)
    else if (this.slow < 3 && this.dpr < max * 0.9) this.dpr = Math.min(max, this.dpr * 1.08)
    else {
      this.slow = this.fast = 0
      return
    }
    this.slow = this.fast = 0
    this.resize()
  }

  frame(dt: number, time: number) {
    const { order, photos, reduced } = this.input
    const before = this.pos
    this.pos += (this.goal - this.pos) * (reduced ? 1 : 1 - Math.exp(-dt * 5.5))
    if (Math.abs(this.goal - this.pos) < 0.00005) this.pos = this.goal
    this.ensure()
    const i = Math.floor(this.pos)
    const u = this.pos - i
    const place = SHOTS[this.wrap(i)]
    const w = walk(u, place)
    const x = (i + w) * L
    const [wy, wz] = wayAt(place.way, w)
    // His legs follow the ground he really covers, so his feet never slide. A jump on the map is not a stride.
    const gone = Math.hypot(x - this.was.x, wz - this.was.y)
    this.was.set(x, wz)
    const v = gone > 12 || before === this.pos ? 0 : gone / Math.max(dt, 0.001)
    this.speed = mix(this.speed, v, 0.12)
    shared.uTime.value = reduced ? 3 : time

    // Which two prints share the frame: the seam is always the nearest border.
    const nextSide = w > 0.5
    const a = nextSide ? i : i - 1
    const A = this.wrap(a)
    const B = this.wrap(a + 1)
    setInks('uInksA', STATES[A].inks)
    setInks('uInksB', STATES[B].inks)
    shared.uBorder.value = a + 1 <= 0 ? -1e6 : a + 1 >= order.length ? 1e6 : (a + 1) * L
    const skyU = this.sky.material.uniforms as Record<string, { value: never }>
    const pa = PLACES[A]
    const pb = PLACES[B]
    // 0 before he comes, 1 once he has left: some places change while he is there.
    const ga = nextSide ? u : 1
    const gb = nextSide ? 0 : u
    const thick = (p: typeof pa, g: number) => mix(p.haze, p.lifts ?? p.haze, smooth(0.16, 0.46, g))
    const ha = thick(pa, ga)
    const hb = thick(pb, gb)
    shared.uFogAmt.value.set(0.55 + ha * 0.43, 0.55 + hb * 0.43)
    const here = nextSide ? pa : pb
    const hz = nextSide ? ha : hb
    // The thickest haze is a wall: whatever stands behind it has to be walked into view.
    const wall = smooth(0.86, 0.99, hz)
    shared.uFog.value.set(mix(mix(30, 10, hz), 7, wall), mix(mix(190, 105, hz), 34, wall))
    shared.uWind.value = reduced ? 0 : here.wind

    // Printing in: paper, then the light inks, then the hot plate, then the shadows.
    if (this.printing && this.print < 1) this.print = Math.min(1, this.print + dt / (reduced ? 0.01 : 2.6))
    shared.uPlates.value.set(smooth(0, 0.5, this.print), smooth(0.35, 0.7, this.print), smooth(0.6, 1, this.print))

    // Camera: every place has its own framing. A little closer on a phone, wider on a desk; leans in near the heart.
    const tall = this.cam.aspect < 1
    const heart = 1 - Math.abs(clamp((w - 0.58) / 0.42, -1, 1))
    const breathe = reduced ? 0 : Math.sin(time * 0.23) * 0.25
    const shot = this.shotAt(i, w)
    // In front of a photograph every camera comes down to him: he stands low on the left, the place fills the rest.
    const near = photos[this.wrap(i)]?.length
      ? smooth(PHOTO_FROM - 0.05, PHOTO_FROM + 0.02, u) * (1 - smooth(PHOTO_TO - 0.02, PHOTO_TO + 0.06, u))
      : 0
    shot.far = mix(shot.far, tall ? 1.02 : 0.98, near)
    shot.up = mix(shot.up, 1.5, near)
    shot.at = mix(shot.at, this.side(photos[this.wrap(i)] ?? [], u) * (tall ? 0.6 : 0.52), near)
    shot.lean *= 1 - near
    shot.turn *= 1 - near
    this.cam.fov = tall ? 50 : 34
    // On a wide screen the words sit over the left of the picture, so he never comes close enough to wear them.
    const back = tall ? 14.6 * shot.far : 15.6 * Math.max(0.98, shot.far)
    // Solved from where he should stand in the frame, so he is never cut off on a narrow phone or lost on a wide screen.
    const across = (back - heart * 1.1) * Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect
    const cx = x - clamp(shot.at + heart * 0.05, -0.66, 0.66) * across + this.tilt.x * 1.4
    this.cam.position.set(cx + breathe, Math.max(0.42, shot.up + heart * 0.3 - this.tilt.y * 1.2), back - heart * 1.1)
    this.cam.up.set(Math.sin((shot.lean * Math.PI) / 180), 1, 0)
    // Look up as far as the place asks, but his feet always stay in the picture.
    const half = (this.cam.fov * Math.PI) / 360
    const eye = this.cam.position
    const lift = (low: number) => eye.y + Math.tan(Math.atan(low * Math.tan(half)) - Math.atan(eye.y / eye.z)) * (eye.z + 14)
    // Wide pictures shot from low down look a little higher, which sets him in the lower half, clear of the words.
    const aim = tall ? shot.aim : Math.max(shot.aim - 0.8, mix(6.4, -9, smooth(2.5, 6, shot.up)))
    const see = new Vector3(cx + breathe, mix(Math.min(aim, lift(0.8)), lift(tall ? 0.46 : 0.6), near), -14)
    // Where his road climbs or leads into the picture, the camera goes with him.
    for (const q of [eye, see]) {
      q.y += wy * 0.92
      q.z += wz * 0.88
    }
    if (shot.turn) {
      // Round him, not round the middle of the picture: he keeps his place while the land swings behind.
      const c = Math.cos((shot.turn * Math.PI) / 180)
      const sn = Math.sin((shot.turn * Math.PI) / 180)
      for (const q of [this.cam.position, see]) {
        const dx = q.x - x
        const dz = q.z - wz
        q.x = x + dx * c + dz * sn
        q.z = wz + dz * c - dx * sn
      }
    }
    this.cam.lookAt(see)
    this.cam.updateProjectionMatrix()
    this.cam.updateMatrixWorld()
    shared.uCam.value.copy(this.cam.position)
    // Two prints meet in one upright cut through the picture, the same for the ground, the hills and the sky.
    const cut = new Vector3(eye.x + (shared.uBorder.value - eye.x) * 40, 0, eye.z - eye.z * 40).applyMatrix4(this.cam.matrixWorldInverse)
    const wide = Math.tan(half) * this.cam.aspect
    if (skyU.uSeam) skyU.uSeam.value = (cut.z > -1 ? (cut.x > 0 ? 9 : -9) : clamp((cut.x / -cut.z / wide) * 0.5 + 0.5, -9, 9)) as never
    if (skyU.uBand) skyU.uBand.value = ((2 * across) / SEAM) as never
    const hor = new Vector3(cx, 0, -400).project(this.cam)
    const horizon = hor.y * 0.5 + 0.5
    if (skyU.uHorizon) skyU.uHorizon.value = horizon as never
    for (const k of ['right', 'bottom'] as const) this.clear[k] += (this.words[k] - this.clear[k]) * Math.min(1, dt * 4)
    const sa = this.sunFor(A, horizon, ga, shared.uSun.value, uv<Vector3>(this.sky, 'uSunPos'))
    const sb = this.sunFor(B, horizon, gb, shared.uSunB.value, uv<Vector3>(this.sky, 'uSunPosB'))
    shared.uNight.value.set(sa.night, sb.night)
    this.night = (nextSide ? sa.night : sb.night) > 0.5 || Boolean(here.moon)
    uv<Vector2>(this.sky, 'uMoon').set(sa.moon ? 1 : 0, sb.moon ? 1 : 0)

    const b = this.built.get(i)
    this.stride += (reduced ? 0 : Math.min(this.speed, 14)) * dt * 0.56
    const [, ahead] = wayAt(place.way, w + 0.006)
    const still = place.stay
      ? smooth(place.stay[0] - 0.02, place.stay[0] + 0.04, u) * (1 - smooth(place.stay[1] - 0.035, place.stay[1], u))
      : 0
    if (place.does !== 'sneeze' || still < 0.7) this.sneezeAt = time + 0.5
    // A quick thumb drives the sneeze itself. For someone who stands and waits, the pepper keeps coming.
    const thumb = ((u - 0.26) / 0.14) * 2.4
    const nose = time > this.sneezeAt ? (time - this.sneezeAt) % 6.5 : -1
    this.walker.pose({
      x,
      y: wy + (b?.ride ? 0.12 : 0),
      z: wz,
      // He turns into his road, and half towards a camera that walks round him, so his outline stays his own.
      turn: Math.atan2(wz - ahead, 0.006 * L) * 0.85 * (1 - still) + ((shot.turn * Math.PI) / 180) * 0.6,
      stride: this.stride,
      going: clamp(this.speed / 1.6),
      riding: b?.ride ?? false,
      time,
      sit: place.does === 'sit' ? still : 0,
      look: place.does === 'look' ? still : 0,
      sneeze: place.does === 'sneeze' && u > 0.26 && u < 0.46 ? (thumb < 2.4 && Math.abs(this.goal - this.pos) > 0.004 ? thumb : nose) : -1,
    })
    const tm = reduced ? 4 : time
    for (const [n, q] of this.built) {
      const g = n < i ? 1 : n > i ? 0 : u
      for (const m of q.movers) m.f(m.m, tm, g)
      for (const s of q.swarms) {
        for (let k = 0; k < s.n; k++) {
          const [px, py, pz, ry = 0, size = 1, flap = 1] = s.f(k, tm, g)
          s.m.setMatrixAt(k, POSE.compose(AT.set(px, py, pz), SPIN.setFromAxisAngle(UP, ry), BIG.set(size, size * flap, size)))
        }
        s.m.instanceMatrix.needsUpdate = true
      }
    }
    this.weather.update(here.weather, x, dt, time, reduced)

    // Photographs open out of the sun.
    const code = this.wrap(i)
    const list = photos[code] ?? []
    const s = clamp((u - PHOTO_FROM) / (PHOTO_TO - PHOTO_FROM))
    const n = list.length
    const f = s * n
    const nth = Math.min(n - 1, Math.floor(f))
    const inside = n ? f - nth : 0
    const last = nth === n - 1
    let on = 0
    if (n && u > PHOTO_FROM - 0.02 && u < PHOTO_TO) on = smooth(0, 0.34, inside) * (1 - smooth(last ? 0.8 : 0.9, last ? 0.99 : 1, inside))
    const ph = this.photo.material.uniforms as Record<string, { value: unknown }>
    const tex = on > 0 || u > 0.06 ? this.texture(list[Math.max(0, nth)], u > 0.3) : null
    this.shown = tex
    // One after the other, so the picture he needs first never shares a thin line with the next ones.
    if (tex && (last || this.texture(list[nth + 1]))) this.texture(last ? photos[this.wrap(i + 1)]?.[0] : list[nth + 2])
    this.photo.visible = Boolean(tex) && on > 0.001
    if (this.photo.visible && tex) {
      const ref = list[nth] as PhotoRef
      if (ph.uMap) ph.uMap.value = tex
      uv<Vector2>(this.photo, 'uMapSize').set(ref.w, ref.h)
      uv<Vector2>(this.photo, 'uFocal').set(...ref.focal)
      if (ph.uShow) ph.uShow.value = on
      if (ph.uSide) ph.uSide.value = ref.side ?? -1
      if (ph.uUseB) ph.uUseB.value = nextSide ? 0 : 1
      const from = uv<Vector3>(this.sky, nextSide ? 'uSunPos' : 'uSunPosB')
      uv<Vector2>(this.photo, 'uFrom').set(from.x, from.y)
      if (ph.uLine) ph.uLine.value = clamp(new Vector3(x, wy, wz).project(this.cam).y * 0.5 + 0.5 + 0.012, 0, 0.6)
      if (ph.uZoom) ph.uZoom.value = reduced ? 1 : 1.02 + inside * 0.09
    }
    // On a slow line the picture may still be on its way. Then the words say so instead of nothing happening.
    const late = n > 0 && !tex && u > PHOTO_FROM + 0.03 && u < PHOTO_TO - 0.02
    this.onFrame(this.pos, tex ? on : 0, late ? -2 : Math.max(0, nth))
    this.r.clear()
    this.cam.layers.set(0)
    this.r.render(this.scene, this.cam)
    if (this.photo.visible) {
      this.r.clearDepth()
      this.cam.layers.set(1)
      this.r.render(this.scene, this.cam)
      this.cam.layers.set(2)
      this.r.render(this.scene, this.cam)
    }
  }

  stats() {
    return { calls: this.r.info.render.calls, tris: this.r.info.render.triangles, geos: this.r.info.memory.geometries, dpr: this.dpr }
  }

  dispose() {
    this.dead = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
    window.removeEventListener('pointermove', this.point)
    document.removeEventListener('visibilitychange', this.wake)
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    for (const b of this.built.values()) b.dispose()
    for (const t of this.tex.values()) if (t !== 'loading') t.dispose()
    this.r.dispose()
  }
}
