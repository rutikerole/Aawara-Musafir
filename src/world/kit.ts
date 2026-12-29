import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  ShapeUtils,
  Sphere,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { Ink } from './print'

export type P2 = [number, number]
export type P3 = [number, number, number]
/** Same numbers every visit: a place should not rearrange itself. */
export function dice(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Corners of loose triangles, three numbers each. */
type Corners = ArrayLike<number>
const loose = (g: BufferGeometry): Corners => {
  const p = g.getAttribute('position')
  const n = g.index?.count ?? p.count
  const out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const j = g.index ? g.index.getX(i) : i
    out[i * 3] = p.getX(j)
    out[i * 3 + 1] = p.getY(j)
    out[i * 3 + 2] = p.getZ(j)
  }
  g.dispose()
  return out
}
/** Each simple shape is made once at size 1 and only stretched after that. */
const patterns = new Map<string, Corners>()
const pattern = (name: string, make: () => BufferGeometry) => {
  let c = patterns.get(name)
  if (!c) {
    c = loose(make())
    patterns.set(name, c)
  }
  return c
}

/** A paper cut-out with a little thickness, as loose triangles. z runs from -depth/2 to depth/2. */
function slab(pts: P2[], holes: P2[][], depth: number): Corners {
  const line = pts.map(([x, y]) => new Vector2(x, y))
  if (ShapeUtils.isClockWise(line)) line.reverse()
  const inner = holes.map((h) => {
    const l = h.map(([x, y]) => new Vector2(x, y))
    if (!ShapeUtils.isClockWise(l)) l.reverse()
    return l
  })
  const all = [line, ...inner].flat()
  const out: number[] = []
  const a = -depth / 2
  const b = depth / 2
  const put = (v: Vector2 | undefined, z: number) => out.push(v?.x ?? 0, v?.y ?? 0, z)
  for (const [i = 0, j = 0, k = 0] of ShapeUtils.triangulateShape(line, inner)) {
    put(all[i], b)
    put(all[j], b)
    put(all[k], b)
    put(all[k], a)
    put(all[j], a)
    put(all[i], a)
  }
  for (const ring of [line, ...inner])
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]
      const q = ring[(i + 1) % ring.length]
      put(p, a)
      put(q, a)
      put(q, b)
      put(p, a)
      put(q, b)
      put(p, b)
    }
  return out
}

/** One growing sheet that every shape is glued on. Used again for the next place, so a border makes no rubbish. */
class Sheet {
  n = 0
  pos = new Float32Array(3 * 20_000)
  nor = new Float32Array(3 * 20_000)
  ink = new Float32Array(20_000)
  swy = new Float32Array(20_000)
  room(more: number) {
    if (this.n + more <= this.ink.length) return
    const size = Math.max(this.n + more, this.ink.length * 2)
    for (const [k, w] of [
      ['pos', 3],
      ['nor', 3],
      ['ink', 1],
      ['swy', 1],
    ] as const) {
      const next = new Float32Array(size * w)
      next.set(this[k])
      this[k] = next
    }
  }
}
const spare: Sheet[] = []

const M = new Matrix4()
const X = new Matrix4()

/**
 * Cuts paper: simple shapes, each in one ink, glued into a single mesh per place.
 * Calls are only written down. The cutting itself is done by `work`, a little at a time, so walking never stutters.
 */
export class Kit {
  private ops: (() => void)[] = []
  private next = 0
  /** Everything added is moved by this first, so a whole hut can be built at the origin and placed. */
  private at = new Matrix4()
  private sheet: Sheet | null = null
  /** When set, everything glued on faces this way for the light: the ink of a fold in the skin, or the white of a fall. */
  private faces: P3 | null = null

  light(to: P3 | null): this {
    this.ops.push(() => {
      this.faces = to
    })
    return this
  }
  /** Everything after this is printed clean, as if in full light: foam, spray, the white of a fall. */
  bright(on = true): this {
    return this.light(on ? [0, 1, 0] : null)
  }
  place(x: number, y: number, z: number, ry = 0, s: number | [number, number, number] = 1, rz = 0): this {
    this.ops.push(() =>
      this.at.compose(
        new Vector3(x, y, z),
        new Quaternion().setFromEuler(new Euler(0, ry, rz)),
        typeof s === 'number' ? new Vector3(s, s, s) : new Vector3(...s),
      ),
    )
    return this
  }
  home(): this {
    this.ops.push(() => this.at.identity())
    return this
  }

