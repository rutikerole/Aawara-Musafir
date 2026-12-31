import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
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
import { heights } from './moves'
import { Pictures } from './pictures'
import { PLACES } from './places'
import { CUTS, edgeMaterial, INK, photoMaterial, printMaterial, setInks, shared, skyMaterial } from './print'
import { type Mover, SCENES, type SceneCtx, type SwarmPath } from './scenes'
import { beatOf, photosAt, rowOf, SHOTS, type Shot, walkAt, wayAt, wordsAt } from './shots'
import { sunAt } from './sun'
import { makeWalker, type WalkerRig } from './walker'
import { Weather } from './weather'

export const L = 64
/** Width of the dotted cut between two prints, in steps of his road. */
const SEAM = 2.2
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
/** What lies under a place when nothing stands on it. */
interface Under {
  y: number
  ink: number
  glow: [number, number, number, number] | null
  /** How far the light reaches by the time he is so far through the place. Not given: always the same. */
  grows?: ((p: number) => number) | undefined
}
interface Built {
  code: StateCode
  group: Group
  mats: ShaderMaterial[]
  /** What is still to be cut, glued and handed to the graphics chip. Empty when the place can be shown. */
  jobs: ((until: number) => boolean)[]
  /** Raises the hills again once their real heights have come. */
  hills: () => void
  movers: { m: Object3D; f: Mover['path'] }[]
  swarms: { m: InstancedMesh; n: number; f: SwarmPath }[]
  ride: boolean
  dispose: () => void
}

/** The best crossings have a cut of their own. */
const BORDERS: Record<string, number> = {
  RJGJ: CUTS.salt,
  MPCG: CUTS.falls,
  GAKA: CUTS.wave,
  ODWB: CUTS.wheel,
  NLMN: CUTS.burn,
  PBHP: CUTS.snow,
  GJMP: CUTS.moon,
  TGMH: CUTS.wall,
  KAKL: CUTS.palm,
  KLTN: CUTS.kolam,
  WBJH: CUTS.smoke,
  UPHR: CUTS.stairs,
  HRPB: CUTS.cloth,
  HPUK: CUTS.ice,
  UKSK: CUTS.flags,
  ARNL: CUTS.shawl,
  MNTR: CUTS.petals,
}
const MIDNIGHT = istToMs('2027-01-14', '00:00')
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Longest time, in milliseconds, that one frame gives to building the next place. */
const SLICE = 3
const POSE = new Matrix4()
const AT = new Vector3()
const BIG = new Vector3()
const SPIN = new Quaternion()
const TIP = new Euler()
const UP = new Vector3(0, 1, 0)
const uv = <T>(m: Mesh<PlaneGeometry, ShaderMaterial>, name: string) => (m.material.uniforms[name] as { value: T }).value

export class Engine {
  private r: WebGLRenderer
  private scene = new Scene()
  private cam = new PerspectiveCamera(40, 1, 0.3, 5200)
  private sky: Mesh<PlaneGeometry, ShaderMaterial>
  private photo: Mesh<PlaneGeometry, ShaderMaterial>
  private built = new Map<number, Built>()
  private heights: Uint8Array | null = null
  private mapped: StateCode | 'all' | null = null
  private walker: WalkerRig
  private edge = edgeMaterial()
  private weather: Weather
  private raf = 0
  private last = 0
  private pos = 0
  private goal = 0
  private stride = 0
  private was = new Vector3(1e9, 0, 0)
  private sneezeAt = 0
  /** The part of the screen the words lie on, 0..1 from the left and from the top. The sun keeps clear of it. */
  words = { right: 0, bottom: 0 }
  private clear = { right: 0, bottom: 0 }
  /** True while it is dark where he stands. */
  night = false
  private speed = 0
  private print = 0
  private printing = false
  /** When the hand last moved the road, and how long it has rested since, 0..1. */
  private stirred = 0
  private calm = 0
  private dpr = 1
  private slow = 0
  private fast = 0
  private pics = new Pictures()
  private floors: [Mesh, Mesh]
  private under = new Map<StateCode, Under>()
  private bench = new Scene()
  /** Size of the picture in the page's own pixels. */
  private wide = 1
  private high = 1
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
    this.walker.line.layers.set(0)
    this.scene.add(this.sky, this.photo, this.walker.group, this.weather.points)
    // The ground has no end: one sheet for each of the two prints in the picture, out to the horizon.
    const sheet = new PlaneGeometry(9000, 5100, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, -5000 / 2 + 50)
    this.floors = [0, 1].map((side) => {
      const g = sheet.clone()
      g.setAttribute('ink', new BufferAttribute(new Float32Array(4), 1))
      g.setAttribute('sway', new BufferAttribute(new Float32Array(4), 1))
      const m = printMaterial({ ground: 0 })
      ;(m.uniforms.uMine as { value: number }).value = side
      const o = new Mesh(g, m)
      o.frustumCulled = false
      this.scene.add(o)
      return o
    }) as unknown as [Mesh, Mesh]
    sheet.dispose()
    const weak = (navigator.hardwareConcurrency ?? 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4
    this.dpr = Math.min(devicePixelRatio || 1, weak ? 1.25 : 1.75)
    this.resize()
    window.addEventListener('resize', this.resize)
    window.addEventListener('pointermove', this.point, { passive: true })
    window.addEventListener('deviceorientation', this.sway, { passive: true })
    document.addEventListener('visibilitychange', this.wake)
  }

