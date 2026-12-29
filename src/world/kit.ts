import {
  BufferGeometry as BG,
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { Ink } from './print'

export type P2 = [number, number]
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

const m4 = new Matrix4()
const v = new Vector3()

/** Cuts paper: simple shapes, each in one ink, glued into a single mesh per place. */
export class Kit {
  pos: number[] = []
  nor: number[] = []
  ink: number[] = []
  swy: number[] = []
  /** Everything added is moved by this first, so a whole hut can be built at the origin and placed. */
  private at = new Matrix4()

  place(x: number, y: number, z: number, ry = 0, s: number | [number, number, number] = 1, rz = 0): this {
    this.at.compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(0, ry, rz)),
      typeof s === 'number' ? new Vector3(s, s, s) : new Vector3(...s),
    )
    return this
  }
  home(): this {
    this.at.identity()
    return this
  }

  add(g: BufferGeometry, ink: Ink, local?: Matrix4, sway: (y: number) => number = () => 0): this {
    const src = g.index ? g.toNonIndexed() : g
    if (local) src.applyMatrix4(local)
    m4.copy(this.at)
    src.applyMatrix4(m4)
    src.computeVertexNormals()
    const p = src.getAttribute('position')
    const n = src.getAttribute('normal')
    const base = this.at.elements[13] ?? 0
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i))
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i))
      this.ink.push(ink)
      this.swy.push(sway(p.getY(i) - base))
    }
    src.dispose()
    return this
  }
  box(ink: Ink, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rz = 0): this {
    return this.add(
      new BoxGeometry(w, h, d).translate(0, h / 2, 0),
      ink,
      new Matrix4().compose(v.set(x, y, z).clone(), new Quaternion().setFromEuler(new Euler(0, ry, rz)), new Vector3(1, 1, 1)),
    )
  }
  cyl(ink: Ink, x: number, y: number, z: number, top: number, bottom: number, h: number, seg = 8): this {
    return this.add(new CylinderGeometry(top, bottom, h, seg).translate(x, y + h / 2, z), ink)
  }
  cone(ink: Ink, x: number, y: number, z: number, r: number, h: number, seg = 8): this {
    return this.add(new ConeGeometry(r, h, seg).translate(x, y + h / 2, z), ink)
  }
  ball(ink: Ink, x: number, y: number, z: number, r: number, sy = 1, detail = 1, sway = 0): this {
    return this.add(new IcosahedronGeometry(r, detail).scale(1, sy, 1).translate(x, y, z), ink, undefined, sway ? () => sway : undefined)
  }
  dome(ink: Ink, x: number, y: number, z: number, r: number, sy = 1, seg = 12): this {
    return this.add(new SphereGeometry(r, seg, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, sy, 1).translate(x, y, z), ink)
  }
  /** Turned on a lathe: pots, minarets, stupas. profile = [radius, height][] from bottom to top. */
  turn(ink: Ink, x: number, y: number, z: number, profile: P2[], seg = 10): this {
    return this.add(
      new LatheGeometry(
        profile.map(([a, b]) => new Vector2(a, b)),
        seg,
      ).translate(x, y, z),
      ink,
    )
  }
  /** A paper cut-out with a little thickness. holes are cut through. */
  cut(ink: Ink, x: number, y: number, z: number, pts: P2[], depth = 0.12, ry = 0, scale = 1, sway = 0, holes: P2[][] = []): this {
    const sh = new Shape(pts.map(([a, b]) => new Vector2(a, b)))
    for (const h of holes) sh.holes.push(new Shape(h.map(([a, b]) => new Vector2(a, b))))
    const g = new ExtrudeGeometry(sh, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2)
    return this.add(
      g,
      ink,
      new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, ry, 0)), new Vector3(scale, scale, 1)),
      sway ? (h) => Math.max(0, h) * sway : undefined,
    )
  }
  /** Roof with a ridge along x. */
  roof(ink: Ink, x: number, y: number, z: number, w: number, h: number, d: number, over = 0.18): this {
    const a = d / 2 + over
    return this.add(
      new ExtrudeGeometry(new Shape([new Vector2(-a, 0), new Vector2(a, 0), new Vector2(0, h)]), {
        depth: w + over * 2,
        bevelEnabled: false,
      })
        .translate(0, 0, -(w / 2 + over))
        .rotateY(Math.PI / 2),
      ink,
      new Matrix4().makeTranslation(x, y, z),
    )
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
    const A = new Vector3(...a)
    const B = new Vector3(...b)
    const d = B.clone().sub(A)
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize())
    return this.add(
      new CylinderGeometry(r, r, d.length(), 5),
      ink,
      new Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new Vector3(1, 1, 1)),
    )
  }
  build(): BufferGeometry {
    const g = new BG()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('ink', new BufferAttribute(new Float32Array(this.ink), 1))
    g.setAttribute('sway', new BufferAttribute(new Float32Array(this.swy), 1))
    g.computeBoundingSphere()
    return g
  }
}