  /** Glues loose triangles on. sway: how much the wind takes them, by their height above the place's own zero. */
  private glue(c: Corners, ink: Ink, local?: Matrix4, sway?: (y: number) => number) {
    const s = this.sheet as Sheet
    const n = c.length / 3
    s.room(n)
    const e = (local ? M.multiplyMatrices(this.at, local) : M.copy(this.at)).elements as unknown as number[]
    const [a = 0, b = 0, d = 0, , f = 0, g = 0, h = 0, , i = 0, j = 0, k = 0, , x0 = 0, y0 = 0, z0 = 0] = e
    const base = this.at.elements[13] ?? 0
    const { pos, nor } = s
    let o = s.n * 3
    for (let q = 0; q < c.length; q += 3, o += 3) {
      const x = c[q] as number
      const y = c[q + 1] as number
      const z = c[q + 2] as number
      pos[o] = a * x + f * y + i * z + x0
      pos[o + 1] = b * x + g * y + j * z + y0
      pos[o + 2] = d * x + h * y + k * z + z0
    }
    // Paper is flat: one normal for each triangle.
    if (this.faces) for (let q = s.n * 3; q < o; q++) nor[q] = this.faces[q % 3] as number
    else
      for (let q = s.n * 3; q < o; q += 9) {
        const p = (m: number) => pos[q + m] as number
        const ux = p(3) - p(0)
        const uy = p(4) - p(1)
        const uz = p(5) - p(2)
        const vx = p(6) - p(0)
        const vy = p(7) - p(1)
        const vz = p(8) - p(2)
        const nx = uy * vz - uz * vy
        const ny = uz * vx - ux * vz
        const nz = ux * vy - uy * vx
        const l = Math.hypot(nx, ny, nz) || 1
        for (let m = 0; m < 9; m += 3) {
          nor[q + m] = nx / l
          nor[q + m + 1] = ny / l
          nor[q + m + 2] = nz / l
        }
      }
    s.ink.fill(ink, s.n, s.n + n)
    if (sway) for (let q = 0; q < n; q++) s.swy[s.n + q] = sway((pos[(s.n + q) * 3 + 1] as number) - base)
    else s.swy.fill(0, s.n, s.n + n)
    s.n += n
  }