  async start(pos: number, printIn: boolean) {
    this.pos = this.goal = pos
    this.print = printIn ? 0 : 1
    await this.survey(this.wrap(Math.floor(pos)))
    if (this.dead) return
    this.ensure(false)
    this.prime(this.photo)
    this.last = performance.now()
    if (this.held) this.frame(0.016, this.last / 1000)
    else this.loop(this.last)
  }
  /** Heights from the satellites. The hills of the first place come alone, so a thin line does not wait for the whole country. */
  private async survey(first: StateCode) {
    const size = land.cols * land.rows
    const all = new Uint8Array(land.codes.length * size)
    this.heights = all
    const raise = (mapped: StateCode | 'all') => {
      this.mapped = mapped
      for (const b of this.built.values()) b.hills()
    }
    const one = heights(first).then((got) => {
      if (got.length === size) all.set(got, land.codes.indexOf(first) * size)
      else if (got.length === all.length) all.set(got)
      else return
      raise(got.length === size ? first : 'all')
    })
    const rest = async (again: number): Promise<void> => {
      if (this.dead || this.mapped === 'all') return
      try {
        const { order } = this.input
        // One place, or two with a border between them, behind the app: their own hills are on the phone already.
        if (order.length < 3)
          for (const c of order) {
            const got = await heights(c)
            if (got.length !== size) throw new Error('hills cut short')
            all.set(got, land.codes.indexOf(c) * size)
          }
        else {
          const got = new Uint8Array(await (await fetch('/land.bin')).arrayBuffer())
          if (got.length !== all.length) throw new Error('hills cut short')
          all.set(got)
        }
        raise('all')
      } catch {
        if (again) setTimeout(() => rest(again - 1), 5000)
      }
    }
    // He never waits long for hills. They rise when they come.
    await Promise.race([one.catch(() => {}), new Promise((r) => setTimeout(r, 900))])
    one.catch(() => {}).then(() => setTimeout(() => rest(3), 1200))
  }
  /** Lets the inks run: the world prints itself in, plate by plate. */
  printNow() {
    this.printing = true
  }
  /** Fully inked at once: the flat print that lies over it is already the same picture. */
  printAll() {
    this.print = 1
  }
  /** A short re-inking when he turns up somewhere else at once. */
  printAgain() {
    this.print = 0.12
    this.printing = true
  }
  /** pos = state index + how far through that state (0..1). */
  to(pos: number, jump = false) {
    const goal = clamp(pos, 0, this.input.order.length - 0.0001)
    if (Math.abs(goal - this.goal) > 1e-5) this.stirred = performance.now()
    this.goal = goal
    if (jump) this.pos = this.goal
    // Too far to walk in one breath: he turns up there, freshly inked, and nothing on the way is fetched.
    else if (Math.abs(this.goal - this.pos) > 1.4) {
      this.pos = this.goal
      this.printAgain()
    }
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
  /** How he holds the phone when he holds it still. It follows him slowly, so every way of sitting becomes the middle. */
  private rest: Vector2 | null = null
  /** Turning the phone a little turns the view a little, as if one looked into a box. */
  private sway = (e: DeviceOrientationEvent) => {
    if (e.gamma === null || e.beta === null) return
    const now = new Vector2(e.gamma, e.beta)
    if (!this.rest || this.rest.distanceTo(now) > 60) this.rest = now.clone()
    this.rest.lerp(now, 0.01)
    const lean = (d: number) => clamp(d / 34, -0.5, 0.5)
    this.tilt.lerp(new Vector2(lean(now.x - this.rest.x), lean(now.y - this.rest.y)), 0.14)
  }
  private held = false
  /** The picture stands still and costs nothing. In the app he looks at it for seconds, and the phone has to last until night. */
  hold(on: boolean) {
    if (this.held === on) return
    this.held = on
    this.wake()
  }
  private wake = () => {
    cancelAnimationFrame(this.raf)
    if (document.visibilityState === 'visible' && !this.dead && !this.held && this.heights) {
      this.last = performance.now()
      this.raf = requestAnimationFrame(this.loop)
    }
  }
  /** Its frame has another height now, also without the window changing. */
  fit() {
    this.resize()
  }
  private resize = () => {
    const w = this.canvas.clientWidth || innerWidth
    const h = this.canvas.clientHeight || innerHeight
    const same = this.wide === w && this.high === h
    this.wide = w
    this.high = h
    this.pics.rows = h * this.dpr
    this.r.setPixelRatio(this.dpr)
    this.r.setSize(w, h, false)
    this.cam.aspect = w / h
    shared.uRes.value.set(w * this.dpr, h * this.dpr)
    shared.uPitch.value = Math.max(4.5, (Math.min(w, h) < 600 ? 5.2 : 6.4) * this.dpr)
    // A canvas that changes its size is empty until something is drawn.
    if (this.held && !same) this.frame(0, performance.now() / 1000)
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
    for (let r = 0; r < rows; r++) {
      const z = -30 - 125 * (r / (rows - 1)) ** 1.35
      const near = smooth(0, 7, r)
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        const x = (c / (cols - 1) - 0.5) * span
        const edge = 1 - smooth(L * 0.62, L * 1.2, Math.abs(x))
        const up = h(r, c)
        pos[i * 3] = x
        pos[i * 3 + 1] = (Math.max(0, up - base) / 1000) * perKm * p.lift * edge * near - 0.35 * (1 - near) - 0.05
        pos[i * 3 + 2] = z
        ink[i] = p.snowline && up > p.snowline ? INK.paper : r > rows * 0.45 ? INK.deep : INK.land
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('ink', new BufferAttribute(ink, 1))
    g.setAttribute('sway', new BufferAttribute(sway, 1))
    g.setIndex(this.weave(cols, rows))
    g.computeVertexNormals()
    return g
  }
  private inked = ''
  private woven: BufferAttribute | null = null
  /** Every place has the same grid, so its corners are counted once. */
  private weave(cols: number, rows: number): BufferAttribute {
    if (this.woven) return this.woven
    const idx = new Uint16Array((rows - 1) * (cols - 1) * 6)
    let k = 0
    for (let r = 0; r < rows - 1; r++)
      for (let c = 0; c < cols - 1; c++) {
        const i = r * cols + c
        for (const q of [i, i + 1, i + cols, i + 1, i + cols + 1, i + cols]) idx[k++] = q
      }
    this.woven = new BufferAttribute(idx, 1)
    return this.woven
  }

  /** Which of its other inks a place is taking on, and how far it has come with that, 0..1. */
  private stage(c: StateCode, g: number): [number, number] {
    const list = SHOTS[c].inks ?? []
    for (let n = list.length - 1; n >= 0; n--) {
      const [from, to] = list[n] as [number, number, unknown]
      if (g > from) return [n, smooth(from, to, g)]
    }
    return [0, 0]
  }

  private knows = (code: StateCode) => this.mapped === 'all' || this.mapped === code

  /** Writes a place down and lists the work. Nothing is cut yet, so this costs next to nothing. */
  private make(i: number): Built {
    const code = this.wrap(i)
    const group = new Group()
    group.position.x = (i + 0.5) * L
    const mats: ShaderMaterial[] = []
    const geos: BufferGeometry[] = []
    const jobs: Built['jobs'] = []
    const mat = () => {
      const m = printMaterial()
      mats.push(m)
      return m
    }
    const solid = mat()
    const roam = mat()
    ;(roam.uniforms.uHome as { value: Vector2 }).value.set(i * L, (i + 1) * L)
    const later = (o: Mesh, cut: (until: number) => BufferGeometry | null) => {
      group.add(o)
      jobs.push((until) => {
        const g = cut(until)
        if (!g) return false
        geos.push(g)
        o.geometry = g
        if (o instanceof InstancedMesh && o.frustumCulled) o.computeBoundingSphere()
        return true
      })
      return o
    }
    const from = (k: Kit) => (until: number) => (k.work(until) ? k.build() : null)
    const k = new Kit()
    const movers: Built['movers'] = []
    const swarms: Built['swarms'] = []
    const rnd = dice(code.charCodeAt(0) * 971 + code.charCodeAt(1) * 31)
    let ride = false
    const under: Under = { y: 0, ink: INK.land, glow: null }
    const ctx: SceneCtx = {
      L,
      rnd,
      inst: (make, at) => {
        const kk = new Kit()
        make(kk)
        const im = new InstancedMesh(undefined, solid, at.length)
        at.forEach(([x, y, z, ry = 0, s = 1], n) => {
          im.setMatrixAt(n, POSE.compose(AT.set(x, y, z), SPIN.setFromAxisAngle(UP, ry), BIG.set(s, s, s)))
        })
        later(im, from(kk))
      },
      move: (make, path) => {
        const kk = new Kit()
        make(kk)
        movers.push({ m: later(new Mesh(undefined, roam), from(kk)), f: path })
      },
      swarm: (n, make, path) => {
        const kk = new Kit()
        make(kk)
        const im = new InstancedMesh(undefined, solid, n)
        im.frustumCulled = false
        later(im, from(kk))
        swarms.push({ m: im, n, f: path })
      },
      ground: (y, ink) => {
        under.y = y
        under.ink = ink
      },
      ride: () => {
        ride = true
      },
      glow: (x, y, z, r) => {
        under.glow = [x, y, z, typeof r === 'number' ? r : r(0)]
        under.grows = typeof r === 'number' ? undefined : r
      },
    }
    SCENES[code](k, ctx)
    later(new Mesh(undefined, solid), from(k))
    let flat = false
    const hills = later(new Mesh(undefined, solid), () => {
      flat = !this.knows(code)
      return this.terrain(code)
    })
    this.under.set(code, under)
    if (under.glow) {
      const [x, y, z, r] = under.glow
      for (const m of mats) (m.uniforms.uGlow as { value: Vector4 }).value.set(x + group.position.x, y, z, r)
    }
    // Last, one by one, everything is handed to the graphics chip before it is ever seen.
    for (const o of [...group.children] as Mesh[])
      jobs.push(() => {
        this.prime(o)
        return true
      })
    return {
      code,
      group,
      mats,
      jobs,
      movers,
      swarms,
      ride,
      hills: () => {
        if (!flat || !this.knows(code)) return
        flat = false
        const g = this.terrain(code)
        geos.push(g)
        hills.geometry = g
      },
      dispose: () => {
        this.scene.remove(group)
        for (const g of geos) {
          // The grid of the hills is shared by all places and stays.
          if (g.index) g.setIndex(null)
          g.dispose()
        }
        for (const m of mats) m.dispose()
        group.traverse((o) => o instanceof InstancedMesh && o.dispose())
      },
    }
  }

  /** Draws a thing once in one single dot that is wiped again, so its first real frame is as quick as the second. */
  private prime(o: Mesh) {
    const home = o.parent
    const { frustumCulled, visible } = o
    o.frustumCulled = false
    o.visible = true
    this.bench.add(o)
    this.r.setViewport(0, 0, 1, 1)
    this.cam.layers.enableAll()
    this.r.render(this.bench, this.cam)
    this.cam.layers.set(0)
    this.r.setViewport(0, 0, this.wide, this.high)
    o.frustumCulled = frustumCulled
    o.visible = visible
    home?.add(o)
  }

  /** Works on a place until the clock says stop, and puts it into the world when it is finished. */
  private work(b: Built, until = Number.POSITIVE_INFINITY) {
    while (b.jobs.length) {
      if (!b.jobs[0]?.(until)) return
      b.jobs.shift()
      if (performance.now() > until) return
    }
    if (!b.group.parent) this.scene.add(b.group)
  }

  /** Keeps this state and its neighbours built, a few milliseconds in each frame, so walking never stutters. */
  private ensure(free: boolean) {
    const i = Math.floor(this.pos)
    const near = this.pos - i > 0.45 ? [i, i + 1, i - 1] : [i, i - 1, i + 1]
    const until = performance.now() + SLICE
    for (const n of near) {
      if (n < 0 || n >= this.input.order.length) continue
      let b = this.built.get(n)
      if (!b) {
        b = this.make(n)
        this.built.set(n, b)
        if (n !== i) break
      }
      // Where he stands there is no waiting.
      if (n === i) this.work(b)
      else if (b.jobs.length) {
        if (free) this.work(b, until)
        break
      }
    }
    for (const [n, b] of this.built)
      if (Math.abs(n - i) > 2) {
        b.dispose()
        this.built.delete(n)
      }
  }
  /** What lies under a place, known without building it. */
  private groundOf(code: StateCode): Under {
    const known = this.under.get(code)
    if (known) return known
    const u: Under = { y: 0, ink: INK.land, glow: null }
    const none = () => {}
    SCENES[code](new Kit(), {
      L,
      rnd: dice(1),
      inst: none,
      move: none,
      swarm: none,
      ride: none,
      ground: (y, ink) => {
        u.y = y
        u.ink = ink
      },
      glow: (x, y, z, r) => {
        u.glow = [x, y, z, typeof r === 'number' ? r : r(0)]
        u.grows = typeof r === 'number' ? undefined : r
      },
    })
    this.under.set(code, u)
    return u
  }
  private lay(side: 0 | 1, i: number, x: number, p: number) {
    const code = this.wrap(i)
    const u = this.groundOf(code)
    const o = this.floors[side]
    o.position.set(x, u.y, 0)
    const q = (o.material as ShaderMaterial).uniforms as Record<string, { value: unknown }>
    if (q.uGround) q.uGround.value = PLACES[code].ground
    if (q.uFlat) q.uFlat.value = u.ink
    const g = u.glow
    if (q.uGlow) (q.uGlow.value as Vector4).set(g ? g[0] + (i + 0.5) * L : 0, g?.[1] ?? 0, g?.[2] ?? 0, u.grows?.(p) ?? g?.[3] ?? 0)
  }

  /** How high his road reaches in the picture, 0..1. A photograph that he walks in front of stands above it. */
  private line = 0.2
  /** How much of an upright screen the caption needs from the bottom, 0..1. The photograph stands above it, never under it. */
  room = 0
  /** How much of an upright screen the logo and the button need from the top, 0..1. The photograph hangs below them. */
  roof = 0
  /** On a wide screen the buttons lie at the bottom left. How far they reach, 0..1 from the left: he walks to the right of them. */
  desk = 0
  private kept = 0
  /** The photograph on the screen now: from the left, to the right, and up from the bottom, 0..1. The words keep out of it. */
  box: [number, number, number] = [0, 1, 0]
  /**
   * Every shape of screen has its own place for a photograph. Upright: above his road, he walks in front of it.
   * Wide: it stands beside him in its own shape, uncut from edge to edge, and he keeps a strip of his world. The strip is
   * always the left one: there the logo, the words and the buttons have one place each, and none of them lies on a picture.
   * Only a very wide picture on a wide screen opens behind him from side to side.
   */
  private boxOf(ref: PhotoRef): [number, number, number] {
    const W = this.wide
    const H = this.high
    const ar = ref.w / ref.h
    let w = 1
    const low = W < H ? Math.max(this.line, this.kept) : this.line
    if (W < H) w = Math.min(1, ar / 0.76 / (W / (H * (1 - low - this.roof))))
    else if (ar * 0.88 < W / (H * (1 - low))) {
      const short = H < 500
      w = Math.min(1 - (short ? Math.max(0.28, 236 / W) : clamp(W * 0.23, 290, 380) / W), (H * ar) / (short ? 1 : 0.88) / W)
      return [1 - w, 1, 0]
    }
    return ref.side < 0 ? [1 - w, 1, low] : [0, w, low]
  }
  /** Where on the road of this state each of its three photographs is wide open. The tests ask here and carry no numbers of their own. */
  hangs(i: number): number[] {
    const [from, to] = photosAt(this.wrap(i))
    return [0, 1, 2].map((k) => from + ((k + 0.5) / 3) * (to - from))
  }
  /** Where he stands for this photograph, -1 left edge .. 1 right edge. */
  private stand(ref: PhotoRef | undefined): number {
    if (!ref) return -0.5
    const [x0, , low] = this.boxOf(ref)
    if (low > 0 || x0 <= 0) return ref.side * (this.cam.aspect < 1 ? 0.72 : 0.52)
    return x0 * 0.92 - 1
  }
  /** He changes sides while one picture closes and the next one opens. */
  private side(list: PhotoRef[], u: number, [from, to]: [number, number]) {
    const f = clamp((u - from) / (to - from)) * list.length
    const k = Math.min(list.length - 1, Math.floor(f))
    const at = (n: number) => this.stand(list[n])
    if (f - k < 0.12 && k > 0) return mix(at(k - 1), at(k), smooth(-0.12, 0.12, f - k))
    if (f - k > 0.88 && k < list.length - 1) return mix(at(k), at(k + 1), smooth(-0.12, 0.12, f - k - 1))
    return at(k)
  }

  /** The framing where he stands now: each place has its own, and they melt into each other as he crosses the border. */
  private shotAt(i: number, w: number, u: number) {
    const s = SHOTS[this.wrap(i)]
    const o = SHOTS[this.wrap(w < 0.5 ? i - 1 : i + 1)]
    const t = w < 0.5 ? smooth(-0.42, 0.42, w) : 1 - smooth(0.58, 1.42, w)
    const low = this.cam.aspect < 1 ? smooth(0.47, 0.55, this.cam.aspect) : 1 - smooth(420, 520, this.high)
    const f = (q: Shot, k: 'far' | 'up' | 'aim' | 'at' | 'lean') => (q[k] ?? 0) + (k === 'lean' ? 0 : (q.short?.[k] ?? 0) * low)
    const m = (k: 'far' | 'up' | 'aim' | 'at' | 'lean') => mix(f(o, k), f(s, k), t)
    // Every place has a move of its own: it starts once he has arrived and is undone behind the photographs.
    const go = smooth(0.12, 0.6, w) * (1 - smooth(0.62, 0.95, w))
    const d = s.move ?? {}
    const [u0, u1, more] = s.thumb ?? [0, 1, {}]
    const thumb = s.thumb ? smooth(u0, u1, u) * (1 - smooth(photosAt(this.wrap(i))[1], 1, u)) : 0
    const v = (k: 'far' | 'up' | 'aim' | 'at' | 'lean') => m(k) + (d[k] ?? 0) * go + (k === 'lean' ? 0 : (more[k] ?? 0) * thumb)
    return {
      far: v('far'),
      up: v('up'),
      aim: v('aim'),
      at: v('at'),
      lean: v('lean'),
      turn: (d.turn ?? 0) * go,
      floor: mix(o.floor ?? 0.98, s.floor ?? 0.98, t),
    }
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
    const night = Math.max(smooth(2, -7, s.alt), (p.dusk ?? 0) * smooth(0.56, 0.84, gone))
    // The disc keeps its true side of the sky and its true height, folded into the frame.
    const moon = Boolean(p.moon) || (s.alt < -4 && !turns)
    const low = turns && s.alt < 0 ? horizon + 0.02 + s.alt * 0.03 : clamp(horizon + 0.02 + s.alt * 0.0125, horizon + 0.02, 0.86)
    screen.set(
      clamp(0.5 + rel * 0.95, 0.2, 0.8),
      moon ? clamp(horizon + 0.26, 0.6, 0.84) : low,
      // Nothing at all where the sky belongs to something else.
      Math.max(0.0001, (this.cam.aspect < 1 ? 0.115 : 0.1) * (SHOTS[code].disc ?? 1)),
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
    if (tall) {
      // The moon goes on rising when the words have left.
      const free = moon ? smooth(wordsAt(code)[1], wordsAt(code)[1] + 0.12, gone) : 0
      screen.y = Math.min(screen.y, mix(top - r * 1.1, 0.86, free))
    } else {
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
    this.ensure(!this.pics.land((t) => this.r.initTexture(t)))
    const i = Math.floor(this.pos)
    const u = this.pos - i
    const place = SHOTS[this.wrap(i)]
    const [from, to] = photosAt(this.wrap(i))
    const w = walkAt(this.wrap(i), u)
    const x = (i + w) * L
    const [wy, wz] = wayAt(place.way, w)
    // His legs follow the ground he really covers, so his feet never slide. A jump on the map is not a stride.
    const gone = Math.hypot(x - this.was.x, wy - this.was.y, wz - this.was.z)
    this.was.set(x, wy, wz)
    const v = gone > 12 || before === this.pos ? 0 : gone / Math.max(dt, 0.001)
    this.speed = mix(this.speed, v, 0.12)
    shared.uTime.value = reduced ? 3 : time

    // Which two prints share the frame: the seam is always the nearest border.
    const nextSide = w > 0.5
    const a = nextSide ? i : i - 1
    const A = this.wrap(a)
    const B = this.wrap(a + 1)
    const ga = nextSide ? u : 1
    const gb = nextSide ? 0 : u
    const [na, ka] = this.stage(A, ga)
    const [nb, kb] = this.stage(B, gb)
    const inked = `${A}${na}${ka.toFixed(3)}${B}${nb}${kb.toFixed(3)}`
    if (this.inked !== inked) {
      this.inked = inked
      const put = (slot: 'uInksA' | 'uInksB', c: StateCode, n: number, k: number) => {
        const list = SHOTS[c].inks ?? []
        const was = list[n - 1]?.[2]
        setInks(slot, was ? { sky: was[0], hot: was[1], land: was[2], deep: was[3], key: was[4] } : STATES[c].inks, list[n]?.[2], k)
      }
      put('uInksA', A, na, ka)
      put('uInksB', B, nb, kb)
      shared.uCut.value = BORDERS[A + B] ?? 0
    }
    this.lay(0, a, x, nextSide ? u : 1)
    this.lay(1, a + 1, x, nextSide ? 0 : u)
    const border = a + 1 <= 0 ? -1e6 : a + 1 >= order.length ? 1e6 : (a + 1) * L
    const skyU = this.sky.material.uniforms as Record<string, { value: never }>
    const pa = PLACES[A]
    const pb = PLACES[B]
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
    const shot = this.shotAt(i, w, u)
    // In front of a photograph every camera comes down to him: he stands low on the left, the place fills the rest.
    const near = photos[this.wrap(i)]?.length ? smooth(from - 0.05, from + 0.02, u) * (1 - smooth(to - 0.02, to + 0.06, u)) : 0
    // With little height the caption hangs down to his turban. There he stands further back.
    shot.far = mix(shot.far, tall ? 1.5 : mix(1.5, 0.98, smooth(560, 760, this.high)), near)
    shot.up = mix(shot.up, 1.5, near)
    shot.at = mix(shot.at, this.side(photos[this.wrap(i)] ?? [], u, [from, to]), near)
    shot.lean *= 1 - near
    shot.turn *= 1 - near
    this.cam.fov = tall ? 50 : 34
    // On a wide screen the words sit over the left of the picture, so he never comes close enough to wear them.
    // Between a phone on its side and a desk the slip hangs lowest, over half the height. There he keeps his distance everywhere.
    const hangs = smooth(480, 540, this.high) * (1 - smooth(700, 800, this.high))
    let back = tall ? 14.6 * shot.far : 15.6 * Math.max(mix(shot.floor, 0.98, hangs), shot.far)
    // On a very wide screen the first picture of all would show the next place already. There the camera comes closer.
    if (i === 0 && !tall) {
      const span = Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect
      const free = (L - x - SEAM) / (1 - shot.at) / span + heart * 1.1
      back = mix(Math.max(10, Math.min(back, free)), back, smooth(0.4, 0.5, w))
    }
    // Solved from where he should stand in the frame, so he is never cut off on a narrow phone or lost on a wide screen.
    const across = (back - heart * 1.1) * Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect
    let side = clamp(shot.at + heart * 0.05 * (1 - near), -0.86, 0.86)
    if (!tall && this.desk) side = Math.max(side, mix(this.desk * 2 - 1 + 1.5 / across, side, near))
    const cx = x - side * across + this.tilt.x * 1.4
    this.cam.position.set(cx + breathe, Math.max(0.42, shot.up + heart * 0.3 - this.tilt.y * 1.2), back - heart * 1.1)
    this.cam.up.set(Math.sin((shot.lean * Math.PI) / 180), 1, 0)
    // Look up as far as the place asks, but his feet always stay in the picture.
    const half = (this.cam.fov * Math.PI) / 360
    const eye = this.cam.position
    const lift = (low: number) => eye.y + Math.tan(Math.atan(low * Math.tan(half)) - Math.atan(eye.y / eye.z)) * (eye.z + 14)
    // Wide pictures shot from low down look a little higher, which sets him in the lower half, clear of the words.
    const aim = tall ? shot.aim : Math.max(shot.aim - 0.8, mix(6.4, -9, smooth(2.5, 6, shot.up)))
    // Beside a photograph the two buttons lie one above the other in his strip. He stands above both.
    const foot = this.high > 500 ? Math.min(0.6, 1 - 304 / this.high) : 0.6
    const see = new Vector3(cx + breathe, mix(Math.min(aim, lift(0.8)), lift(tall ? 0.46 : foot), near), -14)
    // Where his road climbs or leads into the picture, the camera goes with him.
    for (const q of [eye, see]) {
      q.y += wy * (0.92 - (place.keeps ?? 0))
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
    const cut = new Vector3(eye.x + (border - eye.x) * 40, 0, eye.z - eye.z * 40).applyMatrix4(this.cam.matrixWorldInverse)
    const wide = Math.tan(half) * this.cam.aspect
    const seam = cut.z > -1 ? (cut.x > 0 ? 9 : -9) : clamp((cut.x / -cut.z / wide) * 0.5 + 0.5, -9, 9)
    shared.uSeam.value.set(seam, (2 * across) / SEAM)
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
    const held = (r?: [number, number]) => (r ? smooth(r[0], r[0] + 0.03, u) * (1 - smooth(r[1] - 0.03, r[1], u)) : 0)
    const climb = Math.max(held(place.climbs), held(place.down))
    const drums = held(place.drums)
    const row = held(place.rows)
    const afloat = Boolean(b?.ride) && !(place.rows && u > place.rows[0])
    const [hop, stick] = drums ? beatOf(reduced ? 4 : time, u) : [0, 0]
    // Four claps to the round, and on the fourth he turns with all the others.
    const dance = held(place.dances)
    const step = (reduced ? 0 : time) * Math.PI * 1.5
    const spin = dance * smooth(0.72, 1, (step / (Math.PI * 4)) % 1) * Math.PI * 2
    const cloth = place.crowned
    this.walker.pose({
      crown: cloth ? 1 + (cloth[2] - 1) * smooth(cloth[0], cloth[1], u) * (1 - smooth(0.47, 0.52, u)) : 1,
      dance,
      x,
      y: wy + (afloat ? 0.12 : 0) + hop * drums * smooth(0.24, 0.42, u) * 1.15 + Math.abs(Math.sin(step)) * 0.34 * dance,
      z: wz,
      // He turns into his road, and half towards a camera that walks round him, so his outline stays his own.
      turn: Math.atan2(wz - ahead, 0.006 * L) * 0.85 * (1 - still) + ((shot.turn * Math.PI) / 180) * 0.6 + spin,
      stride: this.stride,
      // A slow step is as long as a quick one, it only comes less often. With shorter ones his feet would slide.
      going: smooth(0.03, 0.5, this.speed),
      riding: afloat,
      bare: Boolean(place.bare && u > place.bare[0] && u < place.bare[1]),
      time,
      sit: place.does === 'sit' ? still : row,
      look: place.does === 'look' ? still : 0,
      climb,
      pay: place.does === 'pay' ? smooth(0.27, 0.31, u) * (1 - smooth(0.4, 0.44, u)) : 0,
      push: held(place.pushes),
      pull: held(place.pulls),
      drum: drums,
      raised: stick,
      row,
      stroke: rowOf(reduced ? 4 : time, u),
      win: held(place.wins),
      rest: smooth(0.6, 0.95, near),
      sneeze: place.does === 'sneeze' && u > 0.26 && u < 0.46 ? (thumb < 2.4 && Math.abs(this.goal - this.pos) > 0.004 ? thumb : nose) : -1,
    })
    const tm = reduced ? 4 : time
    // Each of the two prints shows only its own things. What the cut leaves out of the picture is not drawn at all.
    const soft = SEAM / (2 * across) + 0.06 + (shared.uCut.value ? 0.36 / this.cam.aspect : 0)
    for (const [n, q] of this.built) {
      const side = n === a ? 0 : n === a + 1 ? 1 : -1
      q.group.visible = side === 0 ? seam > -soft : side === 1 ? seam < 1 + soft : false
      if (!q.group.visible) continue
      for (const m of q.mats) (m.uniforms.uMine as { value: number }).value = side
      const g = n < i ? 1 : n > i ? 0 : u
      const grows = this.under.get(q.code)?.grows
      if (grows) for (const m of q.mats) (m.uniforms.uGlow as { value: Vector4 }).value.w = grows(g)
      for (const m of q.movers) m.f(m.m, tm, g)
      for (const s of q.swarms) {
        for (let k = 0; k < s.n; k++) {
          const [px, py, pz, ry = 0, size = 1, flap = 1, tip = 0] = s.f(k, tm, g)
          s.m.setMatrixAt(k, POSE.compose(AT.set(px, py, pz), SPIN.setFromEuler(TIP.set(0, ry, tip)), BIG.set(size, size * flap, size)))
        }
        s.m.instanceMatrix.needsUpdate = true
      }
    }
    this.weather.update(
      (nextSide ? ga : gb) > 0.56 ? (here.later === 'clear' ? undefined : (here.later ?? here.weather)) : here.weather,
      x,
      dt,
      time,
      reduced,
    )

    // Photographs open out of the sun.
    const code = this.wrap(i)
    const list = photos[code] ?? []
    const s = clamp((u - from) / (to - from))
    const n = list.length
    const f = s * n
    const nth = Math.min(n - 1, Math.floor(f))
    const inside = n ? f - nth : 0
    const last = nth === n - 1
    let on = 0
    if (n && u > from - 0.02 && u < to) on = smooth(0, 0.34, inside) * (1 - smooth(last ? 0.8 : 0.9, last ? 0.99 : 1, inside))
    // Whoever stops in the middle of it sees it open all the way, or not at all. Half of it is only a smudge.
    const rest = performance.now() - this.stirred > 260
    this.calm += ((rest ? 1 : 0) - this.calm) * (reduced ? 1 : 1 - Math.exp(-dt * (rest ? 3.2 : 9)))
    if (on > 0 && on < 1) on = mix(on, on > 0.3 ? 1 : 0, this.calm)
    const ph = this.photo.material.uniforms as Record<string, { value: unknown }>
    const now = list[Math.max(0, nth)]
    const tex = this.pics.get(now)
    // Only what he can reach from where he stands now, the nearest first. While he is still running nothing is asked for.
    if (Math.abs(this.goal - this.pos) < 0.25) {
      const after = last ? photos[this.wrap(i + 1)]?.[0] : list[nth + 1]
      this.pics.want(
        [
          now && { ref: now, sharp: u > 0.2 },
          after && { ref: after, sharp: false },
          u > 0.4 && !last && list[nth + 2] && { ref: list[nth + 2] as PhotoRef, sharp: false },
        ].filter((q): q is { ref: PhotoRef; sharp: boolean } => Boolean(q)),
      )
    }
    this.photo.visible = Boolean(tex) && on > 0.001
    if (this.photo.visible && tex) {
      const ref = list[nth] as PhotoRef
      if (ph.uMap) ph.uMap.value = tex
      uv<Vector2>(this.photo, 'uMapSize').set(ref.w, ref.h)
      uv<Vector2>(this.photo, 'uFocal').set(...ref.focal)
      if (ph.uShow) ph.uShow.value = on
      if (ph.uUseB) ph.uUseB.value = nextSide ? 0 : 1
      const sun = uv<Vector3>(this.sky, nextSide ? 'uSunPos' : 'uSunPosB')
      // Out of the sun, or where there is none, out of his own hand.
      if (sun.z > 0.01) uv<Vector2>(this.photo, 'uFrom').set(sun.x, sun.y)
      else {
        const hand = new Vector3(x, wy + 1.4, wz).project(this.cam)
        uv<Vector2>(this.photo, 'uFrom').set(hand.x * 0.5 + 0.5, hand.y * 0.5 + 0.5)
      }
      this.line = clamp(new Vector3(x, wy, wz).project(this.cam).y * 0.5 + 0.5 + 0.012, 0, 0.6)
      this.kept += (this.room - this.kept) * (reduced ? 1 : 1 - Math.exp(-dt * 6))
      this.box = this.boxOf(ref)
      uv<Vector3>(this.photo, 'uBox').set(...this.box)
      if (ph.uRoof) ph.uRoof.value = this.wide < this.high ? this.roof : 0
      if (ph.uZoom) ph.uZoom.value = reduced ? 1 : 1.02 + inside * 0.09
    }
    // On a slow line the picture may still be on its way. Then the words say so instead of nothing happening.
    const late = n > 0 && !tex && u > from + 0.03 && u < to - 0.02
    this.onFrame(this.pos, tex ? on : 0, late ? -2 : Math.max(0, nth))
    this.r.clear()
    this.cam.layers.set(0)
    this.r.render(this.scene, this.cam)
    if (this.photo.visible) {
      this.r.clearDepth()
      this.cam.layers.set(1)
      this.r.render(this.scene, this.cam)
      this.cam.layers.set(2)
      this.cutOut(smooth(0.3, 0.8, on))
      this.r.render(this.scene, this.cam)
    }
  }
  /** A thin edge of paper all round him, as if he had been cut out and laid on the picture. */
  private cutOut(much: number) {
    if (much < 0.02) return
    const w = clamp(Math.min(this.wide, this.high) * 0.0048, 1.6, 4) * much
    const off = (this.edge.uniforms.uOff as { value: Vector2 }).value
    this.scene.overrideMaterial = this.edge
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      off.set((Math.cos(a) * w * 2) / this.wide, (Math.sin(a) * w * 2) / this.high)
      this.r.render(this.scene, this.cam)
    }
    this.scene.overrideMaterial = null
  }

  /** Share of the picture below the horizon where there is nothing at all, 0..1. The world has no edge, so it must be 0. */
  gap(): number {
    const g = this.r.getContext()
    const [w, h] = [g.drawingBufferWidth, g.drawingBufferHeight]
    // The horizon is a straight line on the screen, and it tilts when the camera does.
    const dir = this.cam.getWorldDirection(new Vector3())
    const far = (turn: number) =>
      new Vector3(dir.x, 0, dir.z).normalize().applyAxisAngle(UP, turn).multiplyScalar(4e5).add(this.cam.position).project(this.cam)
    const [p, q] = [far(0.1), far(-0.1)]
    const level = (x: number) => p.y + ((x - p.x) * (q.y - p.y)) / (q.x - p.x)
    this.sky.visible = false
    this.weather.points.visible = false
    this.r.setClearColor('#ff00ff')
    this.r.clear()
    this.cam.layers.set(0)
    this.r.render(this.scene, this.cam)
    const px = new Uint8Array(w * h * 4)
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, px)
    this.r.setClearColor('#0b1026')
    this.sky.visible = true
    let none = 0
    for (let x = 0; x < w; x += 3) {
      const top = Math.min(h, Math.floor((level((x / w) * 2 - 1) * 0.5 + 0.5 - 0.004) * h))
      for (let y = 0; y < top; y += 3) {
        const i = (y * w + x) * 4
        if (px[i] === 255 && px[i + 1] === 0 && px[i + 2] === 255) none++
      }
    }
    return (none * 9) / (w * h)
  }

  stats() {
    return { calls: this.r.info.render.calls, tris: this.r.info.render.triangles, geos: this.r.info.memory.geometries, dpr: this.dpr }
  }

  dispose() {
    this.dead = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
    window.removeEventListener('pointermove', this.point)
    window.removeEventListener('deviceorientation', this.sway)
    document.removeEventListener('visibilitychange', this.wake)
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    for (const b of this.built.values()) b.dispose()
    this.pics.dispose()
    this.r.dispose()
  }
}