  add(g: BufferGeometry, ink: Ink, local?: Matrix4, sway?: (y: number) => number): this {
    this.ops.push(() => this.glue(loose(g), ink, local, sway))
    return this
  }
  box(ink: Ink, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rz = 0): this {
    const box = pattern('box', () => new BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
    this.ops.push(() =>
      this.glue(box, ink, X.compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, ry, rz)), new Vector3(w, h, d))),
    )
    return this
  }
  cyl(ink: Ink, x: number, y: number, z: number, top: number, bottom: number, h: number, seg = 8): this {
    const r = Math.max(top, bottom)
    const c = pattern(`cyl ${seg} ${(top / r).toFixed(3)} ${(bottom / r).toFixed(3)}`, () =>
      new CylinderGeometry(top / r, bottom / r, 1, seg).translate(0, 0.5, 0),
    )
    this.ops.push(() => this.glue(c, ink, X.makeScale(r, h, r).setPosition(x, y, z)))
    return this
  }
  cone(ink: Ink, x: number, y: number, z: number, r: number, h: number, seg = 8): this {
    const c = pattern(`cone ${seg}`, () => new ConeGeometry(1, 1, seg).translate(0, 0.5, 0))
    this.ops.push(() => this.glue(c, ink, X.makeScale(r, h, r).setPosition(x, y, z)))
    return this
  }
  ball(ink: Ink, x: number, y: number, z: number, r: number, sy = 1, detail = 1, sway = 0): this {
    const c = pattern(`ball ${detail}`, () => new IcosahedronGeometry(1, detail))
    this.ops.push(() => this.glue(c, ink, X.makeScale(r, r * sy, r).setPosition(x, y, z), sway ? () => sway : undefined))
    return this
  }
  dome(ink: Ink, x: number, y: number, z: number, r: number, sy = 1, seg = 12): this {
    const c = pattern(`dome ${seg}`, () => new SphereGeometry(1, seg, 6, 0, Math.PI * 2, 0, Math.PI / 2))
    this.ops.push(() => this.glue(c, ink, X.makeScale(r, r * sy, r).setPosition(x, y, z)))
    return this
  }
  /** Turned on a lathe: pots, minarets, stupas. profile = [radius, height][] from bottom to top. */
  turn(ink: Ink, x: number, y: number, z: number, profile: P2[], seg = 10): this {
    this.ops.push(() => {
      const out: number[] = []
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2
        const b = ((i + 1) / seg) * Math.PI * 2
        const [sa, ca, sb, cb] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)]
        for (let j = 1; j < profile.length; j++) {
          const [r0, y0] = profile[j - 1] as P2
          const [r1, y1] = profile[j] as P2
          out.push(r0 * sa, y0, r0 * ca, r0 * sb, y0, r0 * cb, r1 * sa, y1, r1 * ca)
          out.push(r1 * sb, y1, r1 * cb, r1 * sa, y1, r1 * ca, r0 * sb, y0, r0 * cb)
        }
      }
      this.glue(out, ink, X.makeTranslation(x, y, z))
    })
    return this
  }
  /** A paper cut-out with a little thickness. holes are cut through. */
  cut(ink: Ink, x: number, y: number, z: number, pts: P2[], depth = 0.12, ry = 0, scale = 1, sway = 0, holes: P2[][] = []): this {
    this.ops.push(() =>
      this.glue(
        slab(pts, holes, depth),
        ink,
        X.compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, ry, 0)), new Vector3(scale, scale, 1)),
        sway ? (h) => Math.max(0, h) * sway : undefined,
      ),
    )
    return this
  }
  /** A sheet bent between two lines of points, foot and rim: a cliff, a curtain of water. */
  strip(ink: Ink, foot: P3[], rim: P3[]): this {
    this.ops.push(() => {
      const out: number[] = []
      for (let i = 1; i < foot.length; i++) {
        const [a, b, c, d] = [foot[i - 1], foot[i], rim[i], rim[i - 1]] as [P3, P3, P3, P3]
        out.push(...a, ...b, ...c, ...a, ...c, ...d)
      }
      this.glue(out, ink)
    })
    return this
  }
  /** Roof with a ridge along x. */
  roof(ink: Ink, x: number, y: number, z: number, w: number, h: number, d: number, over = 0.18): this {
    const a = d / 2 + over
    this.ops.push(() =>
      this.glue(
        slab(
          [
            [-a, 0],
            [a, 0],
            [0, h],
          ],
          [],
          w + over * 2,
        ),
        ink,
        X.makeRotationY(Math.PI / 2).setPosition(x, y, z),
      ),
    )
    return this
  }
  /** A hanging line of small flags or lamps between two points. */
  string(inks: Ink[], a: [number, number, number], b: [number, number, number], n: number, sag: number, size: number, line: Ink): this {
    const at = (t: number) =>
      [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t] as const
    for (let i = 0; i < n; i++) {
      const [x, y, z] = at((i + 0.5) / n)
      const [x0, y0, z0] = at(i / n)
      const [x1, y1, z1] = at((i + 1) / n)
      this.beam(line, [x0, y0, z0], [x1, y1, z1], 0.035)
      this.cut(
        inks[i % inks.length] as Ink,
        x,
        y - size,
        z,
        [
          [-size * 0.42, 0],
          [size * 0.42, 0],
          [size * 0.42, size],
          [-size * 0.42, size],
        ],
        0.02,
        0,
        1,
        0.5,
      )
    }
    return this
  }
  beam(ink: Ink, a: [number, number, number], b: [number, number, number], r = 0.06): this {
    const c = pattern('beam', () => new CylinderGeometry(1, 1, 1, 5))
    this.ops.push(() => {
      const A = new Vector3(...a)
      const d = new Vector3(...b).sub(A)
      const l = d.length()
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize())
      this.glue(c, ink, X.compose(A.addScaledVector(d, 0.5), q, new Vector3(r, l, r)))
    })
    return this
  }

  /** Goes on cutting until the clock says stop. True when everything is glued. */
  work(until = Number.POSITIVE_INFINITY): boolean {
    this.sheet ??= spare.pop() ?? new Sheet()
    if (this.next === 0) this.sheet.n = 0
    while (this.next < this.ops.length) {
      ;(this.ops[this.next++] as () => void)()
      if (performance.now() > until) break
    }
    return this.next >= this.ops.length
  }
  build(): BufferGeometry {
    this.work()
    const s = this.sheet as Sheet
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(s.pos.slice(0, s.n * 3), 3))
    g.setAttribute('normal', new BufferAttribute(s.nor.slice(0, s.n * 3), 3))
    g.setAttribute('ink', new BufferAttribute(s.ink.slice(0, s.n), 1))
    g.setAttribute('sway', new BufferAttribute(s.swy.slice(0, s.n), 1))
    g.boundingSphere = new Sphere()
    g.computeBoundingSphere()
    spare.push(s)
    this.sheet = null
    this.ops = []
    return g
  }
}
