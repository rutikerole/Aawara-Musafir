import { CircleGeometry, type Object3D, RingGeometry, Shape, ShapeGeometry, Vector2, Vector3 } from 'three'
import type { StateCode } from '../core/types'
import type { Kit, P2, P3 } from './kit'
import type { Ink } from './print'
import {
  acacia,
  bamboo,
  boat,
  cow,
  deep,
  flock,
  hot,
  hut,
  key,
  land,
  onion,
  palm,
  paper,
  person,
  pine,
  shikhara,
  sky,
  spread,
  tree,
  tufts,
} from './props'
import { beatOf, rowOf, SHOTS, walkAt, wayAt } from './shots'

export interface Mover {
  /** t: seconds. p: how far he is through this place, 0..1, so a thing can wait for him. */
  path: (m: Object3D, t: number, p: number) => void
}
/** Where each one of a crowd is: x, y, z, then turned by, size, how far the wings are open, and how far it is tipped over. */
export type SwarmPath = (i: number, t: number, p: number) => [number, number, number, number?, number?, number?, number?]
export interface SceneCtx {
  L: number
  rnd: () => number
  inst: (make: (k: Kit) => void, at: [number, number, number, number?, number?][]) => void
  move: (make: (k: Kit) => void, path: Mover['path']) => void
  /** Many of one thing, each on its own way: birds, leaves, lit windows. */
  swarm: (n: number, make: (k: Kit) => void, path: SwarmPath) => void
  /** Height and ink of the ground (or water). */
  ground: (y: number, ink: Ink) => void
  /** He crosses this one by boat. */
  ride: () => void
  /** Lamplight or fire: a pool that pushes the night back. Its reach may grow while he is here. */
  glow: (x: number, y: number, z: number, r: number | ((p: number) => number)) => void
}
type Scene = (k: Kit, c: SceneCtx) => void

const T = Math.PI * 2
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const birds = (c: SceneCtx, y = 8, z = -22, ink: Ink = key) =>
  c.move(
    (k) => flock(k, 7, c.rnd, ink),
    (m, t) => m.position.set(((t * 1.5 + 20) % 80) - 40, y + Math.sin(t * 0.4) * 0.5, z),
  )
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const bird = (q: Kit, ink: Ink, s = 1) =>
  q
    .cut(
      ink,
      0,
      0,
      0,
      [
        [-0.95, 0.42],
        [-0.4, 0.5],
        [0, 0.1],
        [0.4, 0.5],
        [0.95, 0.4],
        [0.42, 0.28],
        [0.12, -0.1],
        [-0.12, -0.1],
        [-0.42, 0.28],
      ],
      0.05,
      0,
      s,
    )
    .home()
/** Birds that sit still until he comes near, then all go up at once and keep turning over the place. */
const startle = (
  c: SceneCtx,
  n: number,
  ink: Ink,
  size: number,
  seat: (i: number) => [number, number, number],
  sky3: { x: number; y: number; z: number; r: number; high?: number },
  from = 0.2,
  beat = 9,
) =>
  c.swarm(
    n,
    (q) => bird(q, ink, size),
    (i, t, p) => {
      const [x, y, z] = seat(i)
      const up = ease(from + (i % 7) * 0.012, from + 0.2 + (i % 5) * 0.02, p)
      const a = i * 2.4 + t * (0.42 + (i % 4) * 0.05)
      const r = sky3.r * (0.55 + ((i * 7) % 10) / 14)
      const sit = up < 0.02
      return [
        mix(x, sky3.x + Math.cos(a) * r, up),
        mix(y, sky3.y + ((i * 5) % 9) * 0.4 * (sky3.high ?? 1) + Math.sin(t * 0.8 + i) * 0.4, up) + Math.sin(up * Math.PI) * 1.6,
        mix(z, sky3.z + Math.sin(a) * r * 0.5, up),
        up * Math.sin(a) * 0.5,
        sit ? 0.62 : 0.62 + up * 0.38,
        sit ? 0.45 : 0.35 + Math.abs(Math.sin(t * beat + i * 1.7)) * 1.1,
      ]
    },
  )
/** The line he walks on. */
const path = (k: Kit, ink: Ink = sky, w = 2.3) => k.box(ink, 0, -0.04, 0.1, 64.02, 0.05, w)
const bank = (k: Kit, ink: Ink = land, h = 0.7) => k.box(ink, 0, -h, 0.3, 64.02, h, 3.4)
/** Stone under his feet wherever his road climbs, down to `depth` below the path. */
const steps = (k: Kit, code: StateCode, from: number, to: number, depth = 0) => {
  const n = Math.round(((to - from) * 64) / 0.8)
  for (let i = 0; i <= n; i++) {
    const w = from + ((to - from) * i) / n
    const [y, z] = wayAt(SHOTS[code].way, w)
    if (y < 0.06 && z > -0.8) continue
    const x = (w - 0.5) * 64
    const top = Math.round(y * 3) / 3
    k.box(deep, x, -depth, z - 0.1, 0.86, top + depth - 0.16, 2.2).box(sky, x, top - 0.16, z, 0.94, 0.15, 2.5)
  }
}
const front = (c: SceneCtx, n: number, ink: Ink = key, h = 1, y = 0) =>
  c.inst((k) => tufts(k, c.rnd, ink, h), spread(n, c.rnd, -32, 32, 3.2, 6.5, y, 0.7, 1.5))
/** The same outline with its corners rounded off, for skin and stone. */
const soft = (pts: P2[], n = 4): P2[] =>
  pts.flatMap((b, i) => {
    const [a, c, d] = [-1, 1, 2].map((o) => pts[(i + o + pts.length) % pts.length]) as [P2, P2, P2]
    return Array.from({ length: n }, (_, k): P2 => {
      const t = k / n
      const f = (q: 0 | 1) =>
        0.5 *
        (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)
      return [f(0), f(1)]
    })
  })
/** One long run of falling water, thin where it lets go and torn where it lands. One wide and one high. */
const DROP: P2[] = [
  [0.04, 1],
  [0.24, 0.74],
  [0.46, 0.42],
  [0.5, 0.24],
  [0.3, 0.1],
  [0.22, 0],
  [0.02, 0.13],
  [-0.16, 0.04],
  [-0.34, 0.16],
  [-0.5, 0.34],
  [-0.36, 0.56],
  [-0.12, 0.8],
]
/** Water in a wide curtain: a long strand with no corner anywhere. */
const STRAND: P2[] = soft(
  [
    [0, 1],
    [0.26, 0.86],
    [0.46, 0.5],
    [0.4, 0.16],
    [0.12, 0],
    [-0.16, 0],
    [-0.42, 0.18],
    [-0.46, 0.5],
    [-0.24, 0.86],
  ],
  2,
)
/**
 * Water that falls: drops let go at the rim, get faster and longer, and are cut off by the pool. It is never still.
 * lane: where drop i comes down, x and z, turned by, height of the rim and of the pool, and how wide it is.
 */
const falls = (
  c: SceneCtx,
  n: number,
  ink: Ink,
  lane: (i: number) => [number, number, number, number, number, number],
  secs = 1.5,
  long = 0.6,
  shape = DROP,
) =>
  c.swarm(
    n,
    (q) => {
      q.bright(ink === paper || ink === sky)
      if (shape === DROP) q.cut(ink, 0, 0, 0, DROP, 0.06)
      else q.add(new ShapeGeometry(new Shape(shape.map(([x, y]) => new Vector2(x, y)))), ink)
    },
    (i, t) => {
      const [x, z, ry, rim, pool, w] = lane(i)
      const h = rim - pool
      const len = h * long * (0.7 + ((i * 7) % 10) / 14)
      const f = (t / (secs * (0.85 + ((i * 3) % 7) / 20)) + i * 0.618) % 1
      const d = (h + len) * f * (0.5 + 0.5 * f)
      const head = Math.min(d, h)
      const tall = head - Math.max(0, d - len)
      return tall < 0.02 ? [x, pool - 9, z, ry, 0.001] : [x, rim - head, z, ry, w, tall / w]
    },
  )
/** The outline of a cloud cut from paper, `n` bumps wide, flat at the bottom. */
const cloud = (r: () => number, n: number, w: number, h: number): P2[] => {
  const bumps = Array.from({ length: n }, (_, i) => {
    const u = n > 1 ? i / (n - 1) : 0.5
    return [(u - 0.5) * w * 0.78, h * (0.25 + 0.42 * Math.sin(Math.PI * u) * (0.75 + r() * 0.5)), (w / n) * (0.62 + r() * 0.24)] as const
  })
  const out: P2[] = [[w / 2, 0]]
  for (let k = 0; k <= 44; k++) {
    const x = w / 2 - (w * k) / 44
    let y = 0
    for (const [cx, cy, q] of bumps) if (Math.abs(x - cx) < q) y = Math.max(y, cy + Math.sqrt(q * q - (x - cx) ** 2) * 0.9)
    out.push([x, y * Math.min(1, (w / 2 - Math.abs(x)) / (w * 0.09))])
  }
  out.push([-w / 2, 0])
  return out
}
/** Where falling water lands it boils: paper clouds that swell up and sink back. */
const foam = (c: SceneCtx, n: number, at: (i: number) => P3, size: number, back: Ink = sky) => {
  const [a, b] = [cloud(c.rnd, 5, 3.2, 1.1), cloud(c.rnd, 4, 2.7, 0.8)]
  c.swarm(
    n,
    (q) => q.bright().cut(back, 0.25, 0, -0.1, a, 0.05).cut(paper, 0, 0, 0.1, b, 0.05),
    (i, t) => {
      const [x, y, z] = at(i)
      const f = (t * (0.55 + (i % 4) * 0.07) + i * 0.618) % 1
      const up = Math.sin(f * Math.PI)
      return [
        x + Math.sin(i * 5 + t * 0.5) * 0.25,
        y - 0.5 + up * 0.55,
        z,
        i % 2 ? Math.PI : 0,
        size * (0.55 + up * 0.55 + (i % 3) * 0.12),
        0.7 + up * 0.7,
      ]
    },
  )
}
const not =
  (x0: number, x1: number, z0 = -26, z1 = 2) =>
  (x: number, z: number) =>
    x > x0 && x < x1 && z > z0 && z < z1

/** Where he is, in steps, for a place where he keeps the common pace: brisk in, slow while the thing happens, and out. */
const his = (p: number) =>
  (p < 0.1 ? p * 4.2 - 0.5 : p < 0.5 ? -0.08 + (p - 0.1) * 0.45 : p < 0.9 ? 0.1 + (p - 0.5) * 0.125 : 0.15 + (p - 0.9) * 3.5) * 64
/** A flat sheet standing upright, with no thickness: for water, of which there is a lot. */
const flatOf = (pts: P2[]) => new ShapeGeometry(new Shape(pts.map(([x, y]) => new Vector2(x, y))))
/** A flat sheet lying on the ground, given as x and z. */
const sheetOf = (pts: P2[]) => new ShapeGeometry(new Shape(pts.map(([x, z]) => new Vector2(x, -z)))).rotateX(-Math.PI / 2)
/** The face of a small whitewashed church, and its door. */
const FRONT: P2[] = [
  [-3.5, 0],
  [3.5, 0],
  [3.5, 5.6],
  [2.3, 5.9],
  [1.9, 7],
  [0.9, 7.5],
  [0.8, 8.4],
  [0, 9.2],
  [-0.8, 8.4],
  [-0.9, 7.5],
  [-1.9, 7],
  [-2.3, 5.9],
  [-3.5, 5.6],
]
/** The front flipper of a turtle, stretched back from the shoulder. */
const FIN: P2[] = [
  [0.1, 0],
  [0.16, 0.18],
  [0.1, 0.36],
  [-0.06, 0.5],
  [-0.2, 0.52],
  [-0.22, 0.42],
  [-0.1, 0.28],
  [-0.08, 0],
]
const ARCH: P2[] = [
  [-0.75, 0],
  [0.75, 0],
  [0.75, 1.9],
  [0, 2.7],
  [-0.75, 1.9],
]
/** A stone horse of Konark, looking along the road: body, neck and head. Then its mane and tail. */
const HORSE: P2[] = [
  [-0.9, 1.1],
  [-0.95, 1.4],
  [-0.6, 1.52],
  [0.1, 1.44],
  [0.5, 1.5],
  [0.78, 1.95],
  [1.02, 2.2],
  [1.12, 2.36],
  [1.2, 2.14],
  [1.5, 1.78],
  [1.62, 1.6],
  [1.5, 1.48],
  [1.2, 1.66],
  [1.02, 1.6],
  [0.86, 1.2],
  [0.6, 0.95],
  [-0.5, 0.95],
]
const MANE: P2[] = [
  [0.3, 1.46],
  [0.5, 1.95],
  [0.9, 2.35],
  [1.1, 2.3],
  [0.85, 1.98],
  [0.55, 1.5],
]
/** An elephant cow that faces him: everything but legs, ears and trunk. */
const COW: P2[] = [
  [3.0, 2.2],
  [3.12, 3.5],
  [2.5, 4.55],
  [1.0, 4.95],
  [-0.6, 4.72],
  [-1.5, 4.62],
  [-2.2, 5.2],
  [-3.1, 5.25],
  [-3.8, 4.7],
  [-4.12, 3.9],
  [-3.95, 3.2],
  [-3.2, 2.85],
  [-2.5, 2.95],
  [-1.9, 2.4],
  [-1.5, 1.85],
  [0, 1.65],
  [1.8, 1.75],
]
const EAR: P2[] = [
  [-0.15, 0],
  [0.6, 0.18],
  [1.35, -0.2],
  [1.45, -1],
  [1.0, -1.7],
  [0.55, -2.2],
  [0.25, -1.5],
  [-0.05, -0.8],
]
/** A sangai: body, neck and head. Its legs in the air, its legs on the ground, and the bow it wears on its head. */
const DEER: P2[] = [
  [-1, 1.22],
  [-1.05, 1.5],
  [-0.5, 1.52],
  [0.3, 1.42],
  [0.65, 1.56],
  [0.86, 1.95],
  [0.78, 2.3],
  [1.02, 2.24],
  [1.3, 2.16],
  [1.64, 1.92],
  [1.56, 1.8],
  [1.24, 1.82],
  [1.1, 1.5],
  [0.85, 1.12],
  [0.2, 1.02],
  [-0.6, 1.05],
]
const LEAP: P2[][] = [
  [
    [0.55, 1.35],
    [0.9, 1.2],
    [1.5, 1.28],
    [1.95, 0.98],
    [2.0, 1.06],
    [1.55, 1.42],
    [0.9, 1.45],
  ],
  [
    [0.5, 1.3],
    [0.8, 1.1],
    [1.3, 0.98],
    [1.6, 0.6],
    [1.67, 0.67],
    [1.4, 1.12],
    [0.85, 1.35],
  ],
  [
    [-0.95, 1.45],
    [-1.35, 1.05],
    [-2.0, 0.92],
    [-2.35, 0.62],
    [-2.3, 0.56],
    [-1.95, 0.8],
    [-1.25, 0.88],
    [-0.5, 1.15],
  ],
  [
    [-0.95, 1.4],
    [-1.25, 0.9],
    [-1.75, 0.65],
    [-2.0, 0.3],
    [-1.94, 0.25],
    [-1.65, 0.54],
    [-1.1, 0.75],
    [-0.5, 1.1],
  ],
]
const STAND: P2[][] = [0.68, 0.45, -0.62, -0.88].map((x) => [
  [x - 0.13, 1.25],
  [x + 0.13, 1.25],
  [x + 0.05, 0.6],
  [x + 0.05, 0],
  [x - 0.05, 0],
  [x - 0.05, 0.6],
])
const ANTLER: P2[] = [
  [0, 0],
  [0.35, 0.05],
  [0.75, 0.3],
  [0.72, 0.36],
  [0.35, 0.16],
  [0, 0.14],
  [-0.3, 0.45],
  [-0.32, 0.9],
  [-0.05, 1.3],
  [0.25, 1.35],
  [0.22, 1.42],
  [-0.12, 1.4],
  [-0.42, 0.95],
  [-0.42, 0.4],
  [-0.12, 0.02],
]
const REED: P2[] = [
  [-0.12, 0],
  [-0.5, 0.62],
  [-0.05, 0.2],
  [-0.16, 0.95],
  [0.04, 0.25],
  [0.2, 1.05],
  [0.13, 0.22],
  [0.5, 0.7],
  [0.2, 0],
]

/** Where he is, in the measure of the place, when the photographs are behind him and there is one thing left to see. */
const spotX = (code: StateCode, p = 0.89) => (walkAt(code, p) - 0.5) * 64

export const SCENES: Record<StateCode, Scene> = {
  // The dune was only asleep. It gets up with the golden fort on its back, and wants to know who is walking there.
  RJ(k, c) {
    c.ground(0, land)
    path(k, sky)
    c.glow(12, 5, -16, (p) => ease(0.36, 0.5, p) * 15)
    for (const [x, z, s] of [
      [-25, -17, 1.2],
      [-12, -25, 1.9],
      [24, -25, 1.7],
      [31, -15, 1.1],
    ] as const)
      k.place(x, 0, z, 0, [s, s, 1])
        .cut(
          land,
          0,
          -0.4,
          0,
          soft([
            [-13, 0],
            [-8, 1.1],
            [-3, 2.5],
            [0.5, 3.1],
            [3, 2.1],
            [7, 0.9],
            [13, 0],
          ]),
          5,
        )
        .home()

    const X0 = 6.6
    const Z = -14.5
    /** How far it has got up: 0 a dune, 1 a camel. Behind the photographs it lies down again. */
    const up = (p: number) => ease(0.125, 0.25, p) - ease(0.865, 0.945, p) * 0.94
    /** Hind legs first, the way they all do it, and everybody up there holds on. */
    const pitch = (p: number) =>
      Math.sin(clamp01((p - 0.125) / 0.125) * Math.PI) * -0.15 + Math.sin(clamp01((p - 0.865) / 0.08) * Math.PI) * 0.1
    const lift = (p: number) => -6.1 + up(p) * 6.1
    const breath = (t: number, p: number) => Math.sin(t * 1.1) * (0.05 + 0.05 * (1 - up(p)))
    const ride = (m: Object3D, t: number, p: number) => {
      m.position.set(X0, lift(p) + breath(t, p), Z)
      m.rotation.z = pitch(p)
    }
    // The body, seen from the side: belly, chest, hump. Asleep only the back looks out, and it is a dune like the others.
    c.move((q) => {
      for (const [x, ink] of [
        [-3.4, deep],
        [5.4, deep],
        [-4.8, land],
        [4.1, land],
      ] as const)
        q.cut(
          ink,
          x,
          0,
          ink === deep ? -1.6 : 1.3,
          soft([
            [-0.95, 6.4],
            [-0.5, 3.4],
            [-0.6, 0.8],
            [-1, 0],
            [0.7, 0],
            [0.5, 0.8],
            [0.55, 3.4],
            [1.25, 6.4],
          ]),
          0.9,
        )
      q.cut(
        land,
        0,
        0,
        0,
        soft([
          [-7.4, 6.8],
          [-6.4, 5.3],
          [-3, 5],
          [0, 4.5],
          [3.4, 4.9],
          [6.2, 5.6],
          [7.4, 7.2],
          [6.9, 8.5],
          [4.6, 9.2],
          [2.6, 10],
          [0.4, 10.4],
          [-2, 9.9],
          [-4, 9.1],
          [-6.4, 8.8],
        ]),
        3,
      )
      // Wind has combed the sand on it, and it still wears its rug.
      for (let i = 0; i < 6; i++)
        q.beam(deep, [-5.6 + i * 0.5, 7.9 - i * 0.42, 1.53], [-1 + i * 0.9, 8.3 - i * 0.55, 1.53], 0.045).beam(
          deep,
          [-1 + i * 0.9, 8.3 - i * 0.55, 1.53],
          [5.8 - i * 0.2, 7.9 - i * 0.5, 1.53],
          0.045,
        )
      q.cut(
        hot,
        0.3,
        6.6,
        1.6,
        [
          [-3, 3],
          [3, 3],
          [3.3, 0.3],
          [-3.3, 0.3],
        ],
        0.12,
      ).box(sky, 0.3, 7.25, 1.7, 6.3, 0.2, 0.06)
      for (let i = 0; i < 9; i++)
        q.cut(
          i % 2 ? sky : paper,
          -2.5 + i * 0.7,
          7.75,
          1.7,
          [
            [-0.26, 0.4],
            [0, 0],
            [0.26, 0.4],
            [0, 0.8],
          ],
          0.05,
        ).cut(
          i % 2 ? sky : hot,
          -2.7 + i * 0.75,
          6.3,
          1.64,
          [
            [-0.14, 0.65],
            [0.14, 0.65],
            [0.2, 0],
            [-0.2, 0],
          ],
          0.06,
          0,
          1,
          0.3,
        )
      // The tail.
      q.beam(land, [7.1, 7.6, 0], [7.9, 5.6, 0.2], 0.16).cone(deep, 7.95, 4.6, 0.2, 0.34, 1.2, 6)
    }, ride)
    // The golden fort: round towers in a ring, a palace with its domes, and houses that lean on one another.
    c.move(
      (q) => {
        const towers: [number, number, number][] = [
          [-3.6, 8.7, 2.5],
          [-2.3, 9.3, 2.8],
          [-0.9, 9.7, 3],
          [0.6, 9.8, 3.1],
          [2.1, 9.6, 2.9],
          [3.5, 9, 2.6],
        ]
        for (const [x, y, h] of towers) q.cyl(sky, x, y, 0.9, 0.62, 0.78, h, 9).cyl(deep, x, y + h, 0.9, 0.72, 0.64, 0.24, 9)
        q.box(sky, 0, 9, 0.4, 7, 2.5, 1.2)
          .box(land, -1.7, 11.2, -0.4, 2.2, 2.2, 1.4)
          .box(sky, 0.7, 11.2, -0.5, 2.8, 3.1, 1.4)
          .box(hot, 0.7, 14.2, -0.5, 3, 0.2, 1.6)
          .box(land, 2.7, 11.2, -0.4, 1.4, 1.7, 1.4)
        onion(q, -0.2, 14.4, -0.5, 0.55, sky)
        onion(q, 1.6, 14.4, -0.5, 0.55, sky)
        onion(q, -1.7, 13.4, -0.4, 0.5, sky)
        for (let i = 0; i < 4; i++) q.box(key, -0.35 + i * 0.7, 12.9, 0.22, 0.3, 0.6, 0.05)
        q.beam(key, [0.7, 14.2, -0.5], [0.7, 16.4, -0.5], 0.05).cut(
          hot,
          0.7,
          15.5,
          -0.5,
          [
            [0, 0],
            [0, 0.8],
            [1.5, 0.4],
          ],
          0.04,
          0,
          1,
          0.7,
        )
      },
      (m, t, p) => {
        ride(m, t, p)
        // Everything on a camel is a little late.
        m.rotation.z += Math.sin(t * 1.1 - 0.7) * 0.006 + Math.sin(clamp01((p - 0.15) / 0.13) * T) * 0.035
      },
    )
    // Behind the photographs it is night, and up there they light their lamps, one house after the other.
    const panes: P2[] = [
      [-3.6, 10.2],
      [-2.3, 11],
      [-0.9, 11.4],
      [0.6, 11.7],
      [2.1, 11.3],
      [3.5, 10.4],
      [-2.2, 12.2],
      [-1.2, 12.2],
      [0, 13],
      [1.4, 13],
      [2.6, 12.1],
      [0.7, 12],
    ]
    c.swarm(
      panes.length,
      (q) => q.box(hot, 0, 0, 0, 0.34, 0.5, 0.06),
      (i, t, p) => {
        const [x, y] = panes[i] as P2
        const on = ease(0.36 + i * 0.011, 0.37 + i * 0.011, p)
        const a = pitch(p)
        return [
          X0 + x * Math.cos(a) - y * Math.sin(a),
          lift(p) + breath(t, p) + y * Math.cos(a) + x * Math.sin(a),
          Z + (i < 6 ? 1.72 : 0.42),
          0,
          0.001 + on * 1.05,
        ]
      },
    )
    // Neck and head: they come out of the sand last, go up, and then come down to him, all the way.
    const look = (p: number) => ease(0.2, 0.29, p) - ease(0.85, 0.92, p)
    const bow = (p: number) => ease(0.33, 0.41, p) * (1 - ease(0.84, 0.88, p))
    c.move(
      (q) => {
        q.cut(
          land,
          0,
          0,
          0,
          soft([
            [1.4, -1.5],
            [1.2, 1.4],
            [-0.4, 0.7],
            [-1.9, 0.6],
            [-3, 1.6],
            [-3.5, 3.4],
            [-3.8, 5.1],
            [-4.9, 5.2],
            [-5, 3.2],
            [-4.4, 0.8],
            [-3.2, -1.1],
            [-1, -1.9],
          ]),
          1.1,
        )
          .place(-4.5, 5.3, 0.1)
          // The face: a long lip, a heavy lid, and lashes like brooms.
          .cut(
            land,
            0,
            0,
            0,
            soft([
              [0.95, -0.7],
              [1.05, 0.5],
              [0.3, 1.05],
              [-0.9, 0.8],
              [-2.2, 0.35],
              [-2.9, 0.1],
              [-3.1, -0.45],
              [-2.7, -0.95],
              [-1.6, -0.9],
              [-0.3, -1],
            ]),
            1.3,
          )
          .cut(
            deep,
            0.55,
            0.7,
            0.2,
            soft([
              [0, 0],
              [0.55, 0.15],
              [0.7, 0.95],
              [0.15, 0.7],
            ]),
            0.3,
          )
          .ball(paper, -0.45, 0.32, 0.62, 0.4, 0.92, 2)
          .ball(key, -0.62, 0.26, 0.9, 0.2, 1.1, 1)
          .cut(
            deep,
            -0.45,
            0.36,
            0.98,
            soft([
              [-0.5, 0.02],
              [0.46, 0.02],
              [0.4, 0.36],
              [0, 0.5],
              [-0.42, 0.34],
            ]),
            0.12,
          )
        for (let i = 0; i < 4; i++) q.beam(key, [-0.85 + i * 0.16, 0.36, 1.05], [-1.14 + i * 0.13, 0.12, 1.15], 0.028)
        q.beam(key, [-3, -0.42, 0.67], [-1.5, -0.42, 0.72], 0.045)
          .ball(key, -2.72, -0.05, 0.6, 0.09)
          // Its halter, with a tassel for every feast.
          .beam(hot, [-1.75, 0.55, 0.7], [-1.6, -0.95, 0.7], 0.09)
          .beam(hot, [-1.65, 0, 0.72], [0.6, 0.1, 0.72], 0.08)
          .ball(sky, -1.68, 0, 0.76, 0.17, 1, 1)
          .cone(hot, 0.62, -0.9, 0.74, 0.2, 0.9, 6)
          .home()
        for (let i = 0; i < 5; i++) q.ball(i % 2 ? sky : hot, -4.55 + i * 0.42, 2.7 - i * 0.62 - (i === 4 ? -0.3 : 0), 0.66, 0.2, 1, 1)
      },
      (m, t, p) => {
        const s = look(p)
        const b = bow(p)
        const a = pitch(p)
        // Asleep the neck lies along the ground under the sand.
        m.position.set(X0 - 6.2 + Math.sin(a) * -7, lift(p) + 7 - (1 - s) * 2.6 + breath(t, p) * 1.4 - Math.sin(a) * 6.2, Z + 0.2 + b * 4.6)
        m.rotation.z = (1 - s) * 0.95 + b * 0.78 + Math.sin(t * 0.9) * 0.022 + Math.max(0, Math.sin(t * 3.1)) * b * 0.03
        m.visible = p > 0.13 && p < 0.94
      },
    )
    // Sand runs off it for a long time, and stands in clouds round its knees.
    c.swarm(
      46,
      (q) => q.bright().cut(sky, 0, 0, 0, DROP, 0.05),
      (i, t, p) => {
        const run = ease(0.13, 0.17, p) * (1 - ease(0.27, 0.42, p)) + ease(0.87, 0.89, p) * (1 - ease(0.94, 0.97, p)) * 0.6
        if (run < 0.02) return [0, -30, Z]
        const x = -7 + ((i * 3.7) % 14.2)
        const f = (t * (0.5 + (i % 5) * 0.09) + i * 0.618) % 1
        const y0 = Math.max(0, lift(p) + 6.2 + Math.sin(i) * 1.2)
        return [X0 + x, y0 * (1 - f * f), Z + 1.7 + (i % 3) * 0.2, 0, 0.5 * run, (1.6 + (i % 3)) * (0.4 + f)]
      },
    )
    c.swarm(
      16,
      (q) => q.bright().cut(sky, 0, 0, 0, cloud(c.rnd, 5, 3.4, 1.5), 0.05),
      (i, t, p) => {
        const puff = ease(0.125, 0.2, p) * (1 - ease(0.26, 0.4, p)) + ease(0.87, 0.92, p) * (1 - ease(0.95, 0.99, p))
        const side = i % 2 ? 1 : -1
        return [
          X0 + side * (1 + ((i * 1.9) % 8)) * (0.7 + puff * 0.5),
          -0.3,
          Z + 2 + (i % 4) * 0.3,
          0,
          0.001 + puff * (0.75 + (i % 3) * 0.3),
          0.9 + Math.sin(t * 1.3 + i) * 0.2,
        ]
      },
    )
    // The little ones run for it, and one of them has lost its rider.
    const small = (q: Kit) =>
      q
        .cut(
          key,
          0,
          0,
          0,
          [
            [-1.2, 1.5],
            [-0.9, 2.1],
            [-0.3, 2.2],
            [0.1, 2.95],
            [0.5, 2.2],
            [1.0, 2.0],
            [1.5, 2.3],
            [1.75, 3.1],
            [2.3, 3.2],
            [2.35, 2.95],
            [1.98, 2.85],
            [1.8, 2.0],
            [1.25, 1.55],
            [1.1, 0],
            [0.9, 0],
            [0.85, 1.4],
            [-0.6, 1.4],
            [-0.75, 0],
            [-0.95, 0],
            [-1.0, 1.35],
          ],
          0.4,
        )
        .box(hot, 0.1, 2.35, 0, 1.0, 0.35, 0.55)
    c.swarm(4, small, (i, t, p) => {
      const run = ease(0.12, 0.36, p)
      const x = -9.5 + i * 3 + ((t * 0.35) % 1.2) + run * (26 + i * 3)
      return [
        x,
        Math.abs(Math.sin(t * (2 + run * 9) + i)) * (0.06 + run * 0.3),
        -9.5 - (i % 2) * 0.8,
        0,
        0.72,
        1,
        Math.sin(t * 9 + i) * 0.07 * Math.sin(run * Math.PI),
      ]
    })
    c.swarm(
      2,
      (q) => {
        q.cyl(paper, 0, 0, 0, 0.17, 0.3, 1.05, 7).ball(key, 0, 1.24, 0, 0.17).ball(hot, 0, 1.44, 0, 0.24, 0.7)
        q.beam(paper, [0.1, 0.95, 0], [0.5, 1.6, 0], 0.05).beam(paper, [-0.1, 0.95, 0], [-0.5, 1.6, 0], 0.05)
      },
      (i, t, p) => {
        const run = ease(0.15, 0.37, p)
        const x = (i ? -4.6 : -11.2) + run * 24
        return [x, Math.abs(Math.sin(t * 9 + i * 2)) * 0.2 * Math.sin(run * Math.PI), -8.2 - i * 0.5, 0, 0.9]
      },
    )
    c.inst((q) => acacia(q, 0, 0, 0, 1.3), spread(9, c.rnd, -32, 32, -5, -22, 0, 0.8, 1.4, not(-11, 18)))
    front(c, 16, deep, 0.8)
  },
  // The white Rann by moonlight: mud huts with pointed hats, paper kites, salt.
  GJ(k, c) {
    c.glow(-1.9, 1.2, -0.5, (p) => 5 + ease(0.12, 0.3, p) * 12 + ease(0.5, 0.62, p) * 16)
    c.ground(0, paper)
    path(k, sky)
    for (const [x, z, s] of [
      [4, -12, 1.5],
      [9.5, -15, 1.25],
      [14, -11, 1],
      [-14, -17, 1.2],
      [-19, -20, 1.4],
    ] as const) {
      k.place(x, 0, z, 0, s)
        .cyl(land, 0, 0, 0, 1.75, 1.8, 1.9, 14)
        .cone(deep, 0, 1.75, 0, 2.5, 2, 14)
        .cyl(hot, 0, 1.2, 0, 1.8, 1.8, 0.22, 14)
        .box(key, 0, 0, 1.72, 0.72, 1.35, 0.2)
        .ball(hot, 0, 3.8, 0, 0.15)
      for (let a = 0; a < 10; a++)
        k.box(paper, Math.sin((a / 10) * T) * 1.8, 0.7, Math.cos((a / 10) * T) * 1.8, 0.28, 0.28, 0.1, (a / 10) * T)
      k.home()
    }
    for (let i = 0; i < 4; i++)
      c.move(
        (q) =>
          q
            .place(0, 0, 0, 0, 1)
            .cut(
              [hot, land, deep, hot][i] as Ink,
              0,
              0,
              0,
              [
                [0, -0.7],
                [0.62, 0],
                [0, 0.7],
                [-0.62, 0],
              ],
              0.03,
            )
            .cut(
              hot,
              0,
              -0.95,
              0,
              [
                [-0.18, -0.2],
                [0.18, -0.2],
                [0, 0.25],
              ],
              0.02,
            )
            .home(),
        (m, t) => m.position.set(-10 + i * 7 + Math.sin(t * 0.5 + i) * 1.8, 8.5 + i * 0.9 + Math.cos(t * 0.7 + i * 2) * 0.9, -14 - i * 2),
      )
    // Heaps of raked salt, but none in front of the huts and the buffalo.
    c.inst((q) => q.cone(paper, 0, 0, 0, 0.8, 0.9, 7), spread(16, c.rnd, -32, 32, -20, -40, 0, 0.8, 2, not(-30, -4)))
    // Nothing else, says the slip. Then they come over the salt from both sides, and he stands in the middle of a garba.
    const MID = -1.92
    const rings = [
      [11, 4.3, 1],
      [16, 6.7, -1],
    ] as const
    const crowd = rings.flatMap(([n, r, way], ring) => Array.from({ length: n }, (_, i) => ({ a: (i / n) * T + ring * 0.4, r, way, ring })))
    /** They step on the beat: three steps on, one on the spot, and there they whirl. */
    const beat = (t: number) => t * 1.5
    const place = (n: number, t: number, p: number): [number, number, number, number] => {
      const d = crowd[n] as (typeof crowd)[number]
      const b = beat(t)
      const bar = Math.floor(b / 4)
      const f = b / 4 - bar
      const a = d.a + d.way * (bar + Math.min(1, f / 0.72)) * 0.42
      const from = ((n * 7) % 10) * 0.008 + d.ring * 0.03
      const come = ease(0.09 + from, 0.19 + from, p)
      // Afterwards the rings open into one long line, home over the salt, each with a lit pot on her head.
      const home = ease(0.47 + (n % 9) * 0.004, 0.6, p)
      const side = Math.cos(d.a) > 0 ? 1 : -1
      const x = MID + Math.cos(a) * d.r + (1 - come) * side * 30
      const z = Math.sin(a) * d.r * 0.92 - (1 - come) * 3
      const hop = Math.abs(Math.sin(b * Math.PI)) * 0.2
      const lx = 7.5 + n * 1.45 + Math.max(0, p - 0.8) * 34
      return [
        mix(x, lx, home),
        hop * (1 - home) + Math.abs(Math.sin(t * 4 + n)) * 0.05 * home,
        mix(z, -4.6 - n * 0.2 + Math.sin(lx * 0.32) * 1.3, home),
        (f > 0.72 ? ((f - 0.72) / 0.28) * T * d.way : -a * 0.3) * (1 - home),
      ]
    }
    const dancer = (skirt: Ink, hem: Ink, top: Ink) => (q: Kit) => {
      q.turn(
        skirt,
        0,
        0,
        0,
        [
          [0.78, 0.1],
          [0.7, 0.3],
          [0.42, 0.72],
          [0.17, 1.02],
        ],
        11,
      )
        .turn(
          hem,
          0,
          0,
          0,
          [
            [0.82, 0.08],
            [0.77, 0.24],
          ],
          11,
        )
        .cyl(top, 0, 1, 0, 0.19, 0.16, 0.42, 7)
        .ball(key, 0, 1.62, 0, 0.18, 1.1)
        .ball(key, -0.03, 1.68, -0.15, 0.13)
        .cut(
          hem,
          -0.12,
          0.75,
          -0.2,
          soft([
            [-0.5, -0.2],
            [0.1, 0],
            [0.24, 0.9],
            [0, 1.1],
            [-0.24, 0.7],
          ]),
          0.05,
          0,
          1,
          0.3,
        )
      for (const m of [-1, 1])
        q.beam(top, [m * 0.16, 1.36, 0], [m * 0.48, 1.62, 0.1], 0.055)
          .beam(key, [m * 0.48, 1.62, 0.1], [m * 0.3, 2.02, 0.14], 0.045)
          // The two sticks that answer each other.
          .beam(hot, [m * 0.42, 1.86, 0.14], [m * -0.04, 2.42, 0.18], 0.035)
      // Mirrors, sewn on one by one.
      for (let i = 0; i < 9; i++) q.ball(paper, Math.sin((i / 9) * T) * 0.6, 0.45, Math.cos((i / 9) * T) * 0.6, 0.055, 1, 0)
    }
    for (const [k3, make] of [dancer(hot, paper, deep), dancer(deep, hot, hot), dancer(paper, hot, deep)].entries())
      c.swarm(9, make, (i, t, p) => {
        const [x, y, z, ry] = place(i * 3 + k3, t, p)
        return [x, y, z, ry, 1.04]
      })
    c.swarm(
      crowd.length,
      (q) =>
        q
          .turn(
            hot,
            0,
            0,
            0,
            [
              [0.1, 0],
              [0.27, 0.16],
              [0.24, 0.34],
              [0.12, 0.42],
            ],
            8,
          )
          .bright()
          .ball(paper, 0, 0.5, 0, 0.09, 1.7, 0),
      (n, t, p) => {
        const [x, y, z] = place(n, t, p)
        return [x, y + 1.84, z, 0, 0.001 + ease(0.5, 0.58, p) * 1.05]
      },
    )
    // Where they danced, the salt remembers it.
    c.swarm(
      96,
      (q) => q.add(new CircleGeometry(0.13, 8).rotateX(-Math.PI / 2).scale(1.7, 1, 1), deep),
      (i, _, p) => {
        const r = rings[i % 2] as readonly [number, number, number]
        const a = ((i / 96) * T * 2) % T
        const on = ease(0.24 + (i / 96) * 0.12, 0.26 + (i / 96) * 0.12, p)
        return [MID + Math.cos(a) * (r[1] + (i % 2) * 0.22), 0.03, Math.sin(a) * (r[1] + (i % 2) * 0.22) * 0.92, -a, 0.001 + on]
      },
    )
    // Lights on strings between the huts, for tonight only.
    k.string([hot, paper], [-12, 4.6, -13], [-1, 4.9, -12.5], 14, 1, 0.24, key).string(
      [hot, paper],
      [-1, 4.9, -12.5],
      [13, 4.6, -12],
      17,
      1.1,
      0.24,
      key,
    )
    for (const [x, z] of [
      [-12, -13],
      [-1, -12.5],
      [13, -12],
    ] as const)
      k.beam(key, [x, 0, z], [x, 4.9, z], 0.07)
    cow(k, -12.5, 0, -9, key, 1.1, 0.3)
  },
  // Cenotaphs on the Betwa.
  MP(k, c) {
    c.ground(0, land)
    path(k, paper)
    // A shelter of the hunters: one long wall of pale rock under a brow of dark rock, painted since before there were villages.
    const RZ = -1.7
    const wall: P2[] = soft(
      [
        [-36, -0.3],
        [-36, 9.4],
        [-29, 10.2],
        [-23, 9],
        [-16, 10.4],
        [-9, 11],
        [-2, 10.2],
        [5, 11.4],
        [11, 10.2],
        [17, 10.6],
        [24, 9],
        [30, 10.4],
        [36, 9.6],
        [36, -0.3],
      ],
      3,
    )
    k.bright()
      .cut(sky, 0, 0, RZ - 1, wall, 2)
      .bright(false)
    const brow = (x: number, y: number, w: number, h: number, z: number, ink: Ink) =>
      k.cut(
        ink,
        x,
        y,
        z,
        soft(
          [
            [-w, 0.3],
            [-w * 0.5, -0.25],
            [0, 0.12],
            [w * 0.45, -0.3],
            [w, 0.2],
            [w * 1.04, h * 0.6],
            [w * 0.6, h],
            [0, h * 0.86],
            [-w * 0.55, h * 1.06],
            [-w * 1.05, h * 0.55],
          ],
          3,
        ),
        1.6,
      )
    for (const [x, y, w, h] of [
      [-27, 10.2, 7.5, 3.4],
      [-13, 10.8, 8, 3.6],
      [2.4, 11.1, 8.4, 4],
      [17.5, 10.6, 7.6, 3.4],
      [30, 10.2, 6.4, 3.6],
    ] as const) {
      brow(x, y, w, h, RZ - 0.1, deep)
      brow(x + 0.3, y + 0.75, w * 0.98, h, RZ + 0.1, land)
    }
    /** The place where he will stand. */
    const clear = (x: number) => x > -2.6 && x < 4.4
    // Rain has drawn on it as well.
    k.bright()
    for (let i = 0; i < 26; i++) {
      const [x, y, w] = [-31 + i * 2.5 + c.rnd(), 0.6 + ((i * 5) % 9) * 0.98, 0.9 + c.rnd() * 1.7]
      k.cut(
        paper,
        x,
        y,
        RZ + 0.01,
        [
          [-w, 0],
          [w * 0.2, 0.09],
          [w, 0.02],
          [w * 0.3, -0.05],
        ],
        0.03,
      )
    }
    for (let i = 0; i < 15; i++) {
      const [x, y, h] = [-31 + i * 4.3 + c.rnd() * 2, 0.2 + ((i * 4) % 7) * 1.1, 0.8 + c.rnd() * 1.3]
      if (clear(x)) continue
      k.cut(
        land,
        x,
        y,
        RZ + 0.01,
        [
          [0, 0],
          [0.07, h * 0.4],
          [0.32, h * 0.62],
          [0.3, h],
          [0.24, h * 0.66],
          [-0.02, h * 0.42],
        ],
        0.03,
      )
    }
    k.bright(false)
    c.inst(
      (q) => q.ball(deep, 0, 0, 0, 0.8, 0.7).ball(land, 0.8, -0.1, 0.1, 0.55, 0.7),
      spread(17, c.rnd, -32, 32, -1.15, -1.4, 0, 0.35, 0.7, (x) => x > -4 && x < 5),
    )
    c.inst((q) => tree(q, 0, 0, 0, 2.6, deep, c.rnd), spread(12, c.rnd, -34, 34, -8, -12, 5.6, 0.8, 1.3))
    // Nothing in the grass hides his feet where he stands.
    c.inst((q) => q.ball(deep, 0, 0, 0, 0.8, 0.6), spread(14, c.rnd, -32, 32, 3.6, 8, 0, 0.5, 1.2, clear))
    c.inst((q) => tufts(q, c.rnd, deep, 0.8), spread(26, c.rnd, -32, 32, 3.2, 7.5, 0, 0.7, 1.4, clear))
    c.inst((q) => tufts(q, c.rnd, deep, 0.4), spread(20, c.rnd, -6, 9, 4.6, 8, 0, 0.7, 1.2))

    // Slabs that fell from the wall lie before him, and hands are on them: blown red, one for everybody who was here.
    const palm5 = (x: number, y: number, z: number, q: number, lean: number) => {
      k.add(new CircleGeometry(0.2 * q, 12), hot, at(x, y, z))
      for (let f = 0; f < 5; f++) {
        const a = lean + (f - 2) * 0.42 + (f === 4 ? 0.35 : 0)
        const l = (f === 4 ? 0.4 : 0.56) * q
        const [cs, sn] = [Math.sin(a), Math.cos(a)]
        k.add(
          flatOf([
            [cs * 0.1 * q - sn * 0.05 * q, sn * 0.1 * q + cs * 0.05 * q],
            [cs * l - sn * 0.04 * q, sn * l + cs * 0.04 * q],
            [cs * l + sn * 0.04 * q, sn * l - cs * 0.04 * q],
            [cs * 0.1 * q + sn * 0.05 * q, sn * 0.1 * q - cs * 0.05 * q],
          ]),
          hot,
          at(x, y, z),
        )
      }
    }
    k.bright()
    for (let n = 0; n < 15; n++) {
      // One of them lies right before the place where he will stand.
      const x = 1.5 + (n - 7) * 4.3
      const z = 9 - (n % 2) * 0.4
      k.cut(
        n % 2 ? paper : sky,
        x,
        -0.02,
        z,
        soft(
          [
            [-1.35, 0],
            [-1.2, 0.5],
            [-0.6, 0.78],
            [0.3, 0.68],
            [0.95, 0.76],
            [1.35, 0.36],
            [1.4, 0],
          ],
          3,
        ),
        0.3,
      )
      for (let i = 0; i < 4; i++) palm5(x - 0.84 + i * 0.55, 0.35 + ((i + n) % 2) * 0.11, z + 0.32, 0.4, (i - 1.5) * 0.2)
    }
    k.bright(false)

    // Everything on the wall is red earth and one finger thick.
    const PZ = RZ + 0.06
    const bone = (q: Kit, a: P2, b: P2, w = 0.12, ink: Ink = hot) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const [nx, ny] = [(-(b[1] - a[1]) / l) * w * 0.5, ((b[0] - a[0]) / l) * w * 0.5]
      q.add(
        flatOf([
          [a[0] + nx, a[1] + ny],
          [b[0] + nx * 0.8, b[1] + ny * 0.8],
          [b[0] - nx * 0.8, b[1] - ny * 0.8],
          [a[0] - nx, a[1] - ny],
        ]),
        ink,
      )
    }
    const line = (q: Kit, pts: P2[], w = 0.12) => {
      for (let i = 1; i < pts.length; i++) bone(q, pts[i - 1] as P2, pts[i] as P2, w)
    }
    const round = (q: Kit, x: number, y: number, r: number) => q.add(new CircleGeometry(r, 10), hot, at(x, y, 0))
    /** The painters left the ribs open. */
    const ribs = (q: Kit, x0: number, x1: number, y: number, h: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const x = mix(x0, x1, i / (n - 1))
        q.add(
          flatOf([
            [x - 0.035, y - h],
            [x + 0.035, y - h],
            [x + 0.12, y + h],
            [x + 0.05, y + h],
          ]),
          sky,
          at(0, 0, 0.02),
        )
      }
    }
    const deer = (q: Kit, f: number) => {
      q.add(
        flatOf(
          soft([
            [-0.85, 0.86],
            [-0.8, 1.2],
            [-0.1, 1.08],
            [0.5, 1.22],
            [0.86, 1.66],
            [1.22, 1.56],
            [1.02, 1.36],
            [0.78, 0.92],
            [0.3, 0.8],
            [-0.3, 0.86],
          ]),
        ),
        hot,
      )
      ribs(q, -0.5, 0.45, 1, 0.12, 5)
      line(
        q,
        [
          [0.88, 1.6],
          [0.72, 1.95],
          [0.86, 2.3],
        ],
        0.07,
      )
      line(
        q,
        [
          [0.92, 1.6],
          [1.06, 1.94],
          [0.96, 2.28],
        ],
        0.07,
      )
      for (const [x, d] of (f
        ? [
            [0.62, 0.62],
            [0.5, 0.4],
            [-0.66, -0.6],
            [-0.74, -0.36],
          ]
        : [
            [0.62, -0.1],
            [0.5, 0.16],
            [-0.66, 0.3],
            [-0.74, 0.04],
          ]) as P2[])
        line(
          q,
          [
            [x, 0.96],
            [x + d * 0.7, 0.5],
            [x + d * (f ? 1.35 : 0.2), f ? 0.22 : 0.02],
          ],
          0.09,
        )
    }
    const bison = (q: Kit, f: number) => {
      q.add(
        flatOf(
          soft([
            [-1.6, 1.0],
            [-1.55, 1.7],
            [-0.7, 1.84],
            [0.3, 2.35],
            [1.0, 2.2],
            [1.66, 1.72],
            [1.86, 1.12],
            [1.5, 0.98],
            [1.05, 1.0],
            [0.7, 0.74],
            [-0.3, 0.86],
            [-1.0, 0.92],
          ]),
        ),
        hot,
      )
      ribs(q, -1.15, 0.6, 1.36, 0.3, 7)
      line(
        q,
        [
          [1.5, 1.72],
          [1.95, 1.9],
          [2.02, 2.3],
        ],
        0.1,
      )
      line(
        q,
        [
          [1.34, 1.85],
          [1.62, 2.2],
          [1.5, 2.55],
        ],
        0.1,
      )
      line(
        q,
        [
          [-1.55, 1.6],
          [-2, f ? 1.9 : 1.5],
          [-2.2, f ? 1.7 : 1.1],
        ],
        0.07,
      )
      for (const [x, d] of (f
        ? [
            [0.95, 0.55],
            [0.7, 0.32],
            [-1.1, -0.55],
            [-1.3, -0.3],
          ]
        : [
            [0.95, -0.15],
            [0.7, 0.14],
            [-1.1, 0.3],
            [-1.3, 0.06],
          ]) as P2[])
        line(
          q,
          [
            [x, 1.05],
            [x + d * 0.7, 0.55],
            [x + d * (f ? 1.3 : 0.3), f ? 0.16 : 0],
          ],
          0.17,
        )
    }
    const tusker = (q: Kit, f: number) => {
      q.add(
        flatOf(
          soft([
            [-2, 1.3],
            [-1.9, 2.4],
            [-0.8, 2.9],
            [0.5, 2.7],
            [1.1, 3],
            [1.8, 2.7],
            [2.05, 1.9],
            [2.3, 0.9],
            [2.05, 0.75],
            [1.7, 1.6],
            [1.2, 1.7],
            [0.8, 1.2],
            [-0.6, 1.15],
          ]),
        ),
        hot,
      )
      ribs(q, -1.4, 0.3, 1.95, 0.42, 7)
      line(
        q,
        [
          [1.8, 1.7],
          [2.35, 1.6],
          [2.75, 1.85],
        ],
        0.09,
      )
      for (const [x, d] of (f
        ? [
            [0.8, 0.4],
            [0.3, 0.1],
            [-1.2, -0.3],
            [-1.6, -0.1],
          ]
        : [
            [0.8, -0.1],
            [0.3, 0.36],
            [-1.2, 0.2],
            [-1.6, -0.3],
          ]) as P2[])
        line(
          q,
          [
            [x, 1.5],
            [x + d * 0.6, 0.7],
            [x + d, 0],
          ],
          0.36,
        )
    }
    /** Two triangles and four strokes: nobody has ever needed more to say "somebody". */
    const dancer = (q: Kit, f: number, tool = 0) => {
      round(q, 0.06, 1.62, 0.17)
      q.add(
        flatOf([
          [-0.32, 1.38],
          [0.32, 1.38],
          [0.09, 0.95],
          [0.2, 0.72],
          [-0.2, 0.72],
          [-0.09, 0.95],
        ]),
        hot,
      )
      const s = f ? 1 : -1
      line(
        q,
        [
          [0.12, 0.76],
          [0.42 + s * 0.1, 0.44],
          [0.2 + s * 0.24, f ? 0.16 : 0],
        ],
        0.1,
      )
      line(
        q,
        [
          [-0.12, 0.76],
          [-0.36 + s * 0.1, 0.42],
          [-0.3 + s * 0.24, f ? 0 : 0.16],
        ],
        0.1,
      )
      if (tool) {
        // A bow, and an arrow that has been about to leave for ten thousand years.
        line(
          q,
          [
            [0.28, 1.34],
            [0.6, 1.2],
            [0.86, 1.28],
          ],
          0.09,
        )
        line(
          q,
          [
            [-0.28, 1.34],
            [-0.42, 1.12],
            [0.2, 1.22],
          ],
          0.09,
        )
        line(
          q,
          [
            [0.72, 1.95],
            [1.0, 1.6],
            [1.04, 1.24],
            [0.92, 0.9],
            [0.62, 0.62],
          ],
          0.06,
        )
        line(
          q,
          [
            [0.1, 1.24],
            [1.5, 1.28],
          ],
          0.045,
        )
      } else {
        line(
          q,
          [
            [0.28, 1.34],
            [0.62, 1.44 + s * 0.12],
            [0.86, 1.86 - s * 0.1],
          ],
          0.09,
        )
        line(
          q,
          [
            [-0.28, 1.34],
            [-0.62, 1.44 - s * 0.12],
            [-0.86, 1.86 + s * 0.1],
          ],
          0.09,
        )
      }
    }
    // It wakes when he comes. First a shiver, then all of it runs, the way he is going.
    const awake = (p: number) => ease(0.13, 0.19, p)
    const he = (p: number) => (walkAt('MP', p) - 0.5) * 64
    const run = (p: number, pace = 0.7) => ease(0.15, 0.43, p) * 40 + Math.max(0, he(p)) * pace
    /** Two pictures in turn, as in a flick book. It is the oldest film there is. */
    const cel = (t: number, p: number, i: number, rate = 5) => (awake(p) < 0.5 ? 0 : Math.floor(t * rate + i * 0.37 + run(p) * 0.9) % 2)
    type Seat = [number, number, number, number]
    const film = (n: number, make: (q: Kit, f: number) => void, seat: (i: number) => Seat, rate = 5) => {
      for (const f of [0, 1])
        c.swarm(
          n,
          (q) => {
            q.bright()
            make(q, f)
          },
          (i, t, p) => {
            const [x0, y0, size, fast] = seat(i)
            if (cel(t, p, i, rate) !== f) return [0, -20, PZ, 0, 0.001]
            const lap = 72
            const x = ((((x0 + 36 + run(p, fast)) % lap) + lap) % lap) - 36
            const hop = awake(p) * Math.abs(Math.sin(t * rate * 1.57 + i)) * 0.14
            return [x, y0 + hop, PZ + i * 0.0015, 0, size, 1, Math.sin(i * 3.1) * 0.05]
          },
        )
    }
    film(20, deer, (i) => [-34 + i * 3.6, i % 2 ? 4.7 : 6.1, 0.82 + (i % 3) * 0.1, 0.7])
    film(6, bison, (i) => [-33 + i * 12, 2.95 + (i % 2) * 0.3, 0.84, 0.7], 4)
    film(3, tusker, (i) => [-3 + (i - 1) * 24, 2.8, 0.8, 0.7], 3)
    film(
      9,
      (q, f) => dancer(q, f, 1),
      (i) => [-31 + (i % 5) * 4.6 + (i > 4 ? 36 : 0), 8.3 + (i % 2) * 0.3, 0.8, 0.8],
      6,
    )
    // The dancers go once round the rock and fall in behind him. They never catch up, and they never stop.
    film(12, dancer, (i) => [28.4 - i * 1.4, 0.2, 0.86, 1], 4)

    // One of them does not run. He has a stick and a bundle, too, and comes the other way.
    const [HAND, PALM] = [0.6, 1.36]
    const other = (p: number) => HAND + 0.98 + (1 - ease(0.17, 0.3, p)) * 7 + Math.max(0, he(p))
    /** From here on the wall has two walkers, and he goes along with them. */
    const off = (p: number) => p > 0.445
    // Drawn twice: coming towards him, and going his way.
    for (const [f, m] of [
      [0, 1],
      [1, 1],
      [0, -1],
      [1, -1],
    ] as const)
      c.swarm(
        1,
        (q) => {
          q.bright()
          const way = (pts: P2[]) => pts.map(([x, y]): P2 => [x * m, y])
          round(q, -0.05 * m, 1.68, 0.2)
          q.add(
            flatOf(
              way([
                [-0.34, 1.42],
                [0.34, 1.42],
                [0.1, 0.96],
                [0.22, 0.74],
                [-0.22, 0.74],
                [-0.1, 0.96],
              ]),
            ),
            hot,
          )
          // bundle on his back, stick behind him
          q.add(
            flatOf(
              soft(
                way([
                  [0.2, 0.86],
                  [0.62, 0.92],
                  [0.7, 1.36],
                  [0.28, 1.46],
                ]),
              ),
            ),
            hot,
          )
          line(
            q,
            way([
              [0.3, 1.34],
              [0.74, 1.12],
              [0.86, 1.24],
            ]),
            0.1,
          )
          line(
            q,
            way([
              [0.84, 1.75],
              [0.98, 0],
            ]),
            0.07,
          )
          const s = f ? 0.34 : -0.06
          line(
            q,
            way([
              [-0.1, 0.78],
              [-0.12 - s * 0.7, 0.4],
              [-0.1 - s, 0],
            ]),
            0.13,
          )
          line(
            q,
            way([
              [0.1, 0.78],
              [0.14 + s * 0.6, 0.4],
              [0.12 + s, 0],
            ]),
            0.13,
          )
        },
        (_, t, p) => {
          const going = p > 0.17 && p < 0.3
          const now = going ? Math.floor(t * 4 + p * 260) % 2 : off(p) ? tread(t, p) : 0
          return now === f && off(p) === m < 0 ? [other(p), 0.06, PZ + 0.05, 0, 1.06] : [0, -20, PZ, 0, 0.001]
        },
      )
    /** Which of the two pictures of a step is up while they walk beside him. */
    const tread = (t: number, p: number) => Math.floor(t * 2.6 + he(p) * 1.5) % 2
    // And while they hold hands somebody paints him: legs, coat, bundle, turban, stick. One stroke after the other.
    const strokes: ((q: Kit, f: number) => void)[] = [
      (q, f) => {
        const s = f ? 0.36 : 0.12
        line(
          q,
          [
            [-0.08, 0.84],
            [-0.02 - s * 0.7, 0.42],
            [-0.16 - s, 0],
            [0.02 - s, 0],
          ],
          0.16,
        )
        line(
          q,
          [
            [0.08, 0.84],
            [0.2 + s * 0.6, 0.44],
            [0.08 + s, 0],
            [0.26 + s, 0],
          ],
          0.16,
        )
      },
      (q) =>
        q.add(
          flatOf([
            [-0.3, 1.52],
            [0.3, 1.52],
            [0.17, 1.12],
            [0.27, 0.74],
            [-0.27, 0.74],
            [-0.17, 1.12],
          ]),
          hot,
        ),
      (q) => {
        q.add(
          flatOf(
            soft([
              [-0.82, 0.86],
              [-0.3, 0.86],
              [-0.3, 1.5],
              [-0.82, 1.46],
            ]),
          ),
          hot,
        )
        line(
          q,
          [
            [-0.92, 1.62],
            [-0.24, 1.62],
          ],
          0.17,
        )
      },
      (q) => {
        round(q, 0.05, 1.76, 0.18)
        q.add(
          flatOf(
            soft([
              [-0.3, 1.86],
              [0.3, 1.82],
              [0.4, 1.96],
              [0.24, 2.2],
              [-0.06, 2.28],
              [-0.34, 2.12],
            ]),
          ),
          hot,
        )
      },
      (q) => {
        line(
          q,
          [
            [0.26, 1.44],
            [0.46, 1.12],
            [0.72, 1.2],
          ],
          0.11,
        )
        line(
          q,
          [
            [0.7, 1.86],
            [0.8, 0],
          ],
          0.07,
        )
      },
    ]
    const twin = (p: number) => other(p) + 1.95
    for (const [n, draw] of strokes.entries())
      c.move(
        (q) => {
          q.bright()
          draw(q, 0)
        },
        (m, _, p) => {
          const on = ease(0.355 + n * 0.014, 0.372 + n * 0.014, p)
          m.visible = on > 0 && !off(p)
          m.position.set(twin(p), 0.06, PZ + 0.05)
          m.scale.set(1.06, 1.06 * on + 0.001, 1)
        },
      )
    for (const f of [0, 1])
      c.move(
        (q) => {
          q.bright()
          for (const draw of strokes) draw(q, f)
        },
        (m, t, p) => {
          m.visible = off(p) && tread(t, p) === f
          m.position.set(twin(p), 0.06, PZ + 0.05)
          m.scale.setScalar(1.06)
        },
      )
    c.move(
      (q) => {
        q.light([0.7, 0.7, 0])
        line(
          q,
          [
            [0, 0],
            [-0.4, -0.02],
            [-0.72, 0.02],
          ],
          0.11,
        )
        for (const a of [-0.5, -0.15, 0.2, 0.55])
          line(
            q,
            [
              [-0.7, 0.02],
              [-0.7 - Math.cos(a) * 0.2, 0.02 + Math.sin(a) * 0.2],
            ],
            0.05,
          )
      },
      (m, _, p) => {
        const up = ease(0.27, 0.31, p)
        m.visible = !off(p)
        m.position.set(other(p) - 0.28, 1.5, PZ + 0.06)
        m.rotation.z = (1 - up) * 1.25 + 0.16
      },
    )
    // Where the two hands meet the red comes off the wall in rings, like the first sound in an empty room.
    c.swarm(
      104,
      (q) => q.bright().add(new CircleGeometry(0.5, 9), hot),
      (i, t, p) => {
        const ring = i % 4
        const u = Math.floor(i / 4) / 26
        const on = ease(0.3, 0.325, p) * (1 - ease(0.345, 0.375, p))
        const f = (t * 0.22 + ring / 4) % 1
        const a = u * T + ring * 0.12
        const r = 0.35 + f * 5.2
        const y = PALM + Math.sin(a) * r
        if (on < 0.01 || y < 0.1) return [0, -20, PZ, 0, 0.001]
        return [HAND + Math.cos(a) * r, y, PZ - 0.03, 0, on * Math.sin(Math.min(1, f * 1.15) * Math.PI) * 0.3 + 0.001]
      },
    )

    // Before he is gone the others put their hands on the wall for him, one after the other. That is how people signed here.
    const G = spotX('MP')
    c.swarm(
      26,
      (q) => {
        q.bright().add(new CircleGeometry(0.44, 12), paper)
        for (let n = 0; n < 5; n++) {
          const a = (n - 2) * 0.42 + (n === 4 ? 0.35 : 0)
          const l = n === 4 ? 0.8 : 1.12
          bone(q, [Math.sin(a) * 0.2, Math.cos(a) * 0.2], [Math.sin(a) * l, Math.cos(a) * l], 0.2, paper)
        }
      },
      (i, _, p) => {
        const from = 0.835 + i * 0.0042
        const on = ease(from, from + 0.007, p)
        const x = G - 7 + ((i * 0.7548777) % 1) * 24
        return [x, 3.5 + ((i * 0.5698403) % 1) * 5.2, RZ + 0.12, 0, on > 0 ? 0.62 + (1 - on) * 0.5 : 0.001, 1, Math.sin(i * 2.4) * 0.45]
      },
    )
  },
  // A horseshoe of falling water, a third of a kilometre wide, and one small boat that goes to look.
  CG(k, c) {
    const POOL = -0.25
    c.ground(POOL, deep)
    c.ride()
    const H = 10.6
    // Along the horseshoe: 0 is its left end, 3.14 its right end. `out` steps away from the rock towards him.
    const at3 = (a: number, y: number, out = 0): P3 => [5 - Math.cos(a) * (18 - out), y, -6 - Math.sin(a) * (12 - out)]
    const arc = (a: number, b: number, y: (a: number) => number, out: (a: number) => number = () => 0, fine = 0.1) => {
      const n = Math.max(1, Math.round((b - a) / fine))
      return Array.from({ length: n + 1 }, (_, i) => at3(a + ((b - a) * i) / n, y(a + ((b - a) * i) / n), out(a + ((b - a) * i) / n)))
    }
    const lip = (a: number) => H + Math.sin(a * 5.2) * 0.22
    k.strip(
      deep,
      arc(
        0,
        Math.PI,
        () => -1,
        () => 0.5,
      ),
      arc(0, Math.PI, (a) => lip(a) + 0.1),
    )
    for (const s of [-1, 1]) {
      const end = s < 0 ? 0 : Math.PI
      const wing = (y: number, out: number): P3[] => [
        at3(end, y, out),
        [5 + s * 20.5, y + (y > 0 ? 0.7 : 0), -12 + out],
        [5 + s * 34, y + (y > 0 ? 0.2 : 0), -17 + out],
        [5 + s * 62, y + (y > 0 ? 1 : 0), -17 + out],
      ]
      k.strip(deep, wing(-1, 0.5), wing(H + 0.1, 0)).strip(land, wing(H - 0.5, 0.12), wing(H + 0.35, 0.05))
      for (const [i, y] of [1.6, 3.1, 4.7, 6.6, 8.3, 2.3, 5.4].entries())
        k.box(i % 2 ? land : key, 5 + s * (33 + ((i * 5) % 7) * 3.4), y, -16.6, 3 + (i % 3) * 1.6, 0.17, 0.3)
      k.box(land, 5 + s * 47, -0.7, -14, 46, 0.7, 7)
    }
    // The bed of the rock lies in level layers.
    for (let i = 0; i < 40; i++) {
      const a = 0.05 + c.rnd() * 3.0
      const y = 1.4 + (i % 5) * 1.9 + c.rnd() * 0.3
      const b = a + 0.08 + c.rnd() * 0.16
      const near = () => 0.42
      k.strip(
        i % 4 ? key : land,
        arc(a, b, () => y, near),
        arc(a, b, () => y + 0.16, near),
      )
    }
    const water = [
      [0.24, 0.5, 0.1],
      [0.66, 1.8, 0.56],
      [1.95, 2.36, 0.2],
      [2.56, 2.9, 0.14],
    ] as const
    // A curtain with folds in it. It leaves the rock in one round shoulder, and is wider and deeper folded where it lands.
    const fold = (a: number) => Math.sin(a * 31 + Math.sin(a * 13) * 1.6) * 0.5 + Math.sin(a * 67) * 0.18
    for (const [a, b] of water) {
      const row = (y: number, out: number, deepness: number, wide: number): P3[] =>
        Array.from({ length: 65 }, (_, i) => {
          const u = i / 64
          const q = mix(a, b, u)
          return at3(q + (u - 0.5) * wide, y > H - 1 ? y + lip(q) - H : y, out + fold(q) * deepness)
        })
      const rows = [
        row(H + 0.12, -0.5, 0, -0.02),
        row(H + 0.02, 0.45, 0.05, 0),
        row(H - 0.7, 0.95, 0.2, 0.02),
        row(H * 0.5, 1.25, 0.5, 0.05),
        row(-0.6, 1.5, 0.8, 0.1),
      ]
      // Two whites side by side, one a little in the shade of the other.
      k.bright()
      for (let j = 0; j < 64; j++) {
        const q = mix(a, b, (j + 0.5) / 64)
        const dim = fold(q) < -0.16
        for (let i = 1; i < rows.length; i++)
          k.strip(dim && i > 1 ? sky : paper, (rows[i] as P3[]).slice(j, j + 2), (rows[i - 1] as P3[]).slice(j, j + 2))
      }
      k.bright(false)
    }
    // Low-discrepancy steps, so the water shares the width evenly without standing in rows.
    const lane = (i: number, out: number, w: number): [number, number, number, number, number, number] => {
      let u = (i * 0.7548777 + 0.31) % 1
      let s = 0
      while (s < 3 && u > (water[s]?.[2] ?? 1)) u -= water[s++]?.[2] ?? 0
      const [a, b, share] = water[s] as (typeof water)[number]
      const q = a + (b - a) * (u / share)
      const [x, , z] = at3(q, 0, out)
      return [x, z, Math.atan2(Math.cos(q), Math.sin(q)), H - 0.95, POOL, w * (0.7 + ((i * 11) % 9) / 13)]
    }
    // Two whites that hardly differ, long and round at both ends: this is what the eye follows down.
    falls(c, 100, sky, (i) => lane(i * 3 + 1, 1.95, 0.27), 1.9, 0.95, STRAND)
    falls(c, 90, paper, (i) => lane(i, 2.05, 0.42), 1.7, 1.05, STRAND)
    // Where it lands nobody has ever seen the rock. It stands in its own cloud.
    foam(
      c,
      30,
      (i) => {
        const [x, z] = lane(i, 2.8 + (i % 3) * 0.9, 1)
        return [x, POOL + 0.15, z]
      },
      1.3,
    )
    c.swarm(
      26,
      (q) =>
        q
          .bright()
          .ball(paper, 0, 0, 0, 1, 0.72, 1)
          .ball(paper, 0.95, -0.12, 0.1, 0.66, 0.72, 1)
          .ball(paper, -0.9, -0.1, 0.05, 0.74, 0.72, 1),
      (i, t) => {
        const f = (t * 0.09 + i * 0.618) % 1
        const [x, z] = lane(i * 5 + 2, 2.5 + (i % 2) * 0.5, 1)
        return [x + Math.sin(i + t * 0.3) * 0.5, POOL + 0.2 + f * 3.4, z, 0, Math.sin(f * Math.PI) * (0.8 + (i % 3) * 0.3) + 0.001, 0.8]
      },
    )
    // Where he is with his boat, up to the photographs: in under it, as near as the boatmen dare.
    const him = (p: number): P3 => {
      const w = p < 0.1 ? p * 4 : p < 0.46 ? 0.4 + ((p - 0.1) / 0.36) * 0.14 : 0.54 + Math.min(1, (p - 0.46) / 0.04) * 0.06
      const [y, z] = wayAt(SHOTS.CG.way, w)
      return [(w - 0.5) * 64, y, z]
    }
    // The sun is behind him and the air is water. Everyone in the boat has the bow to himself, so it comes along.
    for (const [ink, from, rows, size] of [
      [hot, 6.3, 3, 0.3],
      [land, 5.55, 2, 0.27],
      [deep, 5.05, 2, 0.25],
    ] as const) {
      const N = 58
      c.swarm(
        N * rows,
        (q) => q.bright().add(new CircleGeometry(0.5, 9), ink),
        (n, t, p) => {
          const row = n % rows
          const u = (Math.floor(n / rows) + (row % 2) * 0.5) / N
          const on = ease(u * 0.085 + 0.29, u * 0.085 + 0.315, p) * (1 - ease(0.49, 0.53, p))
          const [hx, , hz] = him(p)
          if (on < 0.01) return [hx, -9, hz, 0, 0.001]
          const a = Math.PI * (1.03 - u * 1.06)
          const r = from - row * 0.25
          // Red runs out into small dots, as a printer would make yellow.
          const s = ink === hot && row === 2 ? 0.6 : 1
          return [hx + 2.3 + Math.cos(a) * r, -0.5 + Math.sin(a) * r, hz - 3.4, 0, size * s * on * (1 + Math.sin(t * 2.4 + u * 26) * 0.1)]
        },
      )
    }
    // Fine rain on his hat.
    c.swarm(
      60,
      (q) => q.bright().ball(paper, 0, 0, 0, 0.05, 1.8, 0),
      (i, t, p) => {
        const f = (t * (0.5 + (i % 5) * 0.06) + i * 0.618) % 1
        const [hx, , hz] = him(p)
        const on = ease(0.28, 0.36, p) * (1 - ease(0.49, 0.52, p))
        return [hx + (((i * 37) % 60) / 60 - 0.35) * 8 - f * 0.8, 5.4 - f * 5.6, hz - 1.6 + (i % 5) * 0.7, 0, on + 0.001]
      },
    )
    c.inst(
      (q) => tree(q, 0, 0, 0, 1.2, deep, c.rnd),
      [
        ...Array.from({ length: 22 }, (_, i): [number, number, number, number, number] => {
          const [x, , z] = at3(0.05 + i * 0.144, 0, -2.5 - (i % 3))
          return [x, H - 1.4, z, i, 0.9 + ((i * 7) % 5) * 0.17]
        }),
        ...spread(9, c.rnd, -58, -20, -20, -23, H, 0.9, 1.4),
        ...spread(8, c.rnd, 30, 62, -20, -23, H, 0.9, 1.4),
        ...spread(7, c.rnd, -46, -19, -12, -15, -0.1, 0.8, 1.4),
        ...spread(7, c.rnd, 30, 56, -12, -15, -0.1, 0.8, 1.4),
      ],
    )
    c.inst(
      (q) => q.ball(key, 0, 0, 0, 0.8, 0.5),
      spread(13, c.rnd, -30, 30, 4, -14, POOL - 0.05, 0.5, 1.5, (_x, z) => z > -9 && z < 3),
    )
    c.move(
      (q) => {
        boat(q, 0, 0, 0, key, 0.8, hot)
        for (let j = 0; j < 3; j++) person(q, -0.9 + j * 0.8, 0.35, 0, ([hot, paper, hot] as const)[j], null, 0.8)
      },
      (m, t) => {
        m.position.set(11.5 + Math.sin(t * 0.12) * 2.4, POOL - 0.02 + Math.sin(t * 1.4) * 0.07, -11.5)
        m.rotation.z = Math.sin(t * 1.1) * 0.05
      },
    )

    // Swifts nest behind the falling water, where nobody can follow. When he comes out, they come out.
    const G = spotX('CG')
    c.swarm(
      64,
      (q) => bird(q, key, 0.72),
      (i, t, p) => {
        const from = 0.835 + (i % 16) * 0.004
        const s = clamp01((p - from) / 0.085)
        if (s <= 0) return [G, -9, -12, 0, 0.001]
        const a = i * 2.4 + t * 0.7
        const [x, y, z]: P3 = [G + 5 + Math.cos(a) * (7 + (i % 5) * 1.7), 7.6 + Math.sin(a * 1.6) * 3.6, -6 + Math.sin(a) * 4]
        const e = ease(0, 1, s)
        return [
          mix(G - 4 + (i % 9) * 1.6, x, e),
          mix(1.6 + (i % 7) * 0.8, y, e),
          mix(-13, z, e),
          Math.sin(a) * 0.6,
          0.5 + e * 0.6,
          0.35 + Math.abs(Math.sin(t * 10 + i * 1.7)) * 1.1,
        ]
      },
    )
  },
  // Four minarets, boulders balanced since before anyone counted, and tea poured from as high as an arm goes.
  TG(k, c) {
    c.ground(0, land)
    path(k)
    k.place(5, 0, -17)
    k.box(land, 0, 0, 0, 7.6, 7.4, 6)
    k.cut(
      key,
      0,
      0,
      3.02,
      [
        [-2, 0],
        [2, 0],
        [2, 3.4],
        [1.1, 4.7],
        [0, 5.5],
        [-1.1, 4.7],
        [-2, 3.4],
      ],
      0.08,
    )
    k.box(deep, 0, 7.4, 0, 8.2, 0.4, 6.6).box(land, 0, 7.8, 0, 7.2, 1.3, 5.6)
    for (let i = -3; i <= 3; i++)
      k.cut(
        key,
        i,
        7.95,
        2.85,
        [
          [-0.3, 0],
          [0.3, 0],
          [0.3, 0.6],
          [0, 0.95],
          [-0.3, 0.6],
        ],
        0.05,
      )
    for (const [a, b] of [
      [-3.9, 3],
      [3.9, 3],
      [-3.9, -3],
      [3.9, -3],
    ] as const) {
      k.cyl(land, a, 0, b, 0.62, 0.85, 14, 10)
      for (const h of [7.3, 10, 12.4]) k.cyl(deep, a, h, b, 1.0, 0.75, 0.45, 10)
      k.turn(
        hot,
        a,
        14,
        b,
        [
          [0.55, 0],
          [0.72, 0.4],
          [0.5, 1.1],
          [0.05, 1.8],
        ],
        10,
      )
    }
    k.home()
    const rock = (x: number, y: number, z: number, r: number, s = 0.8) => k.ball(deep, x, y, z, r, s, 1)
    for (const [x, z, s] of [
      [-13, -13, 1.2],
      [-21, -17, 1.6],
      [19, -14, 1.3],
      [27, -19, 1.7],
    ] as const) {
      rock(x, 0.8 * s, z, 1.7 * s)
      rock(x + 1.9 * s, 0.6 * s, z + 0.6, 1.2 * s)
      rock(x + 0.5 * s, 2.7 * s, z, 1.15 * s, 0.9)
      rock(x + 0.35 * s, 4.25 * s, z, 0.62 * s, 1)
    }
    for (let i = 0; i < 7; i++)
      k.box(i % 2 ? hot : paper, -6 + i * 3.9, 0, -9.5, 2.2, 0.9, 1)
        .roof(i % 2 ? paper : hot, -6 + i * 3.9, 2, -9.5, 2.5, 0.5, 1.5)
        .beam(key, [-7 + i * 3.9, 0, -9], [-7 + i * 3.9, 2.1, -9], 0.04)
    for (let i = 0; i < 6; i++) person(k, -5 + i * 3.4 + c.rnd(), 0, -7.6 - c.rnd(), ([hot, key, paper, deep] as const)[i % 4])
    front(c, 8, deep, 0.24)
    // The old city hangs its light on wires.
    for (const [q0, q1, n, sag] of [
      [[-22, 9.5, -6], [1, 12.4, -13.4], 22, 2],
      [[9, 12.4, -13.4], [30, 8.4, -5], 20, 2.2],
      [[-12, 7.4, -3.5], [16, 8.6, -8], 26, 1.6],
    ] as [[number, number, number], [number, number, number], number, number][])
      for (let i = 0; i < n; i++) {
        const on = (t: number): [number, number, number] => [
          mix(q0[0], q1[0], t),
          mix(q0[1], q1[1], t) - Math.sin(Math.PI * t) * sag,
          mix(q0[2], q1[2], t),
        ]
        k.beam(key, on(i / n), on((i + 1) / n), 0.035)
        const [x, y, z] = on((i + 0.5) / n)
        k.ball(i % 3 ? hot : paper, x, y - 0.2, z, 0.17, 1.2, 1)
      }
    // The tea stall, close by the road.
    k.box(deep, 3.5, 0, -1.7, 3.6, 1.05, 1).box(paper, 3.5, 1.05, -1.7, 3.8, 0.09, 1.2)
    for (let i = 0; i < 6; i++) k.box(i % 2 ? hot : paper, 1.98 + i * 0.6, 0.12, -1.18, 0.5, 0.8, 0.03)
    k.turn(
      hot,
      4.7,
      1.14,
      -1.8,
      [
        [0.3, 0],
        [0.42, 0.1],
        [0.42, 0.75],
        [0.3, 0.95],
        [0.1, 1.02],
        [0.05, 1.2],
      ],
      12,
    )
    for (let i = 0; i < 5; i++)
      k.cyl(paper, 2.9 + i * 0.27, 1.14, -1.45, 0.1, 0.07, 0.2, 8).cyl(hot, 2.9 + i * 0.27, 1.17, -1.45, 0.085, 0.07, 0.12, 8)
    // He who pours: one hand up, one hand down, and not a drop beside it. The higher the pot, the better the tea,
    // so tonight it goes up past the balconies.
    k.place(2.75, 0, -0.75, 0, 1.18)
      .cyl(paper, 0, 0, 0, 0.24, 0.36, 1.2, 9)
      .cyl(hot, 0, 0.35, 0.05, 0.28, 0.36, 0.7, 9)
      .cyl(paper, 0, 1.15, 0, 0.13, 0.26, 0.3, 9)
      .ball(key, 0, 1.62, 0, 0.2)
      .cyl(paper, 0, 1.72, 0, 0.2, 0.2, 0.12, 9)
      .home()
      .beam(paper, [2.68, 1.6, -0.5], [2.3, 1.12, -0.42], 0.09)
      .beam(key, [2.3, 1.12, -0.42], [1.72, 1.04, -0.42], 0.07)
      .cyl(sky, 1.55, 0.96, -0.42, 0.2, 0.14, 0.42, 10)
    const pot = (t: number, p: number) => 1.86 + ease(0.16, 0.38, p) * 6.3 * (1 - ease(0.46, 0.53, p)) + Math.sin(t * 1.1) * 0.05
    c.move(
      (q) => q.beam(key, [0, 0, 0], [0, 1, 0], 0.1).beam(paper, [0, 0, 0], [0, 0.86, 0], 0.14),
      (m, t, p) => {
        const [dx, dy] = [1.98 - 2.78, pot(t, p) - 1.72]
        m.position.set(2.78, 1.72, -0.5)
        m.scale.y = Math.hypot(dx, dy)
        m.rotation.z = Math.atan2(-dx, dy)
      },
    )
    c.move(
      (q) =>
        q
          .cyl(hot, 0, 0, 0, 0.36, 0.28, 0.42, 11)
          .cyl(paper, 0, 0.42, 0, 0.39, 0.39, 0.05, 11)
          .beam(key, [0.3, 0.2, 0], [0.75, 0.26, 0], 0.05),
      (m, t, p) => {
        m.position.set(1.62, pot(t, p), -0.42)
        m.rotation.z = 0.75
        m.scale.setScalar(1 + ease(0.16, 0.38, p) * 0.7)
      },
    )
    c.move(
      (q) => q.bright().cyl(hot, 0, 0, 0, 0.17, 0.1, 1, 9).cyl(paper, 0.03, 0, 0.12, 0.05, 0.03, 1, 6),
      (m, t, p) => {
        const top = pot(t, p) + 0.12
        m.position.set(1.5 + Math.sin(t * 5) * 0.008, 1.06, -0.42)
        m.scale.set(1 + Math.sin(t * 13) * 0.08, top - 1.06, 1)
      },
    )
    c.move(
      (q) => q.cyl(hot, 0, 0, 0, 0.18, 0.14, 1, 10),
      (m, _t, p) => {
        m.position.set(1.55, 0.98, -0.41)
        m.scale.set(1.04, 0.04 + ease(0.16, 0.42, p) * 0.36, 1.04)
      },
    )
    c.swarm(
      9,
      (q) => q.ball(paper, 0, 0, 0, 0.16, 1.2, 1),
      (i, t, p) => {
        const f = (t * 0.32 + i / 9) % 1
        return [1.5 + Math.sin(i * 3 + f * 3) * 0.2, 1.5 + f * 1.5, -0.7, 0, 0.001 + Math.sin(f * Math.PI) * (0.5 + f) * ease(0.2, 0.34, p)]
      },
    )

    // Evening. The four towers put their lamps on from the bottom to the top, and that is too much for the pigeons.
    const G = spotX('TG')
    c.swarm(
      70,
      (q) => bird(q, paper, 0.62),
      (i, t, p) => {
        const from = 0.845 + (i % 10) * 0.004
        const s = clamp01((p - from) / 0.1)
        const a = i * 2.4
        const x0 = 3 + (i % 14) * 0.62
        if (s <= 0) return [x0, -9, -13, 0, 0.001]
        return [
          mix(x0, G + 4 + Math.cos(a + t * 0.5) * (5 + (i % 5) * 1.6), ease(0, 1, s)),
          mix(7.4 + (i % 4) * 2, 8.4 + Math.sin(a * 2 + t * 0.7) * 3.4, s) + Math.sin(s * Math.PI) * 1.5,
          mix(-13, -11 + Math.sin(a + t * 0.5) * 3, s),
          Math.sin(a) * 0.4,
          1.15,
          0.35 + Math.abs(Math.sin(t * 9 + i * 1.7)) * 1.1,
        ]
      },
    )
    c.swarm(
      44,
      (q) => q.bright().ball(hot, 0, 0, 0, 0.17, 1, 0).ball(paper, 0, 0, 0.1, 0.1, 1, 0),
      (i, t, p) => {
        const r = Math.floor(i / 11)
        const on = ease(0.6 + r * 0.05, 0.63 + r * 0.05, p)
        return [5 - 3.7 + (i % 11) * 0.74, [6.2, 7.6, 9.2, 5.2][r] as number, -13.6, 0, 0.001 + on * (1 + Math.sin(t * 4 + i * 2) * 0.16)]
      },
    )

    // Gulps of it, falling: one can see how far it is.
    c.swarm(
      14,
      (q) => q.bright().ball(hot, 0, 0, 0, 0.2, 1.5, 1).ball(paper, 0.06, 0.08, 0.14, 0.06, 1, 0),
      (i, t, p) => {
        const f = (t * 0.55 + i / 14) % 1
        const top = pot(t, p)
        const on = ease(0.2, 0.28, p) * (1 - ease(0.46, 0.5, p))
        return [1.5 + Math.sin(i * 2.4) * 0.05, top - (top - 1.3) * f * f, -0.4, 0, 0.001 + on * (0.8 + (i % 3) * 0.25)]
      },
    )
    // And with every hand's breadth one more glass is full, all along the wall.
    c.swarm(
      16,
      (q) => q.cyl(paper, 0, 0, 0, 0.3, 0.22, 0.62, 9).bright().cyl(hot, 0, 0.07, 0, 0.3, 0.25, 0.4, 9),
      (i, t, p) => {
        const on = ease(0.22 + i * 0.011, 0.235 + i * 0.011, p)
        return [
          5.8 + i * 0.86,
          on * 0.02 + Math.sin(on * Math.PI) * 0.7,
          -1.9 + (i % 2) * 0.35,
          0,
          0.001 + on,
          1,
          Math.sin(t * 2 + i) * 0.02,
        ]
      },
    )
  },
  // Sinhagad from the wrong side: a wall of old lava, a rope, and the lizard that is said to have carried it up.
  MH(k, c) {
    c.ground(0, land)
    path(k)
    const top = 12
    // Lava lay down here in layers and cracked into columns as it cooled. Each stands a little turned, so each takes the
    // light its own way. His rope hangs in front of the smoothest of them.
    k.box(land, 0, 0, -20.7, 64, top - 0.3, 28)
    const ropes = (x: number) => Math.min(Math.abs(x - 1.4), Math.abs(x - 11.2))
    for (const [n, [y0, y1]] of (
      [
        [0, 4.1],
        [4.5, 8.3],
        [8.7, top - 0.5],
      ] as const
    ).entries())
      for (let x = -32; x < 32; ) {
        const w = 1.1 + c.rnd() * 1.5
        const mid = x + w / 2
        const calm = ropes(mid) < 1.6
        const h = (y1 - y0) * (calm ? 1 : 0.72 + c.rnd() * 0.28)
        const turn = calm ? 0.06 : (c.rnd() - 0.5) * 1.1
        const ink = calm ? land : c.rnd() < 0.2 ? hot : c.rnd() < 0.3 ? deep : land
        k.box(ink, mid, y0, -6.95 - (calm ? 0.1 : c.rnd() * 0.25), w * 1.02, h, 0.9, turn)
        // The broken head of a column catches the sun.
        if (!calm && h < (y1 - y0) * 0.93) k.box(hot, mid, y0 + h, -6.9, w * 1.02, 0.12, 1, turn)
        x += w + (n + c.rnd() < 1 ? 0.05 : 0)
      }
    // Two ledges, sunlit on top, with grass on them.
    for (const y of [4.1, 8.3]) k.box(deep, 0, y, -6.75, 64, 0.34, 1.1).box(sky, 0, y + 0.34, -6.7, 64, 0.09, 1.15)
    // What the builders of the fort left in the rock: niches with a lamp in each, and loopholes above them.
    for (const x of [-20, -5.6, 6.2, 19, 27]) {
      k.place(x, 4.55, -6.3)
        .cut(
          sky,
          0,
          0,
          0,
          ARCH.map(([a, q]): P2 => [a * 1.25, q * 1.1]),
          0.2,
        )
        .cut(
          key,
          0,
          0,
          0.1,
          ARCH.map(([a, q]): P2 => [a * 0.95, q * 0.97]),
          0.2,
        )
        .cone(hot, 0, 0.55, 0.26, 0.16, 0.42, 6)
        .turn(
          paper,
          0,
          0.32,
          0.26,
          [
            [0.08, 0],
            [0.3, 0.2],
            [0.26, 0.26],
          ],
          8,
        )
        .home()
      for (const d of [-1.7, 0, 1.7]) k.box(sky, x + d, 9.5, -6.42, 0.52, 1.15, 0.2).box(key, x + d, 9.62, -6.34, 0.28, 0.9, 0.2)
    }
    // Langurs have the best seats, and tails that hang down from them.
    for (const [x, y, m] of [
      [-3, 8.75, 1],
      [-3.9, 8.75, 1],
      [4.4, 4.52, -1],
      [8.3, 8.75, -1],
      [-13, 4.52, 1],
      [15, 8.75, -1],
    ] as const)
      k.place(x, y, -6.05, 0, [m, 1, 1])
        .cut(
          paper,
          0,
          0,
          0,
          soft([
            [-0.34, 0],
            [0.36, 0],
            [0.42, 0.14],
            [0.2, 0.42],
            [0.24, 0.72],
            [0, 0.92],
            [-0.26, 0.7],
            [-0.4, 0.3],
          ]),
          0.24,
        )
        .ball(paper, 0.1, 1.06, 0, 0.23, 1, 2)
        .ball(key, 0.2, 1.05, 0.08, 0.15, 1, 1)
        .beam(paper, [-0.3, 0.12, 0.1], [-0.42, -0.6, 0.2], 0.045)
        .beam(paper, [-0.42, -0.6, 0.2], [-0.36, -1.3, 0.2], 0.04)
        .beam(paper, [-0.36, -1.3, 0.2], [-0.16, -1.45, 0.2], 0.04)
        .home()
    for (let i = 0; i < 17; i++) k.ball(deep, -31 + i * 4 + c.rnd() * 2, 0.2, -6 + c.rnd() * 0.8, 0.8 + c.rnd() * 0.8, 0.7, 1)
    c.inst(
      (q) => {
        for (let i = 0; i < 5; i++)
          q.cut(
            i % 2 ? key : deep,
            (i - 2) * 0.12,
            0,
            0,
            [
              [-0.05, 0],
              [0.05, 0],
              [(i - 2) * 0.3, 0.9],
            ],
            0.03,
            0,
            1,
            0.7,
          )
      },
      spread(26, c.rnd, -32, 32, -6.05, -6.1, 0, 0.7, 1.1, not(-1, 4, -9)).map(([x, , z, , s], i) => [x, i % 2 ? 4.5 : 8.7, z, 0, s]),
    )
    // The rampart, and the flag that says whose it is now.
    k.box(sky, 0, top - 0.35, -20.5, 64, 0.35, 28)
    for (let i = 0; i < 26; i++) {
      const x = -31 + i * 2.5
      if (x > -2 && x < 14) continue
      k.box(deep, x, top, -7.1, 1.7, 1.1, 0.8).box(key, x, top + 1.1, -7.1, 1.2, 0.35, 0.8)
    }
    for (const x of [-8, 17]) k.cyl(deep, x, top - 3, -8, 2.5, 2.9, 5, 12).cyl(land, x, top + 2, -8, 2.7, 2.7, 0.3, 12)
    k.beam(key, [17, top + 2, -8], [17, top + 7.5, -8], 0.08).cut(
      hot,
      17,
      top + 5.2,
      -8,
      [
        [0, 0],
        [0, 2.2],
        [-3.4, 1.7],
        [-2.3, 1.1],
        [-3.4, 0.5],
      ],
      0.04,
      0,
      1,
      0.25,
    )
    hut(k, 9, top, -15, land, key, 1.2)
    c.inst((q) => tree(q, 0, 0, 0, 1.1, deep, c.rnd), spread(12, c.rnd, -32, 32, -14, -30, top, 0.8, 1.3))
    const mesa: P2[] = [
      [-9, 0],
      [-6.6, 3],
      [-5.2, 3.6],
      [-4.4, 6.2],
      [4, 6.4],
      [4.9, 4],
      [6.8, 3],
      [10, 0],
    ]
    k.place(-15, top - 2, -34, 0, 1.2)
      .cut(deep, 0, 0, 0, mesa, 2)
      .home()
    k.place(18, top - 2, -34, 0, 1)
      .cut(deep, 0, 0, 0, mesa, 2)
      .home()

    // The rope runs just where he climbs.
    const way = SHOTS.MH.way
    const on = (y: number, down = false): [number, number, number] => {
      let a = down ? 0.64 : 0.48
      let b = down ? 0.705 : 0.56
      for (let i = 0; i < 18; i++) {
        const m = (a + b) / 2
        if (wayAt(way, m)[0] < y !== down) a = m
        else b = m
      }
      return [(a - 0.5) * 64 + 0.42, y, wayAt(way, a)[1] + 0.12]
    }
    for (let j = 0; j < 48; j++) {
      const i = j % 24
      const p = on(0.35 + (i / 24) * (top - 0.4), j > 23)
      const q = on(0.35 + ((i + 1) / 24) * (top - 0.4), j > 23)
      k.beam(paper, [p[0], p[1] + 0.9, p[2]], [q[0], q[1] + 0.9, q[2]], 0.055)
      if (i % 2) k.ball(hot, p[0], p[1] + 0.9, p[2], 0.1, 0.8, 1)
    }
    // Ghorpad: longer than he is tall, and always a length ahead of him, tail and all. At the top it is simply gone along the wall.
    const over = 0.295
    const lizard = (m: Object3D, t: number, p: number, dx: number, dy: number) => {
      const y = Math.min(top - 1.1, wayAt(way, 0.497 + clamp01((p - 0.15) / 0.29) * 0.048)[0] + 4.75)
      const [x, , z] = on(Math.min(top - 0.8, y + 0.4))
      const flat = ease(over, over + 0.035, p)
      const lean = -0.12 + Math.sin(p * 210 + t * 0.7) * 0.15 * (1 - flat) - flat * 1.5
      const run = ease(over + 0.015, 0.47, p) * 13
      const [cs, sn] = [Math.cos(lean), Math.sin(lean)]
      m.position.set(x - 0.42 + run + dx * cs - dy * sn, y + 0.9 + flat * 0.95 + dx * sn + dy * cs, z + 0.14 - flat * 1.6)
      m.rotation.z = lean
      m.scale.setScalar(1.15)
    }
    const back: P2[] = [
      [-0.1, 1.5],
      [0.1, 1.5],
      [0.22, 1.18],
      [0.15, 0.92],
      [0.36, 0.5],
      [0.38, -0.1],
      [0.2, -0.6],
      [0.12, -1.2],
      [0.3, -1.8],
      [0.16, -2.5],
      [0.1, -1.9],
      [-0.08, -1.2],
      [-0.2, -0.6],
      [-0.38, -0.1],
      [-0.36, 0.5],
      [-0.15, 0.92],
      [-0.22, 1.18],
    ]
    c.move(
      (q) => {
        q.cut(
          paper,
          0,
          0,
          0,
          back.map(([a, b]): P2 => [a * 1.3 + (a > 0 ? 0.05 : -0.05), b * 1.05]),
          0.16,
        ).cut(key, 0, 0, 0.12, back, 0.2)
        for (let i = 0; i < 6; i++) q.box(hot, 0, 0.72 - i * 0.27, 0.23, 0.5 - i * 0.055, 0.1, 0.04)
        q.box(paper, 0, -0.56, 0.2, 0.56, 0.18, 0.2)
        for (const m of [-1, 1]) q.ball(paper, m * 0.12, 1.26, 0.24, 0.06, 1, 1)
        q.beam(hot, [0, 1.5, 0.12], [0.05, 1.78, 0.12], 0.03)
      },
      (m, t, p) => lizard(m, t, p, 0, 0),
    )
    for (const [dy, side] of [
      [0.5, 1],
      [0.5, -1],
      [-0.42, 1],
      [-0.42, -1],
    ] as const)
      c.move(
        (q) =>
          q
            .beam(key, [0, 0, 0], [side * 0.5, 0.1, 0], 0.085)
            .beam(key, [side * 0.5, 0.1, 0], [side * 0.6, 0.42, 0], 0.07)
            .beam(key, [side * 0.6, 0.42, 0], [side * 0.74, 0.54, 0], 0.045)
            .beam(key, [side * 0.6, 0.42, 0], [side * 0.56, 0.6, 0], 0.045),
        (m, t, p) => lizard(m, t, p, side * 0.26, (dy + Math.sin(p * 210 + t * 0.7 + (side * dy > 0 ? 0 : Math.PI)) * 0.17) * 1.15),
      )
    front(c, 18, deep, 1)

    // Up there somebody has watched him climb. Drums, flags, red powder: whoever comes up by the rope is received like a king.
    const DRUMS = 15
    const beat2 = (t: number, i: number) => Math.abs(Math.sin(t * 5.2 + (i % 2) * 0.35))
    const post = (i: number): P3 => [-6 + i * 2.05, top, -10.6 - (i % 3) * 1.3]
    const there = (p: number) => (p > 0.4 && p < 0.9 ? 1 : 0.001)
    c.swarm(
      DRUMS,
      (q) => {
        person(q, 0, 0, 0, paper, hot, 1.05)
        q.place(0.36, 0.86, 0.34, 0, 1, Math.PI / 2)
          .cyl(hot, 0, -0.42, 0, 0.34, 0.34, 0.84, 10)
          .cyl(paper, 0, -0.45, 0, 0.35, 0.35, 0.08, 10)
          .cyl(paper, 0, 0.38, 0, 0.35, 0.35, 0.08, 10)
          .home()
      },
      (i, t, p) => {
        const [x, y, z] = post(i)
        return [x, y + beat2(t, i) * 0.42, z, 0, there(p), 1, Math.sin(t * 2.6 + i) * 0.09]
      },
    )
    c.swarm(
      8,
      (q) => {
        q.beam(key, [0, 0, 0], [0, 6.4, 0], 0.07)
          .bright()
          .cut(
            hot,
            0,
            3.6,
            0,
            soft(
              [
                [0, 2.7],
                [1.7, 2.45],
                [3.5, 2.75],
                [2.5, 1.55],
                [3.4, 0.35],
                [1.7, 0.2],
                [0, 0.35],
              ],
              2,
            ),
            0.05,
          )
          .ball(paper, 0, 6.5, 0, 0.16, 1, 0)
      },
      (i, t, p) => {
        const [x, y, z] = post(i * 2)
        const f = Math.sin(t * 1.9 + i * 1.3)
        return [x - 0.6, y + 0.2, z - 0.8, f * 0.35, there(p), 1, f * 0.17]
      },
    )
    c.swarm(
      26,
      (q) => q.bright().ball(hot, 0, 0, 0, 0.5, 0.8, 1).ball(hot, 0.45, 0.15, 0.05, 0.32, 0.9, 1),
      (i, t, p) => {
        const f = (t * 0.34 + i * 0.618) % 1
        const [x, y, z] = post(i % DRUMS)
        return [x + Math.sin(i * 2.4) * 1.2 + f, y + 1.8 + f * 3.4, z + 0.5, i, there(p) * Math.sin(f ** 0.6 * Math.PI) * 0.85 + 0.001]
      },
    )
  },
  // A white church, coloured boats, palms leaning to the sea.
  GA(k, c) {
    c.ground(0, paper)
    path(k, paper, 3)
    // The church stands small and white on its headland, over the far end of the bay.
    k.ball(deep, 19, -1.4, -46, 13, 0.36, 2)
      .ball(land, 27, -1.6, -40, 11, 0.34, 2)
      .place(15.5, 2.5, -40, -0.1, 0.62)
      .box(paper, 0, 0, -3, 6.4, 5.4, 8)
      .roof(hot, 0, 5.3, -3, 6.4, 2.2, 8, 0.3)
      .cut(paper, 0, 0, 1.2, FRONT, 0.5)
      .cut(deep, 0, 0, 1.5, ARCH, 0.06)
      .cut(deep, 0, 4.1, 1.5, ARCH, 0.06, 0, 0.5)
      .box(key, 0, 9.1, 1.2, 0.16, 1.5, 0.16)
      .box(key, 0, 9.75, 1.2, 0.9, 0.16, 0.16)
    for (const s of [-1, 1])
      k.box(paper, s * 4.1, 0, 0.9, 1.9, 7.4, 1.9)
        .box(hot, s * 4.1, 7.4, 0.9, 2.2, 0.3, 2.2)
        .cone(hot, s * 4.1, 7.7, 0.9, 1.3, 1.5, 4)
        .cut(deep, s * 4.1, 4.8, 1.88, ARCH, 0.06, 0, 0.55)
    k.home()
    // One long wave: it comes up over his feet for the little ones, and it comes back for the last of them.
    const edge = (p: number, t: number) =>
      -9 +
      ease(0.12, 0.27, p) * 5.5 +
      ease(0.28, 0.365, p) * 5.6 -
      ease(0.375, 0.42, p) * 5 +
      ease(0.425, 0.46, p) * 4.6 -
      ease(0.47, 0.56, p) * 6.5 +
      Math.sin(t * 0.8) * 0.14
    const scallop: P2[] = [[-34, -60]]
    for (let x = -34; x <= 34; x += 0.5) scallop.push([x, Math.abs(Math.sin(x * 0.55 + Math.sin(x * 0.21) * 1.4)) * 0.95 - 0.5])
    scallop.push([34, -60])
    const flat = (ink: Ink, y: number, back: number) => (q: Kit) =>
      q.bright().add(sheetOf(scallop.map(([x, z]): P2 => [x, z + back])), ink, at(0, y, 0))
    c.move(
      (q) => {
        flat(sky, 0.03, 0.6)(q)
        flat(paper, 0.07, 0)(q)
        flat(land, 0.1, -0.42)(q)
        const crest = scallop.slice(1, -1)
        for (let i = 0; i < 4; i++) {
          const line = (dz: number) => crest.map(([x, z]): P2 => [x + i * 1.7, z * (0.7 - dz) - 2.6 - i * (2.6 + i * 0.7)])
          q.add(sheetOf([...line(0), ...line(0.4).reverse()]), i ? sky : paper, at(0, 0.12, 0))
        }
      },
      (m, t, p) => m.position.set(Math.sin(t * 0.4) * 0.3, 0, edge(p, t)),
    )
    // The sea goes as far as the eye does. Where it stopped short, the sun was cut off by a ruler, with a strip of sky below.
    k.box(deep, 0, 0.02, -238, 900, 0.12, 400).bright().box(land, 0, 0, -24.4, 200, 0.05, 30).bright(false)
    // While it runs up the sand it stands: three sheets of paper, one behind the other.
    const stand = (p: number) => ease(0.27, 0.31, p) * (1 - ease(0.345, 0.375, p)) + 0.8 * ease(0.42, 0.44, p) * (1 - ease(0.455, 0.475, p))
    for (const [ink, back, h, seed] of [
      [paper, 0.9, 0.55, 0],
      [land, 1.5, 0.8, 2],
      [deep, 2.4, 1.15, 4],
    ] as const) {
      const top: P2[] = [[-34, 0]]
      for (let x = -34; x <= 34; x += 0.4)
        top.push([x, h * (0.55 + 0.45 * Math.abs(Math.sin(x * 0.42 + seed + Math.sin(x * 0.17 + seed))))])
      top.push([34, 0])
      c.move(
        (q) => {
          q.bright()
          if (ink !== paper) q.cut(paper, 0, 0.13, -0.05, top, 0.03)
          q.cut(ink, 0, 0, 0, top, 0.05)
        },
        (m, t, p) => {
          const up = stand(p)
          m.visible = up > 0.01
          m.position.set(Math.sin(t * 0.7 + seed) * 0.5, 0.08, edge(p, t) - back)
          m.scale.y = Math.max(0.01, up)
        },
      )
    }
    for (const [x, z, body, band, s] of [
      [-8.4, -5.4, deep, hot, 0.95],
      [-13, -7, hot, paper, 0.85],
      [15.5, -5.2, hot, deep, 0.95],
    ] as const)
      c.move(
        (q) => boat(q, 0, 0, 0, body, s, band),
        (m, t, p) => {
          const up = ease(z - 0.6, z + 2, edge(p, t))
          m.position.set(x + up * 0.8, up * (0.24 + Math.sin(t * 1.3 + x) * 0.07), z)
          m.rotation.z = up * Math.sin(t * 1.1 + x) * 0.06
        },
      )
    c.move(
      (q) => {
        boat(q, 0, 0, 0, key, 0.9, hot)
        q.beam(key, [0, 0.4, 0], [0, 3.6, 0], 0.05).cut(
          paper,
          0,
          0.9,
          0,
          [
            [0.1, 0],
            [2, 0.2],
            [0.1, 2.6],
          ],
          0.04,
          0,
          1,
          0.12,
        )
      },
      (m, t) => m.position.set(((t * 0.5 + 20) % 76) - 38, 0.1 + Math.sin(t * 1.1) * 0.12, -30),
    )
    // Turtles hatch on these beaches in the evening. All of them at once, under his feet, and off to the sea.
    const Z = 3.1
    const N = 45
    const nest = (i: number) => (i === N - 1 ? 3.5 : i % 2 ? 2.3 : -1.4)
    const run = (i: number, p: number) => {
      const last = i === N - 1
      const from = last ? 0.29 : (i % 2 ? 0.16 : 0.07) + ((i * 29) % N) * 0.0032
      const s = Math.max(0, (p - from) / (last ? 0.185 : 0.17 + (i % 5) * 0.012))
      const way = last ? 0.12 : (((i * 47) % N) / N - 0.5) * 1.9
      // The last one is slow, until the sea has come for it.
      const d = last ? s * 4.6 + ease(0.45, 0.5, p) * 14 : s * 11.5 + ease(0.36, 0.5, p) * 12
      const x = nest(i) + Math.sin(way) * d + Math.sin(d * 1.1 + i) * 0.16 + (((i * 13) % 9) - 4) * 0.06
      return { d, x, z: Z - Math.cos(way) * d, way, s }
    }
    for (const i of [0, 1, N - 1])
      k.bright()
        .ball(paper, nest(i), -0.06, Z, i > 1 ? 0.4 : 0.7, 0.24, 2)
        .bright(false)
    c.swarm(
      N,
      (q) => {
        q.place(0, 0, 0, 0, [1.18, 1, 1])
          .ball(deep, 0, 0.1, 0, 0.33, 0.34, 1)
          .ball(land, 0, 0.13, 0, 0.27, 0.62, 2)
          .home()
          .place(0.4, 0.13, 0, 0, [1.25, 1, 1])
          .ball(deep, 0, 0, 0, 0.11, 0.85, 1)
          .home()
        for (let i = 0; i < 4; i++) q.ball(deep, 0.19 - i * 0.13, 0.27 - Math.abs(i - 1.4) * 0.035, 0, 0.062, 0.5, 0)
        for (const s of [-1, 1])
          q.ball(paper, 0.46, 0.16, s * 0.07, 0.03, 1, 0)
            .place(0.17, 0.1, s * 0.2, 0, [1, 1, s])
            .add(sheetOf(FIN).rotateX(0.3), deep)
            .place(-0.27, 0.07, s * 0.14, 0, [0.6, 1, s * 0.5])
            .add(sheetOf(FIN).rotateX(0.2), deep)
        q.home()
      },
      (i, t, p) => {
        const { d, x, z, way, s } = run(i, p)
        if (s <= 0) return [x, -3, z, 0, 0.001]
        const swim = z < edge(p, t) - 0.3
        return [
          x,
          swim ? 0.12 + Math.sin(t * 2 + i) * 0.05 : Math.min(0, d * 0.5 - 0.3),
          z,
          Math.PI / 2 - way + Math.sin(t * (swim ? 3 : 9) + d * 9 + i) * 0.2,
          (i === N - 1 ? 1.3 : 0.86 + (i % 3) * 0.1) * Math.min(1, s * 12),
          1,
          Math.sin(t * 8 + d * 8 + i) * 0.06,
        ]
      },
    )
    // What they write in the sand on the way.
    c.swarm(
      N,
      (q) => {
        for (const s of [-1, 1]) for (let i = 0; i < 9; i++) q.light([-1, 0, 0]).box(sky, 0, (i + 0.1) / 9, s * 0.2, 0.012, 0.05, 0.2)
      },
      (i, t, p) => {
        const { d, x, z } = run(i, p)
        const sea = Math.max(-9, edge(p, t))
        const f = z < sea ? Math.max(0, (Z - sea) / (Z - z)) : 1
        const X = nest(i)
        const [ex, ez] = [mix(X, x, f), mix(Z, z, f)]
        const l = Math.hypot(ex - X, ez - Z)
        return l < 0.3 || d < 0.3 ? [X, -9, Z, 0, 0.001] : [X, 0.022, Z, Math.atan2(Z - ez, ex - X), 1, l, -Math.PI / 2]
      },
    )
    c.inst(
      (q) => palm(q, 0, 0, 0, 7.4, 0.9),
      [
        [-15, 0, -7, 0.2, 1],
        [-20, 0, -10, 2.6, 1.1],
        [21, 0, -8, 0.3, 1.2],
        [27, 0, -6, 2.7, 0.95],
        [-28, 0, -8, 0.1, 1.05],
      ],
    )
    c.inst(
      (q) => palm(q, 0, 0, 0, 7.4, 0.5),
      [
        [11, 1.6, -41, 2.9, 0.62],
        [20.5, 2.2, -41, 0.2, 0.7],
        [23, 1.8, -39, 2.6, 0.6],
        [28, 1, -37, 0.4, 0.7],
      ],
    )
    birds(c, 9, -25)

    // The turtles are not the only ones who were waiting for the evening. The bay jumps for joy, all the way along beside him.
    const G = spotX('GA')
    const LEAPER = soft(
      [
        [-1.7, -0.1],
        [-2.1, 0.34],
        [-1.5, 0.16],
        [-0.7, 0.42],
        [-0.25, 0.5],
        [-0.4, 0.98],
        [0.15, 0.52],
        [0.8, 0.36],
        [1.2, 0.12],
        [1.65, -0.02],
        [1.2, -0.12],
        [0.5, -0.22],
        [0.2, -0.56],
        [0.05, -0.2],
        [-0.8, -0.06],
      ],
      2,
    )
    c.swarm(
      7,
      (q) => q.cut(key, 0, 0, 0, LEAPER, 0.34).bright().ball(paper, 1.02, 0.08, 0.2, 0.05, 1, 0),
      (i, t, p) => {
        const f = (t * 0.3 + i * 0.29 + p * 5) % 1
        const on = ease(0.8, 0.84, p)
        const a = clamp01(f / 0.62)
        const x = G - 11 + i * 4.1 + a * 5.6
        return [
          x,
          on * Math.sin(a * Math.PI) * (3 + (i % 3) * 0.9) - 1.3,
          -10.5 - (i % 3) * 2.6,
          0,
          on > 0.01 && f < 0.62 ? 1.25 : 0.001,
          1,
          0.95 - a * 1.9,
        ]
      },
    )
    c.swarm(
      42,
      (q) => q.bright().ball(paper, 0, 0, 0, 0.22, 1, 0),
      (n, t, p) => {
        const i = n % 7
        const f = (t * 0.3 + i * 0.29 + p * 5) % 1
        const s = clamp01((f - 0.54) / 0.3)
        const out = (Math.floor(n / 7) - 2.5) * 0.7
        return [
          G - 5.9 + i * 4.1 + out * (0.4 + s),
          Math.sin(s * Math.PI) * (1.9 - Math.abs(out) * 0.6),
          -10.4 - (i % 3) * 2.6,
          0,
          0.001 + ease(0.8, 0.84, p) * Math.sin(s * Math.PI) * 1.5,
        ]
      },
    )
  },
  // Hampi: the stone chariot among boulders.
  KA(k, c) {
    c.ground(0, land)
    path(k)
    // Hampi lies among hills of boulders, heaped up as if somebody had meant to come back for them. The sun goes down behind those, not behind a ruler.
    const heap = (n: number) => {
      const x = Math.sin(n * 12.9898) * 43758.5453
      return x - Math.floor(x)
    }
    let h = 0
    const some = () => heap(++h)
    for (const [x, z, w, y, ink] of [
      [-52, -50, 50, 12, land],
      [-22, -52, 50, 11.4, land],
      [8, -54, 54, 12, land],
      [38, -51, 50, 12.6, land],
      [64, -50, 44, 11.6, land],
      [-38, -46, 30, 6.6, deep],
      [-4, -47, 26, 5.6, deep],
      [27, -46, 28, 6.8, deep],
      [54, -45, 26, 6, deep],
    ] as const) {
      k.cut(ink, x, 0, z, cloud(some, 9, w, y), 0.4)
    }
    // An aqueduct of thin granite pillars, like the one in the royal enclosure, carries him over the ruins. Light goes through it.
    for (let i = 0; i < 40; i++) {
      const w = 0.345 + i * 0.0125
      const [y, z] = wayAt(SHOTS.KA.way, w)
      const x = (w - 0.5) * 64
      if (y < 0.12) continue
      k.box(sky, x, y - 0.16, z, 0.74, 0.16, 1.7).box(deep, x, y - 0.42, z, 0.81, 0.26, 1.3)
      if (i % 4 === 1 && y > 0.7)
        for (const s of [-0.42, 0.42])
          k.box(land, x, 0, z + s, 0.4, y - 0.6, 0.36)
            .box(deep, x, 0, z + s, 0.62, 0.22, 0.56)
            .box(deep, x, y - 0.62, z + s, 0.72, 0.22, 0.5)
    }
    // The city that fell. When he is high enough to see it, it remembers itself, stone by stone, and then lies down again.
    const [X, Z, W, H] = [6.2, -19, 1.3, 1.12]
    const rows = [10, 10, 9, 8, 8, 7, 6, 6, 5, 4]
    const stones = rows.flatMap((n, r) =>
      Array.from({ length: n }, (_, i): [number, number, number] => [i - (n - 1) / 2, r, n]).filter(([u]) => r > 1 || Math.abs(u) > 1),
    )
    const N = stones.length
    /** 0 fallen .. 1 in its place. The lowest stones go first, and they are the last to fall. */
    const whole = (r: number, i: number, p: number) => {
      const up = 0.105 + r * 0.0125 + ((i * 7) % 10) * 0.0022
      const down = 0.515 - r * 0.007 - ((i * 3) % 7) * 0.002
      return [Math.min(1, Math.max(0, (p - up) / 0.075)), ease(down - 0.04, down, p)] as const
    }
    const bed = (i: number): [number, number, number] => [
      -13 + ((i * 41) % N) * (31 / N) + ((i * 3) % 5) * 0.3,
      0.34,
      i % 4 === 0 ? 3.2 + ((i * 7) % 5) * 0.8 : -2.6 - ((i * 17) % 23) * 0.6,
    ]
    const fly = (i: number, r: number, to: P3, t: number, p: number): [number, number, number, number, number, number, number] => {
      const [a, b] = whole(r, i, p)
      const u = a * a * (3 - 2 * a) * (1 - b)
      const [x, y, z] = bed(i)
      const loose = 1 - u
      const arc = Math.sin(u * Math.PI)
      return [
        mix(x, to[0], u) - arc * 1.2,
        mix(y, to[1], u) + arc * (b > 0 ? 0.6 : 3.4) + arc * Math.sin(t * 1.4 + i) * 0.12,
        mix(z, to[2], u),
        loose * (i * 1.9 + arc * 2),
        1,
        1,
        loose * (((i * 5) % 7) * 0.12 - 0.36 + arc * 2.4),
      ]
    }
    for (const odd of [0, 1]) {
      const mine = stones.map((s, i) => [s, i] as const).filter(([[, r]]) => r % 2 === odd)
      c.swarm(
        mine.length,
        (q) => {
          q.box(odd ? land : paper, 0, -H / 2, 0, W * 0.97, H * 0.8, 1.5)
            .box(odd ? paper : hot, 0, H * 0.3, 0, W * 0.99, H * 0.2, 1.75)
            .box(deep, 0, -H * 0.42, 0.76, W * 0.34, H * 0.56, 0.04)
        },
        (n, t, p) => {
          const [[u, r], i] = mine[n] as (typeof mine)[number]
          return fly(i, r, [X + u * W, H * (r + 0.5) + 0.3, Z - r * 0.12], t, p)
        },
      )
    }
    // The barrel on top, with its row of pots, comes last.
    c.move(
      (q) => {
        const vault: P2[] = Array.from(
          { length: 9 },
          (_, i): P2 => [Math.cos((i / 8) * Math.PI) * 0.95, Math.sin((i / 8) * Math.PI) * 1.25],
        )
        q.box(deep, 0, -0.3, 0, 5.6, 0.3, 2.2)
          .place(0, 0, 0, Math.PI / 2)
          .cut(hot, 0, 0, 0, vault, 4.8)
          .cut(paper, 0, 0, 0, vault, 5.2, 0, 0.8)
          .home()
        for (let i = 0; i < 5; i++)
          q.turn(
            paper,
            -1.9 + i * 0.95,
            1.2,
            0,
            [
              [0.1, 0],
              [0.24, 0.2],
              [0.1, 0.42],
              [0.02, 0.85],
            ],
            7,
          )
      },
      (m, t, p) => {
        const [x, y, z, ry, , , rz] = fly(3, 10.5, [X, H * 10 + 0.62, Z - 1], t, p)
        m.position.set(x, y + 0.3, z)
        m.rotation.set(0, ry, rz)
      },
    )
    // The long bazaar in front of it: pillars get up off the ground and carry their beam again.
    const post = (n: number) => (n < 9 ? X - 9 - n * 2.1 : X + 9 + (n - 9) * 2.1)
    c.swarm(
      18,
      (q) =>
        q
          .box(paper, 0, 0, 0, 0.5, 3.3, 0.5)
          .box(deep, 0, 0, 0, 0.8, 0.35, 0.8)
          .box(deep, 0, 1.6, 0, 0.62, 0.4, 0.62)
          .box(hot, 0, 3.2, 0, 1.1, 0.3, 0.7),
      (i, _, p) => {
        const n = i % 9
        const up = ease(0.12 + n * 0.012, 0.18 + n * 0.012, p) * (1 - ease(0.44 + n * 0.003, 0.48 + n * 0.003, p))
        return [post(i), 0.15 * (1 - up), -17, 0, 1, 1, (1 - up) * (i % 2 ? 1.5 : -1.5)]
      },
    )
    k.box(deep, X, 0, Z - 0.6, 15, 0.3, 4)
    // The stone chariot never fell.
    k.place(16, 0, -12, -0.3, 1.05)
      .box(deep, 0, 0, 0, 5.4, 0.5, 3.6)
      .box(land, 0, 0.5, 0, 4.6, 0.7, 3)
      .box(land, 0, 1.2, 0, 3.2, 2.2, 2.3)
      .box(deep, 0, 3.3, 0, 4.2, 0.35, 3.2)
      .box(land, 0, 3.65, 0, 3, 0.7, 2.1)
    for (const x of [-1.05, 0, 1.05]) k.box(key, x, 1.4, 1.17, 0.5, 1.5, 0.04)
    for (const x of [-1.7, 1.7]) k.add(wheel(1.15, 0.3), paper, at(x, 1.15, 1.75)).add(wheel(0.42, 0.42), hot, at(x, 1.15, 1.75))
    k.home()
    const pile = (x: number, z: number, s: number) =>
      k
        .ball(land, x, s, z, 2 * s, 0.75, 1)
        .ball(deep, x + 2.4 * s, 0.7 * s, z + 0.5, 1.4 * s, 0.8, 1)
        .ball(land, x + 0.7 * s, 2.9 * s, z, 1.3 * s, 0.85, 1)
        .ball(hot, x + 0.4 * s, 4.4 * s, z, 0.55 * s, 0.9, 1)
    pile(-17, -12, 1.4)
    pile(-25, -20, 1.9)
    pile(27, -17, 1.6)
    c.inst((q) => palm(q, 0, 0, 0, 5, 0.3), spread(9, c.rnd, -32, 32, -22, -32, 0, 0.8, 1.1, not(-4, 17, -40)))
    birds(c, 13, -30)
    front(c, 10, deep, 0.7)

    // It has fallen down again, stone by stone. But look up: every stone has left a light where it stood.
    const G = spotX('KA')
    c.swarm(
      N,
      (q) =>
        q.bright().cut(
          paper,
          0,
          0,
          0,
          [
            [0, 0.5],
            [0.09, 0.09],
            [0.5, 0],
            [0.09, -0.09],
            [0, -0.5],
            [-0.09, -0.09],
            [-0.5, 0],
            [-0.09, 0.09],
          ],
          0.03,
        ),
      (i, t, p) => {
        const [u, r, n] = stones[i] as (typeof stones)[number]
        const on = ease(0.8 + r * 0.009, 0.83 + r * 0.009, p)
        const edge = Math.abs(u) > (n - 1) / 2 - 0.6 || r === 9
        return [
          G + 8 + u * 1.15,
          5 + r * 1.12,
          -24,
          0,
          0.001 + on * (edge ? 1.15 : 0.55) * (0.85 + Math.sin(t * 2.4 + i * 1.7) * 0.25),
          1,
          0,
        ]
      },
    )
  },
  // Backwaters. He goes by canoe.
  KL(k, c) {
    // A snake boat, thirty metres of it, comes up from behind with one seat empty. After that he rows like the rest.
    c.ground(-0.2, sky)
    c.ride()
    const wx = (p: number) => (walkAt('KL', p) - 0.5) * 64
    const SEAT = 1
    const Z = -1.7
    const own = (p: number) => wx(p) - SEAT - (1 - ease(0.07, 0.2, p)) * 27
    const cheer = (p: number) => ease(0.45, 0.475, p) * (1 - ease(0.6, 0.66, p))
    // The far bank: one light line under the palms, so that everything on the water is seen.
    k.bright().box(land, 0, -0.3, -16, 64.02, 1.1, 5).box(paper, 0, -0.3, -13.3, 64.02, 0.5, 0.8).bright(false)
    c.inst(
      (q) => palm(q, 0, 0, 0, 7.6, 0.8, land),
      Array.from({ length: 13 }, (_, i): [number, number, number, number, number] => [
        -30 + i * 5 + c.rnd() * 2,
        0.7,
        -15 - c.rnd() * 2.4,
        i % 3 ? 0.2 : 2.9,
        0.85 + c.rnd() * 0.4,
      ]),
    )
    hut(k, 14, 0.7, -16, paper, hot, 1.15)
    hut(k, -17, 0.7, -16, paper, hot, 1)
    // Whole villages stand on the bank.
    for (const [n, ink] of [hot, paper, deep].entries())
      c.swarm(
        14,
        (q) => q.cyl(ink, 0, 0, 0, 0.2, 0.36, 1.1, 6).ball(key, 0, 1.32, 0, 0.2, 1, 1),
        (i, t, p) => {
          const j = i * 3 + n
          const near = Math.max(0, 1 - Math.abs(-31 + j * 1.5 - wx(p)) / 12)
          return [
            -31 + j * 1.5 + Math.sin(j * 5) * 0.5,
            0.32 + Math.abs(Math.sin(t * 5 + j * 1.7)) * 0.5 * near,
            -13.2 - (j % 2) * 0.5,
            0,
            1,
          ]
        },
      )
    // Light on the water, and lilies left behind.
    for (let i = 0; i < 46; i++) k.box(i % 3 ? land : paper, -32 + c.rnd() * 60, -0.19, 5 - c.rnd() * 16, 1.4 + c.rnd() * 3, 0.02, 0.07)
    c.inst(
      (q) => q.cyl(land, 0, 0, 0, 0.55, 0.55, 0.05, 9).ball(hot, 0.1, 0.12, 0, 0.13),
      spread(20, c.rnd, -32, 26, 5, 2.4, -0.18, 0.7, 1.3),
    )

    const HULL: P2[] = soft(
      [
        [-14.6, 5.4],
        [-14.2, 5.5],
        [-13, 3.1],
        [-11, 1.35],
        [-8.4, 0.72],
        [8, 0.6],
        [11.6, 0.95],
        [14, 1.7],
        [14.1, 1.45],
        [11.6, 0.2],
        [8.6, -0.32],
        [-8.6, -0.32],
        [-11.4, 0.1],
        [-13.6, 2.2],
      ],
      1,
    )
    const N = 18
    /** Nobody sits right beside him: he and his seat are seen against the water. */
    const GAP = 2.5
    /** One boat with all its men: where it is, how far back, and the colour of its shirts. */
    const crew = (at0: (p: number, t: number) => number, z: number, shirt: Ink, s: number, seat: number | null, wins: boolean) => {
      const up = (p: number) => (wins ? cheer(p) : 0)
      const sway = (t: number, p: number) => Math.sin(rowOf(t, p) * T) * 0.05
      c.move(
        (q) => {
          q.cut(key, 0, 0, 0, HULL, 1.1).bright()
          for (let i = 0; i < 9; i++) q.box(wins ? paper : land, -8 + i * 2, 0.28, 0.57, 1.1, 0.12, 0.04)
          // Brass and flags on the stern, as high as a house.
          for (let i = 0; i < 5; i++) q.ball(hot, -11.6 - i * 0.62, 1.25 + i * 0.86, 0.6, 0.19, 1, 1)
          q.beam(key, [-12.9, 3, 0], [-12.9, 6.9, 0], 0.05).cut(
            wins ? hot : paper,
            -12.9,
            5.6,
            0,
            [
              [0, 1.2],
              [-2.1, 0.75],
              [0, 0.2],
            ],
            0.04,
          )
          q.cyl(hot, -10.6, 4.2, 0, 0.1, 1.25, 0.65, 12)
            .cyl(paper, -10.6, 4.08, 0, 1.25, 1.25, 0.14, 12)
            .beam(key, [-10.6, 1, 0], [-10.6, 4.5, 0], 0.05)
        },
        (m, t, p) => {
          m.position.set(at0(p, t), sway(t, p), z)
          m.scale.setScalar(s)
        },
      )
      // Shoulders all go forward together, and all come back.
      c.swarm(
        N * 2,
        (q) => {
          q.bright()
            .cut(
              shirt,
              0,
              0,
              0,
              [
                [-0.27, 0],
                [0.27, 0],
                [0.25, 0.82],
                [-0.25, 0.82],
              ],
              0.4,
            )
            .ball(key, 0.05, 1.12, 0, 0.23, 1.1, 1)
            .box(wins ? land : paper, 0.05, 1.14, 0, 0.48, 0.11, 0.48)
            .beam(key, [0, 0.7, 0.24], [0.55, 0.42, 0.42], 0.09)
        },
        (i, t, p) => {
          const n = i >> 1
          const x = -8 + n
          const near = i % 2
          if (seat !== null && Math.abs(x - seat) < GAP) return [0, -40, 0, 0, 0.001]
          return [
            at0(p, t) + x * s,
            (0.5 + (near ? 0 : 0.28)) * s + sway(t, p),
            z + (near ? 0.3 : -0.35) * s,
            0,
            1.12 * s,
            1,
            -0.16 - Math.cos(rowOf(t, p) * T) * 0.26 * (1 - up(p)),
          ]
        },
      )
      // The paddles.
      c.swarm(
        N * 2,
        (q) =>
          q
            .light([0, 0, 1])
            .beam(key, [0, 0.35, 0], [0, -0.9, 0], 0.05)
            .cut(
              wins ? land : deep,
              0,
              -1.75,
              0,
              [
                [-0.1, 1],
                [-0.2, 0.7],
                [-0.17, 0.1],
                [0, 0],
                [0.17, 0.1],
                [0.2, 0.7],
                [0.1, 1],
              ],
              0.05,
            ),
        (i, t, p) => {
          const n = i >> 1
          const x = -8 + n
          const near = i % 2
          if (seat !== null && Math.abs(x - seat) < GAP) return [0, -40, 0, 0, 0.001]
          const f = rowOf(t, p) * T
          const u = up(p)
          return [
            at0(p, t) + (x + 0.55) * s,
            (mix(1.12 + Math.max(0, Math.sin(f)) * 0.5, 1.9 + Math.sin(t * 6 + n) * 0.16, u) + (near ? 0 : 0.2)) * s,
            z + (near ? 0.78 : -0.8) * s,
            0,
            s,
            1,
            mix(Math.cos(f) * 0.62, Math.PI + Math.sin(t * 6 + n) * 0.14, u),
          ]
        },
      )
      // White water where every blade goes in.
      c.swarm(
        N * 2,
        (q) => q.bright().ball(paper, 0, 0, 0, 0.2, 1, 1),
        (i, t, p) => {
          const f = ((((rowOf(t, p) - 0.5) * 2) % 1) + 1) % 1
          const on = rowOf(t, p) > 0.5 ? 1 - up(p) : 0
          return [
            at0(p, t) + (-7.8 + (i >> 1) + 0.6 - f * 1.3 + (i % 2) * 0.2) * s,
            -0.15 + Math.sin(f * Math.PI) * (0.35 + (i % 3) * 0.2),
            z + 0.95 * s,
            0,
            0.001 + on * (1 - f * 0.6) * (0.8 + (i % 2) * 0.5),
          ]
        },
      )
      // Four men steer, standing.
      c.swarm(
        4,
        (q) => {
          person(q, 0, 0, 0, shirt, null, 1)
          q.beam(key, [0.3, 1.5, 0.3], [-1.5, -1.7, 0.7], 0.06)
        },
        (i, t, p) => [
          at0(p, t) + (-9.1 - i * 0.85) * s,
          (0.7 + i * i * 0.13) * s + sway(t, p),
          z,
          0,
          s * 0.92,
          1,
          Math.sin(rowOf(t, p) * T) * 0.08,
        ],
      )
      // The bow opens the water.
      for (const m of [0, 1])
        c.swarm(
          7,
          (q) => q.bright().ball(paper, 0, 0, 0, 0.3, 0.7, 1),
          (i, t, p) => {
            const f = (t * 1.3 + i / 7 + m * 0.5) % 1
            return [
              at0(p, t) + (10.6 - f * 3.4) * s,
              -0.2 + Math.sin(f * 3) * 0.4,
              z + (0.5 + f * 0.9) * s,
              0,
              (1 - f) * 1.2 * (1 - up(p) * 0.7) + 0.001,
            ]
          },
        )
    }
    // The others were ahead. Were.
    crew((p) => wx(p) + 15 - ease(0.17, 0.335, p) * 34, -11, land, 0.9, null, false)
    crew(own, Z, paper, 1, SEAT, true)
    // The one free seat. An arch of marigolds stands over it, so that nobody has to look for it, and nobody can overlook him in it.
    c.move(
      (q) => {
        q.bright()
        for (const s of [-1, 1]) q.beam(key, [s * 1.62, 0.2, -0.3], [s * 1.62, 2.5, -0.3], 0.06)
        for (let i = 0; i <= 26; i++) {
          const a = (i / 26) * Math.PI
          q.ball(i % 5 === 2 ? paper : hot, Math.cos(a) * 1.62, 2.4 + Math.sin(a) * 1.25, -0.3, 0.23, 1, 1)
        }
        for (const s of [-1, 1]) for (let i = 0; i < 6; i++) q.ball(i % 3 === 1 ? paper : hot, s * 1.62, 2.2 - i * 0.32, -0.26, 0.17, 1, 1)
        // White cloth behind it all: he is dark, and this is where one looks for him.
        const cloth: P2[] = [
          [1.5, 0.3],
          ...Array.from({ length: 13 }, (_, i): P2 => [Math.cos((i / 12) * Math.PI) * 1.52, 2.4 + Math.sin((i / 12) * Math.PI) * 1.16]),
          [-1.5, 0.3],
        ]
        q.cut(paper, 0, 0, -0.44, cloth, 0.04).box(hot, 0, 0.42, 0, 1.7, 0.2, 0.9)
      },
      (m, t, p) => {
        m.position.set(own(p) + SEAT, Math.sin(rowOf(t, p) * T) * 0.05, Z)
        m.rotation.z = Math.sin(t * 1.2) * 0.012
      },
    )
    // And his paddle stands in it and waits.
    c.move(
      (q) =>
        q
          .bright()
          .beam(key, [0, 0.4, 0], [0, 2.2, 0], 0.06)
          .cut(
            hot,
            0,
            1.7,
            0,
            [
              [-0.12, 0],
              [-0.26, 0.4],
              [-0.22, 1.1],
              [0, 1.25],
              [0.22, 1.1],
              [0.26, 0.4],
              [0.12, 0],
            ],
            0.06,
          ),
      (m, t, p) => {
        m.visible = p < 0.235
        m.position.set(own(p) + SEAT + 0.35, Math.sin(rowOf(t, p) * T) * 0.05, Z + 0.1)
        m.rotation.z = Math.sin(t * 2.6) * 0.09
      },
    )
    // His own little boat stays where he left it.
    c.move(
      (q) =>
        q
          .cut(
            key,
            0,
            -0.38,
            0,
            [
              [-3.4, 0.95],
              [-2.5, 0.25],
              [2.4, 0.25],
              [3.6, 1.15],
              [2.6, 0.55],
              [-2.4, 0.55],
            ],
            1.1,
          )
          .box(hot, -1.7, 0.1, 0, 0.8, 0.08, 1),
      (m, t, p) => {
        m.visible = p > 0.215
        m.position.set(wx(0.215) - ease(0.215, 0.3, p) * 1.5, Math.sin(t * 0.9) * 0.05, 0)
        m.rotation.z = Math.sin(t * 1.4) * 0.04
      },
    )
    // They have won. The bank throws everything it has.
    c.swarm(
      46,
      (q) => q.light([0, 0, 1]).add(new CircleGeometry(0.13, 5), hot),
      (i, t, p) => {
        const f = (t * 0.22 + i * 0.618) % 1
        return [
          wx(p) - 7 + ((i * 5.3) % 17) + Math.sin(t * 2 + i) * 0.4,
          8 - f * 8.2,
          Z + 1.2 - (i % 4),
          0,
          cheer(p) * (0.8 + (i % 3) * 0.35) + 0.001,
          1,
          t * 2 + i,
        ]
      },
    )
    // Steps down to the water, where the next country begins.
    k.box(land, 30.6, -0.3, -1.6, 2.84, 0.3, 6).box(paper, 30.9, -0.2, -1.6, 2.2, 0.22, 5.4)
    birds(c, 8, -20, key)

    // Then it rains, as it does here, all at once. Thirty umbrellas. Nobody misses a stroke. He has his flowers.
    c.swarm(
      N * 2,
      (q) =>
        q
          .bright()
          .beam(key, [0, -0.9, 0], [0, 0.5, 0], 0.04)
          .dome(hot, 0, 0.28, 0, 0.84, 0.62, 8)
          .add(ringG(0.86, 0.74, 0.05).rotateX(Math.PI / 2), key, at(0, 0.28, 0))
          .cone(hot, 0, 0.74, 0, 0.07, 0.22, 5),
      (i, t, p) => {
        const n = i >> 1
        const x = -8 + n
        const near = i % 2
        const from = 0.838 + Math.abs(x - SEAT) * 0.0032
        const open = ease(from, from + 0.014, p) * (1 - ease(0.945, 0.955, p))
        const gap = Math.abs(x - SEAT) < GAP
        return [
          own(p) + x + 0.05 + Math.sin(t * 1.6 + i) * 0.03,
          (near ? 2.36 : 2.66) + Math.sin(t * 2 + n) * 0.03,
          Z + (near ? 0.3 : -0.35),
          i,
          gap ? 0.001 : 0.001 + ease(from - 0.01, from, p) * (open > 0 ? 1.06 : 0),
          0.25 + open * 0.75,
          Math.sin(t * 1.4 + i * 1.3) * 0.08 - 0.08,
        ]
      },
    )
  },
  // A gateway tower crowded with painted gods.
  TN(k, c) {
    c.ground(0, land)
    k.box(deep, 5, 0, -18.4, 30, 2.8, 1)
    for (let i = 0; i < 11; i++) k.box(i % 2 ? hot : paper, -8.8 + i * 2.75, 0, -17.85, 1.35, 2.8, 0.1)
    k.box(land, 5, 0, -18, 9.6, 3.4, 5.4).cut(
      key,
      5,
      0,
      -15.25,
      [
        [-1.2, 0],
        [1.2, 0],
        [1.2, 2.7],
        [-1.2, 2.7],
      ],
      0.08,
    )
    let y = 3.4
    for (let i = 0; i < 8; i++) {
      const w = 9 - i * 0.86
      const d = 5 - i * 0.42
      k.box(i % 2 ? hot : land, 5, y, -18, w, 1.12, d).box(deep, 5, y + 1.08, -18, w + 0.35, 0.2, d + 0.35)
      const n = Math.max(3, 9 - i)
      for (let j = 0; j < n; j++) {
        const x = 5 - w / 2 + (w * (j + 0.5)) / n
        const ink = ([paper, sky, deep, hot, land] as const)[(i * 3 + j * 2) % 5] as Ink
        k.box(ink, x, y + 0.08, -18 + d / 2 + 0.06, (w / n) * 0.44, 0.7, 0.24).ball(
          ink === hot ? paper : hot,
          x,
          y + 0.9,
          -18 + d / 2 + 0.1,
          0.13,
        )
      }
      y += 1.27
    }
    k.place(5, y, -18).cut(
      land,
      0,
      0,
      0,
      [
        [-1.6, 0],
        [1.6, 0],
        [1.75, 0.6],
        [1.2, 1.3],
        [0, 1.6],
        [-1.2, 1.3],
        [-1.75, 0.6],
      ],
      1.3,
    )
    for (let i = 0; i < 5; i++)
      k.turn(
        hot,
        -1.3 + i * 0.65,
        1.35,
        0,
        [
          [0.05, 0],
          [0.16, 0.2],
          [0.02, 0.6],
        ],
        6,
      )
    k.home()
    // the tank
    for (let s = 0; s < 4; s++) k.box(s % 2 ? sky : land, -13, -0.02 + s * 0.02, -12, 13 - s * 1.6, 0.05, 8 - s * 1.4)
    k.box(deep, -13, 0.08, -12, 7, 0.03, 3.4)
    c.inst(
      (q) => palm(q, 0, 0, 0, 6.2, 0.2),
      [
        [-22, 0, -16, 0, 1],
        [-18, 0, -18, 1, 1.15],
        [18, 0, -15, 2, 1],
        [23, 0, -18, 0.5, 1.2],
        [28, 0, -13, 1.4, 0.95],
      ],
    )
    for (let i = 0; i < 6; i++)
      person(k, -1 + i * 2.2, 0, -10.5 - c.rnd() * 2, ([hot, paper, land, hot] as const)[i % 4], i % 3 === 0 ? land : null)
    cow(k, 14, 0, -9, paper, 1, 2.7)
    // A kolam. Dots first, and then a line that goes round every one of them and comes home without ever being lifted.
    // On a field of five by seven dots there is exactly one such line: it runs slantwise and turns at the edges.
    const [ACROSS, DEEP] = [5, 7]
    const U = 0.88
    const loop = (m: number, n: number, u: number, step: number): P3[] => {
      const back = (t: number, l: number) => l - Math.abs(l - (t % (2 * l)))
      const nodes = Array.from({ length: 4 * m * n }, (_, q): P2 => [(back(q + 1.5, 2 * m) - m) * u, (back(q + 0.5, 2 * n) - n) * u])
      const fine = soft(nodes, 10)
      // Cut into pieces of one length: x, z, and the way it runs there.
      const out: P3[] = []
      let left = 0
      for (const [j, [x0, z0]] of fine.entries()) {
        const [x1, z1] = fine[(j + 1) % fine.length] as P2
        const l = Math.hypot(x1 - x0, z1 - z0)
        for (; left < l; left += step) out.push([mix(x0, x1, left / l), mix(z0, z1, left / l), Math.atan2(z0 - z1, x1 - x0)])
        left -= l
      }
      return out
    }
    const PIECE = 0.3
    const bar = (l: number, w: number) =>
      sheetOf([
        [-l / 2, -w / 2],
        [l / 2, -w / 2],
        [l / 2, w / 2],
        [-l / 2, w / 2],
      ])
    const chalk = (q: Kit, w: number, l: number) =>
      q
        .bright()
        .add(bar(l * 1.25, w * 1.9), deep, at(0, 0.012, 0))
        .add(bar(l * 1.35, w), paper, at(0, 0.03, 0))
        .bright(false)
    // The neighbours finished theirs before the sun was up.
    const small = loop(2, 3, 0.62, 0.26)
    c.inst(
      (q) => chalk(q, 0.12, 0.26),
      (
        [
          [-9.2, -5.8],
          [9.4, -6.2],
          [-9.4, 3.6],
          [9.6, 3.2],
          [-4.5, 9.9],
          [0.2, 10.6],
          [4.8, 9.8],
          [15.5, -1.6],
          [-15.5, -1.2],
          [22, 3.5],
          [-22, 3.8],
          [14.8, 8.6],
          [-14.6, 8.8],
          [27.6, 7.6],
          [-28, 8.4],
          [29, 1.8],
        ] as const
      ).flatMap(([x, z]) => small.map(([sx, sz, ry]): [number, number, number, number] => [x + sx, 0, z + sz, ry])),
    )
    const line = loop(ACROSS, DEEP, U, PIECE)
    // Five women share it, each as much as she likes, and it still meets.
    const HANDS = 5
    const from = [0, 0.17, 0.4, 0.58, 0.83, 1].map((f) => Math.round(f * line.length))
    /** How far each of the five has got with her part, 0..1. */
    const drawn = (p: number) => clamp01((p - 0.185) / 0.195)
    c.swarm(
      line.length,
      (q) => chalk(q, 0.17, PIECE),
      (i, _, p) => {
        const [x, z, ry] = line[i] as P3
        const h = from.findIndex((_n, q) => i < (from[q + 1] as number))
        const [a, b] = [from[h], from[h + 1]] as P2
        return i - a < drawn(p) * (b - a) ? [x, 0.02, z, ry] : [x, -9, z, 0, 0.001]
      },
    )
    // The dots come first. One is missing, and he has just put his feet there.
    const dot = (i: number): [number, number, number, number] => {
      const n = i < 17 ? i : i + 1
      const [a, b] = [n % ACROSS, Math.floor(n / ACROSS)]
      const [x, z] = [(2 * a + 1 - ACROSS) * U, (2 * b + 1 - DEEP) * U]
      return [x, z, Math.abs(a - 2) + Math.abs(b - 3), a === 2 && b < 3 ? 1 : (a + b) % 2]
    }
    for (const kind of [0, 1])
      c.swarm(
        34,
        (q) =>
          q
            .bright()
            .cyl(kind ? sky : hot, 0, 0, 0, 0.64, 0.64, 0.012, 14)
            .cyl(kind ? hot : land, 0, 0.012, 0, 0.27, 0.27, 0.006, 10),
        (i, _, p) => {
          const [x, z, ring, k2] = dot(i)
          const on = ease(0.375 + ring * 0.007, 0.4 + ring * 0.007, p)
          return k2 === kind && on > 0 ? [x, 0.004, z, 0, on + Math.sin(on * Math.PI) * 0.25] : [x, -9, z, 0, 0.001]
        },
      )
    c.swarm(
      34,
      (q) => q.bright().cyl(deep, 0, 0, 0, 0.17, 0.17, 0.012, 10).cyl(paper, 0, 0.012, 0, 0.115, 0.115, 0.012, 10),
      (i, _, p) => {
        const [x, z, ring] = dot(i)
        return [x, 0.026, z, 0, ease(0.09 + ring * 0.006, 0.12 + ring * 0.006, p) + 0.001]
      },
    )
    k.bright().cyl(paper, 0, 0.004, 0, 0.7, 0.7, 0.012, 16).bright(false)
    // Five women, bent double, each with a bowl of rice flour. They do not ask him to move.
    c.swarm(
      HANDS,
      (q) =>
        q
          .cyl(hot, -0.42, 0, 0, 0.3, 0.42, 0.98, 9)
          .cyl(deep, -0.42, 0, 0, 0.43, 0.44, 0.12, 9)
          .beam(hot, [-0.42, 0.95, 0], [0.22, 1.02, 0], 0.27)
          .ball(hot, -0.42, 0.98, 0, 0.32, 0.9)
          .ball(key, 0.5, 0.96, 0, 0.2)
          .ball(key, 0.36, 1.1, 0, 0.13)
          .ball(paper, 0.32, 1.2, 0, 0.1)
          .beam(key, [0.2, 0.95, 0.22], [0.12, 0.05, 0.05], 0.06)
          .beam(key, [0.2, 0.95, -0.22], [0.42, 0.55, -0.4], 0.06)
          .dome(paper, 0.44, 0.62, -0.42, 0.18, -0.9, 8),
      (i, t, p) => {
        const f = drawn(p)
        const [a, b] = [from[i], from[i + 1]] as P2
        const [x, z, ry] = line[a + Math.floor(f * (b - a - 1))] as P3
        // Work done, they step back to look at it.
        const away = ease(0.385, 0.43, p)
        const r = Math.hypot(x, z) || 1
        const come = (1 - ease(0.13, 0.185, p)) * 5
        const seat = -4.4 + ((i * 3) % HANDS) * 2.2
        return [
          mix(x + (x / r) * come - Math.cos(ry) * 0.12, seat, away),
          Math.abs(Math.sin(t * 5 + i)) * 0.03 * (1 - away),
          mix(z + (z / r) * come + Math.sin(ry) * 0.12, -7.6 - Math.cos(seat * 0.35) * 0.5, away),
          away > 0.5 ? -Math.PI / 2 - seat * 0.12 : come > 0.5 ? Math.atan2(z, -x) : ry,
          0.94,
        ]
      },
    )

    // In the evening a lamp is set down at every crossing of the lines, and the pattern goes on for as far as there is ground.
    const G = spotX('TN')
    c.swarm(
      110,
      (q) =>
        q
          .turn(
            hot,
            0,
            0,
            0,
            [
              [0.12, 0],
              [0.3, 0.14],
              [0.26, 0.2],
            ],
            8,
          )
          .bright()
          .cone(paper, 0, 0.18, 0, 0.13, 0.46, 6)
          .add(new CircleGeometry(0.62, 12).rotateX(-Math.PI / 2), hot, at(0, 0.03, 0)),
      (i, t, p) => {
        const [a, b] = [(i % 11) - 5, Math.floor(i / 11) - 5]
        const x = G + 2 + (a + (b % 2 ? 0.5 : 0)) * 2.7
        const z = b * 2.2 + 1.1
        const far = Math.hypot(x - G, z)
        const on = ease(0.8 + far * 0.006, 0.82 + far * 0.006, p)
        return [x, 0.05, z, 0, 0.001 + on, 0.92 + Math.sin(t * 7 + i * 2.1) * 0.1]
      },
    )
  },
  // Chilli yards outside Guntur. He sneezes, and half the harvest goes up with it.
  AP(k, c) {
    c.ground(0, land)
    path(k, sky)
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 5; j++) if ((i * 3 + j) % 7 !== 0) k.box(hot, -29 + i * 7.2 + (j % 2) * 1.4, 0, -4.6 - j * 3.7, 5.9, 0.22, 2.9)
    // Every heap in the yard answers him, one after the other, further and further back.
    const heaps = [
      [9.4, -12, 1.45, 0.352],
      [-7, -12.6, 1.3, 0.34],
      [15.5, -9.6, 1.1, 0.366],
      [-15, -14, 1.5, 0.372],
      [24, -14, 1.5, 0.384],
    ] as const
    for (const [x, z, s, when] of heaps) {
      k.cyl(paper, x, 0.2, z, 2.75 * s, 2.75 * s, 0.1, 14)
      c.move(
        (q) => q.cone(hot, 0, 0, 0, 2.3 * s, 2.1 * s, 13).cone(deep, 1.1 * s, -0.05, -0.9, 1.8 * s, 1.5 * s, 11),
        (m, _, p) => {
          const pop = ease(when, when + 0.03, p)
          m.position.set(x, 0.25, z)
          m.scale.set(1 + pop * 0.1, 1 - pop * 0.5, 1 + pop * 0.1)
        },
      )
    }
    for (let i = 0; i < 12; i++)
      person(
        k,
        -15 + i * 3.1 + c.rnd() * 1.6,
        0.1,
        -8.4 - (i % 4) * 3.4,
        ([paper, deep, land, paper] as const)[i % 4],
        i % 2 ? hot : null,
        1.12,
      )
    c.inst((q) => q.box(paper, 0, 0, 0, 1.1, 1.5, 0.8).ball(hot, 0, 1.5, 0, 0.5, 0.5), spread(12, c.rnd, -32, 32, -20, -24, 0, 0.9, 1.2))
    c.inst((q) => palm(q, 0, 0, 0, 7.6, 0.15), spread(9, c.rnd, -32, 32, -20, -28, 0, 0.9, 1.25))
    k.box(key, -9.6, 0.75, -6.9, 3.2, 0.3, 1.5).cone(hot, -9.6, 1, -6.9, 1.5, 1.3, 9)
    k.add(wheel(0.72, 0.16), key, at(-9.6, 0.72, -6.05))
    cow(k, -6.5, 0, -6.9, paper, 0.95)
    // The heap he should not have walked so close to. It is a good deal lower afterwards.
    const x0 = (0.48 - 0.5) * 64
    // In front most cloths are still empty. A minute later nobody has to carry anything.
    for (let i = 0; i < 39; i++) {
      const [row, n] = [i % 3, Math.floor(i / 3)]
      const [x, z, w, d] = [-29.5 + n * 4.75 + (row === 1 ? -2.4 : 0), 3.4 + row * 3.1, 4.1 + (n % 2) * 0.2, 2.35 + ((n + row) % 2) * 0.3]
      const near = Math.abs(x - x0) < 8
      const ry = Math.sin(i * 2.4) * 0.05
      k.box(deep, x, 0, z, w, 0.04, d, ry).box(paper, x, 0.02, z, w - 0.42, 0.05, d - 0.42, ry)
      if (near ? i % 4 === 1 : i % 3 !== n % 3) k.box(hot, x - 0.5, 0.05, z, w - 1.9, 0.08, d - 0.9, ry)
    }
    k.cyl(paper, x0 + 3.6, 0.02, -2.5, 2.5, 2.5, 0.08, 16)
    c.move(
      (q) => q.cone(hot, 0, 0, 0, 2.2, 2, 14).cone(deep, 0.9, 0, -0.6, 1.5, 1.35, 11),
      (m, t, p) => {
        const up = ease(0.3, 0.36, p)
        m.position.set(x0 + 3.6, 0.08, -2.5)
        m.scale.set(1 + up * 0.12, 1 - up * 0.55 + (p > 0.24 && p < 0.3 ? Math.sin(t * 40) * 0.02 : 0), 1 + up * 0.12)
      },
    )
    // Each one as long as his arm, over the whole sky, and then down again on everyone. The thumb holds them in the air.
    const chilli = (q: Kit) =>
      q
        .cut(
          hot,
          0,
          0,
          0,
          [
            [-0.14, 0.62],
            [0.16, 0.62],
            [0.2, 0.3],
            [0.14, -0.1],
            [0.0, -0.5],
            [-0.24, -0.86],
            [-0.16, -0.42],
            [-0.14, 0],
          ],
          0.2,
        )
        .cut(
          deep,
          0.01,
          0.58,
          0,
          [
            [-0.2, 0],
            [0.2, 0],
            [0.08, 0.16],
            [0.12, 0.42],
            [0.02, 0.44],
            [-0.06, 0.16],
          ],
          0.24,
        )
    c.swarm(84, chilli, (i, t, p) => {
      const late = (i % 9) * 0.0022
      const s = Math.min(1, Math.max(0, (p - 0.3 - late) / 0.165))
      const h = ((i * 37) % 84) / 84
      const a = (((i * 53) % 84) / 84 - 0.5) * 2
      const out = 1 - (1 - s) ** 2.2
      const near = i % 6 === 0
      const x = x0 + 2.6 + a * (near ? 3 : 8.5) * out + 1.2 * out
      const z = -2.4 + (near ? 4.6 : -((i * 29) % 11) * 0.8) * out
      const y = 1.4 + (4 + h * 9) * 4 * s * (1 - s) * (near ? 0.75 : 1) - 1.4 * s
      return [
        x,
        Math.max(0.12, y) + (s > 0 && s < 1 ? Math.sin(t * 1.3 + i) * 0.12 : 0),
        z,
        i * 1.3 + s * 5 + t * 0.12,
        s <= 0 ? 0.001 : (0.72 + (i % 4) * 0.16) * Math.min(1, s * 14),
        1,
        i * 2.1 + s * (6 + (i % 5) * 2) * (i % 2 ? 1 : -1) + (s < 1 ? Math.sin(t * 0.9 + i) * 0.16 : 0),
      ]
    })
    // The other heaps throw theirs straight up.
    c.swarm(80, chilli, (i, t, p) => {
      const [x, z, s, when] = heaps[i % 5] as (typeof heaps)[number]
      const f = clamp01((p - when - (i % 4) * 0.002) / 0.1)
      if (f <= 0 || f >= 1) return [x, -9, z, 0, 0.001]
      const a = i * 2.4
      const r = (0.4 + ((i * 7) % 10) * 0.32) * f
      const y = 2 * s + (5 + ((i * 3) % 8) * 0.9) * 4 * f * (1 - f) - 2 * f
      return [x + Math.cos(a) * r, Math.max(0.3, y), z + Math.sin(a) * r, a + f * 5, 0.95, 1, a + f * 8 + Math.sin(t + i) * 0.1]
    })
    // And this is what comes down again: the empty cloths are full, and so is the ground between them.
    c.swarm(260, chilli, (i, _, p) => {
      const [gx, gz] = [(i * 0.7548777) % 1, (i * 0.5698403) % 1]
      const z = 1.75 + gz * 6.6
      const drop = x0 + 1 + (gx - 0.5) * (19 - gz * 4)
      // None of them comes down between him and whoever is looking.
      const x = Math.abs(drop - x0 - z * 0.2) < 1.2 ? drop + 2.6 : drop
      const when = 0.352 + ((i * 0.618) % 1) * 0.07
      const f = clamp01((p - when) / 0.034)
      if (f <= 0) return [x, 30, z, 0, 0.001]
      const flat = i % 2 ? Math.PI / 2 : -Math.PI / 2
      // One small bounce, then it lies where it lies.
      const y = f < 0.7 ? 13 * (1 - (f / 0.7) ** 2) : Math.sin(((f - 0.7) / 0.3) * Math.PI) * 0.45
      return [x, 0.17 + y, z, i * 1.7, 0.6 + (i % 4) * 0.09, 1, flat + (1 - f) * 7]
    })

    // Nobody can eat that much chilli. Except the parakeets, who do not taste it at all. The news gets round.
    const G = spotX('AP')
    c.swarm(
      46,
      (q) =>
        q
          .cut(
            deep,
            0,
            0,
            0,
            soft(
              [
                [-2.1, 0.5],
                [-0.8, 0.28],
                [-0.2, -0.1],
                [0.3, 0],
                [0.55, 0.42],
                [0.5, 0.8],
                [0.2, 0.86],
                [-0.05, 0.56],
                [-0.7, 0.5],
              ],
              2,
            ),
            0.24,
          )
          .ball(hot, 0.56, 0.62, 0, 0.15, 0.9, 1)
          .ball(key, 0.36, 0.7, 0.13, 0.05, 1, 0)
          .cut(
            land,
            -0.25,
            0.3,
            0.16,
            [
              [-0.7, 0.2],
              [0.3, 0.16],
              [-0.1, 1.1],
              [-0.7, 1.35],
            ],
            0.05,
          ),
      (i, t, p) => {
        const s = ease(0.83 + (i % 12) * 0.004, 0.885 + (i % 12) * 0.004, p)
        if (s <= 0) return [G, -9, -8, 0, 0.001]
        const to: P3 = [
          i % 6 ? G - 8 + ((i * 0.618) % 1) * 24 : G + 4.5 + i * 0.32,
          i % 6 ? 0.3 : 0.12,
          i % 6 ? -3.2 - (i % 7) * 1.2 : 2.4 + (i % 4) * 0.5,
        ]
        // Some have only come to look, and go round once more.
        const still = i % 5 !== 0
        const a = i * 1.9 + t * 0.9
        const peck = still && s > 0.98 ? Math.max(0, Math.sin(t * 5 + i * 1.3)) * 0.5 : 0
        const x = still ? to[0] : G + 2 + Math.cos(a) * 9
        const y = still ? to[1] : 5.4 + Math.sin(a * 2) * 1.2
        return [
          x - (1 - s) * (24 + (i % 4) * 3),
          y + (1 - s) * (10 + (i % 5)) + Math.sin(s * Math.PI) * 1.2 + (s < 0.98 || !still ? Math.sin(t * 11 + i) * 0.16 : 0),
          to[2],
          0,
          0.82,
          1,
          (s < 0.98 ? -0.5 : 0) - peck,
        ]
      },
    )
  },
  // The great wheel at Konark, first light off the sea.
  OD(k, c) {
    c.ground(0, land)
    path(k)
    // The sun parked its chariot here: seven horses, great wheels. One morning they remember what they are for,
    // and bring the sun the one thing it needs to get along: a wheel.
    const R = 6.4
    const SEA = -36
    // It rolls along with him, and stays behind where the sea of this state ends.
    const sunAt = (p: number): P3 => [Math.min(his(p) + 9.5, 24.6), mix(1.6, R + 0.1, ease(0.14, 0.4, p)), SEA]
    const go = (p: number) => ease(0.16, 0.26, p)
    const off = (p: number) => clamp01((p - 0.245) / 0.15)
    /** Along, up, into the picture, tipped by, and how big it still is. */
    const lead = (p: number, t: number): [number, number, number, number, number] => {
      const f = off(p)
      const [sx, sy, sz] = sunAt(p)
      const x = 0.4 + Math.max(0, Math.min(p, 0.3) - 0.155) ** 1.5 * 70
      const far = f ** 1.5
      return [
        mix(x, sx, f * f * (3 - 2 * f)),
        mix(0.75, sy, f ** 1.3) + Math.sin(f * Math.PI) * 2.6 + go(p) * Math.abs(Math.sin(t * 5)) * 0.05 * (1 - f),
        mix(-9.5, sz + 0.8, far),
        Math.sin(Math.min(1, f * 1.15) * Math.PI) * 0.34,
        f >= 1 ? 0.0001 : 1 - ease(0.8, 1, f) * 0.75,
      ]
    }
    const put = (m: Object3D, p: number, t: number) => {
      const [x, y, z, a, s] = lead(p, t)
      m.position.set(x, y, z)
      m.rotation.set(0, 0, a)
      m.scale.setScalar(s)
    }
    /** A point of the chariot, where it is now. */
    const on = (p: number, t: number, dx: number, dy: number): [number, number, number, number] => {
      const [x, y, , a, s] = lead(p, t)
      return [x + (dx * Math.cos(a) - dy * Math.sin(a)) * s, y + (dx * Math.sin(a) + dy * Math.cos(a)) * s, a, s]
    }
    const roll = (p: number, t: number) => -(sunAt(p)[0] / R) * 2.2 - t * 0.12
    c.move(
      (q) => q.bright().add(new CircleGeometry(R, 40), hot),
      (m, _, p) => m.position.set(...sunAt(p)),
    )
    // Sixteen spokes, as on the temple. They open from the hub like a fan, and it rolls.
    c.move(
      (q) => {
        q.light([0, 0, 1])
        const ray = (a: number, r0: number, r1: number, w0: number, w1: number, ink: Ink) => {
          const [cs, sn] = [Math.cos(a), Math.sin(a)]
          const pt = (r: number, w: number): P2 => [cs * r - sn * w, sn * r + cs * w]
          const m = (r0 + r1) / 2
          q.add(flatOf([pt(r0, w0), pt(m, w1), pt(r1, w0), pt(r1, -w0), pt(m, -w1), pt(r0, -w0)]), ink)
        }
        q.add(new RingGeometry(R * 0.86, R * 1.04, 48), paper)
        for (let n = 0; n < 16; n++) {
          const a = (n / 16) * T
          ray(a, R * 0.16, R * 0.88, n % 2 ? 0.07 : 0.2, n % 2 ? 0.07 : 0.46, paper)
          if (n % 2 === 0) q.add(new CircleGeometry(0.3, 12), deep, at(Math.cos(a) * R * 0.52, Math.sin(a) * R * 0.52, 0.03))
        }
        for (let n = 0; n < 32; n++) {
          const a = ((n + 0.5) / 32) * T
          q.add(new CircleGeometry(0.2, 8), deep, at(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95, 0.03))
        }
        q.add(new CircleGeometry(R * 0.2, 20), paper, at(0, 0, 0.04)).add(new CircleGeometry(R * 0.11, 16), deep, at(0, 0, 0.07))
      },
      (m, t, p) => {
        const [x, y, z] = sunAt(p)
        const open = ease(0.375, 0.43, p)
        m.visible = open > 0.01
        m.position.set(x, y, z + 0.1)
        m.scale.setScalar(open + 0.001)
        m.rotation.z = roll(p, t) + (1 - open) * 2.4
      },
    )
    // Its light lies on the sea and comes along.
    c.swarm(
      9,
      (q) =>
        q.bright().cut(
          paper,
          0,
          0,
          0,
          [
            [-1.6, 0],
            [0, 0.09],
            [1.6, 0],
            [0, -0.09],
          ],
          0.02,
        ),
      (i, t, p) => {
        const [x] = sunAt(p)
        return [x + Math.sin(i * 2.3 + t * 0.5) * (1 + i * 0.35), 0.14 - i * 0.012, SEA + 0.7 + i * 0.2, 0, 0.6 + ((i * 5) % 4) * 0.35]
      },
    )
    c.move(
      (q) => {
        q.box(key, 0, 0.5, 0, 6.2, 0.35, 3.4).box(deep, 0, 0.85, 0, 5.8, 1.5, 3).box(paper, 0, 2.35, 0, 6.3, 0.22, 3.4)
        for (let i = 0; i < 7; i++) q.box(key, -2.4 + i * 0.8, 1.15, 1.51, 0.42, 0.95, 0.04)
        for (let i = 0; i < 7; i++)
          q.box(i % 2 ? hot : deep, 0, 2.57 + i * 0.42, 0, 5.2 - i * 0.62, 0.32, 2.9 - i * 0.3).box(
            paper,
            0,
            2.88 + i * 0.42,
            0,
            5 - i * 0.62,
            0.11,
            2.8 - i * 0.3,
          )
        q.turn(
          deep,
          0,
          5.5,
          0,
          [
            [0.55, 0],
            [1.05, 0.25],
            [0.95, 0.55],
            [0.3, 0.75],
            [0.3, 0.95],
            [0.02, 1.35],
          ],
          12,
        )
        for (const y of [1.5, 1.9]) q.beam(key, [2.9, y, 1.2], [7.6, y + 0.1, 0.9], 0.035)
      },
      (m, t, p) => put(m, p, t),
    )
    c.swarm(
      3,
      (q) => {
        const r = 1.28
        q.add(ringG(r, r - 0.24, 0.34), paper, at(0, 0, 0))
          .add(ringG(r * 0.62, r * 0.5, 0.26), paper, at(0, 0, 0))
          .add(wheel(0.32, 0.5), hot, at(0, 0, 0))
        for (let n = 0; n < 16; n++)
          q.beam(paper, [0, 0, 0.05], [Math.cos((n / 16) * T) * (r - 0.1), Math.sin((n / 16) * T) * (r - 0.1), 0.05], n % 2 ? 0.035 : 0.08)
      },
      (i, t, p) => {
        const [x, y, , s] = on(p, t, -2 + i * 2, 0.55)
        const [d, , z] = lead(p, t)
        return [x, y, z + 1.85 * s, 0, s, 1, -(d - 0.4) / 1.28 - off(p) * t * 0.6]
      },
    )
    // Stone horses on their feet, then all seven at a gallop.
    const horse = (q: Kit, legs: P2[][]) => {
      q.cut(paper, 0, 0, 0, HORSE, 0.34)
        .cut(hot, 0, 0, 0, MANE, 0.4)
        .box(hot, -0.1, 0.98, 0, 0.62, 0.42, 0.42)
        .ball(key, 1.3, 1.86, 0.18, 0.045)
      for (const [i, l] of legs.entries()) q.cut(paper, 0, 0, i % 2 ? 0.12 : -0.12, l, 0.14)
    }
    const limb = (...a: P2[]): P2[] => [
      ...a.map(([x, y], i): P2 => [x - 0.13 + i * 0.03, y]),
      ...a.map(([x, y], i): P2 => [x + 0.13 - i * 0.03, y]).reverse(),
    ]
    const team = (awake: boolean, legs: P2[][]) =>
      c.swarm(
        7,
        (q) => horse(q, legs),
        (i, t, p) => {
          const run = ease(0.135 + i * 0.005, 0.16 + i * 0.005, p) > 0.5
          if (run !== awake) return [0, -30, 0, 0, 0.001]
          const beat = Math.sin(t * 9 + i * 1.3)
          const [x, y, a, s] = on(
            p,
            t,
            4.3 + (i % 4) * 1.15 + (awake ? Math.sin(t * 2 + i) * 0.1 : 0),
            -0.72 + (awake ? 0.16 + beat * 0.13 : 0),
          )
          return [x, Math.max(0, y), lead(p, t)[2] + (1.6 - i * 0.5) * s, 0, 0.98 * s, 1, a + (awake ? beat * 0.09 : 0)]
        },
      )
    team(false, [
      limb([-0.72, 1.1], [-0.82, 0.55], [-0.74, 0]),
      limb([-0.5, 1.1], [-0.6, 0.55], [-0.5, 0]),
      limb([0.62, 1.1], [0.62, 0.55], [0.64, 0]),
      limb([0.42, 1.1], [0.42, 0.55], [0.4, 0]),
    ])
    team(true, [
      limb([-0.72, 1.1], [-1.25, 0.75], [-1.75, 0.42]),
      limb([-0.5, 1.1], [-0.85, 0.6], [-1.4, 0.35]),
      limb([0.62, 1.1], [1.2, 1], [1.45, 0.5]),
      limb([0.45, 1.1], [0.95, 0.75], [1.5, 0.75]),
    ])
    // Where it stood, and the dust it leaves.
    k.box(deep, 0.4, 0, -9.7, 7.4, 0.24, 4.4).box(land, 0.4, 0.2, -9.7, 6.8, 0.06, 3.8)
    const puff = cloud(c.rnd, 4, 1.7, 0.75)
    c.swarm(
      22,
      (q) => q.bright().cut(paper, 0, 0, 0, puff, 0.05),
      (i, t, p) => {
        const born = 0.17 + i * 0.0065
        const f = (p - born) / 0.1
        if (f <= 0 || f >= 1) return [0, -30, 0, 0, 0.001]
        const [x, y, z] = lead(born, t)
        return [
          x - 3 - f * 2.2,
          Math.max(0, y - 0.7) + f * 0.9,
          z + 2 + (i % 3) * 0.3,
          0,
          Math.sin(Math.sqrt(f) * Math.PI) * (0.9 + (i % 4) * 0.25),
        ]
      },
    )
    c.inst(
      (q) => {
        q.cyl(key, 0, 0, 0, 0.09, 0.14, 5.4, 5)
        for (let i = 0; i < 6; i++)
          q.place(0, 5.3, 0, (i / 6) * T, 0.8, 0.5).cut(
            deep,
            0,
            0,
            0,
            [
              [0, 0],
              [1, 0.5],
              [2.1, 0.1],
              [1.2, 0.15],
            ],
            0.03,
            0,
            1,
            0.9,
          )
        q.home()
      },
      spread(10, c.rnd, -32, 32, -15, -28, 0, 0.8, 1.2, not(-9, 32, -40)),
    )
    // The sea, an hour's walk of light behind it all.
    k.box(deep, 0, 0.02, -48, 200, 0.05, 26).box(paper, 0, 0.05, -34.6, 200, 0.05, 0.7)
    // Two tracks run from its empty place down to the water, and simply end there.
    for (const d of [-0.9, 0.9])
      k.add(
        sheetOf([
          [2.6, -9.2 + d],
          [9, -11 + d * 0.9],
          [17, -19 + d * 0.8],
          [21.6, -33.6 + d * 0.5],
          [22, -33.6 + d * 0.5],
          [17.8, -18.8 + d * 0.8],
          [9.4, -10.5 + d * 0.9],
          [2.6, -8.7 + d],
        ]),
        deep,
        at(0, 0.03, 0),
      )
    // The fishing village it flew over. The boats lie on the sand, the nets hang to dry, and work has stopped.
    const beached = (x: number, z: number, size: number, ry: number, hull: Ink, band: Ink) =>
      k
        .place(x, 0, z, ry, size)
        .cut(
          hull,
          0,
          0,
          0,
          soft([
            [-3.4, 1.5],
            [-2.7, 0.3],
            [-1.4, 0],
            [1.6, 0],
            [3, 0.5],
            [4.3, 2],
            [2.6, 1.15],
            [0, 0.95],
            [-2.2, 1.05],
          ]),
          1.3,
        )
        .cut(
          band,
          0,
          0.02,
          0.02,
          soft([
            [-2.9, 0.98],
            [-2.7, 0.7],
            [0, 0.6],
            [2.9, 0.82],
            [3.5, 1.4],
            [2.6, 1.02],
            [0, 0.82],
          ]),
          1.36,
        )
        .beam(key, [0.3, 0.6, 0], [0.5, 4.6, 0], 0.06)
        .cut(
          hot,
          0.5,
          3.9,
          0,
          [
            [0, 0],
            [0, 0.7],
            [-1.3, 0.3],
          ],
          0.04,
          0,
          1,
          0.6,
        )
        .ball(paper, 3.3, 1.12, 0.62, 0.16, 1, 1)
        .ball(key, 3.36, 1.12, 0.72, 0.08, 1, 1)
        .home()
    beached(12.2, -7.4, 0.95, 0.12, deep, paper)
    beached(18.6, -9.4, 1.05, -0.1, paper, hot)
    beached(26, -7.4, 0.9, 0.08, deep, hot)
    beached(-19, -8.6, 0.95, 0.1, deep, paper)
    // Nets between poles, with their floats.
    for (const [x, z] of [
      [13.6, -12.6],
      [22, -13],
    ] as const) {
      for (const d of [-2.6, 0, 2.6]) k.beam(key, [x + d, 0, z], [x + d, 3.1, z], 0.06)
      for (const m of [0, 1]) {
        const x0 = x - 2.6 + m * 2.6
        for (let i = 0; i <= 6; i++) {
          const u = i / 6
          const top = 3 - Math.sin(u * Math.PI) * 0.5
          k.beam(paper, [x0 + u * 2.6, top, z], [x0 + u * 2.6 + 0.1, 0.7 - Math.sin(u * Math.PI) * 0.3, z], 0.02)
        }
        for (let q = 0; q < 5; q++)
          for (let i = 0; i < 4; i++) {
            const f = (u: number) => 2.9 - q * 0.5 - Math.sin(u * Math.PI) * 0.45
            k.beam(paper, [x0 + (i / 4) * 2.6, f(i / 4), z], [x0 + ((i + 1) / 4) * 2.6, f((i + 1) / 4), z], 0.02)
          }
        for (let i = 0; i < 4; i++) k.ball(hot, x0 + 0.4 + i * 0.6, 2.62 - Math.sin(((i + 0.7) / 4) * Math.PI) * 0.2, z + 0.05, 0.1)
      }
    }
    // Everyone runs out to wave after it, and the children jump.
    c.swarm(
      9,
      (q) => {
        person(q, 0, 0, 0, hot, null, 1)
        q.beam(key, [0.1, 1.15, 0], [0.42, 1.85, 0], 0.05).beam(key, [-0.1, 1.15, 0], [-0.4, 1.8, 0], 0.05)
      },
      (i, t, p) => {
        const run = ease(0.24 + i * 0.006, 0.36 + i * 0.006, p)
        const small = i % 3 === 1
        const x = [5.4, 6.3, 7.4, 13.2, 14.4, 15.2, 21.4, 22.6, 23.4][i] as number
        const joy = Math.abs(Math.sin(t * 3.4 + i * 1.3)) * run
        return [
          x + (1 - run) * 7,
          joy * (small ? 0.5 : 0.12),
          -5.6 - (i % 3) * 0.5,
          0,
          small ? 0.66 : 0.98,
          1,
          Math.sin(t * 5 + i) * 0.08 * run,
        ]
      },
    )
    person(k, -6.4, 0, -8, hot, land)
    person(k, -7.4, 0, -8.6, paper)
    birds(c, 10, -24)
    front(c, 14, deep, 0.8)

    // In the evening they pull lamps up tall poles by the shore, so that whoever is up there finds the way home. It works for wheels, too.
    const G = spotX('OD')
    const mast = (i: number): P3 => [G - 9.5 + i * 2.35, 7.4 + ((i * 5) % 7) * 0.75, -8.6 - (i % 3) * 1.1]
    c.swarm(
      13,
      (q) => q.beam(key, [0, 0, 0], [0, 1, 0], 0.07).box(key, 0.31, 0.99, 0, 0.7, 0.009, 0.07),
      (i, _, p) => {
        const [x, y, z] = mast(i)
        return [x, 0, z, 0, p > 0.7 ? 1 : 0.001, y]
      },
    )
    c.swarm(
      13,
      (q) =>
        q
          .bright()
          .turn(
            hot,
            0,
            -1.05,
            0,
            [
              [0.16, 0],
              [0.46, 0.3],
              [0.46, 0.7],
              [0.16, 1],
            ],
            7,
          )
          .ball(paper, 0, -0.55, 0.34, 0.26, 1.2, 1)
          .beam(paper, [0, -1.05, 0], [0, -1.6, 0], 0.06),
      (i, t, p) => {
        const [x, y, z] = mast(i)
        const up = ease(0.835 + ((i * 5) % 13) * 0.004, 0.885 + ((i * 5) % 13) * 0.004, p)
        return [x + 0.6, 1.4 + up * (y - 1.5), z, 0, p > 0.7 ? 1.05 : 0.001, 1, Math.sin(t * 1.3 + i) * 0.1]
      },
    )
  },
  // Howrah Bridge, a yellow taxi, the ferry.
  WB(k, c) {
    c.ground(-0.9, deep)
    bank(k, key, 0.9)
    path(k, sky)
    const bz = -22
    // Two towers and the long steel arms between them.
    for (const s of [-1, 1]) {
      const X = (x: number) => 4 + s * x
      const legs: [number, number][] = [
        [10, 0],
        [10, 13],
      ]
      k.box(key, X(10), -0.9, bz, 1.5, 3, 4)
        .beam(key, [X(legs[0]?.[0] ?? 0), 2, bz + 1.4], [X(10), 13, bz + 1.4], 0.32)
        .beam(key, [X(10), 2, bz - 1.4], [X(10), 13, bz - 1.4], 0.32)
      const up: [number, number][] = [
        [22, 4.4],
        [16, 8.6],
        [10, 13],
        [5, 8.4],
        [0, 6.7],
      ]
      for (let i = 0; i < up.length - 1; i++) {
        const [a, b] = up[i] as [number, number]
        const [d, e] = up[i + 1] as [number, number]
        for (const w of [1.4, -1.4]) k.beam(key, [X(a), b, bz + w], [X(d), e, bz + w], 0.24)
      }
      for (let i = 0; i <= 11; i++) {
        const x = i * 2
        const h = x < 10 ? 6.7 + (x / 10) ** 2 * 6.3 : 13 - ((x - 10) / 12) * 8.6
        k.beam(key, [X(x), 4, bz + 1.4], [X(x), h, bz + 1.4], 0.1)
        if (i < 11)
          k.beam(
            key,
            [X(x), i % 2 ? 4 : h, bz + 1.4],
            [X(x + 2), i % 2 ? (x + 2 < 10 ? 6.7 + ((x + 2) / 10) ** 2 * 6.3 : 13 - ((x - 8) / 12) * 8.6) : 4, bz + 1.4],
            0.08,
          )
      }
    }
    // The road goes on over the land on both sides, on its own legs.
    k.box(key, 4, 3.6, bz, 130, 0.5, 3.4)
    for (const x of [-52, -44, -36, -28, -20.5, 28.5, 36, 44, 52, 60]) k.box(key, x, -0.9, bz, 1, 4.6, 2.6).box(key, x, 3, bz, 2.2, 0.7, 3)
    for (let i = 0; i < 21; i++) {
      const x = -58 + i * 6
      if (x < -18 || x > 26) k.beam(key, [x, 4.1, bz + 1.5], [x, 6.6, bz + 1.5], 0.06).box(paper, x, 6.5, bz + 1.5, 0.5, 0.16, 0.16)
    }
    for (const ink of [hot, land])
      c.swarm(
        5,
        (q) => {
          q.box(ink, 0, 0, 0, 2.1, 0.95, 0.9)
          for (let w = 0; w < 4; w++) q.box(key, -0.72 + w * 0.48, 0.48, 0.46, 0.32, 0.26, 0.03)
        },
        (i, t) => {
          const back = ink === hot
          return [
            (((((back ? -1 : 1) * t * 2.2 + i * 24.5 + (back ? 9 : 0)) % 122) + 122) % 122) - 58,
            4.1,
            bz + (back ? 0.7 : -0.6),
            0,
            0.85 + (i % 3) * 0.12,
          ]
        },
      )
    // The wall along the strand, red as half of this city.
    k.box(hot, 0, 0, -3.1, 64.02, 1.42, 0.3).box(paper, 0, 1.42, -3.1, 64.02, 0.12, 0.44)
    for (let i = 0; i < 17; i++) k.box(hot, -32 + i * 4, 0, -3, 0.44, 1.62, 0.5).box(paper, -32 + i * 4, 1.62, -3, 0.56, 0.12, 0.62)
    // His own road up to the photographs. While he pushes, the taxi is exactly as fast as he is.
    const mine = (p: number) => {
      const w = p < 0.1 ? p * 4.2 : p < 0.2 ? 0.42 + (p - 0.1) * 0.4 : p < 0.4 ? 0.46 + (p - 0.2) * 0.35 : 0.53 + (p - 0.4) * 0.7
      return (w - 0.5) * 64
    }
    const REACH = 3.02
    /** It overtakes him, dies in front of him, is pushed, and is gone the moment it can do without him. Along, across, nose up. */
    const cab = (p: number, t: number): P3 => {
      // Half an hour later. Same taxi, same steam, same uncle.
      if (p > 0.7) return [spotX('WB') + 7.6, -1.5, Math.max(0, Math.sin(t * 9)) * 0.012]
      const come = clamp01((p - 0.05) / 0.11)
      const stop = mine(0.2) + REACH
      const go = clamp01((p - 0.405) / 0.075)
      const x = p < 0.2 ? stop - (1 - come) ** 1.7 * 24 : mine(Math.min(p, 0.405)) + REACH + go ** 2.3 * 34
      const heave = p > 0.2 && p < 0.405 ? Math.sin(t * 3.1) * 0.012 : 0
      const jump = go > 0 && go < 0.6 ? Math.sin((go / 0.6) * Math.PI) * 0.17 : 0
      return [
        x,
        -1.9 + 1.75 * ease(stop - 8, stop - 1, x),
        heave + jump - (come < 1 && come > 0.7 ? Math.sin((come - 0.7) * 10.4) * 0.05 : 0),
      ]
    }
    const BODY = soft(
      [
        [-1.92, 0.36],
        [-2.0, 0.72],
        [-1.78, 0.98],
        [-1.1, 1.06],
        [-0.8, 1.5],
        [-0.4, 1.7],
        [0.34, 1.68],
        [0.72, 1.45],
        [0.98, 1.08],
        [1.72, 0.98],
        [1.98, 0.74],
        [1.94, 0.36],
      ],
      3,
    )
    c.move(
      (q) => {
        q.cut(land, 0, 0, 0, BODY, 1.42)
          .cut(
            key,
            0,
            0,
            0,
            [
              [-0.98, 1.08],
              [-0.72, 1.44],
              [-0.42, 1.56],
              [-0.12, 1.57],
              [-0.12, 1.08],
            ],
            1.47,
          )
          .cut(
            key,
            0,
            0,
            0,
            [
              [0.02, 1.08],
              [0.02, 1.57],
              [0.3, 1.55],
              [0.6, 1.4],
              [0.82, 1.08],
            ],
            1.47,
          )
          .box(deep, 0, 0.84, 0, 3.8, 0.13, 1.46)
          .box(paper, 1.98, 0.36, 0, 0.16, 0.16, 1.5)
          .box(paper, -1.98, 0.36, 0, 0.16, 0.16, 1.5)
          .ball(paper, 1.9, 0.78, 0.52, 0.16)
          .ball(hot, -1.95, 0.76, 0.55, 0.1)
          .box(key, 0, 0.26, 0, 3.4, 0.16, 1.2)
        for (const x of [-1.2, 1.24]) q.add(wheel(0.47, 1.45), key, at(x, 0.38, 0))
        // Three who paid for the whole way. One of them has reached the sports page.
        q.ball(hot, 0.42, 1.24, 0.72, 0.16)
          .box(paper, -0.42, 1.1, 0.77, 0.4, 0.3, 0.04)
          .ball(sky, -0.42, 1.42, 0.72, 0.13)
          .ball(sky, -0.76, 1.22, 0.72, 0.12)
        // And what they own.
        q.box(key, 0, 1.68, 0, 1.7, 0.08, 1.2)
          .box(deep, -0.4, 1.76, 0.1, 0.95, 0.46, 0.8)
          .box(paper, -0.4, 1.95, 0.1, 0.98, 0.07, 0.83)
          .add(wheel(0.23, 0.95), paper, at(0.42, 1.98, 0.1))
          .add(wheel(0.1, 0.98), hot, at(0.42, 1.98, 0.1))
        // Up there sits an uncle under his umbrella. He has all day.
        q.cone(paper, -0.42, 2.2, 0.1, 0.36, 0.95, 9)
          .box(paper, -0.24, 2.2, 0.1, 0.62, 0.2, 0.5)
          .ball(key, -0.42, 3.2, 0.1, 0.19)
          .beam(paper, [-0.4, 2.85, 0.25], [0.02, 2.95, 0.4], 0.08)
          .beam(key, [0.02, 2.6, 0.4], [0.02, 3.85, 0.4], 0.035)
          .dome(key, 0.02, 3.62, 0.4, 0.92, 0.5, 10)
      },
      (m, t, p) => {
        const [x, z, up] = cab(p, t)
        m.visible = (p > 0.05 && p < 0.49) || p > 0.72
        m.position.set(x, Math.max(0, up) * 1.2, z)
        m.rotation.z = up
        m.scale.setScalar(1.14)
      },
    )
    // The hubs turn, so that everyone can see how slowly.
    c.swarm(
      2,
      (q) => q.add(wheel(0.24, 0.06), paper).box(key, 0, -0.2, 0.02, 0.09, 0.4, 0.07).box(key, 0, -0.045, 0.02, 0.4, 0.09, 0.07),
      (i, t, p) => {
        const [x, z, up] = cab(p, t)
        const lx = (i ? 1.24 : -1.2) * 1.14
        if (p <= 0.05 || (p >= 0.49 && p < 0.72)) return [x, -9, z, 0, 0.001]
        return [x + lx, Math.max(0, up) * 1.2 + 0.43 + lx * Math.sin(up), z + 0.84, 0, 1.1, 1, -x / 0.5]
      },
    )
    // The driver helps, too: with one arm.
    c.move(
      (q) => q.beam(sky, [0, 0, 0], [0.42, 0.24, 0.16], 0.09).ball(key, 0.5, 0.3, 0.18, 0.11),
      (m, t, p) => {
        const [x, z, up] = cab(p, t)
        m.visible = (p > 0.15 && p < 0.49) || p > 0.72
        m.position.set(x + 0.55, 1.3 + Math.max(0, up) * 1.2, z + 0.84)
        m.rotation.z = Math.sin(t * 5) * 0.4 - 0.1
        m.scale.setScalar(1.14)
      },
    )
    // Steam from the bonnet while it is dead. One bang from behind when it is not.
    c.swarm(
      14,
      (q) => q.bright().ball(paper, 0, 0, 0, 0.5, 0.85).ball(paper, 0.36, 0.12, 0.05, 0.3, 0.9),
      (i, t, p) => {
        const [x, z] = cab(p, t)
        const on = ease(0.13, 0.16, p) * (1 - ease(0.395, 0.41, p)) + ease(0.72, 0.74, p)
        const f = (t * 0.42 + i / 14) % 1
        return [x + 1.7 + Math.sin(i * 2.4 + f * 3) * 0.3, 1.15 + f * 2.6, z + 0.1, i, on * Math.sin(f ** 0.6 * Math.PI) * 0.95 + 0.001]
      },
    )
    c.swarm(
      26,
      (q) => q.bright().ball(paper, 0, 0, 0, 0.5, 0.9).ball(paper, 0.34, 0.16, 0.06, 0.32, 0.9),
      (i, t, p) => {
        const f = clamp01((p - 0.402 - (i % 5) * 0.002) / 0.07)
        if (f <= 0 || f >= 1) return [0, -9, 0, 0, 0.001]
        const a = i * 2.4
        const d = 1 - (1 - f) ** 2.4
        // Behind him and over him, never across him: he should be seen standing there with his arms out.
        return [
          mine(0.405) + 1.1 + Math.cos(a) * d * (0.8 + (i % 4) * 0.5) + (i % 3) * d,
          0.6 + d * (0.5 + (i % 6) * 0.42) + Math.sin(t + i) * 0.03,
          -0.9 - (i % 3) * 0.35,
          i,
          Math.sin(f ** 0.5 * Math.PI) * (0.9 + (i % 3) * 0.35),
        ]
      },
    )
    c.move(
      (q) => {
        q.cut(
          paper,
          0,
          0,
          0,
          [
            [-4, 1.1],
            [-3.4, 0],
            [3.4, 0],
            [4.2, 1.2],
          ],
          2,
        )
          .box(hot, 0, 1.1, 0, 6.6, 0.2, 2.1)
          .box(paper, 0, 1.3, 0, 5.6, 1.1, 1.7)
          .box(deep, 0, 2.4, 0, 6.2, 0.2, 2)
        for (let i = 0; i < 6; i++) q.box(key, -2.3 + i * 0.92, 1.55, 0.86, 0.5, 0.55, 0.05)
      },
      (m, t) => m.position.set(-12 + ((t * 0.7) % 34), -0.95 + Math.sin(t) * 0.05, -12),
    )
    // The other bank: steps down to the water, and a city that never got round to tidying up.
    k.box(land, 0, -0.95, -34.5, 140, 0.5, 2.6).box(deep, 0, -0.95, -36.4, 140, 1.5, 2)
    const flat = (x: number, w: number, h: number, ink: Ink, z = -38) => {
      k.box(ink, x, 0.4, z, w, h, 3).box(ink, x, 0.4 + h, z, w + 0.4, 0.22, 3.2)
      const cols = Math.max(2, Math.round(w / 1.15))
      for (let r = 0; r < Math.floor(h / 1.5); r++)
        for (let q = 0; q < cols; q++)
          if (c.rnd() > 0.16) k.box(ink === key ? hot : key, x - w / 2 + ((q + 0.5) * w) / cols, 1 + r * 1.5, z + 1.52, 0.42, 0.75, 0.04)
    }
    for (let i = 0; i < 28; i++) {
      const x = -62 + i * 4.6
      if (Math.abs(x + 13) < 5 || Math.abs(x - 37) < 4.4) continue
      flat(x, 3.4 + c.rnd() * 1.1, 2.4 + ((i * 7) % 5) * 0.95, i % 4 === 0 ? hot : i % 2 ? land : deep, -38 - (i % 2) * 1.4)
      if (i % 5 === 2) k.cyl(key, x + 1, 2, -41, 0.22, 0.4, 7.4, 7)
    }
    // Victoria's memorial, white and out of place.
    k.place(-13, 0.4, -38, 0, 1.15)
      .box(paper, 0, 0, 0, 7, 2.2, 3)
      .box(paper, 0, 2.2, 0, 3, 1, 2.6)
      .cyl(paper, 0, 3.2, 0, 1.15, 1.25, 1, 12)
      .dome(paper, 0, 4.2, 0, 1.3, 1.15)
      .cyl(paper, 0, 5.5, 0, 0.2, 0.3, 0.6, 7)
      .beam(key, [0, 6, 0], [0, 7.1, 0], 0.06)
    for (const x of [-3, 3]) k.cyl(paper, x, 2.2, 0, 0.42, 0.46, 0.8, 8).dome(paper, x, 3, 0, 0.5, 1.1, 8)
    for (let i = -2; i <= 2; i++)
      k.cut(
        key,
        i * 1.25,
        0,
        1.52,
        [
          [-0.34, 0],
          [0.34, 0],
          [0.34, 1.1],
          [0, 1.6],
          [-0.34, 1.1],
        ],
        0.04,
      )
    k.home()
    // Nine spires by the water, as at Dakshineswar.
    k.place(37, 0.4, -37.4, 0, 1.1)
      .box(paper, 0, 0, 0, 5, 2.4, 3.6)
      .box(hot, 0, 2.4, 0, 5.4, 0.2, 4)
      .box(paper, 0, 2.6, 0, 3, 1.5, 2.4)
      .box(hot, 0, 4.1, 0, 3.4, 0.2, 2.8)
    for (const [x, y, r, h] of [
      [-2, 2.6, 0.4, 1.5],
      [2, 2.6, 0.4, 1.5],
      [-1.1, 4.3, 0.36, 1.4],
      [1.1, 4.3, 0.36, 1.4],
      [0, 4.3, 0.7, 2.6],
    ] as const)
      k.turn(
        paper,
        x,
        y,
        0.4,
        [
          [r, 0],
          [r * 1.05, h * 0.4],
          [r * 0.7, h * 0.75],
          [0.02, h],
        ],
        8,
      ).cone(hot, x, y + h * 0.96, 0.4, 0.09, 0.5, 6)
    for (let i = -1; i <= 1; i++) k.box(key, i * 1.4, 0.3, 1.82, 0.6, 1.4, 0.04)
    k.home()
    birds(c, 13, -24)

    // Dusk: the bridge puts on its lamps from both banks at once, and they meet in the middle.
    const chord = (x: number) => (x < 10 ? 6.7 + (x / 10) ** 2 * 6.3 : 13 - ((x - 10) / 12) * 8.6)
    c.swarm(
      89,
      (q) => q.bright().ball(paper, 0, 0, 0, 0.2, 1, 0),
      (i, t, p) => {
        const x = (i - 44) * 0.5
        const from = 0.84 + (22 - Math.abs(x)) * 0.003
        return [4 + x, chord(Math.abs(x)) + 0.3, bz + 1.8, 0, 0.001 + ease(from, from + 0.008, p) * (1 + Math.sin(t * 5 + i) * 0.15)]
      },
    )
  },
  // Red earth, elephants at the edge of the forest, a steel town glowing behind.
  JH(k, c) {
    // The furnace is tapped as he comes: the whole sky behind the works goes red, and stays red.
    const pour = (p: number) => ease(0.04, 0.24, p)
    const wx = (p: number) => (walkAt('JH', p) - 0.5) * 64
    c.glow(4, 4, -12, (p) => 20 + pour(p) * 14)
    c.ground(0, deep)
    path(k, sky)
    for (const [n, [ink, r]] of (
      [
        [land, 19],
        [hot, 15.5],
      ] as const
    ).entries())
      c.move(
        (q) => q.bright().add(new CircleGeometry(r, 48), ink),
        (m, t, p) => {
          m.position.set(6, -1, -34 + n * 0.3)
          m.scale.setScalar(0.42 + pour(p) * 0.58 + Math.sin(t * 2.2 + n) * 0.008)
        },
      )
    k.place(6, 0, -30)
    for (const [x, h, r] of [
      [-10, 9, 0.8],
      [-6.6, 11, 0.8],
      [6, 12.5, 0.9],
      [11, 8.6, 0.8],
    ] as const) {
      k.cyl(key, x, 0, 0, r * 0.7, r, h, 9).cyl(hot, x, h - 1.4, 0, r * 0.78, r * 0.8, 0.4, 9)
    }
    k.box(key, 0, 0, 1, 26, 3.2, 4).cut(
      key,
      -1,
      3.2,
      1,
      [
        [-8, 0],
        [-8, 1.5],
        [-6, 2.6],
        [-6, 1.5],
        [-3.6, 2.6],
        [-3.6, 1.5],
        [-1, 2.6],
        [-1, 1.5],
        [1.6, 2.6],
        [1.6, 0],
      ],
      4,
    )
    k.turn(
      key,
      2.4,
      0,
      0,
      [
        [2.2, 0],
        [2.2, 4],
        [1.5, 6.6],
        [1.5, 9.4],
        [0.8, 10.3],
      ],
      10,
    )
    for (let i = 0; i < 12; i++) k.box(hot, -11.6 + i * 2, 1.2, 3.02, 0.9, 0.7, 0.06)
    k.home()
    for (let i = 0; i < 4; i++)
      c.move(
        (q) => q.ball(deep, 0, 0, 0, 1, 0.42).ball(deep, 1.3, 0.25, 0, 0.75, 0.42).ball(deep, -1.1, 0.12, 0, 0.6, 0.4),
        (m, t) => {
          const f = (t * 0.07 + i / 4) % 1
          m.position.set((i % 2 ? 12 : -0.6) + f * 7, 11.5 + f * 6, -31)
          m.scale.setScalar(0.6 + f * 1.9)
        },
      )
    c.inst((q) => tree(q, 0, 0, 0, 1.5, deep, c.rnd), spread(30, c.rnd, -32, 32, -12.5, -24, 0, 0.8, 1.4, not(-6, 16, -20)))
    // The first thing he sees: a village at supper. Its mud walls are painted for the harvest, with a comb and with fingers.
    const village = (x: number, z: number, ry: number, size: number, beast: number) => {
      k.place(x, 0, z, ry, size)
        .box(key, 0, 0, 0, 6.6, 0.3, 4)
        .box(land, 0, 0.3, 0, 6, 2.5, 3.4)
        .box(hot, 0, 0.3, 0.02, 6.06, 0.5, 3.42)
        .roof(key, 0, 2.75, 0, 6, 1.7, 3.4, 0.6)
        .box(hot, 1.7, 0.8, 1.72, 1.05, 1.75, 0.08)
        .box(paper, 1.7, 2.55, 1.72, 1.35, 0.12, 0.1)
        .box(paper, 1.08, 0.8, 1.72, 0.12, 1.8, 0.1)
        .box(paper, 2.32, 0.8, 1.72, 0.12, 1.8, 0.1)
        .box(paper, -0.95, 2.45, 1.72, 3.7, 0.09, 0.06)
        .box(paper, -0.95, 0.95, 1.72, 3.7, 0.09, 0.06)
      // A bull or a peacock, drawn the way they are drawn there: one line, and dots inside it.
      const beastly: P2[] = beast
        ? [
            [-1.25, 0.1],
            [-1.1, 0.72],
            [0.35, 0.78],
            [0.55, 1.12],
            [0.92, 1.05],
            [1.15, 0.72],
            [0.8, 0.62],
            [0.72, 0.05],
            [0.52, 0.05],
            [0.45, 0.42],
            [-0.7, 0.4],
            [-0.8, 0.05],
          ]
        : [
            [-1.5, 0.95],
            [-0.6, 0.85],
            [0.1, 0.55],
            [0.4, 0.95],
            [0.62, 1.15],
            [0.85, 0.98],
            [0.66, 0.92],
            [0.55, 0.4],
            [0.2, 0.18],
            [0.18, 0],
            [0.02, 0.16],
            [-0.7, 0.3],
          ]
      k.cut(paper, -0.95, 1.12, 1.74, soft(beastly), 0.08)
      if (beast) k.beam(paper, [0.05, 2.2, 1.78], [-0.2, 2.42, 1.78], 0.035).beam(paper, [-0.05, 2.2, 1.78], [0.3, 2.42, 1.78], 0.035)
      for (let i = 0; i < 5; i++) k.ball(hot, -1.75 + i * 0.28, 1.68 + (i % 2) * 0.1, 1.82, 0.05)
      k.home()
    }
    village(-28.4, -7.4, 0.12, 1, 1)
    village(-19.6, -8.6, -0.1, 0.95, 0)
    village(29.5, -8.4, -0.1, 0.95, 1)
    // Supper is on the fire between the two houses, and they are waiting for it.
    k.cyl(key, -24, 0, -5.4, 0.55, 0.7, 0.3, 9).turn(
      key,
      -24,
      0.62,
      -5.4,
      [
        [0.2, 0],
        [0.5, 0.2],
        [0.42, 0.5],
        [0.5, 0.6],
      ],
      10,
    )
    person(k, -25.4, 0, -5.6, hot, null, 0.86)
    person(k, -22.7, 0, -5.7, paper, null, 0.9)
    person(k, -17, 0, -5, hot, sky, 1)
    c.swarm(
      7,
      (q) =>
        q.cut(
          hot,
          0,
          0,
          0,
          soft([
            [-0.2, 0],
            [0.2, 0],
            [0.24, 0.24],
            [0, 0.85],
            [-0.2, 0.3],
          ]),
          0.05,
        ),
      (i, t) => [
        -24 + (i - 3) * 0.13,
        0.22,
        -5.2 + (i % 2) * 0.12,
        0,
        0.7 + Math.sin(t * 9 + i * 2) * 0.12,
        0.8 + Math.sin(t * 7 + i * 1.7) * 0.35,
      ],
    )
    // A string of bulbs from the last house to the works: somebody in this village has a job there.
    k.string([hot, paper], [-31.6, 3.9, -5.2], [-16.8, 3.7, -6.4], 17, 0.7, 0.2, key)
    // Sal trees: straight as posts, with the leaves only at the top.
    for (const [x, z, h] of [
      [-31.2, -11, 8.5],
      [-23.8, -12.5, 9.5],
      [-14.6, -11.5, 8.8],
      [-12.8, -13, 10],
    ] as const)
      k.beam(key, [x, 0, z], [x + 0.2, h, z], 0.2)
        .ball(deep, x + 0.2, h, z, 1.5, 1.25, 1, 0.2)
        .ball(land, x - 0.6, h - 1.2, z + 0.4, 1.05, 0.9, 1, 0.2)
        .ball(deep, x + 1, h - 1.6, z + 0.2, 0.95, 0.9, 1, 0.2)
    // She comes down off Dalma, pale with dust, and stops beside him. He has never been smelled so thoroughly.
    const Z = -2.3
    const she = (p: number) => 22 - ease(0.07, 0.275, p) * 13.6 - ease(0.455, 0.64, p) * 27
    const walks = (p: number) => 1 - ease(0.25, 0.28, p) * (1 - ease(0.455, 0.48, p))
    const step = (p: number, i: number) => Math.sin(she(p) * 1.5 + (i % 2) * Math.PI + (i > 1 ? 1.2 : 0)) * 0.3 * walks(p)
    c.move(
      (q) => {
        q.cut(sky, 0, 0, 0, soft(COW), 1.5)
          .cut(
            land,
            0,
            0,
            0.77,
            soft([
              [-2.5, 5.0],
              [-2.1, 5.2],
              [-1.6, 4.55],
              [-0.4, 4.7],
              [1, 4.9],
              [2.4, 4.5],
              [3.05, 3.5],
              [2.6, 4.2],
              [1, 4.6],
              [-0.6, 4.4],
              [-1.6, 4.3],
            ]),
            0.05,
          )
          .cut(
            paper,
            0,
            0,
            0.86,
            soft([
              [-3.4, 3.2],
              [-4.2, 2.6],
              [-5, 2.75],
              [-5.3, 3.2],
              [-4.9, 2.95],
              [-4.2, 2.95],
              [-3.5, 3.55],
            ]),
            0.18,
          )
          .ball(land, -3.12, 4.12, 0.72, 0.3, 0.95, 2)
          .ball(paper, -3.14, 4.1, 0.8, 0.235, 0.85, 2)
          .ball(key, -3.18, 4.09, 0.9, 0.17, 1, 2)
          .ball(paper, -3.23, 4.16, 1.05, 0.045, 1, 1)
          .cut(
            land,
            -3.12,
            4.2,
            0.95,
            [
              [-0.42, -0.12],
              [-0.22, 0.13],
              [0.05, 0.2],
              [0.32, 0.06],
              [0.45, -0.16],
              [0.38, 0.14],
              [0.06, 0.32],
              [-0.28, 0.24],
            ],
            0.06,
          )
          .beam(land, [3, 3.9, 0], [3.5, 2.2, 0.1], 0.08)
          .cut(
            key,
            3.52,
            1.6,
            0.1,
            [
              [-0.14, 0],
              [0.14, 0],
              [0.05, 0.7],
              [-0.05, 0.7],
            ],
            0.1,
          )
      },
      (m, _, p) => m.position.set(she(p), Math.abs(step(p, 0)) * 0.14, Z),
    )
    // Her ear is a hand high and never still.
    c.move(
      (q) =>
        q
          .cut(land, 0, 0, 0, soft(EAR), 0.1)
          .cut(sky, 0.06, -0.08, 0.07, soft(EAR.map(([x, y]): P2 => [x * 0.72 + 0.1, y * 0.74 - 0.12])), 0.04),
      (m, t, p) => {
        m.position.set(she(p) - 2.35, 4.75 + Math.abs(step(p, 0)) * 0.14, Z + 0.82)
        m.rotation.y = -0.22 - Math.max(0, Math.sin(t * 1.7)) ** 3 * 0.75
      },
    )
    for (const near of [true, false])
      c.swarm(
        2,
        (q) => {
          q.cut(
            near ? sky : land,
            0,
            0,
            0,
            soft([
              [-0.62, 0.5],
              [0.62, 0.5],
              [0.52, -1],
              [0.56, -2.3],
              [-0.6, -2.3],
              [-0.5, -1],
            ]),
            0.7,
          )
          for (const x of [-0.42, -0.14, 0.14]) q.ball(paper, x, -2.2, 0.34, 0.13, 0.9, 1)
        },
        (i, _, p) => [she(p) + (i ? 2.15 : -1.15) + (near ? 0 : 0.7), 2.28, Z + (near ? 0.42 : -0.5), 0, 1, 1, step(p, near ? i : i + 2)],
      )
    const reach = (p: number) => ease(0.262, 0.312, p) * (1 - ease(0.446, 0.475, p))
    /** 1 while she has his turban on her own head. */
    const vain = (p: number) => ease(0.33, 0.36, p) * (1 - ease(0.4, 0.432, p))
    const nose = (t: number, p: number): P3 => {
      const v = vain(p)
      const r = reach(p)
      const top = Math.sin(v * Math.PI) * 1.1
      return [
        mix(she(p) - 4.5 + Math.sin(t * 0.9) * 0.3, mix(wx(p) + 0.1, she(p) - 2.7, v), r),
        mix(0.65, mix(2.92, 5.62 + Math.sin(t * 3) * 0.05, v) + top, r),
        mix(Z + 0.2, mix(0.1, Z + 0.3, v), r),
      ]
    }
    const trunk = (u: number, t: number, p: number): P3 => {
      const [x, y, z] = nose(t, p)
      const bx = she(p) - 3.62
      const [r, v] = [reach(p), vain(p)]
      const f = (a: number, b: number, d: number, e: number) =>
        (1 - u) ** 3 * a + 3 * u * (1 - u) ** 2 * b + 3 * u * u * (1 - u) * d + u ** 3 * e
      return [
        f(bx, bx - 0.9 - v * 2.6, x + 0.6 * r * (1 - v) - v * 2.6, x),
        f(3.75, mix(2.5, 3.6, v), y + r * mix(1.35, 1.7, v) + (1 - r) * 0.8, y),
        f(Z, Z + 0.2, mix(Z, z, 0.8), z),
      ]
    }
    const S = 22
    c.swarm(
      S,
      (q) => q.cyl(sky, 0, -0.5, 0, 1, 1, 0.86, 12).cyl(land, 0, 0.32, 0, 0.97, 0.97, 0.2, 12),
      (i, t, p) => {
        const a = trunk(i / S, t, p)
        const b = trunk((i + 1) / S, t, p)
        const r = 0.62 - 0.42 * (i / S) ** 0.8
        const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0, r, (l * 1.25) / r, Math.atan2(a[0] - b[0], b[1] - a[1])]
      },
    )
    // She tries it on. It suits her. She gives it back.
    c.move(
      (q) =>
        q.cut(
          hot,
          0,
          0,
          0,
          [
            [-0.42, 0],
            [-0.26, 0.2],
            [0, 0.27],
            [0.24, 0.16],
            [0.38, -0.02],
            [0.2, -0.07],
            [-0.08, 0.02],
            [-0.32, -0.11],
          ],
          0.5,
        ),
      (m, t, p) => {
        const [x, y, z] = nose(t, p)
        const v = vain(p)
        m.visible = p > 0.325 && p < 0.437
        m.position.set(x, y - 0.22, z + 0.15)
        m.rotation.z = Math.sin(v * Math.PI) * 0.5 + v * 0.16
        m.scale.setScalar(1 + v * 0.7)
      },
    )
    // The little one is late, as always, and runs.
    c.move(
      (q) => {
        q.place(0, 0, 0, 0, 0.36).cut(land, 0, 0, 0, soft(COW), 2).cut(deep, -2.35, 4.75, 1.05, soft(EAR), 0.1)
        for (const x of [-1.4, -0.5, 1.5, 2.4]) q.box(land, x, 0, 0, 0.75, 2.4, 1.4)
        q.ball(key, -3.12, 4.1, 1, 0.24, 1, 1)
          .cut(
            land,
            0,
            0,
            0,
            soft([
              [-3.2, 3.9],
              [-4.1, 3.9],
              [-4.6, 3.1],
              [-5.5, 3.3],
              [-5.7, 3.9],
              [-6, 3.7],
              [-5.6, 2.8],
              [-4.5, 2.4],
              [-3.4, 3],
            ]),
            0.7,
          )
          .home()
      },
      (m, t, p) => {
        const late = ease(0.36, 0.46, p)
        m.position.set(she(p) + 9 - late * 3.2, Math.abs(Math.sin(t * 6)) * 0.12, Z + 0.7)
        m.rotation.z = Math.sin(t * 6) * 0.05
      },
    )

    // The rest of the family goes by in front of the fire, trunk to tail, on the way back up to Dalma.
    const G = spotX('JH')
    const HERD = soft(
      [
        [-2.5, 2.2],
        [-2.3, 3.5],
        [-1.2, 4.1],
        [0.3, 3.9],
        [1.1, 4.3],
        [2, 4.4],
        [2.7, 3.8],
        [2.9, 2.6],
        [3.3, 1.3],
        [3.9, 1],
        [4.05, 1.25],
        [4.2, 0.85],
        [3.7, 0.5],
        [2.95, 0.9],
        [2.4, 2.3],
        [1.9, 2.2],
        [1.9, 0],
        [0.9, 0],
        [0.7, 1.7],
        [-0.9, 1.7],
        [-1.1, 0],
        [-2.1, 0],
      ],
      2,
    )
    c.swarm(
      6,
      (q) =>
        q
          .cut(key, 0, 0, 0, HERD, 0.5)
          .bright()
          .cut(
            paper,
            2.5,
            2.3,
            0.3,
            soft([
              [0, 0],
              [0.5, -0.5],
              [1.2, -0.4],
              [0.5, -0.2],
            ]),
            0.06,
          )
          .bright(false)
          .cut(
            deep,
            0.75,
            2.4,
            0.3,
            soft([
              [0, 0],
              [0.9, 0.2],
              [1, 1.4],
              [0.2, 1.7],
              [-0.3, 0.9],
            ]),
            0.06,
          ),
      (i, t, p) => {
        const s = [1.25, 0.62, 1.1, 1.18, 0.5, 1.05][i] as number
        const back = [0, 5.2, 9.6, 16, 21, 25][i] as number
        const x = G + 17 - back - 0.0001 + (p - 0.93) * 150 + 6
        return [x, Math.abs(Math.sin(x * 0.9 + i)) * 0.14, -10.5, 0, p > 0.72 ? s : 0.001, 1, Math.sin(x * 1.1 + i * 2 + t * 0.2) * 0.025]
      },
    )
  },
  // The tree, the tower, and fog that makes everyone a shadow.
  BR(k, c) {
    c.ground(0, land)
    path(k)
    k.place(5, 0, -20)
    k.box(land, 0, 0, 0, 10, 2.6, 7)
    for (let i = 0; i < 9; i++) {
      const w = 5.4 - i * 0.5
      k.box(i % 2 ? land : deep, 0, 2.6 + i * 1.12, 0, w, 1.1, w * 0.95)
      for (let j = 0; j < 4; j++) k.box(key, -w / 2 + (w * (j + 0.5)) / 4, 2.85 + i * 1.12, w * 0.475 + 0.02, 0.3, 0.55, 0.04)
    }
    k.turn(
      land,
      0,
      12.6,
      0,
      [
        [0.6, 0],
        [0.75, 0.3],
        [0.5, 0.9],
        [0.15, 1.3],
        [0.02, 2.1],
      ],
      8,
    )
    for (const [a, b] of [
      [-4.2, 2.6],
      [4.2, 2.6],
      [-4.2, -2.6],
      [4.2, -2.6],
    ] as const)
      for (let i = 0; i < 4; i++) k.box(i % 2 ? deep : land, a, 2.6 + i * 0.9, b, 1.5 - i * 0.3, 0.9, 1.5 - i * 0.3)
    k.cut(
      key,
      0,
      0,
      3.55,
      [
        [-0.8, 0],
        [0.8, 0],
        [0.8, 1.5],
        [0, 2.2],
        [-0.8, 1.5],
      ],
      0.06,
    ).home()
    // the bodhi tree
    k.beam(key, [-6, 0, -14], [-5.6, 4, -14], 0.55)
      .beam(key, [-5.6, 3, -14], [-8.6, 5.6, -13.6], 0.24)
      .beam(key, [-5.6, 3.4, -14], [-2.6, 5.8, -14.2], 0.24)
    for (const [x, y, z, r] of [
      [-5.6, 6.8, -14, 2.7],
      [-9, 6.2, -13.6, 2.1],
      [-2.4, 6.2, -14.2, 2],
      [-7.4, 8, -14.6, 1.9],
      [-3.8, 8, -14.6, 1.8],
    ] as const)
      k.ball(deep, x, y, z, r, 0.72, 2, 0.2)
    k.string([hot, paper, land, sky, deep], [-9, 4.4, -12.4], [-1.6, 4.2, -12.4], 15, 1.2, 0.42, key)
    // Six sit under the tree, and there is one empty place.
    for (const i of [-1, 0, 1, 3.7, 4.7, 5.7])
      k.place(-9 + i * 1.5, 0, -11.4)
        .cone(hot, 0, 0, 0, 0.46, 0.95, 7)
        .ball(land, 0, 1.08, 0, 0.19)
        .home()
    // brick kiln far off
    k.cyl(hot, 23, 0, -29, 0.5, 0.9, 11, 9).box(deep, 23, 0, -29, 9, 1.8, 4)
    c.move(
      (q) => {
        person(q, 0, 0.55, 0, key, null, 0.95)
        for (const x of [-0.75, 0.75]) q.add(ringG(0.5, 0.42, 0.06), key, at(x, 0.5, 0))
        q.beam(key, [-0.75, 0.5, 0], [0, 0.95, 0], 0.04)
          .beam(key, [0.75, 0.5, 0], [0.5, 1.2, 0], 0.04)
          .beam(key, [0, 0.95, 0], [0.6, 0.95, 0], 0.04)
      },
      (m, t) => m.position.set(((t * 1.6 + 10) % 60) - 30, 0, -16.4),
    )
    c.inst((q) => palm(q, 0, 0, 0, 7.5, 0.05), spread(9, c.rnd, -32, 32, -17, -29, 0, 0.8, 1.2, not(-11, 13)))
    front(c, 18, deep, 0.9)
    c.swarm(
      16,
      (q) => q.ball(land, 0, 0, 0, 0.13, 0.4, 0),
      (i, t) => {
        const f = (t * (0.055 + (i % 5) * 0.008) + i / 16) % 1
        return [-10 + ((i * 5.3) % 10) + Math.sin(t * 0.9 + i) * 0.7, 7.6 * (1 - f), -10.6 - (i % 4) * 0.7, t + i, 1.2, 1]
      },
    )
    // He sits down in the empty place, and it goes out from the tree over the whole land, ring after ring: colour.
    const TREE: P3 = [-5.6, 6.6, -14.9]
    const wide = [hot, paper, land, sky] as const
    for (const [n, ink] of wide.entries())
      c.move(
        (q) => q.bright().add(ringG(1, 0.9, 0.04, 96), ink),
        (m, t, p) => {
          const s = clamp01((p - 0.235 - n * 0.022) / 0.13)
          m.visible = s > 0 && s < 1
          m.position.set(TREE[0], 4.6, TREE[2] - n * 0.12)
          m.scale.set(1 + s * 46, 1 + s * 46, 1)
          m.rotation.z = t * 0.2 + n
        },
      )
    // What stays round the crown: a wheel of light, turning so slowly that he has to look twice.
    c.move(
      (q) => {
        q.bright()
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * T
          const r = i % 2 ? 7.6 : 9
          q.cut(
            i % 2 ? hot : paper,
            Math.cos(a) * r,
            Math.sin(a) * r,
            0,
            [
              [Math.cos(a) * 1.5, Math.sin(a) * 1.5],
              [Math.cos(a + 1.6) * 0.42, Math.sin(a + 1.6) * 0.42],
              [Math.cos(a - 1.6) * 0.42, Math.sin(a - 1.6) * 0.42],
            ],
            0.04,
          )
        }
        q.add(ringG(6.5, 6.3, 0.05, 96), hot).add(ringG(6, 5.92, 0.05, 96), paper)
      },
      (m, t, p) => {
        const s = ease(0.255, 0.35, p)
        m.position.set(TREE[0] - 0.6, TREE[1] + 0.9, -25)
        m.scale.setScalar(0.001 + s * (1.22 + Math.sin(t * 0.8) * 0.014))
        m.rotation.z = t * 0.06
      },
    )
    // Every leaf of the tree is a heart with a long tip. They were brown in the fog. Now they are not.
    c.swarm(
      230,
      (q) =>
        q.bright().cut(
          land,
          0,
          0,
          0,
          soft(
            [
              [0, -0.62],
              [0.13, -0.2],
              [0.36, 0.06],
              [0.24, 0.32],
              [0, 0.22],
              [-0.24, 0.32],
              [-0.36, 0.06],
              [-0.13, -0.2],
            ],
            2,
          ),
          0.03,
        ),
      (i, t, p) => {
        const a = i * 2.4
        const r = Math.sqrt((i + 0.5) / 230)
        const on = ease(0.242 + r * 0.03, 0.28 + r * 0.03, p)
        return [
          -5.6 + Math.cos(a) * r * 6.3,
          // The boughs at the sides hang lower than the crown.
          7 - (Math.cos(a) * r) ** 2 * 0.7 + Math.sin(a) * r * 2.9,
          -10.9 - r * r * 0.9,
          Math.sin(t * 1.4 + i) * 0.5,
          0.001 + on * (0.8 + (i % 4) * 0.12),
          1,
          Math.sin(t * 1.1 + i * 1.7) * 0.25,
        ]
      },
    )
    // Lotus open along his road where there was only stubble, and go on opening ahead of him till he leaves.
    c.swarm(
      34,
      (q) => {
        q.bright()
        for (let i = 0; i < 7; i++) {
          const a = (i - 3) * 0.42
          q.cut(
            i % 2 ? hot : paper,
            0,
            0,
            Math.abs(i - 3) * -0.05,
            soft(
              [
                [0, 0],
                [Math.sin(a) * 0.4 + Math.cos(a) * 0.15, Math.cos(a) * 0.4],
                [Math.sin(a) * 0.82, Math.cos(a) * 0.82],
                [Math.sin(a) * 0.4 - Math.cos(a) * 0.15, Math.cos(a) * 0.4],
              ],
              2,
            ),
            0.03,
          )
        }
        q.cyl(deep, 0, -0.02, 0, 0.7, 0.7, 0.05, 9)
      },
      (i, t, p) => {
        const x = -26 + i * 1.72
        const from = x < 2 ? 0.27 + Math.abs(x + 5.6) * 0.004 : 0.56 + (x - 2) * 0.0115
        const on = ease(from, from + 0.05, p)
        return [
          x,
          0.05,
          i % 2 ? 4.3 + (i % 5) * 0.7 : -3.4 - (i % 4) * 0.9,
          0,
          0.001 + on * (0.85 + (i % 3) * 0.25),
          0.25 + on * 0.75 + Math.sin(t + i) * 0.03,
        ]
      },
    )
    // And the whole village comes along the road behind him with lamps, because news like that does not stay under a tree.
    c.swarm(
      14,
      (q) => {
        person(q, 0, 0, 0, hot, null, 1)
        q.beam(key, [0.12, 1.1, 0.1], [0.44, 1.24, 0.14], 0.05)
          .turn(paper, 0.5, 1.2, 0.14, [
            [0.05, 0],
            [0.2, 0.1],
            [0.18, 0.14],
          ])
          .bright()
          .cone(paper, 0.5, 1.32, 0.14, 0.08, 0.26, 6)
      },
      (i, t, p) => {
        const come = ease(0.52, 0.94, p)
        return [31 - come * 16 + i * 1.25, Math.abs(Math.sin(t * 3 + i)) * 0.06, -4.6 - (i % 2) * 0.8, 0, p > 0.5 ? 0.98 : 0.001]
      },
    )
  },
  // The ghats at sunrise, seen the way everyone first sees them: from the steps.
  UP(k, c) {
    c.ground(-1.1, sky)
    k.box(land, 0, -1.1, 0.3, 64.02, 1.1, 3.4)
    path(k)
    // The ghats in the last sun: a wide flight of steps, a row of old houses. Then it is dark, and not one lamp yet.
    // He puts a single lamp on the water. The light goes out from it in a ring, and the whole bank answers.
    const HAND: P3 = [0.95, 1.42, 0.4]
    const AFLOAT: P3 = [1.15, -1.02, -3.4]
    /** How far the light has come, in steps, counted from his lamp. */
    const reach = (p: number) => ease(0.32, 0.47, p) ** 1.4 * 76
    const lit = (x: number, z: number, p: number) => clamp01((reach(p) - Math.hypot(x - AFLOAT[0], (z - AFLOAT[2]) * 0.8)) / 3.5)
    c.glow(...AFLOAT, (p) => 6 + ease(0.3, 0.42, p) * 34)

    k.box(land, 0, -1.1, -15, 130, 0.62, 4)
    const ROWS = 9
    const step = (s: number): [number, number] => [-0.2 + s * 0.62, -17 - s * 0.85]
    for (let s = 0; s < ROWS; s++) {
      const [y, z] = step(s)
      k.box(deep, 0, -1.1, z, 130, y + 1.02, 0.9).box(land, 0, y - 0.08, z + 0.02, 130, 0.08, 0.92)
    }
    // Old houses, all of one ink, so that the lamps have the picture to themselves.
    const HOUSES = 17
    const house = (i: number): [number, number] => [(i - 8) * 6.5, 5.7 + ((i * 7) % 5) * 0.85]
    const WINDOW: P2[] = [
      [-0.3, 0],
      [0.3, 0],
      [0.3, 0.8],
      [0, 1.12],
      [-0.3, 0.8],
    ]
    for (let i = 0; i < HOUSES; i++) {
      const [x, h] = house(i)
      k.box(land, x, 4.4, -25.5, 6.2, h, 3).box(deep, x, 4.4 + h, -25.5, 6.6, 0.24, 3.3)
      if (i % 3 === 1)
        for (const m of [-1, 1]) {
          k.box(land, x + m * 2.2, 4.6 + h, -24.7, 1.1, 0.8, 1)
          onion(k, x + m * 2.2, 5.4 + h, -24.7, 0.6, deep, hot)
        }
      for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) k.cut(key, x - 2.25 + q * 1.5, 5.1 + r * 1.65, -23.97, WINDOW, 0.05)
    }
    for (const n of [0, 1])
      c.swarm(
        n ? HOUSES >> 1 : (HOUSES + 1) >> 1,
        (q) => {
          q.bright()
          for (let r = 0; r < 3; r++)
            for (let w = 0; w < 4; w++)
              if ((r * 5 + w * 3 + n * 2) % 4 !== 1) q.cut((r + w + n) % 3 ? hot : paper, -2.25 + w * 1.5, r * 1.65, 0, WINDOW, 0.03)
        },
        (i, _, p) => {
          const [x] = house(i * 2 + n)
          return lit(x, -26, p) > 0.5 ? [x, 5.1, -23.9] : [0, -40, 0, 0, 0.001]
        },
      )
    // Three temples stand in front, far enough apart to be counted.
    shikhara(k, -13.6, 3.6, -21.6, 11, deep)
    shikhara(k, 8.4, 3.6, -21.2, 13, deep)
    shikhara(k, 24.6, 3.6, -21.6, 10.4, deep)
    shikhara(k, -36, 3.6, -21.6, 11, deep)

    // Clay lamps, five to a bracket, on every step.
    const flame = (q: Kit, x: number, s: number) =>
      q.add(new CircleGeometry(0.27 * s, 9), hot, at(x, 0.26 * s, 0)).add(
        flatOf([
          [-0.09 * s, 0.1 * s],
          [0, 0],
          [0.09 * s, 0.1 * s],
          [0.07 * s, 0.24 * s],
          [0, 0.46 * s],
          [-0.07 * s, 0.24 * s],
        ]),
        paper,
        at(x, 0.06 * s, 0.05),
      )
    const SPAN = 4.2
    const PER = 17
    c.swarm(
      ROWS * PER,
      (q) => {
        q.bright()
        for (let i = 0; i < 5; i++) flame(q, (i - 2) * 0.84 + ((i * 3) % 4) * 0.05, 1.12)
      },
      (n, t, p) => {
        const s = n % ROWS
        const [y, z] = step(s)
        const x = (Math.floor(n / ROWS) - (PER - 1) / 2) * SPAN + (s % 2) * 0.35
        const on = lit(x, z, p)
        if (on <= 0) return [0, -40, 0, 0, 0.001]
        // They catch with a jump, and then only breathe.
        return [x, y, z + 0.5, 0, 1, on < 1 ? Math.sin(on * Math.PI * 0.62) * 1.25 : 1 + Math.sin(t * 5 + n * 2.1) * 0.12]
      },
    )
    // And leaf bowls on the water, each with its own bit of light under it.
    const bowl = (q: Kit) => {
      q.cyl(key, 0, 0, 0, 0.34, 0.2, 0.16, 8)
        .bright()
        .add(new CircleGeometry(0.36, 12), hot, at(0, 0.44, 0))
      flame(q, 0, 1.35)
      q.cut(
        paper,
        0,
        0.02,
        0.45,
        [
          [-0.7, 0],
          [0, 0.07],
          [0.7, 0],
          [0, -0.07],
        ],
        0.02,
      )
    }
    c.swarm(46, bowl, (i, t, p) => {
      const x = ((((i * 9.7 + t * 0.25) % 66) + 66) % 66) - 33
      const z = -2.9 - ((i * 0.618) % 1) * 9.4
      const on = lit(x, z, p)
      return on <= 0 ? [0, -40, 0, 0, 0.001] : [x, -1.08 + Math.sin(t * 1.4 + i) * 0.04, z, 0, on * (0.8 + (i % 3) * 0.12)]
    })
    // The first one. The girl sells them, he takes it, bends to the river, and lets go.
    const GIRL: P3 = [2.5, 0, 0.35]
    person(k, ...GIRL, hot, null, 0.86)
    k.beam(hot, [2.37, 0.94, 0.4], [1.9, 1.1, 0.5], 0.06).cyl(deep, 3.2, 0, 0.5, 0.46, 0.32, 0.3, 10)
    for (let i = 0; i < 4; i++) k.cyl(paper, 3.01 + (i % 2) * 0.34, 0.3, 0.4 + (i >> 1) * 0.24, 0.13, 0.08, 0.08, 7)
    c.move(bowl, (m, t, p) => {
      const take = ease(0.24, 0.29, p)
      const go = ease(0.3, 0.345, p)
      const from: P3 = [1.84, 1.14, 0.55]
      const v = [0, 1, 2].map((n) => mix(mix(from[n] as number, HAND[n] as number, take), AFLOAT[n] as number, go)) as P3
      m.position.set(v[0], v[1] + Math.sin(go * Math.PI) * 0.7 + (go === 1 ? Math.sin(t * 1.4) * 0.04 : 0), v[2])
      m.scale.setScalar(0.62 + go * 0.75)
    })
    // The ring itself, running out over the water.
    c.swarm(
      72,
      (q) =>
        q.bright().cut(
          paper,
          0,
          0,
          0,
          [
            [-0.8, 0],
            [0, 0.06],
            [0.8, 0],
            [0, -0.06],
          ],
          0.02,
        ),
      (i, _, p) => {
        const a = ((i % 36) / 36) * T
        const r = reach(p) * (i < 36 ? 1 : 0.8) + 0.4
        const [x, z] = [AFLOAT[0] + Math.cos(a) * r, AFLOAT[2] + Math.sin(a) * r * 0.8]
        if (p < 0.33 || r > 34 || z < -12.8 || z > -1.7) return [0, -40, 0, 0, 0.001]
        return [x, -1.03, z, 0, 0.7 + r * 0.05]
      },
    )
    // Boats that had been waiting in the dark.
    for (const [i, [x, z]] of (
      [
        [-9.5, -8.6],
        [9.6, -7],
        [21, -9.6],
        [-22, -7.4],
      ] as P2[]
    ).entries())
      c.move(
        (q) => {
          boat(q, 0, 0, 0, key, 1.15, deep)
          for (let j = 0; j < 3; j++) person(q, -1.1 + j, 0.35, 0, key, null, 0.8)
        },
        (m, t) => {
          m.position.set(x + Math.sin(t * 0.13 + i) * 1.1, -1.15 + Math.sin(t * 0.9 + i) * 0.05, z)
          m.rotation.y = i % 2 ? Math.PI : 0
        },
      )
    // Everyone who came down for it stands in front of the light.
    c.inst(
      (q) => person(q, 0, 0, 0, key, null, 1),
      Array.from({ length: 26 }, (_, i): [number, number, number, number, number] => [
        -31 + i * 2.5 + c.rnd(),
        -0.48,
        -14.2 - c.rnd(),
        0,
        0.85 + c.rnd() * 0.25,
      ]),
    )
    // Seven men with seven lamp trees, and every flame goes round at the same moment.
    const PRIESTS = 7
    const TAIL = 11
    const stand = (i: number) => -12 + i * 5
    for (let i = 0; i < PRIESTS; i++) k.box(paper, stand(i), -0.48, -13.4, 1.7, 0.4, 1.3)
    for (const cloth of [deep, hot])
      c.swarm(
        PRIESTS,
        (q) => {
          person(q, 0, 0, 0, cloth, null, 1.35)
          q.beam(key, [-0.24, 1.5, 0.1], [-0.1, 2.5, 0.3], 0.075).beam(key, [0.24, 1.5, 0.1], [0.1, 2.5, 0.3], 0.075)
        },
        (i, _, p) => (lit(stand(i), -13, p) > 0 === (cloth === hot) ? [stand(i), -0.08, -13.4] : [0, -40, 0, 0, 0.001]),
      )
    c.swarm(
      PRIESTS * TAIL,
      (q) =>
        q
          .bright()
          .add(new CircleGeometry(0.34, 10), hot)
          .add(new CircleGeometry(0.2, 9), paper, at(0, 0, 0.03)),
      (n, t, p) => {
        const j = n % TAIL
        const x = stand(Math.floor(n / TAIL))
        const on = lit(x, -13, p)
        const a = -(t - j * 0.13) * 2.3 + Math.PI / 2
        return on <= 0 ? [0, -40, 0, 0, 0.001] : [x + Math.cos(a), 3 + Math.sin(a), -12.9 - j * 0.004, 0, on * (1.1 - (j / TAIL) * 0.9)]
      },
    )

    // At the end he looks up. All the lamps that were put on the water today have gone somewhere.
    const G = spotX('UP')
    c.swarm(
      54,
      (q) =>
        q
          .bright()
          .turn(
            hot,
            0,
            0,
            0,
            [
              [0.3, 0],
              [0.46, 0.5],
              [0.4, 0.95],
              [0.12, 1.14],
            ],
            7,
          )
          .ball(paper, 0, 0.12, 0.2, 0.2, 1.3, 0),
      (i, t, p) => {
        const s = clamp01((p - 0.8 - (i % 18) * 0.004) / 0.17)
        const depth = (i * 0.618) % 1
        return [
          G - 13 + ((i * 0.7548777) % 1) * 32 + Math.sin(t * 0.5 + i) * 0.4 + s * 1.5,
          -1 + s ** 0.8 * (8 + ((i * 5) % 11) * 1.5) + Math.sin(t * 0.7 + i) * 0.2,
          -7 - depth * 15,
          0,
          s > 0 ? 0.75 + (1 - depth) * 0.45 : 0.001,
          1,
          Math.sin(t * 0.8 + i) * 0.1,
        ]
      },
    )

    // Before that it is an evening like any other. Straw umbrellas, as big as rooms, on every landing.
    for (const [x, s, r, ink] of [
      [-24, 1, 1.9, hot],
      [-17.5, 3, 1.6, paper],
      [-8.2, 1, 2, paper],
      [-3.6, 4, 1.5, hot],
      [3.4, 2, 1.8, hot],
      [13.4, 1, 2, paper],
      [17.6, 4, 1.5, hot],
      [29, 2, 1.9, paper],
    ] as const) {
      const [y, z] = step(s)
      k.beam(key, [x, y, z + 0.4], [x + 0.35, y + 2.5, z + 0.4], 0.08)
        .place(x + 0.35, y + 2.2, z + 0.4, 0, 1, -0.14)
        .bright()
        .dome(ink, 0, 0, 0, r, 0.42, 9)
        .ball(key, 0, r * 0.42, 0, 0.14, 1, 0)
        .bright(false)
        .home()
    }
    // Six yards each, washed in the river and laid down the steps to dry.
    for (const [i, x] of [-28, -20.6, -5.9, 0.6, 5.9, 11, 20.8, 26].entries()) {
      const [a, b] = [step(5), step(1)]
      const w = 0.62
      k.bright()
        .strip(
          ([hot, paper, sky] as const)[i % 3] as Ink,
          [
            [x, a[0] + 0.12, a[1] + 0.5],
            [x + w, a[0] + 0.12, a[1] + 0.5],
          ],
          [
            [x - 0.2, b[0] + 0.12, b[1] + 0.62],
            [x + w - 0.2, b[0] + 0.12, b[1] + 0.62],
          ],
        )
        .bright(false)
    }
    // Every roof here belongs to somebody with a kite. When it gets dark they wind them in.
    c.swarm(
      15,
      (q) =>
        q
          .bright()
          .cut(
            hot,
            0,
            0,
            0,
            [
              [0, 0.62],
              [0.5, 0],
              [0, -0.62],
              [-0.5, 0],
            ],
            0.03,
          )
          .cut(
            paper,
            0,
            0,
            0.03,
            [
              [0, 0.62],
              [0.5, 0],
              [0, 0],
            ],
            0.02,
          )
          .beam(key, [0, -0.6, 0], [-0.3, -1.3, 0], 0.03),
      (i, t, p) => {
        const down = ease(0.2 + (i % 5) * 0.016, 0.3 + (i % 5) * 0.016, p)
        const x = -22 + i * 2.9
        return [
          x + Math.sin(t * 0.7 + i * 2) * 1.3,
          mix(13.6 + ((i * 7) % 6) * 1.15 + Math.sin(t * 1.1 + i) * 0.6, 9, down),
          -26.5,
          0,
          0.001 + (1 - down) * 1.05,
          1,
          Math.sin(t * 1.3 + i) * 0.5,
        ]
      },
    )
    // The low sun lies on the river in pieces, and none of them lies still.
    c.swarm(
      40,
      (q) =>
        q.bright().cut(
          paper,
          0,
          0,
          0,
          [
            [-1, 0],
            [0, 0.05],
            [1, 0],
            [0, -0.05],
          ],
          0.02,
        ),
      (i, t, p) => {
        const z = -2.4 - ((i * 0.618) % 1) * 9.6
        const on = (1 - ease(0.22, 0.33, p)) * Math.max(0, Math.sin(t * 1.5 + i * 2.4))
        return [-26 + ((i * 0.7548777) % 1) * 54 + Math.sin(t * 0.3 + i) * 0.6, -1.05, z, 0, 0.001 + on * (0.7 + (i % 3) * 0.3)]
      },
    )
    // A boat that takes people across, all day long, and the man in it who does the work.
    const row = (t: number) => ((t * 1.25 + 30) % 70) - 35
    c.move(
      (q) => {
        boat(q, 0, 0, 0, hot, 1.25, paper)
        for (let j = 0; j < 4; j++)
          person(q, -1.6 + j * 0.8, 0.4, 0, ([paper, key, sky, paper] as const)[j] as Ink, j % 2 ? hot : null, 0.82)
      },
      (m, t) => m.position.set(row(t), -1.12 + Math.sin(t * 2) * 0.05, -5.4),
    )
    c.swarm(
      2,
      (q) => q.beam(key, [0, 0, 0], [0.5, -1.5, 0], 0.06).box(paper, 0.52, -1.75, 0, 0.26, 0.5, 0.05),
      (i, t) => [row(t) + 1.2 + i * 0.35, 0.2, -4.7 - i * 1.2, 0, 1, 1, Math.sin(t * 2) * 0.55],
    )
    startle(
      c,
      26,
      key,
      0.42,
      (i) => [-10 + (i % 13) * 1.5, 0.5 + (i % 4) * 0.62, -17.2 - (i % 4) * 0.85],
      { x: 0, y: 11, z: -19, r: 11 },
      0.07,
      10,
    )
  },
  // Winter fog, and a pump that coughs twice and then waters the whole field.
  HR(k, c) {
    c.ground(0, land)
    path(k, paper)
    // An akhara: a pit of red earth under a tree, two wrestlers, and a village that has nothing better to do.
    const X = 4.1
    const Z = -2.9
    k.place(X, 0, Z, 0, [4.7, 1, 2.5]).cyl(paper, 0, 0, 0, 1, 1.02, 0.16, 30).cyl(hot, 0, 0.13, 0, 0.955, 0.955, 0.05, 30).home()
    // Where he is, so that a hand can be under him: he steps on it, goes over the wrestler's head, and off on the other side.
    const spot = (p: number): P3 => {
      const w = walkAt('HR', p)
      const [y, z] = wayAt(SHOTS.HR.way, w)
      return [(w - 0.5) * 64, y, z]
    }
    /** Where the wrestler plants his feet for that, and how much bigger than other people wrestlers are. */
    const C = 1.02
    const G = 1.3
    // Every pose is thirteen numbers: along, height of the hips, turned over, bent forward, then feet and hands as seen from the hips.
    const HE = [
      [0, 3, 1, 0, 0.75, -0.62, -1, 0.36, -1, 1.3, 0.66, 1.2, 0.36],
      [0.205, 3.1, 1, 0, 0.8, -0.66, -1, 0.36, -1, 1.25, 0.66, 1.15, 0.36],
      [0.232, 3.45, 0.74, 0, 0.95, -0.66, -0.74, 0.42, -0.74, 0.95, 0.12, 1.1, 0.34],
      [0.256, 3.35, 1.12, 0, -0.08, -0.42, -1.12, 0.4, -1.12, -0.42, 1.76, 0.5, 1.76],
      [0.278, 3.3, 1.1, 0, -0.18, -0.46, -1.1, 0.42, -1.1, -0.5, 1.74, 0.4, 1.76],
      [0.297, 3.55, 0.92, 0, 0.7, -0.6, -0.92, 0.5, -0.92, 1.3, 0.62, 1.2, 0.36],
      [0.318, 3.2, 1.16, 0, -0.05, -0.36, -1.16, 0.36, -1.16, -0.72, 1.72, 0.74, 1.74],
      [0.328, 3, 1.16, 0, -0.05, -0.36, -1.16, 0.36, -1.16, -0.72, 1.72, 0.74, 1.74],
      [0.345, 3, 0.62, 0, -0.35, -0.62, -0.62, 0.66, -0.62, -1.2, -0.5, 0.75, 0.3],
      [0.36, 3, 0.62, 0, -0.35, -0.62, -0.62, 0.66, -0.62, -1.2, -0.5, 0.75, 0.3],
      [0.392, 3, 1.16, 0, 0, -0.46, -1.16, 0.46, -1.16, -0.52, 0.2, 0.52, 0.2],
      [0.455, 3, 1.16, 0, 0, -0.46, -1.16, 0.46, -1.16, -0.52, 0.2, 0.52, 0.2],
      [0.485, 3, 0.62, 0, 0.3, -0.66, -0.62, 0.62, -0.62, -0.75, 0.3, 1.2, -0.5],
      [0.505, 3, 0.62, 0, 0.3, -0.66, -0.62, 0.62, -0.62, -0.75, 0.3, 1.2, -0.5],
      [0.54, 3, 1.16, 0, 0, -0.42, -1.16, 0.42, -1.16, -0.16, 1.62, 0.16, 1.62],
      [1, 3, 1.16, 0, 0, -0.42, -1.16, 0.42, -1.16, -0.16, 1.62, 0.16, 1.62],
    ]
    const FLAT = -Math.PI / 2
    const OTHER = [
      [0, 5.15, 1, 0, 0.75, -0.62, -1, 0.36, -1, 1.3, 0.66, 1.2, 0.36],
      [0.205, 5.2, 1, 0, 0.72, -0.62, -1, 0.36, -1, 1.3, 0.66, 1.2, 0.36],
      [0.232, 4.55, 1.15, 0, 0.7, -0.5, -1.1, 0.2, -1.1, 0.9, 0.2, 0.7, 0.1],
      [0.256, 2.95, 3.02, FLAT, 0.1, 0.35, -1.05, -0.25, -1.1, 0.95, 1.05, 0.2, 1.75],
      [0.278, 2.9, 3.02, FLAT, 0, -0.2, -1.1, 0.45, -1, 0.2, 1.75, 0.95, 1],
      [0.3, 5.1, 0.42, FLAT, 0, 0.75, -0.85, 0.35, -1, 0.7, 1.2, 0.35, 1.5],
      [0.31, 5.2, 0.62, FLAT, 0, 0.9, -0.75, 0.6, -0.9, 0.9, 1.1, 0.6, 1.4],
      [0.322, 5.25, 0.4, FLAT, 0, 0.1, -1.15, 0.2, -1.1, -0.1, 1.55, 0.2, 1.6],
      [0.36, 5.25, 0.4, FLAT, 0, 0.1, -1.15, 0.2, -1.1, -0.1, 1.55, 0.2, 1.6],
      [0.39, 5.35, 0.42, -0.35, 0.25, 0.95, -0.55, 1.05, -0.3, 0.3, 1.3, -0.55, -0.1],
      [1, 5.35, 0.42, -0.35, 0.25, 0.95, -0.55, 1.05, -0.3, 0.3, 1.3, -0.55, -0.1],
    ]
    type Body = { hip: P2; turn: number; lean: number; at: (x: number, y: number) => P2; rot: number; limbs: [P2, P2, number][] }
    /** Knee or elbow between two ends, bent to one side. */
    const joint = ([ax, ay]: P2, [bx, by]: P2, l: number, side: number): P2 => {
      const [dx, dy] = [bx - ax, by - ay]
      const d = Math.hypot(dx, dy) || 0.01
      const h = Math.sqrt(Math.max(0, l * l - (d * d) / 4)) * side
      return [(ax + bx) / 2 - (dy / d) * h, (ay + by) / 2 + (dx / d) * h]
    }
    const pose = (who: number[][], face: number, t: number, p: number): Body => {
      let i = 1
      while (i < who.length - 1 && p > ((who[i] as number[])[0] as number)) i++
      const [a, b] = [who[i - 1], who[i]] as [number[], number[]]
      const f = ease(a[0] as number, b[0] as number, p)
      const v = a.map((n, j) => mix(n, b[j] as number, f)) as [number, ...number[]]
      const push = p < 0.21 ? 1 : 0
      const his3 = spot(p)
      const near = face > 0 ? ease(0.326, 0.344, p) * (1 - ease(0.512, 0.56, p)) : 0
      const along = (v[1] ?? 0) - (p < 0.35 || face < 0 ? 0.45 : 0) + push * (Math.sin(p * 60) * 0.22 + Math.sin(t * 1.3) * 0.08)
      const x = mix(X + (along - X) * G, C, near)
      const hip: P2 = [
        x,
        (v[2] ?? 0) * G +
          Math.sin(t * 2.6 + face) * 0.02 +
          (p > 0.278 && p < 0.3 && face < 0 ? Math.sin(((p - 0.278) / 0.022) * Math.PI) * 0.9 : 0),
      ]
      const [turn, lean] = [v[3] ?? 0, v[4] ?? 0]
      const [cs, sn] = [Math.cos(turn), Math.sin(turn)]
      const at = (lx: number, ly: number): P2 => [hip[0] + (lx * face * cs - ly * sn) * G, hip[1] + (lx * face * sn + ly * cs) * G]
      const kick = face < 0 && p > 0.235 && p < 0.298 ? Math.sin(t * 11) * 0.16 : 0
      const feet = [at((v[5] ?? 0) + kick, v[6] ?? 0), at((v[7] ?? 0) - kick, v[8] ?? 0)]
      const hands = [at((v[9] ?? 0) - kick, v[10] ?? 0), at((v[11] ?? 0) + kick, v[12] ?? 0)]
      if (face > 0 && p > 0.334 && p < 0.52) {
        // One flat hand, always out at the side or high above: there is air between the two of them all the way over.
        const [hx, hy] = his3
        const held = ease(0.334, 0.345, p) * (1 - ease(0.506, 0.52, p))
        const [left, right] = [held * (1 - ease(-0.1, 0.5, hx - C)), held * ease(-0.5, 0.1, hx - C)]
        const under: P2 = [Math.max(C - 2.1, Math.min(C + 2.1, hx + 0.05)), Math.max(0.12, hy - 0.1)]
        for (const [n, on] of [left, right].entries()) {
          const h = hands[n] as P2
          hands[n] = [mix(h[0], under[0], on), mix(h[1], under[1], on)]
        }
      }
      const chest = (s: number) => at(Math.sin(lean) * 0.86 + s * Math.cos(lean), Math.cos(lean) * 0.86 - s * Math.sin(lean))
      const limbs: Body['limbs'] = []
      for (const s of [0, 1]) {
        const [foot, hand] = [feet[s], hands[s]] as [P2, P2]
        const [h, sh] = [at(s ? 0.14 : -0.14, 0), chest(s ? 0.32 : -0.32)]
        const knee = joint(h, foot, 0.62 * G, s ? 1 : face)
        const flip = hand[1] > sh[1] + 0.3 * G ? (s ? -1 : 1) : -face
        const elbow = joint(sh, hand, 0.52 * G, flip)
        limbs.push([h, knee, 0.42 * G], [knee, foot, 0.3 * G], [sh, elbow, 0.32 * G], [elbow, hand, 0.24 * G])
      }
      return { hip, turn, lean, at, rot: turn - lean * face, limbs }
    }
    // Both are rubbed with the earth they fight on; one of them has been here since four in the morning.
    const LIMB = soft([
      [-0.36, -0.05],
      [0.36, -0.05],
      [0.5, 0.3],
      [0.36, 0.8],
      [0.32, 1.05],
      [-0.32, 1.05],
      [-0.36, 0.8],
      [-0.5, 0.3],
    ])
    const TRUNK = soft([
      [-0.27, -0.16],
      [0.27, -0.16],
      [0.27, 0.25],
      [0.5, 0.72],
      [0.42, 0.98],
      [0.14, 1.04],
      [-0.14, 1.04],
      [-0.42, 0.98],
      [-0.5, 0.72],
      [-0.27, 0.25],
    ])
    for (const [who, face, skin, cloth, z] of [
      [OTHER, -1, key, sky, Z - 0.25],
      [HE, 1, hot, key, Z + 0.35],
    ] as const) {
      // He steps out of the pit to the man who only wanted to look.
      const deep3 = (p: number) => (face > 0 ? mix(z, -0.75, ease(0.326, 0.344, p) * (1 - ease(0.512, 0.56, p))) : z)
      c.swarm(
        8,
        (q) =>
          q.cut(skin, 0, 0, 0, LIMB, 0.26).cut(
            paper,
            0,
            0,
            -0.2,
            LIMB.map(([x, y]): P2 => [x * 1.42, (y - 0.5) * 1.1 + 0.5]),
            0.05,
          ),
        (i, t, p) => {
          const [a, b, r] = (pose(who, face, t, p).limbs[i] ?? [[0, 0], [0, 1], 1]) as [P2, P2, number]
          const l = Math.hypot(b[0] - a[0], b[1] - a[1])
          return [a[0], a[1], deep3(p) + (i > 3 ? 0.24 : -0.2), 0, r, l / r, Math.atan2(a[0] - b[0], b[1] - a[1])]
        },
      )
      c.move(
        (q) =>
          q
            .cut(skin, 0, 0, 0, TRUNK, 0.34)
            .cut(
              paper,
              0,
              0,
              -0.24,
              TRUNK.map(([x, y]): P2 => [x * 1.16, (y - 0.44) * 1.1 + 0.44]),
              0.05,
            )
            .cut(
              cloth,
              0,
              0,
              0.2,
              soft([
                [-0.29, 0.1],
                [0.29, 0.1],
                [0.16, -0.1],
                [0.06, -0.24],
                [-0.06, -0.24],
                [-0.16, -0.1],
              ]),
              0.06,
            )
            .ball(skin, 0.05 * face, 1.26, 0, 0.235, 1.08, 2)
            .ball(paper, 0.05 * face, 1.26, -0.2, 0.29, 1.08, 2)
            .cut(
              key,
              0.06 * face,
              1.36,
              0.06,
              soft([
                [-0.25, -0.03],
                [0.23, 0.05],
                [0.18, 0.22],
                [-0.04, 0.28],
                [-0.24, 0.18],
              ]),
              0.36,
            )
            // The moustache is part of the training.
            .cut(
              skin === hot ? key : paper,
              0.11 * face,
              1.13,
              0.22,
              // Thin in the middle, and the tips turn up. A straight bar under the hair reads as dark glasses.
              soft([
                [-0.17, 0.1],
                [-0.1, 0.015],
                [0, 0.03],
                [0.1, 0.015],
                [0.17, 0.1],
                [0.1, -0.045],
                [0, -0.02],
                [-0.1, -0.045],
              ]),
              0.06,
            ),
        (m, t, p) => {
          const b = pose(who, face, t, p)
          m.position.set(b.hip[0], b.hip[1], deep3(p))
          m.rotation.z = b.rot
          m.scale.set(G, G, 1)
        },
      )
    }
    // The ground knows first who has won.
    const puff = cloud(c.rnd, 4, 1.5, 0.7)
    c.swarm(
      16,
      (q) =>
        q
          .cut(hot, 0, 0, 0, puff, 0.05)
          .bright()
          .cut(
            paper,
            0.1,
            0.02,
            -0.08,
            puff.map(([x, y]): P2 => [x * 1.14, y * 1.16]),
            0.04,
          ),
      (i, t, p) => {
        const f = (p - 0.298 - (i % 4) * 0.002) / 0.075
        if (f <= 0 || f >= 1) return [X, -9, Z, 0, 0.001]
        const s = ((i * 0.618) % 1) * 2 - 1
        const d = 1 - (1 - f) ** 3
        return [
          5.7 + s * (0.8 + d * 3),
          0.1 + d * (1 - s * s) * 1.7 + Math.sin(t * 2 + i) * 0.03,
          Z + (i % 3) * 0.4,
          0,
          Math.sin(Math.sqrt(f) * Math.PI) * (0.7 + (i % 3) * 0.3),
        ]
      },
    )
    // The village sits round the pit. It jumps up as one man.
    const seat = (i: number): P3 => {
      const row = i % 2
      return [
        X - 7.4 + (i >> 1) * 1.62 + row * 0.8 + ((i * 7) % 3) * 0.12,
        0,
        Z - 3.1 - row * 1.35 - Math.sin(clamp01((i >> 1) / 9) * Math.PI) * 0.7,
      ]
    }
    for (const [n, [cloth, turban]] of (
      [
        [paper, hot],
        [deep, paper],
        [paper, key],
      ] as const
    ).entries())
      c.swarm(
        7,
        (q) =>
          q
            .cyl(cloth, 0, 0, 0, 0.3, 0.5, 0.95, 8)
            .ball(key, 0, 1.2, 0, 0.21, 1.05, 1)
            .ball(turban, 0, 1.4, 0, 0.27, 0.62, 1)
            .beam(cloth, [-0.26, 0.8, 0.1], [-0.5, 0.42, 0.3], 0.1)
            .beam(cloth, [0.26, 0.8, 0.1], [0.5, 0.42, 0.3], 0.1),
        (i, t, p) => {
          const [x, y, z] = seat(i * 3 + n)
          const up = ease(0.298, 0.31, p) * (1 - ease(0.47, 0.49, p))
          return [
            x,
            y + up * (0.45 + Math.abs(Math.sin(t * 5.5 + i * 2 + n)) * 0.45),
            z,
            Math.sin(i * 3 + n) * 0.3,
            1,
            1 + up * 0.18,
            Math.sin(t * 2 + i) * 0.03,
          ]
        },
      )
    // The dhol, faster and faster.
    c.move(
      (q) => {
        person(q, 0, 0, 0, hot, null, 1.2)
        q.ball(paper, 0, 1.98, 0, 0.27, 0.62, 1)
          .add(wheel(0.36, 0.1).rotateY(Math.PI / 2), paper, at(-0.5, 0.95, 0.42))
          .add(wheel(0.4, 0.9).rotateY(Math.PI / 2), deep, at(0, 0.95, 0.42))
          .add(wheel(0.36, 0.1).rotateY(Math.PI / 2), paper, at(0.5, 0.95, 0.42))
      },
      (m, t, p) => {
        m.position.set(1.9, Math.abs(Math.sin(t * (p < 0.3 ? 4 : 7))) * 0.09, Z - 2.7)
        m.rotation.z = Math.sin(t * (p < 0.3 ? 4 : 7)) * 0.06
      },
    )
    // Marigolds for the winner, and for whoever happens to be sitting on his hands.
    c.swarm(
      54,
      (q) => q.ball(hot, 0, 0, 0, 0.085, 0.7, 0).ball(land, 0.05, 0.03, 0, 0.05, 0.7, 0),
      (i, t, p) => {
        const on = ease(0.38 + (i % 9) * 0.004, 0.4 + (i % 9) * 0.004, p) * (1 - ease(0.5, 0.54, p))
        const f = (t * (0.2 + (i % 5) * 0.03) + i * 0.618) % 1
        return on < 0.01
          ? [0, -9, 0, 0, 0.001]
          : [
              C + 0.3 + (((i * 37) % 54) / 54 - 0.5) * 5.6 + Math.sin(t + i) * 0.2,
              8.4 - f * 8.4,
              -1.9 + (i % 7) * 0.3,
              i,
              on * 1.2,
              1,
              t + i,
            ]
      },
    )
    // The peepal over the pit, the flag of Hanuman, and a mace that nobody else can lift.
    k.place(9.4, 0, -10.5)
      .cyl(paper, 0, 0, 0, 2.3, 2.5, 0.7, 12)
      .cyl(hot, 0, 0.7, 0, 2.35, 2.35, 0.12, 12)
      .cyl(key, 0, 0.7, 0, 0.42, 0.85, 3.8, 8)
      .beam(key, [0, 3.6, 0], [-2.5, 6.4, 0], 0.26)
      .beam(key, [0, 3.6, 0], [2.4, 6.2, -0.3], 0.26)
    for (const [x, y, z, r] of [
      [-3.2, 6.7, 0.3, 2],
      [-1.2, 8.2, 0, 2.3],
      [1.5, 8, -0.4, 2.3],
      [3.2, 6.4, 0, 1.9],
      [0.2, 6.4, 0.9, 1.9],
    ] as const)
      k.ball(deep, x, y, z, r, 0.78, 2, 0.25)
    k.home()
      .beam(key, [2.9, 0, -8.2], [2.9, 8.4, -8.2], 0.07)
      .cut(
        hot,
        2.95,
        6.9,
        -8.2,
        [
          [0, 0],
          [0, 1.45],
          [2.1, 0.55],
        ],
        0.05,
        0,
        1,
        0.12,
      )
    // Then he goes back to his mace and swings it round his head, as he does a thousand times before breakfast.
    c.move(
      (q) =>
        q
          .cyl(key, 0, -0.1, 0, 0.07, 0.07, 1.7, 6)
          .cyl(hot, 0, -0.16, 0, 0.13, 0.13, 0.16, 8)
          .cyl(hot, 0, 1.36, 0, 0.2, 0.32, 0.2, 10)
          // Ribs round the head and a point on top: a gada, not a tree on a stick.
          .ball(key, 0, 2, 0, 0.56, 0.88, 2)
          .cyl(hot, 0, 1.93, 0, 0.585, 0.585, 0.12, 14)
          .cyl(hot, 0, 2.2, 0, 0.52, 0.5, 0.09, 14)
          .cyl(hot, 0, 1.68, 0, 0.5, 0.52, 0.09, 14)
          .cone(hot, 0, 2.44, 0, 0.17, 0.5, 8),
      (m, t, p) => {
        const has = p > 0.545
        const [hx, hy] = pose(HE, 1, t, p).at(0, 1.6)
        m.position.set(has ? hx : 7.6, has ? hy : 0, has ? Z + 0.75 : -4.3)
        m.rotation.z = has ? -t * 2.1 : -0.2
      },
    )
    // And down the road the next ones, who are not asked either: push-ups, all together, since four.
    const BOYS = 7
    const boy = (i: number): P3 => [13.6 + i * 2.55, 0.16, -2.6 - (i % 2) * 0.9]
    const dip = (t: number) => 0.5 + 0.5 * Math.sin(t * 3.4)
    k.box(hot, 22.3, 0, -3, 20, 0.05, 3)
    const LONG = soft([
      [0, -0.08],
      [0.9, -0.17],
      [1.5, -0.15],
      [1.95, -0.2],
      [2.02, 0.14],
      [1.5, 0.12],
      [0.95, 0.2],
      [0, 0.1],
    ])
    for (const [n, skin] of ([key, deep] as const).entries()) {
      c.swarm(
        Math.ceil((BOYS - n) / 2),
        (q) =>
          q
            .cut(
              paper,
              0,
              0,
              -0.1,
              LONG.map(([x, y]): P2 => [x * 1.05 - 0.04, y * 1.5]),
              0.05,
            )
            .cut(skin, 0, 0, 0, LONG, 0.3)
            .cut(
              hot,
              0,
              0,
              0.03,
              [
                [0.82, -0.18],
                [1.18, -0.18],
                [1.14, 0.18],
                [0.84, 0.2],
              ],
              0.32,
            )
            .ball(skin, 2.24, 0.12, 0, 0.2, 1.05, 1),
        (i, t) => [...boy(i * 2 + n), 0, 1, 1, 0.1 + dip(t) * 0.27],
      )
      c.swarm(
        Math.ceil((BOYS - n) / 2),
        (q) => q.box(skin, 0, 0, 0.14, 0.15, 1, 0.15).box(skin, 0.12, 0, -0.14, 0.15, 1, 0.15),
        (i, t) => {
          const [x, y, z] = boy(i * 2 + n)
          return [x + 1.76, 0.05, z, 0, 1, y + 0.08 + Math.sin(0.1 + dip(t) * 0.27) * 1.76]
        },
      )
    }
    // Wheat, a village in the fog, trees.
    c.inst(
      (q) => {
        for (let i = 0; i < 4; i++)
          q.cut(
            deep,
            (i - 1.5) * 0.24,
            0,
            0,
            [
              [-0.04, 0],
              [0.04, 0],
              [0.12 - i * 0.07, 0.62],
            ],
            0.03,
            0,
            1,
            0.7,
          )
      },
      spread(190, c.rnd, -32, 32, -8.4, -20, 0, 0.8, 1.2, not(5.5, 13, -14, -8)),
    )
    for (const [x, w, h] of [
      [-21, 5, 3.2],
      [-15.5, 4, 4.4],
      [-5, 4.4, 3.4],
      [0.6, 3.6, 4.6],
      [17, 5, 3.4],
      [23, 4, 4.8],
    ] as const)
      k.box(paper, x, 0, -19, w, h, 4)
        .box(hot, x, h, -19, w + 0.3, 0.2, 4.3)
        .box(key, x - w * 0.2, 0, -16.98, 0.9, 1.7, 0.05)
    c.inst((q) => tree(q, 0, 0, 0, 1.2, deep, c.rnd), spread(12, c.rnd, -32, 32, -22, -28))
    front(c, 9, deep, 0.7)

    // When the bout is won, everything goes up in the air that is not tied on.
    c.swarm(
      34,
      (q) =>
        q
          .bright()
          // A turban, seen as one: a round roll, a crown in it, one white fold across, and a short loose end.
          .ball(hot, 0, 0, 0, 0.56, 0.5, 2)
          .ball(hot, 0.02, 0.2, 0, 0.36, 0.72, 2)
          .box(paper, 0.02, -0.05, 0.03, 0.9, 0.1, 1.06, 0, 0.42)
          .box(paper, -0.02, -0.05, 0.03, 0.9, 0.1, 1.06, 0, -0.34)
          .cut(
            hot,
            0,
            0,
            0,
            [
              [-0.4, 0.06],
              [-0.86, -0.34],
              [-0.66, -0.5],
              [-0.26, -0.2],
            ],
            0.05,
          ),
      (i, t, p) => {
        const on = p > 0.83 + (i % 9) * 0.004
        const f = (t * (0.34 + (i % 4) * 0.03) + i * 0.377) % 1
        const x = spotX('HR') - 9 + ((i * 0.618) % 1) * 25
        const h = Math.sin(f * Math.PI)
        return [
          x + Math.sin(f * 5 + i) * 0.5,
          0.9 + h * (4.4 + (i % 5) * 1.1),
          -4.4 - (i % 5) * 1.1,
          0,
          on ? Math.min(1, h * 5) * 1.05 + 0.001 : 0.001,
          1,
          Math.sin(f * 7 + i) * 0.7,
        ]
      },
    )
  },
  // Mustard in flower, a painted truck, and a golden dome that seems to float.
  PB(k, c) {
    c.ground(0, land)
    path(k)
    c.inst(
      (q) => {
        q.beam(deep, [0, 0, 0], [0, 1.05, 0], 0.03)
        for (let i = 0; i < 6; i++) q.ball(land, Math.sin(i * 2.4) * 0.17, 0.85 + (i % 3) * 0.16, Math.cos(i * 2.4) * 0.17, 0.12, 1, 0, 0.7)
        q.cut(
          deep,
          0,
          0.2,
          0,
          [
            [0, 0],
            [0.35, 0.35],
            [0.05, 0.18],
            [-0.32, 0.4],
          ],
          0.02,
          0,
          1,
          0.4,
        )
      },
      [...spread(210, c.rnd, -32, 32, -5.4, -13, 0, 0.9, 1.35), ...spread(70, c.rnd, -32, 32, 3.2, 6, 0, 0.8, 1.1)],
    )
    k.place(7, 0, -22)
    k.box(paper, 0, 0, 0, 13, 0.6, 8)
      .box(paper, 0, 0.6, 0, 8.4, 3.6, 5.6)
      .box(hot, 0, 4.2, 0, 8.8, 0.35, 6)
      .box(land, 0, 4.55, 0, 7.8, 2.2, 5)
    for (let i = 0; i < 6; i++)
      k.cut(
        key,
        -3.4 + i * 1.36,
        1,
        2.82,
        [
          [-0.42, 0],
          [0.42, 0],
          [0.42, 1.5],
          [0, 2.2],
          [-0.42, 1.5],
        ],
        0.05,
      )
    k.box(deep, 0, 6.75, 0, 8.2, 0.25, 5.4)
    onion(k.home(), 7, 7, -22, 2, land)
    for (const [a, b] of [
      [-3.6, 2.3],
      [3.6, 2.3],
      [-3.6, -2.3],
      [3.6, -2.3],
    ] as const) {
      k.cyl(land, 7 + a, 7, -22 + b, 0.5, 0.5, 0.9, 8)
      onion(k, 7 + a, 7.9, -22 + b, 0.62, land)
    }
    k.beam(key, [15.4, 0, -20], [15.4, 13, -20], 0.12).cut(
      hot,
      15.4,
      11,
      -20,
      [
        [0, 0],
        [0, 1.9],
        [-2.6, 0.95],
      ],
      0.04,
      0,
      1,
      0.2,
    )
    // Nobody in this country paints a church as carefully as his truck.
    const truck = (q: Kit) => {
      q.box(key, 0.75, 0.62, 0, 6.6, 0.24, 1.6)
        .box(hot, -0.1, 0.86, 0, 4.7, 2.3, 1.9)
        .box(land, -0.1, 3.12, 0, 4.9, 0.2, 2.05)
        .box(deep, -0.1, 0.86, 0, 4.8, 0.32, 1.96)
      for (const s of [1, -1]) {
        for (let i = 0; i < 4; i++) {
          const x = -1.86 + i * 1.17
          q.box(paper, x, 1.36, s * 0.96, 1.02, 1.56, 0.05).box(i % 2 ? land : deep, x, 1.44, s * 0.99, 0.86, 1.4, 0.05)
          q.cut(
            i % 2 ? deep : land,
            x,
            2.14,
            s * 1.02,
            [
              [-0.38, 0],
              [0, -0.62],
              [0.38, 0],
              [0, 0.62],
            ],
            0.05,
          )
            .cut(
              hot,
              x,
              2.14,
              s * 1.05,
              soft([
                [-0.2, 0],
                [0, -0.32],
                [0.2, 0],
                [0, 0.32],
              ]),
              0.05,
            )
            .ball(paper, x, 2.14, s * 1.07, 0.09, 1, 0)
        }
        for (let i = 0; i < 12; i++)
          q.cut(
            paper,
            -2.24 + i * 0.39,
            0.9,
            s * 0.99,
            [
              [-0.17, 0],
              [0.17, 0],
              [0, 0.24],
            ],
            0.04,
          )
        q.cut(
          sky,
          3.1,
          1.95,
          s * 0.92,
          [
            [-0.52, 0],
            [0.62, 0],
            [0.46, 0.8],
            [-0.52, 0.8],
          ],
          0.08,
        )
          .box(land, 3.05, 1.7, s * 0.94, 1.5, 0.12, 0.05)
          .cut(
            paper,
            3.0,
            1.2,
            s * 0.94,
            soft([
              [-0.3, 0],
              [0, -0.22],
              [0.3, 0],
              [0, 0.22],
            ]),
            0.05,
          )
          .beam(key, [4.0, 2.5, s * 0.9], [4.36, 2.5, s * 1.15], 0.03)
          .box(paper, 4.36, 2.2, s * 1.15, 0.08, 0.5, 0.2)
          .cut(
            key,
            4.36,
            1.2,
            s * 1.15,
            [
              [-0.05, 1],
              [0.05, 1],
              [0.1, 0],
              [-0.1, 0],
            ],
            0.05,
            0,
            1,
            0.8,
          )
          .ball(paper, 4.16, 1.16, s * 0.66, 0.17)
        for (const x of [-1.75, -0.55, 3.15])
          q.cut(
            land,
            x,
            0.62,
            s * 0.95,
            soft(
              [
                [-0.72, 0],
                [-0.5, 0.52],
                [0, 0.72],
                [0.5, 0.52],
                [0.72, 0],
                [0.6, 0.06],
                [0, 0.6],
                [-0.6, 0.06],
              ],
              2,
            ),
            0.1,
          )
      }
      q.cut(
        hot,
        0,
        0,
        0,
        soft(
          [
            [2.32, 0.8],
            [4.1, 0.8],
            [4.2, 1.2],
            [4.16, 1.75],
            [3.9, 2.1],
            [3.68, 2.92],
            [2.32, 3.0],
            [2.3, 1.9],
          ],
          3,
        ),
        1.8,
      )
        .cut(
          land,
          3.2,
          2.92,
          0,
          soft([
            [-0.95, 0],
            [0.72, 0],
            [1.1, 0.5],
            [0.5, 0.92],
            [-0.2, 1.06],
            [-0.92, 0.8],
          ]),
          1.9,
        )
        .box(paper, 4.22, 0.62, 0, 0.12, 0.3, 1.9)
      for (let i = -2; i <= 2; i++) q.ball(i % 2 ? paper : hot, 3.2 + i * 0.33, 3.42, 0.96, 0.1, 1, 0)
      for (let i = 0; i < 4; i++) q.box(hot, 4.24, 0.62, -0.75 + i * 0.5, 0.12, 0.3, 0.24)
      // It carries more than it should, tied down with one rope.
      q.cut(deep, -0.1, 3.3, 0, cloud(c.rnd, 5, 4.7, 0.95), 1.7)
        .beam(paper, [-2.3, 3.4, 0.88], [2, 4, 0.88], 0.035)
        .beam(paper, [-2, 4.05, 0.88], [2.1, 3.4, 0.88], 0.035)
    }
    const wheels = (x: (t: number, p: number) => number, y: number, z: number, size: number, on: (p: number) => boolean) =>
      c.swarm(
        3,
        (q) => {
          q.add(wheel(0.56, 2), key).add(wheel(0.27, 2.06), paper).add(wheel(0.13, 2.1), hot)
          for (let i = 0; i < 6; i++) q.ball(key, Math.cos((i * T) / 6) * 0.2, Math.sin((i * T) / 6) * 0.2, 1.03, 0.045, 1, 0)
        },
        (i, t, p) => {
          const at0 = x(t, p)
          return on(p) ? [at0 + ([-1.75, -0.55, 3.15][i] as number) * size, y + 0.56 * size, z, 0, size, 1, -at0 / 0.56] : [0, -9, z]
        },
      )
    // One is always on the far road, behind everything.
    k.box(deep, 0, 0, -28.4, 130, 0.7, 3.4)
    const far = (t: number) => ((t * 2.4 + 20) % 110) - 55
    c.swarm(1, truck, (_, t) => [far(t), 0.7 + Math.abs(Math.sin(t * 5)) * 0.03, -28.4, 0, 1])
    wheels(far, 0.7, -28.4, 1, () => true)
    // Turbans are five metres of cloth, and noon is when they dry.
    for (const x of [-31, -22, -13, 13, 22, 31]) k.beam(key, [x, 0, -10], [x, 7.6, -10], 0.08)
    for (const x0 of [-31, -22, 22])
      for (let i = 0; i < 6; i++) {
        const x = x0 + 0.9 + i * 1.45
        k.cut(
          ([hot, paper, land, deep, sky, hot] as const)[(i + x0 + 40) % 6] as Ink,
          x,
          2.5 - (i % 2) * 0.5,
          -10,
          [
            [-0.55, 0.2],
            [0.1, 0],
            [0.6, 0.25],
            [0.55, 4.9],
            [-0.55, 4.9],
          ],
          0.05,
          0,
          1,
          0.16,
        )
      }
    for (const x0 of [-31, -22, 13, 22]) k.beam(key, [x0, 7.4, -10], [x0 + 9, 7.4, -10], 0.04)
    // The other one is late. Horn OK please. It passes behind him, so close that his staff shakes.
    k.box(deep, 0, -0.03, -3.3, 64.02, 0.05, 2.7)

    const late = (_: number, p: number) => 1.5 + (p - 0.262) * 190
    const seen = (p: number) => p > 0.05 && p < 0.5
    c.move(truck, (m, t, p) => {
      m.position.set(late(t, p), Math.abs(Math.sin(t * 9)) * 0.05, -3.4)
      m.rotation.z = Math.sin(t * 7) * 0.006
      m.scale.setScalar(1.12)
      m.visible = seen(p)
    })
    wheels(late, 0, -3.4, 1.12, seen)
    c.inst((q) => tree(q, 0, 0, 0, 1.25, deep, c.rnd), spread(14, c.rnd, -32, 32, -16, -28, 0, 0.8, 1.3, not(-3, 18)))
    c.inst(
      (q) => q.cyl(key, 0, 0, 0, 0.1, 0.16, 8, 5).cone(deep, 0, 2.4, 0, 1, 7.4, 6),
      [
        [-14, 0, -18, 0, 1],
        [-12, 0, -18.4, 0, 1.1],
        [-10, 0, -18, 0, 0.95],
        [-8, 0, -18.4, 0, 1.05],
        [21, 0, -18, 0, 1],
        [23, 0, -18.4, 0, 1.1],
      ],
    )
    // What hangs there is five metres long each, and the wind of a passing truck is enough. Three of them come as one band,
    // round and round, down on to his head. The band is made of small round pieces, so it is smooth wherever it stops.
    const HEAD: P3 = [-2.02, 2.5, 0.12]
    const N = 150
    const flow = (r: number, f: number): P3 => {
      const x0 = 13.9 + r * 1.45
      if (f <= 0) return [x0, 7.3, -10]
      // Up off the line, one long bow over the field, and then in, turn after turn.
      const g = Math.min(1, f / 0.5)
      const s = clamp01((f - 0.5) / 0.5)
      const rad = mix(2.7, 0.42, s ** 0.8)
      const beside = (r - 1) * 0.4 * mix(1, 0.4, s)
      const turn = 0.5 + s * T * 2
      const high = HEAD[1] + 3.7 * (1 - s) ** 1.15
      if (g < 1) {
        const e = g * g * (2 - g)
        const from: P3 = [HEAD[0] + Math.cos(0.5) * 2.7, HEAD[1] + 3.7, HEAD[2] + Math.sin(0.5) * 1.7]
        return [mix(x0, from[0], e), mix(7.3, from[1], e) + Math.sin(g * Math.PI) ** 2 * 1.9 + beside * e, mix(-10, from[2], e)]
      }
      return [HEAD[0] + Math.cos(turn) * rad, high + beside, HEAD[2] + Math.sin(turn) * rad * 0.62]
    }
    for (const [r, ink] of ([key, hot, land] as const).entries())
      c.swarm(
        N,
        (q) => q.bright().add(new CircleGeometry(0.235, 12), ink),
        (i, t, p) => {
          const s = i / N
          const f = (p - 0.262) / 0.112 - s * 0.42
          if (f <= 0) return [13.9 + r * 1.45 + Math.sin(t * 1.3 + r + s * 2) * 0.12 * s, 7.3 - s * 4.8, -10 + r * 0.01, 0, 1.35]
          if (f >= 1) return [0, -20, 0, 0, 0.001]
          const [x, y, z] = flow(r, f)
          return [x, y + Math.sin(t * 2.2 + s * 9) * 0.07 * (1 - f), z + r * 0.01, 0, 1 - ease(0.85, 1, f) * 0.35]
        },
      )
    // Two that were tied better stay where they are.
    for (const [r, ink] of ([paper, hot] as const).entries())
      c.move(
        (q) => q.bright().box(ink, 0, -4.8, 0, 0.72, 4.8, 0.04),
        (m, t) => {
          m.position.set(18.25 + r * 1.45, 7.3, -10)
          m.rotation.z = Math.sin(t * 1.3 + r) * 0.03
        },
      )
    // In the evening the golden house puts all its lamps on, and there is a feast: everybody sits down in one row.
    const bulbs: P2[] = []
    for (let i = 0; i <= 16; i++) bulbs.push([-4.4 + i * 0.55, 4.6], [-4 + i * 0.5, 7])
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI
      bulbs.push([Math.cos(a) * 2.2, 7.4 + Math.sin(a) * 2.7])
    }
    for (let i = 0; i < 5; i++) bulbs.push([-4.4, 0.8 + i * 0.8], [4.4, 0.8 + i * 0.8])
    c.swarm(
      bulbs.length,
      (q) => q.bright().ball(hot, 0, 0, 0, 0.17, 1, 0),
      (i, t, p) => {
        const [x, y] = bulbs[i] as P2
        const on = ease(0.55 + (i % 17) * 0.009, 0.57 + (i % 17) * 0.009, p)
        return [7 + x, y, -18.7, 0, 0.001 + on * (1 + Math.sin(t * 5 + i * 1.9) * 0.22)]
      },
    )
    const show = [
      [3, 15, 0],
      [13, 17.5, 0.37],
      [20, 14.5, 0.7],
    ] as const
    for (const [n, ink] of ([hot, hot, hot] as const).entries())
      c.swarm(
        40,
        (q) => q.bright().ball(ink, 0, 0, 0, 0.2, 1, 0),
        (i, t, p) => {
          const [x, y, off] = show[n] as readonly [number, number, number]
          const f = (t * 0.42 + off) % 1
          const lit = ease(0.8, 0.85, p)
          if (lit < 0.01) return [x, -20, -26, 0, 0.001]
          if (f < 0.28) return [x, (f / 0.28) * y - (i % 8) * 0.24, -26, 0, i < 8 ? 0.6 * lit : 0.001]
          const g = (f - 0.28) / 0.72
          const a = (i / 20) * T
          const r = (i < 20 ? 4.6 : 2.8) * (1 - (1 - g) ** 3)
          return [x + Math.cos(a) * r, y + Math.sin(a) * r - g * g * 2.4, -26, 0, (1 - g * g) * 1.2 * lit + 0.001]
        },
      )
    c.swarm(
      15,
      (q) => {
        q.cone(hot, 0, 0, 0, 0.5, 0.95, 8).ball(key, 0, 1.08, 0, 0.2).ball(paper, 0, 1.24, 0, 0.25, 0.62)
        q.cyl(paper, 0.55, 0.06, 0.55, 0.3, 0.26, 0.05, 10).ball(land, 0.55, 0.14, 0.55, 0.14, 0.6)
      },
      (i, _, p) => [10.5 + i * 1.35, 0, -3.3, 0, 0.001 + ease(0.52 + i * 0.012, 0.55 + i * 0.012, p)],
    )
    c.glow(15, 1, -4, (p) => ease(0.56, 0.72, p) * 15)
  },
  // Snow, deodars, a wooden temple and the little train that refuses to hurry.
  HP(k, c) {
    c.ground(0, paper)
    path(k, sky)
    k.cut(
      deep,
      -2,
      0,
      -29,
      [
        [-62, 0],
        [-62, 7.2],
        [-46, 9.2],
        [-32, 7.6],
        [-20, 9.6],
        [-6, 8.8],
        [8, 11],
        [22, 9],
        [34, 11],
        [48, 8.8],
        [62, 11],
        [62, 0],
      ],
      3,
    )
    // The line to Shimla: a hundred tunnels, hardly a straight yard, and drivers who still take the right of way by hand.
    const via: P2[] = [
      [7.6, -44],
      [7.4, -30],
      [7, -21],
      [6.6, -15],
      [5.6, -9.4],
      [3, -5],
      [-1.6, -2.7],
      [-8, -2.3],
      [-18, -2.3],
      [-34, -2.3],
      [-60, -2.3],
    ]
    const road: [number, number, number][] = []
    let long = 0
    for (let i = 1; i < via.length - 2; i++)
      for (let j = 0; j < 14; j++) {
        const [a, b, d, e] = [-1, 0, 1, 2].map((o) => via[i + o]) as [P2, P2, P2, P2]
        const f = j / 14
        const at1 = (q: 0 | 1) =>
          0.5 *
          (2 * b[q] + (d[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * d[q] - e[q]) * f * f + (3 * b[q] - a[q] - 3 * d[q] + e[q]) * f ** 3)
        const [x, z] = [at1(0), at1(1)]
        const was = road[road.length - 1]
        if (was) long += Math.hypot(x - was[0], z - was[1])
        road.push([x, z, long])
      }
    /** A point of the track by its length: x, z, and the way it runs there. */
    const rail = (s: number): P3 => {
      let i = 1
      while (i < road.length - 1 && s > (road[i] as P3)[2]) i++
      const [a, b] = [road[i - 1], road[i]] as [P3, P3]
      const f = (s - a[2]) / (b[2] - a[2])
      return [mix(a[0], b[0], f), mix(a[1], b[1], f), Math.atan2(a[1] - b[1], b[0] - a[0])]
    }
    const mouth = (road.find(([, z]) => z > -15) as P3)[2]
    const train = (p: number, t: number) => mouth - 2.4 + (p < 0.232 ? 0 : (p - 0.232) * 178) + Math.sin(t * 0.7) * 0.06
    for (let s = mouth - 3; s < long - 1; s += 1.1) {
      const [x, z, ry] = rail(s)
      k.place(x, 0, z, ry).box(sky, 0, 0, 0, 1.16, 0.06, 2).box(key, 0, 0.05, 0, 0.26, 0.05, 1.3)
      for (const r of [-0.42, 0.42]) k.box(key, 0, 0.08, r, 1.18, 0.08, 0.08)
    }
    k.home()
    // The hill, and the hole in it. In the night the snow came down and shut the door.
    const HX = 6.75
    const HZ = -16.4
    const arch = (w: number, h: number): P2[] => [
      [-w, 0],
      [w, 0],
      ...Array.from({ length: 9 }, (_, i): P2 => [Math.cos((i / 8) * Math.PI) * w, h + Math.sin((i / 8) * Math.PI) * w]),
    ]
    const hill: P2[] = [
      [-7.4, 0],
      [-6.6, 1.6],
      [-5.2, 3],
      [-4.4, 5],
      [-2.4, 6.4],
      [0.5, 7.4],
      [4, 8.2],
      [8, 10.4],
      [13, 10.8],
      [19, 12.4],
      [21.2, 11.5],
      [22.8, 8.9],
      [25, 7.2],
      [26.2, 4.4],
      [28, 2.6],
      [29, 0],
    ]
    k.cut(land, HX, 0, HZ, hill, 3, 0, 1, 0, [arch(1.75, 2.1)])
      .cut(deep, HX, 0, HZ + 1.55, [...arch(2.5, 2.1)], 0.3, 0, 1, 0, [arch(1.68, 2.1)])
      .cut(key, HX, 0, HZ - 1.6, arch(2.6, 2.2), 0.1)
      .cut(
        paper,
        HX,
        0,
        HZ + 0.1,
        [
          ...hill.slice(0, -1).map(([x, y]): P2 => [x - 0.15, y + 0.35]),
          [29, 0],
          [28.2, 0],
          [27.1, 1.9],
          [25.6, 3.2],
          [24.2, 6.2],
          [21.9, 7.7],
          [20.4, 10.2],
          [19, 11],
          [14, 9.2],
          [10, 9.6],
          [8, 8.6],
          [5.4, 7.9],
          [4, 6.6],
          [2, 6.5],
          [0.3, 5.7],
          [-1.4, 5.8],
          [-2.4, 4.9],
          [-3.4, 4.5],
          [-4.2, 2.9],
          [-5.4, 1.7],
          [-6.2, 0],
        ],
        3.6,
      )
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI
      k.box(i % 2 ? paper : sky, HX + Math.cos(a) * 2.1, 2.1 + Math.sin(a) * 2.1 - 0.25, HZ + 1.72, 0.55, 0.5, 0.06)
    }
    c.inst(
      (q) => pine(q, 0, 0, 0, 6, true),
      [
        ...[-3.1, 1.6, 4.9, 9, 13.6, 18.2].map((x, i): [number, number, number, number, number] => {
          const n = hill.findIndex(([q]) => q > x)
          const [a, b] = [hill[n - 1], hill[n]] as [P2, P2]
          return [HX + x, mix(a[1], b[1], (x - a[0]) / (b[0] - a[0])) - 0.35, HZ, i, 0.62 + (i % 3) * 0.1]
        }),
        [-0.6, 0, -13.5, 2, 0.6],
        [-2.9, 0, -11.5, 1, 0.75],
        [10.6, 0, -11.8, 1, 0.8],
        [13, 0, -8.6, 2, 1],
        [24, 0, -7.4, 3, 1.15],
        [28, 0, -10, 1, 1.2],
        ...spread(11, c.rnd, -32, -5, -6.5, -15, 0, 0.8, 1.35),
      ],
    )
    // Behind, the same line comes by once more, one loop further up, on its galleries of stone.
    for (const [y, tall, wide] of [
      [0, 3, 4.6],
      [3.1, 3.1, 2.3],
    ] as const) {
      for (let i = 0; i <= Math.ceil(32 / wide); i++) {
        const w = wide / 2
        const x = 1.5 - i * wide
        k.box(land, x, y, -22, wide * 0.2, tall, 1.2).cut(
          land,
          x - w,
          y + tall - w * 0.95,
          -22,
          [
            [-w, w * 0.95],
            [w, w * 0.95],
            [w, 0],
            [w * 0.8, 0],
            [w * 0.56, w * 0.42],
            [0, w * 0.62],
            [-w * 0.56, w * 0.42],
            [-w * 0.8, 0],
            [-w, 0],
          ],
          1.1,
        )
      }
      k.box(paper, -14.5, y + tall, -22, 34, 0.14, 1.5)
    }
    // Something behind the snow is breathing. Then the door is open.
    const BURST = 0.236
    c.swarm(
      64,
      (q) => q.ball(paper, 0, 0, 0, 0.62, 0.86, 1).ball(paper, 0.42, 0.16, 0.12, 0.36, 0.9, 0),
      (i, t, p) => {
        const row = Math.floor(i / 11)
        const u = ((i % 11) + (row % 2) * 0.5) / 10.5 - 0.5
        const sit: P3 = [HX - 0.15 + u * (5.2 - row * 0.5), 0.2 + row * 0.66, HZ + 2.5 + (5 - row) * 0.22]
        const f = clamp01((p - BURST - (i % 5) * 0.0012) / 0.066)
        const beat = ease(0.17, BURST, p) * (1 - f) * 0.13
        if (f === 0) return [sit[0], sit[1] + Math.sin(t * 24 + i * 2) * beat, sit[2] + Math.abs(Math.sin(t * 7)) * beat * 4, i, 1.12]
        const wild = ((i * 0.618) % 1) * 2 - 1
        const [vx, vy, vz] = [wild * 7 - 1.4, 8 + ((i * 7) % 10) * 1.1, 4 + ((i * 3) % 9) * 1.5]
        const y = sit[1] + vy * f * 1.35 - 15 * f * f
        return [sit[0] + vx * f, Math.max(0.05, y), sit[2] + vz * f, i + f * 9, 1.15 * (1 - f ** 5) + 0.001]
      },
    )
    c.swarm(
      18,
      (q) => q.bright().ball(paper, 0, 0, 0, 1, 0.86, 1),
      (i, t, p) => {
        const f = (p - BURST) / 0.09
        if (f <= 0 || f >= 1) return [HX, -9, HZ, 0, 0.001]
        const a = i * 2.4
        const d = 1 - (1 - f) ** 3
        return [
          HX + Math.cos(a) * d * (2 + (i % 4)),
          1.6 + Math.sin(a) * d * 1.8 + d * 1.8,
          HZ + 3 + (i % 3) * 0.8 + Math.sin(t + i) * 0.1,
          i,
          Math.sin(f ** 0.6 * Math.PI) * (1.1 + (i % 3) * 0.4),
        ]
      },
    )
    // The engine: black boiler, red cab, one lamp, and a stoker who hangs out of the door with his arm bent.
    const S = 0.95
    c.move(
      (q) => {
        q.add(wheel(0.62, 2.5).rotateY(Math.PI / 2), deep, at(0.85, 1.12, 0))
          .add(wheel(0.66, 0.16).rotateY(Math.PI / 2), key, at(2.14, 1.12, 0))
          .add(wheel(0.47, 0.06).rotateY(Math.PI / 2), deep, at(2.24, 1.12, 0))
          .add(wheel(0.27, 0.3).rotateY(Math.PI / 2), hot, at(2.2, 1.98, 0))
          .add(wheel(0.2, 0.06).rotateY(Math.PI / 2), paper, at(2.37, 1.98, 0))
          .cyl(key, 1.55, 1.6, 0, 0.3, 0.18, 0.95, 10)
          .cyl(hot, 1.55, 2.4, 0, 0.32, 0.31, 0.12, 10)
          .dome(hot, 0.5, 1.62, 0, 0.3)
          .box(hot, 0.6, 0.42, 0, 3.4, 0.24, 1.24)
          .box(hot, 2.3, 0.36, 0, 0.16, 0.42, 1.44)
          .box(hot, -1.35, 0.5, 0, 1.5, 0.95, 1.3)
          .box(key, -1.28, 2.32, 0, 1.95, 0.14, 1.55)
          .box(paper, -1.28, 2.46, 0, 1.75, 0.1, 1.35)
          .box(key, 0.1, 0.2, 0, 4.3, 0.24, 0.9)
          .box(paper, 0.7, 0.52, 0, 3, 0.06, 1.3)
          .box(key, -1.3, 1.4, 0, 1.3, 0.94, 0.2)
        for (const [x, z] of [
          [-2.05, 0.6],
          [-0.65, 0.6],
          [-2.05, -0.6],
          [-0.65, -0.6],
        ] as const)
          q.box(hot, x, 1.4, z, 0.14, 0.95, 0.12)
        for (const z of [-0.36, 0.36]) q.add(wheel(0.13, 0.2).rotateY(Math.PI / 2), key, at(2.45, 0.55, z))
        // the plough
        q.cut(
          paper,
          2.4,
          0.02,
          0,
          [
            [-0.1, 0],
            [0.62, 0],
            [0.12, 0.42],
            [-0.1, 0.42],
          ],
          1.5,
        )
        for (const x of [-1.5, -0.4, 0.7, 1.6]) q.add(wheel(0.36, 1.18), key, at(x, 0.36, 0)).add(wheel(0.17, 1.24), paper, at(x, 0.36, 0))
        q.beam(paper, [-1.5, 0.36, -0.66], [1.6, 0.36, -0.66], 0.05)
        q.cyl(deep, -1.35, 0.95, -0.62, 0.2, 0.24, 0.72, 8)
          .ball(key, -1.35, 1.86, -0.66, 0.2)
          .ball(hot, -1.35, 2.0, -0.66, 0.22, 0.5)
          .beam(deep, [-1.3, 1.5, -0.7], [-0.95, 1.36, -1.05], 0.09)
          .beam(key, [-0.95, 1.36, -1.05], [-0.7, 1.55, -1.3], 0.07)
      },
      (m, t, p) => {
        const [x, z, ry] = rail(train(p, t))
        m.visible = p < 0.6
        m.position.set(x, 0.1 + Math.abs(Math.sin(t * 9)) * 0.025, z)
        m.rotation.y = ry
        m.scale.setScalar(S)
      },
    )
    c.swarm(
      5,
      (q) => {
        q.box(hot, 0, 0.35, 0, 4.1, 0.8, 1.2)
          .box(paper, 0, 1.12, 0, 4.14, 0.1, 1.24)
          .box(key, 0, 1.15, 0, 3.9, 0.7, 1.04)
          .box(hot, 0, 1.82, 0, 4.1, 0.24, 1.2)
          .box(paper, 0, 2.04, 0, 4.35, 0.18, 1.36)
          .box(key, 0, 0.12, 0, 3.9, 0.24, 0.9)
        for (const z of [-0.56, 0.56]) for (let w = 0; w < 7; w++) q.box(hot, -2 + w * 0.667, 1.15, z, 0.14, 0.72, 0.09)
        for (const x of [-1.4, 1.4]) q.add(wheel(0.3, 1.1), key, at(x, 0.32, 0))
        // Everyone on the side of the view, waving.
        for (const [x, a] of [
          [-1.35, 0.4],
          [-0.05, -0.3],
          [1.32, 0.35],
        ] as const)
          q.ball(sky, x, 1.46, -0.56, 0.19).beam(sky, [x + 0.12, 1.3, -0.62], [x + 0.2 + a * 0.4, 1.78, -0.92], 0.055)
      },
      (i, t, p) => {
        const s = train(p, t) - 4.4 - i * 4.25
        const [x, z, ry] = rail(Math.max(0, s))
        return p > 0.6 ? [0, -9, 0, 0, 0.001] : [x, 0.1 + Math.abs(Math.sin(t * 8 + i)) * 0.02, z, ry, S]
      },
    )
    c.swarm(
      26,
      (q) => q.ball(paper, 0, 0, 0, 0.6, 0.85).ball(paper, -0.42, 0.1, -0.12, 0.44, 0.85).ball(paper, 0.4, 0.2, 0.1, 0.38, 0.8),
      (i, t, p) => {
        const age = (t * 0.3 + i / 26) % 1
        const back = train(p, t) + 1.4 - age * 13
        if (p > 0.6 || back < mouth - 0.6) return [0, -9, 0, 0, 0.001]
        const [x, z] = rail(back)
        return [x + Math.sin(i * 2.4) * age, 2.7 + age * 4.4, z - age * 0.8, i, (0.34 + age * 1.5) * Math.min(1, (1 - age) * 3)]
      },
    )
    // The token for the next stretch: a hoop on a hook beside the line, then in his hand, then on the stoker's arm. Without it no train may go on.
    for (let i = 0; i < 6; i++) k.box(i % 2 ? paper : hot, 1.66, i * 0.4, 0.3, 0.15, 0.4, 0.15)
    k.box(key, 1.3, 2.13, 0.3, 0.88, 0.08, 0.1).box(key, 0.9, 2.08, 0.3, 0.07, 0.18, 0.1).ball(hot, 1.66, 2.48, 0.3, 0.15)
    c.move(
      (q) =>
        q
          .add(ringG(0.52, 0.4, 0.1), paper, at(0, 0, -0.03))
          .add(ringG(0.5, 0.42, 0.14), key, at(0, 0, 0.02))
          .box(hot, 0, -0.62, 0.02, 0.24, 0.3, 0.14),
      (m, t, p) => {
        const [x, z, ry] = rail(train(p, t))
        const arm: P3 = [x + (Math.cos(ry) * -0.7 + Math.sin(ry) * -1.3) * S, 1.5, z + (Math.cos(ry) * -1.3 - Math.sin(ry) * -0.7) * S]
        const f = ease(0, 1, clamp01((1.5 - arm[0]) / 1.4))
        // It hangs on its hook until his hand is there.
        const own: P3 = [0.92, 1.6, 0.34]
        const got = p < 0.3 ? 0 : f
        m.visible = p > 0.02 && p < 0.6
        m.position.set(mix(own[0], arm[0], got), mix(own[1], arm[1] - 0.42, got) + Math.sin(got * Math.PI) * 0.35, mix(own[2], arm[2], got))
        m.rotation.set(0, 0, Math.sin(t * 1.6) * 0.05 + (got > 0 ? Math.sin(t * 7) * 0.22 : 0))
      },
    )
    // The signal: down means come.
    k.beam(key, [3.4, 0, -7.6], [3.4, 6.2, -7.6], 0.09).ball(hot, 3.4, 6.3, -7.6, 0.2).beam(key, [3.1, 0, -7.6], [3.1, 5, -7.6], 0.03)
    c.move(
      (q) => q.box(hot, -0.95, -0.2, 0, 1.9, 0.4, 0.07).box(paper, -1.45, -0.2, 0.02, 0.24, 0.4, 0.07).ball(paper, 0.18, 0, 0.05, 0.17),
      (m, _t, p) => {
        m.position.set(3.4, 5.4, -7.45)
        const f = ease(0.185, 0.215, p)
        m.rotation.z = f * 0.72 + Math.sin(f * Math.PI * 3) * 0.08 * (1 - f)
      },
    )
    // kath-kuni tower
    k.place(18.5, 0, -10.5, -0.2, 1.05)
    for (let i = 0; i < 9; i++) k.box(i % 2 ? key : land, 0, i * 0.55, 0, 3.4, 0.55, 3.2)
    k.box(land, 0, 4.95, 0, 4.9, 1.5, 4.6).box(key, 0, 4.9, 0, 5.1, 0.18, 4.8)
    for (let i = 0; i < 6; i++) k.box(i % 3 === 1 ? hot : key, -2 + i * 0.8, 5.25, 2.32, 0.4, 0.85, 0.05)
    k.roof(deep, 0, 6.4, 0, 4.9, 2.4, 4.6, 0.75).roof(paper, 0, 6.62, 0, 4.7, 2.35, 4.2, 0.55).home()
    c.inst(
      (q) => q.ball(paper, 0, 0, 0, 0.8, 0.45),
      spread(22, c.rnd, -32, 32, 5, -9, 0, 0.5, 1.5, (x, z) => (z > -5 && z < 2.4) || (x > -3 && x < 9 && z < 0)),
    )

    // At night it comes by once more, high up on the last loop: nothing but lit windows and one lamp, on its way to the top.
    const G = spotX('HP')
    const loop = (s: number): P2 => [G + 21 - s, 7 + s * 0.09 + Math.sin(s * 0.16) * 1.3]
    // It comes round the shoulder of the hill, never through the open sky.
    const behind = (x: number, y: number) => x > HX + 23 - (y - 7.2) * 1.3
    c.swarm(
      46,
      (q) => q.box(key, 0, 0, 0, 0.84, 1, 0.05).box(paper, 0, 0.53, 0, 0.86, 0.12, 0.08).bright().box(hot, 0, 0.06, 0.05, 0.44, 0.46, 0.05),
      (i, t, p) => {
        const s = (p - 0.845) * 300 + t * 0.5 - i * 0.78 - Math.floor(i / 7) * 0.8
        const [x, y] = loop(s)
        const [x1, y1] = loop(s + 0.5)
        return [x, y, -14.3, 0, s > -3 && p > 0.8 && !behind(x, y) ? 1 : 0.001, 1, -Math.atan2(y1 - y, x - x1)]
      },
    )
    c.move(
      (q) => q.bright().ball(paper, 0, 0, 0, 0.55, 1, 1),
      (m, t, p) => {
        const s = (p - 0.845) * 300 + t * 0.5 + 1.3
        const [x, y] = loop(s)
        m.visible = p > 0.8 && !behind(x, y)
        m.position.set(x, y, -14.2)
      },
    )
  },
  // A thread of a bridge over green water, bells, lamps going downstream.
  UK(k, c) {
    c.ground(-1, land)
    bank(k, sky, 1)
    path(k, paper)
    for (let i = 0; i < 4; i++) k.box(i % 2 ? sky : paper, 0, -1.1, 2.3 + i * 0.75, 64.02, 0.9 - i * 0.24, 0.76)
    // Boulders the river has rolled down here itself, and has not finished with.
    c.inst((q) => q.ball(sky, 0, 0, 0, 0.8, 0.62).ball(deep, 0.7, -0.12, 0.1, 0.5, 0.6), spread(18, c.rnd, -32, 32, 4.6, 7, -1.1, 0.7, 1.5))
    c.inst(
      (q) => q.ball(deep, 0, 0, 0, 0.8, 0.6),
      spread(16, c.rnd, -32, 32, -1.6, -2.4, -0.8, 0.5, 1, (x) => x > -4 && x < 9),
    )
    // The gorge: woods so steep that the evening comes from the side.
    const ridge: P2[] = [
      [-70, 0],
      [-70, 17],
      [-52, 20],
      [-40, 16.5],
      [-26, 21],
      [-14, 17.5],
      [-2, 14],
      [6, 15.5],
      [16, 20],
      [28, 23.5],
      [42, 19],
      [56, 23],
      [70, 18],
      [70, 0],
    ]
    k.cut(deep, 2, -1, -37, ridge, 2).box(land, 2, -1, -35.5, 150, 6.2, 0.4)
    for (const [x, y, w, h] of [
      [-34, 0, 26, 9],
      [-9, 0, 22, 6.4],
      [13, 0, 24, 7.6],
      [38, 0, 28, 10],
    ] as const)
      k.cut(land, x, y, -35.4, cloud(c.rnd, 7, w, h), 0.4)
    c.inst((q) => pine(q, 0, 0, 0, 4.4, false, key), spread(20, c.rnd, -56, 60, -34.2, -35, 5.3, 0.8, 1.4, not(8, 24, -40, 0)))
    // The bridge, and people who have stopped on it to look down.
    const top = (x: number) => 4.8 + ((x - 4) / 17) ** 2 * 6
    for (const s of [-1, 1])
      for (const z of [-19, -21]) k.box(hot, 4 + s * 17, -1, z, 1.1, 12.8, 1.1).box(paper, 4 + s * 17, 11.8, z, 1.5, 0.4, 1.5)
    for (const s of [-1, 1]) k.box(hot, 4 + s * 17, 10, -20, 0.9, 0.6, 3)
    for (const z of [-19, -21])
      for (let i = 0; i < 24; i++) {
        const a = -13 + (i * 34) / 24
        const b = a + 34 / 24
        k.beam(paper, [a, top(a), z], [b, top(b), z], 0.1).beam(paper, [a, top(a), z], [a, 4, z], 0.04)
      }
    k.box(paper, 4, 3.8, -20, 35, 0.24, 2.2).box(hot, -38, 3.8, -20, 50, 0.24, 2.2).box(hot, 46, 3.8, -20, 50, 0.24, 2.2)
    for (const x of [-20, -27, -34, -41, 28, 35, 42]) k.box(land, x, -1, -20, 1.5, 4.8, 1.8).box(paper, x, 3.5, -20, 1.9, 0.3, 2)
    for (let i = 0; i < 7; i++)
      person(k, -7 + i * 3.1 + (i % 3) * 0.7, 4.04, -19.6, ([hot, paper, hot, land] as const)[i % 4] as Ink, null, 0.9)
    for (let i = 0; i < 6; i++) k.box(i % 2 ? hot : paper, 15.5, -0.2 + i * 1.5, -28, 9 - i * 1.1, 1.5, 5 - i * 0.5)
    shikhara(k, 15.5, 8.6, -28, 5, hot)

    // The river comes down a stair. Every step of it stands still and runs at the same time.
    const HUMP: P2[] = soft(
      [
        [-1.9, -0.7],
        [-1.7, 0],
        [-0.9, 0.26],
        [-0.2, 0.74],
        [0.5, 0.86],
        [0.95, 0.5],
        [1.3, 0.12],
        [1.9, 0],
        [1.9, -0.7],
      ],
      3,
    )
    c.swarm(
      98,
      (q) =>
        q
          .bright()
          .add(flatOf(HUMP), paper, at(0, 0.1, -0.06))
          .add(flatOf(HUMP), land, at(0.12, -0.16, 0.02))
          .add(flatOf(HUMP).scale(0.8, 0.8, 1), paper, at(-0.1, -0.5, 0.08))
          .add(flatOf(HUMP).scale(0.8, 0.8, 1), land, at(0, -0.72, 0.14)),
      (i, t, p) => {
        const row = Math.floor(i / 14)
        // One row of it runs past in front of the steps.
        const z = row === 6 ? 7.6 : -3.6 - row * 2.7
        const wild = 0.55 + ease(0.12, 0.32, p) * 0.75
        const lap = 14 * 3.3
        const x = ((((i % 14) * 3.3 + row * 1.7 - t * (0.5 + row * 0.1)) % lap) + lap) % lap
        return [
          x - lap / 2 + 2,
          (row === 6 ? -1.5 : -0.9 + row * 0.3) + Math.sin(t * 2.4 + i * 1.7) * 0.16 * wild,
          z,
          0,
          0.95 + ((i * 5) % 7) * 0.06,
          wild * (0.85 + Math.sin(t * 3.1 + i * 2.3) * 0.3),
        ]
      },
    )

    // And then it stands up. A wave cut from two lines, the hollow side and the back, with stripes laid between them.
    const HOLLOW = soft(
      [
        [-3.4, 0],
        [-1.4, 0.35],
        [0.1, 1.2],
        [0.95, 2.6],
        [1.1, 4.1],
        [0.5, 5.4],
        [-0.7, 6.1],
        [-2, 5.9],
        [-3, 5.1],
      ],
      4,
    ).slice(0, 33)
    const BACK = soft(
      [
        [15, 0],
        [11.4, 1.1],
        [8.2, 3.2],
        [5.9, 5.6],
        [3.9, 7.3],
        [1.6, 8.3],
        [-0.8, 8.1],
        [-2.5, 6.9],
        [-3, 5.1],
      ],
      4,
    ).slice(0, 33)
    const skin = (f: number): P2[] => HOLLOW.map(([x, y], i): P2 => [mix(x, (BACK[i] as P2)[0], f), mix(y, (BACK[i] as P2)[1], f)])
    const WX = 3.2
    const WZ = -2.9
    /** Along, how tall, how wide, and how far it has fallen over. */
    const wave = (p: number, t: number): [number, number, number, number] => {
      const up = ease(0.2, 0.335, p)
      const down = clamp01((p - 0.392) / 0.045) ** 1.7
      return [
        WX + (1 - up) * 9 - down * 2.6,
        Math.max(0.001, up * (1 - down * 0.82) * (1 + Math.sin(t * 1.7) * 0.018)),
        0.75 + up * 0.25 + down * 0.35,
        down * 0.1 + Math.sin(t * 1.1) * 0.012 * up,
      ]
    }
    c.move(
      (q) => {
        q.bright()
        const cuts = [0, 0.1, 0.15, 0.27, 0.32, 0.46, 0.5, 0.66, 0.7, 0.88, 1]
        for (let j = 0; j < cuts.length - 1; j++) {
          const [a, b] = [skin(cuts[j] as number), skin(cuts[j + 1] as number)]
          q.cut(j === 0 ? land : j % 2 ? paper : j % 4 ? deep : key, 0, 0, 0, [...a.slice(0, -1), ...b.slice(0, -1).reverse()], 0.2)
        }
        // The comb: foam that reaches for something.
        const CLAW: P2[] = soft(
          [
            [-0.5, 0.35],
            [0.4, 0.4],
            [0.55, 0],
            [0.25, -0.3],
            [0.05, -0.95],
            [-0.12, -1.35],
            [-0.2, -0.8],
            [-0.5, -0.25],
          ],
          3,
        )
        for (let i = 13; i <= 32; i++) {
          const [x, y] = BACK[i] as P2
          const w = (i - 11) / 21
          q.ball(paper, x, y - 0.05, 0.16, 0.3 + w * 0.34, 0.9, 1)
          if (i % 2) q.ball(sky, x + 0.24, y - 0.42 - w * 0.2, 0.1, 0.24 + w * 0.22, 0.9, 1)
        }
        for (let i = 23; i <= 32; i++) {
          const [x, y] = BACK[i] as P2
          const [hx, hy] = HOLLOW[i] as P2
          const f = ((i * 7) % 5) / 5
          q.cut(
            paper,
            mix(x, hx, 0.3 + f * 0.5),
            mix(y, hy, 0.3 + f * 0.5) - 0.12,
            0.24 + (i % 3) * 0.06,
            CLAW,
            0.06,
            i % 2 ? Math.PI : 0,
            0.75 + f * 0.5,
          )
        }
      },
      (m, t, p) => {
        const [x, h, w, fall] = wave(p, t)
        m.visible = p > 0.2 && p < 0.45
        m.position.set(x, -1, WZ)
        m.scale.set(w, h, 1)
        m.rotation.z = fall
      },
    )
    // Six people and a guide who said it would be a quiet stretch.
    const raft = (p: number, t: number): [number, number, number, number, number] => {
      const come = ease(0.02, 0.24, p)
      const [wx, h, w] = wave(p, t)
      const ride = ease(0.215, 0.31, p)
      const off = clamp01((p - 0.392) / 0.075)
      const bob = Math.sin(t * 2.6) * 0.14 * (1 - ride * 0.5)
      const x = mix(mix(15, 9.6, come), wx + 1.35 * w, ride) - off * 21
      const y = mix(mix(1.1, -0.35, come), -1 + 8.55 * h, ride)
      return [
        x,
        (off > 0 ? mix(7.55, -0.5, off ** 1.7) + Math.sin(off * Math.PI) * 1.3 : y) + bob,
        mix(mix(-24, -4.2, come), WZ - 0.3, ride) - off * 1.6,
        (1 - come) * 0.9,
        ride * (off > 0 ? mix(0.34, -0.12, off) : 0.2 + Math.sin(t * 1.9) * 0.09) + Math.sin(t * 2.1) * 0.06,
      ]
    }
    c.move(
      (q) => {
        q.cut(
          hot,
          0,
          0,
          0,
          soft(
            [
              [-2.5, 0.95],
              [-2.1, 0.28],
              [-1.4, 0],
              [1.4, 0],
              [2.1, 0.28],
              [2.5, 0.95],
              [2.1, 0.98],
              [1.4, 0.62],
              [-1.4, 0.62],
              [-2.1, 0.98],
            ],
            3,
          ),
          1.7,
        ).box(paper, 0, 0.24, 0, 2.9, 0.13, 1.76)
        for (let i = 0; i < 6; i++) {
          const x = -1.45 + Math.floor(i / 2) * 1.2 + (i % 2) * 0.3
          const z = i % 2 ? -0.5 : 0.5
          q.cyl(i % 2 ? paper : key, x, 0.45, z, 0.2, 0.27, 0.72, 7)
            .ball(key, x - 0.02, 1.36, z, 0.17)
            .dome(i % 2 ? hot : paper, x - 0.02, 1.39, z, 0.22, 0.95, 8)
          // Paddles in the air. Nobody is paddling any more.
          const a = [-0.7, 0.15, -0.35, 0.45, -0.1, 0.6][i] as number
          q.beam(paper, [x - 0.12, 0.95, z], [x + a, 2.2, z], 0.05).beam(hot, [x + a, 2.1, z], [x + a * 1.35, 2.6, z], 0.12)
        }
      },
      (m, t, p) => {
        const [x, y, z, ry, tip] = raft(p, t)
        m.visible = p > 0.02 && p < 0.49
        m.position.set(x, y, z)
        m.rotation.set(0, ry, tip)
        m.scale.setScalar(1.05)
      },
    )
    // Where it comes down there is nothing but white for a moment, and he is in the middle of it.
    c.swarm(
      84,
      (q) => q.bright().ball(paper, 0, 0, 0, 0.5, 0.9, 1),
      (i, t, p) => {
        const f = clamp01((p - 0.41 - (i % 6) * 0.0016) / 0.075)
        if (f <= 0 || f >= 1) return [0, -9, 0, 0, 0.001]
        const u = ((i * 0.618) % 1) * 2 - 1
        const far = 1 - (1 - f) ** 2
        const y = -0.7 + (3 + ((i * 7) % 11) * 0.62) * 4 * f * (1 - f) * (1 - Math.abs(u) * 0.35)
        return [
          0.6 + u * (2 + far * 5.5),
          Math.max(-0.8, y),
          i % 9 === 0 ? 0.9 + (i % 4) * 0.4 : -0.8 - (i % 7) * 0.4,
          i,
          (0.5 + ((i * 3) % 7) * 0.17) * (1 - f ** 4) * (i % 9 === 0 ? 0.5 : 1.15) + 0.001,
          1 + Math.sin(t * 3 + i) * 0.06,
        ]
      },
    )
    // Loose drops, thrown off the comb while it hangs there, and off his hat afterwards.
    c.swarm(
      46,
      (q) => q.bright().ball(paper, 0, 0, 0, 0.09, 1.5, 0),
      (i, t, p) => {
        const f = (t * (0.5 + (i % 5) * 0.07) + i * 0.618) % 1
        if (i < 30) {
          const [x, h] = wave(p, t)
          const on = ease(0.27, 0.32, p) * (1 - ease(0.4, 0.415, p))
          return [
            x - 3.4 + ((i * 11) % 30) * 0.18 - f * 1.4,
            (4.4 + ((i * 7) % 10) * 0.33) * h - f * f * 4.4,
            WZ + 0.5 + (i % 4) * 0.3,
            0,
            on * (0.8 + (i % 3) * 0.5) + 0.001,
          ]
        }
        const on = ease(0.44, 0.455, p) * (1 - ease(0.6, 0.64, p))
        const hx = p < 0.5 ? Math.max(0, (p - 0.45) * 128) : 6.4 + (p - 0.5) * 8
        return [hx - 1 + ((i * 7) % 16) * 0.11, 1.75 - f * f * 1.7, 0.3 + (i % 3) * 0.12, 0, on * 0.8 + 0.001]
      },
    )

    // The people from the bridge have gone home. The bridge belongs to others in the evening.
    c.swarm(
      9,
      (q) =>
        q
          .cut(
            key,
            0,
            0,
            0,
            soft(
              [
                [-0.9, 0.5],
                [-0.5, 1.05],
                [0.2, 1],
                [0.5, 1.3],
                [0.95, 1.28],
                [1.02, 0.95],
                [0.75, 0.75],
                [0.62, 0],
                [0.45, 0],
                [0.35, 0.6],
                [-0.4, 0.55],
                [-0.6, 0],
                [-0.78, 0],
              ],
              2,
            ),
            0.2,
          )
          .cut(
            key,
            0,
            0,
            0,
            soft([
              [-0.8, 0.8],
              [-1.5, 1.2],
              [-1.75, 2],
              [-1.35, 2.2],
              [-1.62, 1.95],
              [-1.4, 1.34],
              [-0.8, 1],
            ]),
            0.1,
          )
          .bright()
          .ball(paper, 0.88, 1.08, 0.1, 0.16, 1, 1),
      (i, t, p) => {
        const s = (p - 0.8) * 230 - i * 3.1 + Math.sin(t * 0.7 + i) * 0.3
        const x = -13 + Math.max(0, s)
        const y = 4.8 + ((x - 4) / 17) ** 2 * 6
        const slope = ((x - 4) / 17) * (12 / 17)
        return [
          x,
          y + Math.abs(Math.sin(s * 0.9)) * 1.1,
          -18.9,
          0,
          s > 0 && x < 21 ? 1.35 : 0.001,
          1,
          Math.atan(slope) + Math.cos(s * 1.8) * 0.2,
        ]
      },
    )
  },
  // Everyone here looks for the mountain in the clouds. It stands above them.
  SK(k, c) {
    c.ground(0, deep)
    path(k, sky)
    k.cut(
      deep,
      0,
      -0.2,
      -20,
      [
        [-32, 0],
        [-32, 1],
        [-14, 0.5],
        [2, 2.3],
        [16, 2.2],
        [32, 0.7],
        [32, 0],
      ],
      8,
    )
    // Kangchenjunga, all five summits, far above where a mountain has any right to be.
    const ridge: P2[] = [
      [-30, 13],
      [-24, 17.5],
      [-20, 16.4],
      [-15.5, 21.5],
      [-12.5, 20.4],
      [-8.6, 25.6],
      [-6.4, 24.6],
      [-2.4, 31],
      [-0.4, 29.4],
      [1.6, 30.2],
      [4.6, 26],
      [7.6, 27],
      [11.5, 21.8],
      [15.4, 22.8],
      [20, 17.4],
      [25, 18.6],
      [31, 13],
    ]
    k.place(0, -4, 0, 0, [1.05, 1.36, 1])
    k.cut(hot, 2, 0, -46, [[-34, 0], ...ridge, [34, 0]], 0.4)
    k.cut(
      paper,
      2,
      0,
      -45.6,
      [
        [-30, 12.4],
        ...ridge.slice(1, 8),
        [-3.4, 25],
        [-5, 22.4],
        [-4.2, 19],
        [-7, 16],
        [-9, 18],
        [-11, 14.6],
        [-15, 16.6],
        [-18, 12.6],
        [-23, 14],
      ],
      0.3,
    )
    k.cut(
      paper,
      2,
      0,
      -45.6,
      [
        [1.6, 30.2],
        [4.6, 26],
        [7.6, 27],
        [11.5, 21.8],
        [15.4, 22.8],
        [20, 17.4],
        [17, 17],
        [14, 19],
        [12, 15.6],
        [9.4, 21],
        [7, 18.4],
        [5.4, 22.4],
        [3.4, 20.6],
        [3, 25],
      ],
      0.3,
    )
    k.home()
    k.place(8.5, 2, -18, -0.12, 0.95)
      .box(paper, 0, 0, 0, 9, 3.2, 5)
      .box(hot, 0, 3.0, 0, 9.3, 0.6, 5.3)
      .roof(land, 0, 3.6, 0, 9.4, 1.1, 5.4, 0.6)
      .box(paper, 0, 4, 0, 5.4, 2, 3.6)
      .box(hot, 0, 5.8, 0, 5.8, 0.5, 4)
      .roof(hot, 0, 6.3, 0, 5.8, 1.3, 4, 0.6)
    for (let i = 0; i < 5; i++) k.box(key, -3.4 + i * 1.7, 1, 2.52, 0.72, 1.2, 0.06).box(land, -3.4 + i * 1.7, 2.2, 2.56, 1, 0.16, 0.12)
    k.turn(
      hot,
      0,
      7.5,
      0,
      [
        [0.22, 0],
        [0.34, 0.3],
        [0.1, 0.7],
        [0.02, 1.2],
      ],
      8,
    ).home()
    k.place(-3.4, 1.2, -13.5, 0, 0.95)
      .box(paper, 0, 0, 0, 2.6, 0.7, 2.6)
      .box(paper, 0, 0.7, 0, 2, 0.6, 2)
      .turn(
        paper,
        0,
        1.3,
        0,
        [
          [0.8, 0],
          [1.1, 0.6],
          [0.95, 1.2],
          [0.4, 1.5],
        ],
        12,
      )
      .box(hot, 0, 2.8, 0, 0.62, 0.4, 0.62)
      .cone(hot, 0, 3.2, 0, 0.32, 1.6, 8)
      .home()
    const F: Ink[] = [deep, paper, hot, land, sky]
    k.string(F, [-20, 7.6, -11], [-2, 5.8, -12.5], 26, 1.8, 0.5, key).string(F, [15, 9, -14], [28, 5, -9], 20, 1.7, 0.55, key)
    k.beam(key, [-20, 0, -11], [-20, 7.8, -11], 0.09)
      .beam(key, [15, 1, -14], [15, 9.2, -14], 0.08)
      .beam(key, [28, 0, -9], [28, 5.2, -9], 0.08)
    for (let i = 0; i < 6; i++)
      k.place(18 + i * 1.5, 0, -8 - (i % 2) * 0.7)
        .beam(key, [0, 0, 0], [0, 4.6, 0], 0.045)
        .cut(
          (i % 2 ? paper : hot) as Ink,
          0.03,
          1,
          0,
          [
            [0, 0],
            [0.55, 0.05],
            [0.5, 3.4],
            [0, 3.5],
          ],
          0.02,
          0,
          1,
          0.35,
        )
        .home()
    c.inst((q) => pine(q, 0, 0, 0, 5.4), spread(46, c.rnd, -32, 32, -20, -31, -0.4, 0.8, 1.5, not(1, 17, -24)))
    // Cloud up to the top of the sky. That is where people look, and see nothing. Then it sinks, and the mountain is above it.
    for (let i = 0; i < 14; i++)
      c.move(
        (q) => {
          for (let j = 0; j < 7; j++) q.ball(paper, j * 3.8 - 11.4, Math.sin(j * 2 + i) * 0.8, 0, 3.3, 0.5)
        },
        (m, t, p) => {
          const low = 6.6 + (i % 5) * 1.5
          const high = 9 + i * 2.55
          m.position.set(
            ((t * (0.25 + (i % 3) * 0.1) + i * 17) % 82) - 41,
            mix(high, low, ease(0.2 + (13 - i) * 0.006, 0.41, p)),
            -34 - (i % 4) * 2.2,
          )
          m.scale.setScalar(1.25)
        },
      )
    front(c, 18, key, 0.26)

    // Every prayer is supposed to go with the wind. Today they do: the flags let go of their line and fly up to the mountain.
    c.swarm(
      96,
      (q) => {
        q.bright()
        const F2 = [hot, paper, deep] as const
        q.cut(
          F2[0],
          0,
          0,
          0,
          [
            [-0.42, 0.3],
            [0.42, 0.3],
            [0.36, -0.3],
            [0, -0.16],
            [-0.42, -0.34],
          ],
          0.03,
        )
          .box(F2[1], 0, -0.02, 0.03, 0.4, 0.08, 0.02)
          .box(F2[2], 0, 0.12, 0.03, 0.4, 0.05, 0.02)
      },
      (i, t, p) => {
        const u = (i * 0.618) % 1
        const from = 0.835 + ((i * 7) % 96) * 0.0009
        const f = clamp01((p - from) / 0.12)
        const line: P3 = [15 + u * 13, 9 - u * 4 - Math.sin(u * Math.PI) * 1.7, -14 + u * 5]
        if (f <= 0) return [line[0], -9, line[2], 0, 0.001]
        const e = f ** 0.8
        return [
          mix(line[0], 6 + (i % 9) * 0.7, e) + Math.sin(e * 7 + i) * 2.4 * (1 - e * 0.6) + Math.sin(t + i) * 0.25,
          mix(line[1], 27, e) + Math.sin(e * 5 + i * 2) * 1.3 + Math.sin(t * 1.7 + i) * 0.2,
          mix(line[2], -40, e),
          Math.sin(t * 3 + i) * 0.7,
          1.25,
          1,
          Math.sin(t * 4 + i * 1.7) * 0.4 + 0.5,
        ]
      },
    )
  },
  // A bridge that is still growing.
  ML(k, c) {
    c.ground(-1.7, deep)
    k.box(land, 0, -1.7, 0.3, 64.02, 1.7, 3.2)
    path(k)
    const r = c.rnd
    k.bright()
    // two banks and pale water falling a long way behind
    k.cut(
      land,
      -14,
      -1.7,
      -14,
      [
        [-44, 0],
        [-44, 8.4],
        [-30, 10],
        [-18, 9],
        [-8, 7.4],
        [-1, 5.2],
        [5, 4.2],
        [8.4, 2.4],
        [9, 0],
      ],
      6,
    )
    k.cut(
      land,
      25,
      -1.7,
      -14,
      [
        [-11, 0],
        [-10, 2.6],
        [-6, 4.4],
        [0, 6],
        [7, 8.4],
        [15, 9.4],
        [36, 8],
        [36, 0],
      ],
      6,
    )
    k.bright(false)
    // One white wall of water behind the gorge: whoever is on the bridge is a dark shape on it.
    // The plateau breaks off. Every stream that reaches the edge has only one way to go.
    const crest: P2[] = [
      [-62, 15],
      [-46, 17],
      [-30, 14.6],
      [-21, 16.2],
      [-12, 15.4],
      [-6, 13.2],
      [0, 14.4],
      [3.4, 17.4],
      [9.6, 17.8],
      [13, 14.8],
      [19, 13.6],
      [26, 16.4],
      [40, 14.6],
      [62, 17],
    ]
    const edge = (x: number) => {
      const n = Math.max(
        1,
        crest.findIndex(([q]) => q > x),
      )
      const [x0, y0] = crest[n - 1] as P2
      const [x1, y1] = crest[n] as P2
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)
    }
    k.cut(deep, 0, -1.9, -29.4, [[-62, 0], ...crest, [62, 0]], 2)
    // The rock lies in level beds, and something green holds on to every one of them.
    for (let i = 0; i < 26; i++) {
      const x = -58 + i * 4.6 + r() * 2
      const y = [1.4, 5, 8.6][i % 3] as number
      const w = 3 + r() * 4
      if (Math.abs(x - 2) < w / 2 + 15 || [-23, 24].some((q) => Math.abs(x - q) < w / 2 + 2)) continue
      k.box(key, x, y, -28.35, w, 0.22, 0.3).cut(
        i % 2 ? land : deep,
        x + (r() - 0.5) * w * 0.4,
        y + 0.16,
        -28.1,
        cloud(r, 3, w * 0.6, 0.8),
        0.2,
      )
    }
    for (let i = 0; i < 40; i++) {
      const x = -60 + i * 3.1 + r() * 1.4
      if (Math.abs(x - 2) < 13) continue
      k.cut(i % 3 ? land : deep, x, Math.min(edge(x - 2), edge(x + 2)) - 2.6, -28.2 - (i % 2) * 0.2, cloud(r, 4, 4 + r() * 2, 1.7), 0.2)
    }
    const drops = [
      [2, 26, 5],
      [-23, 0.9, 1],
      [24, 1.1, 1],
    ] as const
    for (const [x, w] of drops)
      for (const m of [-1, 1])
        k.cut(m > 0 ? land : deep, x + m * (w * 0.5 + 1.5), edge(x + m * (w * 0.5 + 2.6)) - 2.9, -27.9, cloud(r, 4, 3.4, 1.1), 0.2)
    k.bright()
    for (const [x, w] of drops) {
      const top = edge(x) - 0.3
      // The water comes over wherever the rock lets it: the edge of the fall is the edge of the plateau, with its notches.
      const n = w > 5 ? 20 : 4
      const lip = Array.from({ length: n + 1 }, (_, j): P2 => {
        const u = 0.48 - (0.96 * j) / n
        const bite = w > 5 ? [0, 0.12, 0.5, 0.42, 0.05, 0, 0.3, 0.7, 0.55, 0.1][j % 10] : 0
        return [u * w, edge(x + u * w) - 0.25 - (bite as number)]
      })
      k.cut(sky, x, -1.9, -27.6, [[-w * 0.68, 0], [w * 0.68, 0], [w * 0.5, top * 0.5], ...lip, [-w * 0.52, top * 0.5]], 0.1).cut(
        paper,
        x,
        -1.9,
        -27.5,
        [...lip.map(([a, b], j): P2 => [a, b - 0.9 - ((j * 5) % 7) * 0.22]).reverse(), ...lip.map(([a, b]): P2 => [a, b + 0.06])],
        0.3,
      )
      // Rock that stands out in the middle of it, and something green on every ledge.
      if (w > 5)
        for (const [a, y, rw] of [
          [-9.4, 6.4, 2.6],
          [-3.4, 9.2, 1.8],
          [4.6, 5.2, 3],
          [9.4, 8, 2],
        ] as const)
          k.cut(
            deep,
            x + a,
            -1.9,
            -27.1,
            [
              [-rw * 0.95, 0],
              [rw * 0.85, 0],
              [rw * 0.55, y * 0.36],
              [rw * 0.6, y * 0.4],
              [rw * 0.36, y * 0.78],
              [rw * 0.4, y * 0.82],
              [rw * 0.16, y],
              [-rw * 0.28, y * 0.97],
              [-rw * 0.34, y * 0.66],
              [-rw * 0.5, y * 0.62],
              [-rw * 0.58, y * 0.26],
              [-rw * 0.76, y * 0.22],
            ],
            0.2,
          ).cut(land, x + a - 0.05, y - 2.1, -26.9, cloud(r, 4, rw * 0.95, 0.8), 0.2)
    }
    k.bright(false)
    const lane = (i: number, wide: number): [number, number, number, number, number, number] => {
      const [x, w] = drops[[0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2][i % 11] as number] as (typeof drops)[number]
      const off = (((i * 0.7548777) % 1) - 0.5) * w * 0.96
      return [x + off, -27.35, 0, edge(x) - 2.15, -1.9, wide * (0.75 + ((i * 7) % 6) / 9)]
    }
    falls(c, 60, paper, (i) => lane(i, 1.1), 1.8, 0.7)
    falls(c, 30, land, (i) => lane(i * 3 + 1, 0.3), 1.7, 0.42)
    foam(
      c,
      32,
      (i) => {
        const [x] = lane(i, 1)
        return [x + ((i % 5) - 2) * 0.7, -1.8, -26.6 + (i % 3) * 0.5]
      },
      0.75,
    )
    const X0 = -5
    const W = 19.5
    const deck = (u: number) => 3.1 - Math.sin(Math.PI * u) * 0.85
    // The bridge is not there. It grows: from his tree as far as he dares to go, and from the other side towards him.
    const his0 = (p: number) => ((walkAt('ML', p) - 0.5) * 64 - X0) / W
    const left = (p: number) => his0(p) + 0.1
    const right = (p: number) => 1 - ease(0.2, 0.37, p) * 0.36
    const REACH = 0.24
    const J = 15
    const M = 16
    const lay = Array.from({ length: J * (M + 1) }, () => [(r() - 0.5) * 0.24, (r() - 0.5) * 0.26])
    /** How far beyond the grown part this point of a root is: 0 is grown, 1 is not there yet. */
    const loose = (u: number, p: number) => clamp01(Math.min(u - left(p), right(p) - u) / REACH)
    const root = (n: number, i: number, t: number, p: number): P3 => {
      const u = i / M
      const rail = n > 8
      const [dy, dz] = lay[n * (M + 1) + i] as [number, number]
      const f = loose(u, p)
      const lift = rail ? (n % 2 ? 0.62 : 1.2) + ((n - 9) % 3) * 0.13 : (n % 3) * -0.13
      return [
        X0 + W * u,
        deck(u) + lift + dy + f * f * (Math.sin(n * 2.4) * 2.6 + 0.8) + Math.sin(t * 1.7 + n * 1.9 + i) * 0.22 * f,
        (rail ? (n % 2 ? -10 : -11.8) : -10.2 - (n % 5) * 0.36) + dz + f * Math.cos(n * 3) * 0.8,
      ]
    }
    c.swarm(
      J * M,
      (q) => q.cyl(key, 0, -0.5, 0, 1, 1, 1, 5),
      (s, t, p) => {
        const n = s % J
        const i = Math.floor(s / J)
        const f = loose((i + 0.5) / M, p)
        if (f >= 1) return [0, -40, 0, 0, 0.001]
        const a = root(n, i, t, p)
        const b = root(n, i + 1, t, p)
        const w = (n > 8 ? 0.085 : 0.16 - (n % 3) * 0.02) * (1 - f * 0.8)
        const l = Math.hypot(b[0] - a[0], b[1] - a[1])
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0, w, (l * 1.08) / w, Math.atan2(a[0] - b[0], b[1] - a[1])]
      },
    )
    // Thin ones tie the rail to the floor, others hang down to the river.
    c.swarm(
      46,
      (q) => q.cyl(key, 0, 0, 0, 1, 1, 1, 5),
      (i, t, p) => {
        const u = (i + 1) / 48
        const g = 1 - clamp01((loose(u, p) * REACH) / 0.05)
        const down = i % 4 === 0
        const h = down ? -(0.9 + (i % 5) * 0.35) : i % 2 ? 0.8 : 1.4
        return [
          X0 + W * u,
          deck(u),
          i % 2 ? -10 : -11.7,
          0,
          0.04 * g + 0.0001,
          (h * g) / 0.04,
          (i % 3) * 0.16 - 0.16 + (down ? Math.sin(t + i) * 0.05 : 0),
        ]
      },
    )
    // Where he has been, it is in leaf at once.
    for (const [n, ink] of [land, hot].entries())
      c.swarm(
        n ? 18 : 34,
        (q) => q.bright().ball(ink, 0, 0, 0, n ? 0.15 : 0.3, n ? 1 : 0.6, 0),
        (i, t, p) => {
          const u = (i + 0.5) / (n ? 18 : 34)
          const f = Math.max(ease(0.02, 0.09, his0(p) - u), ease(0.02, 0.09, u - Math.max(right(p), his0(p))))
          return [
            X0 + W * u,
            deck(u) + (i % 2 ? 0.76 : -0.12) + Math.sin(i * 3) * 0.12,
            -9.75,
            i,
            f * (0.8 + (i % 3) * 0.25) + 0.001,
            1,
            Math.sin(t * 1.3 + i) * 0.1,
          ]
        },
      )
    const fig = (x: number, y: number, z: number, h: number, dir: number) => {
      for (let i = 0; i < 11; i++)
        k.beam(i % 4 ? key : deep, [x + (r() - 0.5) * 4, y - 3.4, z + (r() - 0.5) * 1.6], [x + (r() - 0.5) * 0.7, y + h * 0.62, z], 0.24)
      for (let i = 0; i < 9; i++)
        k.beam(key, [x + dir * i * 0.55, y + h, z + 0.4], [x + dir * (i * 0.55 + 0.2), y + h * 0.25 - r() * 1.5, z + 0.4], 0.032)
      for (let i = 0; i < 9; i++)
        k.ball(i % 2 ? deep : land, x + (r() - 0.5) * 7 + dir, y + h + r() * 2, z + (r() - 0.5) * 2, 2, 0.62, 1, 0.2)
    }
    fig(-5.6, 3, -11, 5.4, 1)
    fig(15.4, 3, -11, 5, -1)
    c.move(
      (q) => {
        person(q, 0, 0, 0, hot, null, 1.05)
        q.cut(
          land,
          0,
          0.95,
          0.1,
          [
            [-0.5, 0],
            [0.5, 0],
            [0.66, 0.7],
            [0.3, 1.25],
            [-0.3, 1.25],
            [-0.66, 0.7],
          ],
          0.2,
        )
      },
      (m, t, p) => {
        // Somebody on the other side is waiting for it as well.
        const over = ease(0.5, 0.95, p)
        const u = 1.05 - over * 0.6
        m.position.set(X0 + W * u, deck(Math.min(1, u)) + 0.12 + Math.abs(Math.sin(t * 3)) * 0.1, -11.6)
        m.rotation.y = Math.PI
      },
    )
    c.inst(
      (q) => q.ball(land, 0, 0.2, 0, 1, 0.65, 1).ball(key, 0.7, 0.1, 0.3, 0.7, 0.7, 0),
      spread(30, c.rnd, -32, 32, -4, -9.4, -1.8, 0.5, 1.5, not(-12, 24, -8.6, 0)),
    )
    c.inst(
      (q) => {
        for (let i = 0; i < 6; i++)
          q.place(0, 0, 0, i * 1.05, 0.55, 0.5).cut(
            deep,
            0,
            0,
            0,
            [
              [0, 0],
              [1, 0.6],
              [2.2, 0.2],
              [1.2, 0.2],
            ],
            0.03,
            0,
            1,
            0.5,
          )
        q.home()
      },
      [...spread(18, c.rnd, -32, 32, 3, 6, 0, 0.8, 1.5, not(-20, 26, 0, 9)), ...spread(10, c.rnd, -32, 32, -1.6, -2.4, 0, 0.6, 1)],
    )
    steps(k, 'ML', 0.31, 0.42, 1.7)
    steps(k, 'ML', 0.728, 0.85, 1.7)

    // For ten minutes a day it does not rain here. This is what they look like.
    const G = spotX('ML')
    for (const [n, ink] of ([hot, paper, land, deep] as const).entries())
      c.move(
        (q) => q.bright().add(ringG(15.5 - n * 1.05, 14.45 - n * 1.05, 0.1), ink),
        (m, _, p) => {
          const s = ease(0.815 + n * 0.012, 0.88 + n * 0.012, p)
          m.visible = s > 0
          m.position.set(G + 4, -1.5 - (1 - s) * 17, -21 + n * 0.02)
        },
      )
    for (const [i, [x, y, z]] of (
      [
        [-3, 0, 5.4],
        [4, 0, 6.2],
        [10, 0, 4.6],
      ] as const
    ).entries())
      c.move(
        // Everything that was shut opens.
        (q) => {
          for (let j = 0; j < 7; j++)
            q.place(0, 0, 0, 0, 1).cut(
              j % 2 ? hot : paper,
              0,
              1.2,
              j * 0.02,
              soft([
                [0, 0],
                [Math.cos(j * 0.9) * 0.4 - Math.sin(j * 0.9) * 0.24, Math.sin(j * 0.9) * 0.4 + Math.cos(j * 0.9) * 0.24],
                [Math.cos(j * 0.9) * 0.95, Math.sin(j * 0.9) * 0.95],
                [Math.cos(j * 0.9) * 0.4 + Math.sin(j * 0.9) * 0.24, Math.sin(j * 0.9) * 0.4 - Math.cos(j * 0.9) * 0.24],
              ]),
              0.03,
            )
          q.home().ball(key, 0, 1.2, 0.2, 0.2, 1, 1).beam(deep, [0, 0, -0.05], [0, 1.2, -0.05], 0.07)
        },
        (m, t, p) => {
          m.position.set(G + x, y, z)
          m.scale.setScalar(0.001 + ease(0.85 + i * 0.02, 0.88 + i * 0.02, p) * 1.1)
          m.rotation.z = Math.sin(t + i) * 0.06
        },
      )
  },
  // Clipped rows of tea under thin shade trees.
  AS(k, c) {
    c.ground(0, deep)
    path(k)
    // The first row is round; behind it nobody can tell.
    for (const [from, to, fine] of [
      [0, 1, 2],
      [1, 9, 1],
    ] as const)
      c.inst(
        (q) => q.add(bush(1.55, 0.95, 1.3, fine), land),
        Array.from({ length: (to - from) * 22 }, (_, n): [number, number, number, number, number] => {
          const row = from + Math.floor(n / 22)
          const i = n % 22
          return [-31 + i * 2.95 + (row % 2) * 0.7, 0, -4.6 - row * 2.1, 0, 0.95 + ((i * 7 + row * 3) % 5) * 0.035]
        }),
      )
    c.inst(
      (q) => {
        q.beam(key, [0, 0, 0], [0.15, 5.6, 0], 0.09)
          .beam(key, [0.1, 3.6, 0], [1.2, 5.4, 0.2], 0.045)
          .beam(key, [0.1, 4, 0], [-1, 5.7, -0.1], 0.045)
        for (const [x, y, s] of [
          [0.1, 6.1, 1.4],
          [1.4, 5.7, 1],
          [-1.2, 5.9, 1.05],
        ] as const)
          q.ball(land, x, y, 0, s, 0.34, 1, 0.35)
      },
      spread(20, c.rnd, -32, 32, -6, -23, 0, 0.9, 1.35),
    )
    // The pickers know this noise. Down, and wait, and one eye over the bush.
    for (const [n, cloth] of ([hot, paper] as const).entries())
      c.swarm(
        n ? 4 : 5,
        (q) => {
          person(q, 0, 0, 0, cloth, null, 1.05)
          q.turn(
            land,
            0.02,
            0.75,
            -0.34,
            [
              [0.18, 0],
              [0.36, 0.75],
              [0.4, 0.8],
            ],
            8,
          )
        },
        (i, t, p) => {
          const j = i * 2 + n
          const down =
            ease(0.2 + j * 0.004, 0.215 + j * 0.004, p) *
            (1 - ease(0.44, 0.47, p) - ease(0.31 + j * 0.006, 0.33 + j * 0.006, p) * 0.45 * (1 - ease(0.44, 0.47, p)))
          return [
            -6 + j * 2.6,
            0.25 - down * 1.35 + (down < 0.1 ? Math.sin(t * 1.4 + j) * 0.03 : 0),
            -5.7 - (j % 3) * 2.1,
            0,
            1,
            1,
            Math.sin(t * 0.8 + j) * 0.03,
          ]
        },
      )
    // The egrets go first.
    startle(
      c,
      30,
      paper,
      0.85,
      (i) => [-5 + ((i * 7) % 30) * 0.72, 0.95, -4.6 - (i % 5) * 2.1],
      { x: 3.6, y: 6.6, z: -10, r: 7.5, high: 1.5 },
      0.17,
      8,
    )
    // One horn, two tonnes, and an egret that rides for free. It comes at him like a lorry, and stops at the smell of his tea.
    const Z = -2.3
    const S = 1.2
    const beast = (p: number) => {
      const come = 1 - (1 - clamp01((p - 0.155) / 0.125)) ** 1.7
      const sip = ease(0.32, 0.345, p) * (1 - ease(0.415, 0.44, p))
      const go = clamp01((p - 0.465) / 0.1)
      return {
        x: 30 - come * 25.45 - sip * 0.45 + go * 26,
        sip,
        turn: ease(0.452, 0.472, p) * Math.PI,
        there: ease(0.262, 0.285, p) * (1 - ease(0.44, 0.455, p)),
      }
    }
    const heave = (p: number, t: number) => Math.abs(Math.sin(beast(p).x * 1.3)) * 0.2 * (1 - beast(p).there) + Math.sin(t * 1.7) * 0.012
    // A point of the beast, in its own measure, wherever it stands and whichever way it is turned.
    const spot = (p: number, t: number, x: number, y: number, z = 0): P3 => {
      const b = beast(p)
      return [
        b.x + (Math.cos(b.turn) * x + Math.sin(b.turn) * z) * S,
        y * S + heave(p, t),
        Z + (Math.cos(b.turn) * z - Math.sin(b.turn) * x) * S,
      ]
    }
    const shown = (p: number) => p > 0.15 && p < 0.575
    const shade: P3 = [0, -0.76, 0.65]
    const plates: P2[][] = [
      [
        [-1.2, 1.5],
        [-0.72, 1.86],
        [-0.36, 1.82],
        [-0.3, 1.3],
        [-0.42, 0.78],
        [-0.86, 0.62],
        [-1.22, 0.84],
        [-1.32, 1.2],
      ],
      [
        [-0.26, 1.8],
        [0.3, 1.74],
        [0.76, 1.78],
        [0.78, 1.2],
        [0.66, 0.6],
        [0.1, 0.5],
        [-0.32, 0.62],
        [-0.2, 1.25],
      ],
      [
        [0.86, 1.8],
        [1.22, 1.84],
        [1.62, 1.66],
        [1.82, 1.24],
        [1.8, 0.86],
        [1.5, 0.66],
        [0.8, 0.62],
        [0.9, 1.2],
      ],
    ]
    c.move(
      (q) => {
        const body: P2[] = [
          [-1.36, 1.5],
          [-0.72, 1.92],
          [-0.1, 1.84],
          [0.5, 1.8],
          [1.2, 1.9],
          [1.68, 1.7],
          [1.9, 1.25],
          [1.88, 0.8],
          [1.6, 0.56],
          [0.8, 0.46],
          [0, 0.42],
          [-0.8, 0.52],
          [-1.34, 0.74],
          [-1.56, 1.1],
        ]
        // The dark between the plates of its armour is the skin below.
        q.cut(deep, 0, 0, 0, soft(body), 0.86)
        for (const s of [1, -1]) {
          for (const [n, pl] of plates.entries()) {
            const o = soft(pl)
            const low = Math.min(...pl.map(([, y]) => y))
            q.cut(sky, 0, 0, s * 0.45, o, 0.06)
            // The lower third of every plate lies in its own shadow.
            q.light([0, shade[1], s * shade[2]])
              .cut(
                sky,
                0,
                0,
                s * 0.49,
                soft(
                  pl.map(([x, y]): P2 => [x * 0.985 + (n - 1) * 0.016 + 0.004, Math.min(y, low + 0.42 + (x - (pl[0] as P2)[0]) * 0.12)]),
                ),
                0.02,
              )
              .light(null)
          }
          for (let i = 0; i < 15; i++)
            q.ball(land, 1.02 + (i % 5) * 0.15, 1.5 - Math.floor(i / 5) * 0.2 - (i % 2) * 0.08, s * 0.485, 0.03, 1, 0).ball(
              land,
              -1.08 + (i % 5) * 0.15,
              1.5 - Math.floor(i / 5) * 0.2 - (i % 2) * 0.08,
              s * 0.485,
              0.026,
              1,
              0,
            )
        }
        q.beam(deep, [1.86, 1.35, 0], [2.06, 0.86, 0], 0.045).cut(
          key,
          2.06,
          0.6,
          0,
          [
            [-0.07, 0],
            [0.09, 0.02],
            [0.05, 0.3],
            [-0.04, 0.3],
          ],
          0.06,
        )
      },
      (m, t, p) => {
        m.visible = shown(p)
        m.position.set(...spot(p, t, 0, 0))
        m.rotation.y = beast(p).turn
        m.scale.setScalar(S)
      },
    )
    c.move(
      (q) => {
        const head: P2[] = [
          [0.3, 0.34],
          [-0.1, 0.46],
          [-0.42, 0.42],
          [-0.72, 0.16],
          [-1.02, 0.04],
          [-1.3, -0.06],
          [-1.47, -0.3],
          [-1.36, -0.54],
          [-1.02, -0.54],
          [-0.6, -0.6],
          [-0.1, -0.62],
          [0.34, -0.34],
        ]
        q.cut(
          deep,
          0.02,
          -0.03,
          0,
          soft(head).map(([x, y]): P2 => [x * 1.03, y * 1.06]),
          0.5,
        )
        for (const s of [1, -1]) {
          q.cut(sky, 0, 0, s * 0.26, soft(head), 0.05)
            .light([0, shade[1], s * shade[2]])
            .cut(
              sky,
              0,
              0,
              s * 0.29,
              soft([
                [0.3, -0.2],
                [-0.3, -0.26],
                [-0.8, -0.3],
                [-1.3, -0.36],
                [-1.34, -0.52],
                [-1.0, -0.52],
                [-0.6, -0.58],
                [-0.1, -0.6],
                [0.3, -0.36],
              ]),
              0.02,
            )
            .light(null)
            // eye, the fold over it, nostril and mouth
            .cut(
              key,
              -0.6,
              -0.04,
              s * 0.31,
              soft([
                [-0.12, 0.02],
                [0, 0.09],
                [0.12, 0.02],
                [0, -0.06],
              ]),
              0.03,
            )
            .cut(
              paper,
              -0.63,
              0.0,
              s * 0.335,
              [
                [-0.025, 0],
                [0, 0.028],
                [0.025, 0],
                [0, -0.028],
              ],
              0.02,
            )
            .cut(
              deep,
              -0.6,
              0.08,
              s * 0.3,
              [
                [-0.2, 0],
                [0, 0.07],
                [0.2, 0.01],
                [0, 0.11],
              ],
              0.03,
            )
            .cut(
              key,
              -1.3,
              -0.2,
              s * 0.3,
              soft([
                [-0.06, 0],
                [0.02, 0.05],
                [0.07, -0.02],
                [0, -0.05],
              ]),
              0.03,
            )
            .cut(
              deep,
              -1.12,
              -0.42,
              s * 0.3,
              [
                [-0.3, 0.02],
                [0.3, 0.05],
                [0.38, 0.12],
                [0.26, 0.01],
                [-0.28, -0.03],
              ],
              0.03,
            )
            .place(0.0, 0.36, s * 0.2, 0, 1, 0.12)
            .cut(
              sky,
              0,
              0,
              0,
              soft([
                [-0.12, 0],
                [0.12, 0],
                [0.17, 0.26],
                [0.02, 0.5],
                [-0.15, 0.26],
              ]),
              0.07,
            )
            .cut(
              land,
              0,
              0.06,
              s * 0.05,
              soft([
                [-0.06, 0],
                [0.06, 0],
                [0.09, 0.18],
                [0.01, 0.34],
                [-0.08, 0.18],
              ]),
              0.02,
            )
            .home()
        }
        q.cut(
          key,
          -1.18,
          -0.06,
          0,
          [
            [-0.2, 0.0],
            [-0.21, 0.24],
            [-0.12, 0.5],
            [0.06, 0.74],
            [0.02, 0.44],
            [0.08, 0.2],
            [0.18, 0.06],
          ],
          0.2,
        )
      },
      (m, t, p) => {
        const b = beast(p)
        m.visible = shown(p)
        m.position.set(...spot(p, t, -1.28, 1.3))
        m.rotation.set(
          0,
          b.turn,
          0.16 +
            b.there * (0.06 + Math.sin(t * 0.9) * 0.05 * (1 - b.sip)) -
            b.sip * (0.27 + Math.sin(t * 5) * 0.03) +
            Math.sin(b.x * 1.3) * 0.09 * (1 - b.there),
        )
        m.scale.setScalar(S)
      },
    )
    const leg: P2[] = soft([
      [-0.27, 0.16],
      [0.27, 0.16],
      [0.24, -0.3],
      [0.17, -0.62],
      [0.25, -0.84],
      [-0.23, -0.84],
      [-0.17, -0.6],
      [-0.26, -0.26],
    ])
    for (const near of [true, false])
      c.swarm(
        2,
        (q) => {
          q.cut(near ? sky : deep, 0, 0, 0, leg, 0.3)
          if (near)
            q.light(shade)
              .cut(
                sky,
                0,
                0,
                0.16,
                leg.map(([x, y]): P2 => [x * 0.96, Math.min(y, -0.16)]),
                0.02,
              )
              .light(null)
          for (const x of [-0.17, -0.02, 0.13])
            q.cut(
              near ? deep : key,
              x,
              -0.84,
              near ? 0.18 : 0.16,
              [
                [-0.06, 0],
                [0.06, 0],
                [0.04, 0.1],
                [-0.04, 0.1],
              ],
              0.02,
            )
        },
        (i, t, p) => {
          const b = beast(p)
          const phase = b.x * 1.5 + i * Math.PI + (near ? 0 : Math.PI / 2)
          const swing = Math.sin(phase) * 0.5 * (1 - b.there)
          const [x, y, z] = spot(p, t, i ? 1.3 : -0.86, 0.82 + Math.max(0, Math.cos(phase)) * 0.09 * (1 - b.there), near ? 0.28 : -0.28)
          return shown(p) ? [x, y, z, b.turn, S, 1, swing] : [x, -9, z]
        },
      )
    // It sees a better place to sit, and changes its mind when he moves on.
    c.move(
      (q) =>
        q
          .cut(
            paper,
            0,
            0,
            0,
            soft([
              [-0.34, 0.34],
              [0.1, 0.42],
              [0.42, 0.2],
              [0.1, 0.08],
              [-0.2, 0.12],
            ]),
            0.12,
          )
          .beam(paper, [-0.26, 0.3, 0], [-0.4, 0.56, 0], 0.045)
          .beam(paper, [-0.4, 0.56, 0], [-0.34, 0.72, 0], 0.04)
          .ball(paper, -0.37, 0.76, 0, 0.075)
          .cut(
            hot,
            -0.42,
            0.74,
            0,
            [
              [0, -0.03],
              [0, 0.04],
              [-0.22, -0.02],
            ],
            0.04,
          )
          .beam(key, [0.02, 0.12, 0], [0.02, -0.02, 0], 0.018),
      (m, t, p) => {
        const over = ease(0.33, 0.37, p) * (1 - ease(0.445, 0.46, p))
        const [x, y, z] = spot(p, t, 0.4, 1.82)
        const fly = Math.sin(over * Math.PI)
        m.visible = shown(p)
        m.position.set(mix(x, -0.32, over), mix(y, 2.12, over) + fly * 1.1 + Math.abs(Math.sin(t * 2.3)) * 0.015, mix(z, 0, over))
        m.rotation.set(0, over > 0.5 ? Math.PI : beast(p).turn, fly * 0.3)
        m.scale.set(1, 1, 1)
      },
    )
    c.swarm(
      2,
      (q) =>
        q.cut(
          paper,
          0,
          0,
          0,
          soft([
            [0, 0],
            [0.24, 0.5],
            [0.12, 1.15],
            [-0.1, 0.6],
          ]),
          0.03,
        ),
      (i, t, p) => {
        const over = ease(0.33, 0.37, p) * (1 - ease(0.445, 0.46, p))
        const fly = Math.sin(over * Math.PI)
        const [x, y, z] = spot(p, t, 0.44, 2.06)
        if (fly < 0.05) return [x, -9, z]
        return [
          mix(x, -0.28, over),
          mix(y, 2.42, over) + fly * 1.1,
          mix(z, 0, over) + (i ? 0.1 : -0.1),
          0,
          0.9,
          Math.sin(t * 16) * 0.9,
          i ? 0.35 : -0.25,
        ]
      },
    )
    // Cold air, warm breath.
    const puff = cloud(c.rnd, 3, 0.9, 0.42)
    c.swarm(
      4,
      (q) => q.bright().cut(paper, 0, 0, 0, puff, 0.03),
      (i, t, p) => {
        const f = (t * 0.55 - i * 0.09) % 1
        const [x, y, z] = spot(p, t, -2.75, 1.02, 0.3)
        return beast(p).there < 0.9 || f > 0.5 || f < 0
          ? [x, -9, z]
          : [x - f * 1.5 - i * 0.1, y - f * 0.25 + i * 0.05, z, 0, Math.sin(f * T) * (0.5 + i * 0.12) + 0.01]
      },
    )
    // What it leaves behind on its way: dust, and a good deal of tea.
    const dust = cloud(c.rnd, 4, 1.6, 0.8)
    c.swarm(
      26,
      (q) =>
        q
          .bright()
          .cut(paper, 0, 0, 0, dust, 0.05)
          .cut(
            sky,
            0.1,
            0.03,
            -0.1,
            dust.map(([x, y]): P2 => [x * 1.12, y * 1.14]),
            0.04,
          ),
      (i, t, p) => {
        const born = 0.172 + i * 0.0043
        const f = (p - born) / 0.07
        if (f <= 0 || f >= 1) return [0, -9, 0, 0, 0.001]
        // The last of it runs on when the feet have stopped.
        const x = beast(born).x + 1.2 - ease(0.25, 0.28, born) * f * 3.4
        return [
          x + Math.sin(i * 5) * 0.4,
          0.02 + f * 0.7,
          Z + 0.7 + (i % 3) * 0.25,
          0,
          Math.sin(Math.sqrt(f) * Math.PI) * (0.75 + (i % 4) * 0.22) * (1 + Math.sin(t * 2 + i) * 0.04),
        ]
      },
    )
    c.swarm(
      32,
      (q) =>
        q.cut(
          land,
          0,
          0,
          0,
          soft([
            [0, -0.2],
            [0.1, 0],
            [0, 0.24],
            [-0.1, 0],
          ]),
          0.02,
        ),
      (i, t, p) => {
        const born = 0.175 + (i % 24) * 0.0044
        const f = (p - born) / 0.12
        if (f <= 0 || f >= 1) return [0, -9, 0, 0, 0.001]
        const side = ((i * 0.618) % 1) * 2 - 1
        return [
          beast(born).x + side * 2.4 * f,
          0.8 + (5.5 + (i % 5) * 1.3) * f - (6.2 + (i % 5) * 1.3) * f * f + Math.sin(t * 3 + i) * 0.08,
          Z - 0.8 + (i % 4) * 0.6,
          i + f * 8,
          1.3,
          1,
          i + f * 11 + Math.sin(t * 2 + i) * 0.3,
        ]
      },
    )
    // A clay cup, as from every stall along the line.
    const cup = (p: number): P3 => {
      const up = ease(0.27, 0.31, p) * (1 - ease(0.4, 0.44, p))
      const x = (Math.min(0, p < 0.1 ? p * 4.7 - 0.5 : -0.03 + (p - 0.1) * 0.3) + Math.max(0, p - 0.455) * 2.22) * 64
      return [x + 0.44 + up * 0.36, 0.98 + up * 0.38, 0.32]
    }
    c.move(
      (q) => q.cyl(hot, 0, 0, 0, 0.17, 0.11, 0.3, 9).cyl(paper, 0, 0.29, 0, 0.18, 0.18, 0.04, 9).cyl(key, 0, 0.33, 0, 0.13, 0.13, 0.01, 9),
      (m, t, p) => {
        m.visible = p > 0.02 && p < 0.5
        m.position.set(...cup(p))
        m.rotation.z = beast(p).sip * (0.3 + Math.sin(t * 5) * 0.06)
      },
    )
    c.swarm(
      6,
      (q) => q.bright().ball(paper, 0, 0, 0, 0.12, 1.25, 1),
      (i, t, p) => {
        const f = (t * 0.4 + i / 6) % 1
        const [x, y, z] = cup(p)
        const on = ease(0.27, 0.3, p) * (1 - ease(0.4, 0.42, p))
        return [x + Math.sin(i * 2 + f * 5) * 0.12, y + 0.4 + f * 1.1, z, 0, 0.001 + Math.sin(f * Math.PI) * (0.6 + f) * on]
      },
    )
    front(c, 12, key, 0.9)

    // The big one has gone. The small one has not understood that, and thinks he is its mother.
    const calfX = (p: number) => (walkAt('AS', p) - 0.5) * 64 + 3.3 - (1 - ease(0.82, 0.89, p)) * 16
    const CALF = soft(
      [
        [-1.15, 0.75],
        [-1.1, 1.3],
        [-0.5, 1.52],
        [0.2, 1.4],
        [0.62, 1.6],
        [0.86, 1.36],
        [1.3, 1.1],
        [1.62, 1.12],
        [1.7, 0.86],
        [1.4, 0.66],
        [0.9, 0.7],
        [0.5, 0.5],
        [-0.8, 0.48],
      ],
      3,
    )
    c.move(
      (q) => {
        q.cut(sky, 0, 0, 0, CALF, 0.95)
          .cut(
            deep,
            0,
            0,
            0.5,
            [
              [-0.42, 1.44],
              [-0.36, 1.45],
              [-0.4, 0.62],
              [-0.48, 0.62],
            ],
            0.05,
          )
          .cut(
            deep,
            0,
            0,
            0.5,
            [
              [0.36, 1.42],
              [0.44, 1.42],
              [0.48, 0.64],
              [0.4, 0.64],
            ],
            0.05,
          )
          .ball(key, 1.12, 1.06, 0.48, 0.075, 1, 1)
          .cone(key, 1.5, 1.06, 0, 0.13, 0.42, 6)
          .cut(
            hot,
            0.6,
            1.42,
            0.3,
            soft([
              [-0.16, 0],
              [0.16, 0],
              [0.1, 0.46],
              [-0.1, 0.44],
            ]),
            0.08,
          )
          .beam(deep, [-1.1, 1.2, 0], [-1.42, 0.72, 0], 0.05)
          // The egret has changed horses.
          .place(-0.45, 1.5, 0, 0, 0.62)
          .cut(
            paper,
            0,
            0,
            0,
            soft([
              [-0.7, 0.5],
              [-0.1, 0.25],
              [0.35, 0.5],
              [0.3, 1],
              [0.55, 1.25],
              [0.9, 1.2],
              [0.5, 1.42],
              [0.15, 1.2],
              [0.05, 0.8],
            ]),
            0.12,
          )
          .beam(key, [0, 0, 0], [0, 0.35, 0], 0.05)
          .home()
      },
      (m, t, p) => {
        const x = calfX(p)
        m.visible = p > 0.78
        m.position.set(x, Math.abs(Math.sin(x * 2.2)) * 0.2, 1.7)
        m.rotation.z = Math.sin(x * 2.2) * 0.06 + Math.sin(t * 1.6) * 0.015
        m.scale.setScalar(1.05)
      },
    )
    c.swarm(
      4,
      (q) => q.cyl(sky, 0, -0.62, 0, 0.17, 0.2, 0.62, 7).cyl(deep, 0, -0.66, 0, 0.21, 0.21, 0.12, 7),
      (i, _, p) => {
        const x = calfX(p)
        return [
          x + (i % 2 ? 0.45 : -0.72),
          0.68 + Math.abs(Math.sin(x * 2.2)) * 0.2,
          1.7 + (i > 1 ? 0.3 : -0.3),
          0,
          p > 0.78 ? 1.05 : 0.001,
          1,
          Math.sin(x * 2.2 + i * 1.6) * 0.45,
        ]
      },
    )
  },
  // Terraces, pinewood houses, a hanging bridge. The sun gets here first.
  AR(k, c) {
    c.ground(0, land)
    path(k)
    // The first light in the country does not come by itself. It hangs on a rope behind the ridge,
    // three farmers have been pulling since four, and it takes one more pair of hands.
    const [PX, PY, PZ] = [4.4, 13.2, -20]
    const R = 3.3
    /** How far it is up, 0..1: in five heaves, with a breath after each. */
    const up = (p: number) => {
      const f = clamp01((p - 0.255) / 0.18) * 5
      const n = Math.min(4, Math.floor(f))
      return (n + ease(0.1, 0.8, f - n)) / 5
    }
    const sunY = (p: number) => mix(-1.6, 8.4, up(p))
    const held = (p: number) => ease(0.235, 0.26, p) * (1 - ease(0.45, 0.47, p))
    c.glow(PX, 5, PZ + 2, (p) => 5 + up(p) * 34)

    // Far ridges, low enough to leave the sky to the sun.
    for (let i = 0; i < 5; i++)
      k.cut(
        i % 2 ? land : deep,
        0,
        0,
        -17.6 - (4 - i) * 3.4,
        soft(
          [
            [-34, -0.4],
            [-34, 3 + i * -0.2],
            [-24, 4.2 - i * 0.5],
            [-14, 2.8 - i * 0.3],
            [-5, 3.6 - i * 0.45],
            [4, 2.2 - i * 0.2],
            [13, 3.4 - i * 0.4],
            [22, 2.6 - i * 0.2],
            [34, 4.4 - i * 0.5],
            [34, -0.4],
          ],
          4,
        ),
        1,
      )
    c.move(
      (q) => {
        q.bright().add(new CircleGeometry(R, 40), hot)
        // the knot
        q.beam(key, [-0.5, R - 0.35, 0.1], [0, R + 0.5, 0.1], 0.07).beam(key, [0.5, R - 0.35, 0.1], [0, R + 0.5, 0.1], 0.07)
      },
      (m, _, p) => m.position.set(PX, sunY(p), PZ),
    )
    // Once it is up it shines.
    c.move(
      (q) => {
        q.light([0, 0, 1])
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * T
          const [w, r1] = [0.055, i % 2 ? R * 1.42 : R * 1.75]
          q.add(
            flatOf([
              [Math.cos(a - w) * R * 1.16, Math.sin(a - w) * R * 1.16],
              [Math.cos(a + w) * R * 1.16, Math.sin(a + w) * R * 1.16],
              [Math.cos(a) * r1, Math.sin(a) * r1],
            ]),
            hot,
          )
        }
      },
      (m, t, p) => {
        const on = ease(0.425, 0.46, p)
        m.visible = on > 0.01
        m.position.set(PX, sunY(p), PZ - 0.3)
        m.scale.setScalar(0.6 + on * 0.4)
        m.rotation.z = t * 0.08
      },
    )
    k.beam(key, [PX, 0, PZ - 0.6], [PX, PY, PZ - 0.6], 0.13).beam(key, [PX - 0.7, PY - 0.35, PZ - 0.5], [PX + 0.7, PY - 0.1, PZ - 0.5], 0.1)

    // The rope: sun, top of the pole, his hands, theirs. When the work is done it is tied to a peg.
    const HIS: P3 = [0.42, 1.66, 0.34]
    const PEG: P3 = [-1.05, 0.25, -0.9]
    const THEIRS: P3 = [-0.72, 1.12, -0.7]
    const grip = (p: number): P3 => {
      const done = ease(0.45, 0.48, p)
      const h = held(p)
      return [0, 1, 2].map((n) => mix(mix(THEIRS[n] as number, HIS[n] as number, h), PEG[n] as number, done)) as P3
    }
    const rope = (r: number, a: (p: number) => P3, b: (p: number) => P3) =>
      c.move(
        (q) => q.cyl(key, 0, 0, 0, 1, 1, 1, 5),
        (m, _, p) => {
          const [A, B] = [a(p), b(p)]
          const d = new Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2])
          const l = Math.max(0.01, d.length())
          m.position.set(...A)
          m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.divideScalar(l))
          m.scale.set(r, l, r)
        },
      )
    rope(
      0.07,
      (p) => [PX, sunY(p) + R + 0.4, PZ + 0.1],
      () => [PX, PY - 0.2, PZ - 0.3],
    )
    rope(0.045, grip, () => [PX, PY - 0.2, PZ - 0.3])
    rope(0.045, (p) => (p < 0.46 ? [-4.6, 0.7, -0.75] : PEG), grip)
    k.box(key, PEG[0], 0, PEG[2], 0.14, 0.5, 0.14, 0, 0.3)
    // The farmers lean on it as long as it is heavy. Then they throw up their arms.
    for (const [i, cloth] of ([hot, paper, hot] as const).entries()) {
      const [x, z] = [-1.55 - i * 1.3, -0.75]
      c.move(
        (q) =>
          q
            .cyl(cloth, 0, 0, 0, 0.2, 0.34, 1.2, 8)
            .box(key, 0, 0.62, 0, 0.5, 0.1, 0.5)
            .cyl(cloth, 0, 1.15, 0, 0.1, 0.22, 0.24, 8)
            .ball(key, 0, 1.56, 0, 0.18)
            .cone(land, 0, 1.64, 0, 0.42, 0.26, 9),
        (m, t, p) => {
          const pull = 1 - ease(0.44, 0.46, p)
          m.position.set(x, (1 - pull) * Math.abs(Math.sin(t * 5 + i)) * 0.25, z)
          m.rotation.z = pull * (0.3 + Math.sin(t * 2.2) * 0.07)
        },
      )
      c.move(
        (q) => q.beam(key, [0, 0, 0.16], [0.82, 0, 0.1], 0.06).beam(key, [0, 0, -0.16], [0.82, 0, 0.02], 0.06),
        (m, t, p) => {
          const cheer = ease(0.44, 0.46, p)
          m.position.set(x - 0.3 * (1 - cheer), 1.12 + cheer * 0.1 + cheer * Math.abs(Math.sin(t * 5 + i)) * 0.25, z)
          m.rotation.z = cheer * (1.25 + Math.sin(t * 5 + i) * 0.2)
        },
      )
    }

    const apatani = (x: number, z: number, s: number, ry = 0) => {
      k.place(x, 0, z, ry, s)
      for (const [a, b] of [
        [-1.8, 1],
        [0, 1],
        [1.8, 1],
        [-1.8, -1],
        [0, -1],
        [1.8, -1],
      ] as const)
        k.cyl(key, a, 0, b, 0.09, 0.11, 1, 5)
      k.box(land, 0, 0.95, 0, 4.8, 0.14, 3)
        .box(deep, -0.3, 1.1, 0, 3.8, 1.35, 2.3)
        .roof(key, -0.3, 2.35, 0, 4.2, 1.5, 2.6, 0.4)
        .box(hot, -0.4, 1.1, 1.17, 0.65, 1.1, 0.05)
        .home()
    }
    apatani(-12, -11, 1.15, 0.1)
    apatani(-19.5, -13.4, 1.1)
    apatani(-27, -11.6, 1.2)
    apatani(15.4, -11.4, 1.25, -0.1)
    apatani(22.4, -13.6, 1.15)
    apatani(29, -11.2, 1.1, -0.15)
    // Pines on the ridges either side. None stands in front of the light, none behind the words.
    c.inst(
      (q) => pine(q, 0, 0, 0, 4.4),
      spread(34, c.rnd, -32, 32, -15, -30, 1.2, 0.7, 1.25, (x, z) => x > -10 - z * 0.1 - 6 && x < 13 - z * 0.25),
    )
    c.inst(
      (q) => {
        for (let i = 0; i < 4; i++)
          q.cut(
            hot,
            (i - 1.5) * 0.2,
            0,
            0,
            [
              [-0.04, 0],
              [0.04, 0],
              [0.1 - i * 0.06, 0.5],
            ],
            0.03,
            0,
            1,
            0.5,
          )
      },
      spread(46, c.rnd, 10, 32, -6, -9),
    )
    // Fish live between the rice here. They jump when the light comes.
    c.swarm(
      11,
      (q) =>
        q
          .bright()
          .add(
            flatOf(
              soft([
                [-0.5, 0.02],
                [-0.1, 0.24],
                [0.42, 0.16],
                [0.66, 0],
                [0.42, -0.14],
                [-0.1, -0.2],
              ]),
            ),
            paper,
          )
          .add(
            flatOf([
              [-0.4, 0.02],
              [-0.86, 0.3],
              [-0.72, 0],
              [-0.86, -0.28],
            ]),
            paper,
          )
          .add(new CircleGeometry(0.05, 7), key, at(0.42, 0.05, 0.02)),
      (i, t, p) => {
        const f = ((t * 0.4 + i * 0.618) % 1) * 1.7
        if (p < 0.44 || f >= 1) return [0, -9, 0, 0, 0.001]
        return [-7 + i * 3.7 + f * 2.2, -0.1 + Math.sin(f * Math.PI) * 1.7, -2.6 - ((i * 1.7) % 3.4), 0, 0.9, 1, (0.5 - f) * 1.9]
      },
    )
    c.move(
      (q) => {
        q.bright()
        for (let j = 0; j < 7; j++) q.ball(paper, j * 3.4 - 10, Math.sin(j * 2) * 0.2, 0, 2.1, 0.2)
      },
      (m, t) => m.position.set(3 + Math.sin(t * 0.06) * 4, 1.2, -16),
    )
    front(c, 12, key, 0.8)

    // Now that there is light, the fish have seen that there is a sky.
    const G = spotX('AR')
    c.swarm(
      22,
      (q) =>
        q
          .bright()
          .cut(
            hot,
            0,
            0,
            0,
            soft(
              [
                [-1.15, 0.4],
                [-0.75, 0],
                [-1.15, -0.4],
                [-0.4, -0.16],
                [0.2, -0.32],
                [0.8, 0],
                [0.2, 0.34],
                [-0.4, 0.16],
              ],
              2,
            ),
            0.14,
          )
          .ball(paper, 0.46, 0.07, 0.09, 0.09, 1, 0)
          .cut(
            paper,
            0,
            0.02,
            0.09,
            [
              [-0.3, 0.1],
              [0.2, 0.18],
              [0.2, -0.16],
              [-0.3, -0.1],
            ],
            0.02,
          ),
      (i, t, p) => {
        const f = (t * 0.36 + i * 0.41) % 1
        const a = clamp01(f / 0.6)
        const on = ease(0.82 + (i % 8) * 0.006, 0.84 + (i % 8) * 0.006, p)
        return [
          G - 10 + ((i * 0.618) % 1) * 27 + a * 2,
          Math.sin(a * Math.PI) * (2 + (i % 4) * 0.7) * on - 0.4,
          i % 3 ? -3 - (i % 6) * 1.2 : 3 + (i % 5) * 0.8,
          0,
          on > 0 && f < 0.6 ? (i % 3 ? 0.95 : 0.7) : 0.001,
          1,
          1 - a * 2,
        ]
      },
    )
  },
  // Dusk on the ridge: crossed horns on the gables, a log drum, a fire.
  NL(k, c) {
    // One log, hollowed out, as long as a bus: when it is struck the whole village leaves the ground.
    const [FX, FZ] = [3.6, -10.4]
    c.glow(FX - 0.6, 2.2, FZ + 4.6, 26)
    c.ground(0, deep)
    path(k, sky)
    const jump = (t: number, p: number, late = 0) => {
      const [hop] = beatOf(t - late, p)
      return hop * (0.35 + ease(0.23, 0.42, p) * 1.75 - ease(0.47, 0.52, p) * 1.3)
    }
    // Trodden earth, pale in the firelight.
    k.place(FX, 0, -5.4, 0, [13, 1, 6.6]).cyl(land, 0, 0, 0, 1, 1, 0.03, 36).home()
    k.place(FX, 0, -5.4, 0, [11.4, 1, 5.4]).cyl(sky, 0, 0.02, 0, 1, 1, 0.03, 36).home()

    // The light of the fire on the smoke: whoever stands before it is a clean dark shape.
    const blaze = (r: number, n: number, w: number): P2[] =>
      Array.from({ length: n * 2 }, (_, i): P2 => {
        const a = (i / (n * 2)) * T
        const q = i % 2 ? r : r * w
        return [Math.cos(a) * q, Math.sin(a) * q]
      })
    for (const [n, [ink, r]] of (
      [
        [hot, 8],
        [land, 7],
        [sky, 5.6],
      ] as const
    ).entries())
      c.move(
        (q) => q.bright().add(flatOf(soft(blaze(r, 22 - n * 3, 0.93), 2)), ink),
        (m, t, p) => {
          m.position.set(FX, 2.6, FZ - 1 + n * 0.12)
          m.rotation.z = Math.sin(t * 0.4 + n) * 0.1
          m.scale.setScalar(0.86 + jump(t, p) * 0.09 + Math.sin(t * 3 + n) * 0.012)
        },
      )
    // Fire is not cones: long torn tongues, each bending its own way.
    const TONGUE: P2[] = soft(
      [
        [-0.5, 0],
        [0.5, 0],
        [0.62, 0.7],
        [0.3, 1.3],
        [0.42, 1.9],
        [0.04, 2.9],
        [-0.02, 1.9],
        [-0.36, 1.5],
        [-0.64, 0.7],
      ],
      3,
    )
    for (const [ink, n, w, h, z] of [
      [hot, 7, 1.15, 1.5, 0],
      [land, 6, 0.86, 1.12, 0.14],
      [paper, 5, 0.6, 0.76, 0.28],
    ] as const)
      c.swarm(
        n,
        (q) => q.bright().add(flatOf(TONGUE), ink),
        (i, t, p) => {
          const u = (i / (n - 1)) * 2 - 1
          const lick = 0.75 + Math.abs(Math.sin(t * (3.1 + (i % 3)) + i * 1.9)) * 0.4 + jump(t, p) * 0.34
          return [
            FX + u * 1.5 * w,
            0.35,
            FZ + z + 0.3,
            0,
            w * 1.7,
            (h / w / 1.7) * lick * (1.15 - u * u * 0.55),
            Math.sin(t * 2.4 + i) * 0.1 - u * 0.12,
          ]
        },
      )
    for (let i = 0; i < 6; i++)
      k.beam(
        key,
        [FX + Math.cos(i * 1.05) * 2, 0.05, FZ + 0.6 + Math.sin(i * 1.05) * 0.8],
        [FX - Math.cos(i * 1.05) * 0.5, 0.8, FZ + 0.5],
        0.15,
      )
    // Sparks go up with every blow.
    c.swarm(
      40,
      (q) => q.bright().add(new CircleGeometry(0.09, 6), hot),
      (i, t) => {
        const f = (t * (0.16 + (i % 5) * 0.03) + i * 0.618) % 1
        return [FX + Math.sin(i * 7 + f * 3) * (0.8 + f * 3), 1.5 + f * 9, FZ + 0.5, 0, 1.3 * (1 - f)]
      },
    )

    const stroke = (q: Kit, ink: Ink, pts: P2[], w: number, z = 0) => {
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]] as [P2, P2]
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        const [nx, ny] = [(-(b[1] - a[1]) / l) * w * 0.5, ((b[0] - a[0]) / l) * w * 0.5]
        q.add(
          flatOf([
            [a[0] + nx, a[1] + ny],
            [b[0] + nx, b[1] + ny],
            [b[0] - nx, b[1] - ny],
            [a[0] - nx, a[1] - ny],
          ]),
          ink,
          at(0, 0, z),
        )
      }
    }
    /** A round of hornbill feathers: white, with one black band. */
    const crown = (q: Kit, y: number, s: number) => {
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.02 + (i / 8) * 0.96)
        const [cs, sn] = [Math.cos(a), Math.sin(a)]
        stroke(
          q,
          paper,
          [
            [cs * 0.16 * s, y + sn * 0.16 * s],
            [cs * 0.74 * s, y + sn * 0.74 * s],
          ],
          0.17 * s,
          -0.04 - i * 0.002,
        )
        stroke(
          q,
          key,
          [
            [cs * 0.5 * s, y + sn * 0.5 * s],
            [cs * 0.58 * s, y + sn * 0.58 * s],
          ],
          0.18 * s,
          -0.02,
        )
      }
      q.add(new CircleGeometry(0.2 * s, 14), key, at(0, y, 0)).add(
        flatOf([
          [-0.22 * s, y + 0.05],
          [0.22 * s, y + 0.05],
          [0.2 * s, y + 0.16],
          [-0.2 * s, y + 0.16],
        ]),
        hot,
        at(0, 0, 0.02),
      )
    }
    // Feet well off the ground, knees up, spears high.
    for (const f of [0, 1])
      c.swarm(
        5,
        (q) => {
          q.light([0, 0, 1])
          const m = f ? -1 : 1
          stroke(
            q,
            key,
            [
              [0.1, 0.86],
              [0.5 * m, 0.74],
              [0.34 * m, 0.22],
            ],
            0.2,
          )
          stroke(
            q,
            key,
            [
              [-0.1, 0.86],
              [-0.2 * m, 0.42],
              [-0.62 * m, 0.3],
            ],
            0.2,
          )
          for (const [x, y] of [
            [0.34 * m, 0.34],
            [-0.52 * m, 0.33],
          ] as const)
            stroke(
              q,
              paper,
              [
                [x, y - 0.1],
                [x, y + 0.1],
              ],
              0.23,
              0.02,
            )
          q.add(
            flatOf([
              [-0.3, 1.52],
              [0.3, 1.52],
              [0.2, 1.05],
              [0.3, 0.72],
              [-0.3, 0.72],
              [-0.2, 1.05],
            ]),
            key,
          )
            .add(
              flatOf([
                [-0.3, 1.52],
                [-0.12, 1.52],
                [0.26, 0.98],
                [0.18, 0.86],
              ]),
              hot,
              at(0, 0, 0.02),
            )
            .add(
              flatOf([
                [-0.3, 0.94],
                [0.3, 0.94],
                [0.34, 0.68],
                [-0.34, 0.68],
              ]),
              hot,
              at(0, 0, 0.02),
            )
          stroke(
            q,
            key,
            [
              [-0.26, 1.44],
              [-0.62, 1.6],
              [-0.66, 2.08],
            ],
            0.15,
          )
          stroke(
            q,
            key,
            [
              [0.26, 1.44],
              [0.62, 1.58],
              [0.7, 2.02],
            ],
            0.15,
          )
          stroke(
            q,
            key,
            [
              [0.7 * m, 0.95],
              [0.7 * m, 3],
            ],
            0.06,
          )
          stroke(
            q,
            paper,
            [
              [0.7 * m, 2.8],
              [0.7 * m, 3.25],
            ],
            0.14,
            0.01,
          )
          crown(q, 1.82, 1)
        },
        (i, t, p) => {
          const n = i * 2 + f
          return [
            -4.6 + n * 1.78,
            0.1 + jump(t, p, (n % 3) * 0.05) * (1 + (n % 4) * 0.13),
            -5.6 - (n % 2) * 0.8,
            0,
            1.08,
            1,
            Math.sin(t * 2 + n) * 0.06,
          ]
        },
      )

    // The drum. A buffalo's head at one end, and four men who know what they are doing.
    const Z = -1.35
    c.move(
      (q) => {
        const log = (ink: Ink, r: number, x0: number, l: number) =>
          q.add(new CylinderGeometry(r, r, l, 14).rotateZ(Math.PI / 2), ink, at(x0 + l / 2, 1.02, 0))
        log(land, 0.72, 1.05, 7.4)
        for (const x of [1.05, 2.9, 4.75, 6.6, 8.2]) log(hot, 0.76, x, 0.26)
        for (let i = 0; i < 12; i++)
          q.cut(
            i % 2 ? key : paper,
            1.72 + i * 0.56,
            1.02,
            0.74,
            [
              [-0.16, 0],
              [0, -0.24],
              [0.16, 0],
              [0, 0.24],
            ],
            0.04,
          )
        q.box(key, 4.6, 1.7, 0, 6.2, 0.07, 0.2)
        for (const x of [1.9, 7.4]) q.box(key, x, 0, 0, 0.42, 0.5, 1.5)
        q.cut(
          land,
          8.95,
          0.62,
          0.1,
          soft([
            [-0.6, 0],
            [-0.6, 0.86],
            [0.1, 1],
            [0.72, 0.3],
            [0.86, -0.12],
            [0.5, -0.24],
            [0.1, -0.02],
          ]),
          0.7,
        )
        for (const m of [-1, 1])
          q.cut(
            paper,
            8.85,
            1.5,
            0.1 + m * 0.3,
            soft([
              [-0.1, 0],
              [0.14, 0],
              [0.5, 0.42],
              [0.36, 1.05],
              [0.24, 0.5],
            ]),
            0.1,
          )
        q.ball(key, 9.2, 1.22, 0.48, 0.08)
      },
      (m, t, p) => m.position.set(0, jump(t, p) * 0.06, Z),
    )
    c.swarm(
      4,
      (q) => {
        q.cyl(hot, 0, 0, 0, 0.24, 0.32, 1.35, 8).box(key, 0, 0.72, 0, 0.62, 0.12, 0.62).box(paper, 0, 0.98, 0, 0.58, 0.07, 0.58)
        q.light([0, 0, 1])
        crown(q, 1.62, 0.86)
      },
      (i, t, p) => [2.5 + i * 1.65, 0.45 + jump(t, p, 0.03) * 0.5, Z - 1.25, 0, 1.05],
    )
    c.swarm(
      8,
      (q) => q.beam(key, [0, 0, 0], [0.62, 0, 0], 0.075).beam(land, [0.5, 0, 0], [1.05, 0, 0], 0.085),
      (i, t, p) => {
        const [hop, arm] = beatOf(t - 0.03, p)
        const n = i >> 1
        return [
          2.5 + n * 1.65 + (i % 2 ? 0.24 : -0.24),
          1.72 + hop * 0.5 * ease(0.2, 0.42, p),
          Z - 0.95,
          0,
          0.9,
          1,
          (i % 2 ? 0 : Math.PI) + (i % 2 ? 1 : -1) * (-0.35 + arm * 1.7),
        ]
      },
    )
    // Not even the pigs are asked.
    for (const [i, x] of [-2.2, 11.4].entries())
      c.move(
        (q) => {
          q.ball(key, 0, 0.62, 0, 0.62, 0.68, 2).ball(key, 0.62, 0.66, 0, 0.32, 0.9, 1).cyl(hot, 0.92, 0.5, 0, 0.13, 0.13, 0.24, 8)
          for (const a of [-0.34, 0.3]) q.box(key, a, 0, 0.16, 0.13, 0.4, 0.13).box(key, a, 0, -0.16, 0.13, 0.4, 0.13)
          q.cone(key, 0.5, 0.9, 0.14, 0.12, 0.28, 4)
        },
        (m, t, p) => {
          const h = jump(t, p, 0.08)
          m.position.set(x, h * 0.75, -2.5)
          m.rotation.z = h * 0.16 * (i ? -1 : 1)
        },
      )

    // Two great houses with crossed horns, dark against the evening. Their roofs know the drum as well.
    for (const [x, z, s] of [
      [13.6, -15, 1.25],
      [-10.4, -15.4, 1.2],
    ] as const)
      c.move(
        (q) => {
          q.place(0, 0, 0, 0, s)
            .cut(
              key,
              0,
              0,
              0,
              [
                [-4.3, 0.9],
                [-3.4, 0.9],
                [-3.4, 0],
                [3.4, 0],
                [3.4, 0.9],
                [4.3, 0.9],
                [0, 7.4],
              ],
              4,
            )
            .cut(
              deep,
              0,
              0,
              2.02,
              [
                [-3, 0],
                [3, 0],
                [3, 1.7],
                [0, 6],
                [-3, 1.7],
              ],
              0.1,
            )
            .cut(
              paper,
              0,
              6.5,
              2.2,
              [
                [-0.12, 0],
                [-1.9, 2.3],
                [-1.6, 2.35],
                [0.12, 0.35],
                [1.6, 2.35],
                [1.9, 2.3],
                [0.12, 0],
              ],
              0.14,
            )
            .box(hot, 0, 0, 2.1, 1.5, 2, 0.06)
          for (let i = 0; i < 5; i++) q.box(i % 2 ? hot : paper, -1.6 + i * 0.8, 2.5, 2.1, 0.42, 0.42, 0.04, 0, Math.PI / 4)
          q.home()
        },
        (m, t, p) => m.position.set(x, jump(t, p, 0.1) * 0.12, z),
      )
    c.inst(
      (q) =>
        q
          .box(deep, 0, 0, 0, 2.2, 1.3, 1.6)
          .roof(key, 0, 1.3, 0, 2.2, 0.9, 1.6)
          .box(hot, 0.4, 0.5, 0.82, 0.4, 0.4, 0.04)
          .box(hot, -0.5, 0.5, 0.82, 0.36, 0.4, 0.04),
      [-31, -26, -21, 20.5, 24.4, 28.4, 31].map((x, i): [number, number, number, number, number] => [x, 0, -12.5 - (i % 3) * 1.8, 0, 1.25]),
    )
    c.inst(
      (q) => pine(q, 0, 0, 0, 5.6, false, key),
      spread(26, c.rnd, -32, 32, -18, -26, 0, 0.8, 1.4, (x) => x > -6 && x < 11),
    )
    // Whoever heard it in the next village is on the way already, with a torch.
    c.swarm(
      9,
      (q) => {
        person(q, 0, 0, 0, hot, null, 1.1)
        q.beam(key, [-0.2, 1, 0.1], [-0.55, 1.9, 0.1], 0.05).bright()
        q.add(new CircleGeometry(0.62, 14), land, at(-0.58, 2.2, 0.02)).add(
          flatOf(TONGUE.map(([x, y]): P2 => [x * 0.42, y * 0.34])),
          paper,
          at(-0.58, 1.86, 0.12),
        )
      },
      (i, t, p) => [
        14.4 + i * 2.05 - ease(0.45, 0.95, p) * 3 - ((t * 0.12) % 0.5),
        Math.abs(Math.sin(t * 3 + i * 1.3)) * 0.07,
        -2.6 - (i % 2) * 0.9,
        0,
        0.95 + (i % 3) * 0.05,
      ],
    )

    // The one they are named after comes to see who is making that noise, straight through the smoke.
    const G = spotX('NL')
    for (const n of [0, 1])
      c.move(
        (q) => {
          q.cut(
            key,
            0,
            0,
            0,
            soft(
              [
                [-3.4, 0.35],
                [-3.5, -0.25],
                [-1.4, -0.2],
                [0.4, -0.45],
                [1.6, -0.1],
                [2.2, 0.35],
                [1.6, 0.6],
                [0, 0.45],
              ],
              3,
            ),
            0.4,
          )
            .bright()
            .box(paper, -3.1, 0.04, 0.05, 0.34, 0.6, 0.42)
            .cut(
              hot,
              0,
              0,
              0,
              soft([
                [1.9, 0.5],
                [2.6, 0.62],
                [3.6, 0.05],
                [3.4, -0.02],
                [2, 0.05],
              ]),
              0.3,
            )
            .cut(
              paper,
              0,
              0,
              0,
              soft([
                [1.7, 0.62],
                [2.1, 1],
                [2.9, 0.86],
                [2.5, 0.58],
              ]),
              0.34,
            )
            .ball(paper, 1.85, 0.4, 0.2, 0.09, 1, 0)
        },
        (m, t, p) => {
          const s = (p - 0.8 - n * 0.03) * 210
          m.visible = s > 0
          m.position.set(G - 22 + s, 10.4 - n * 1.8 + Math.sin(t * 5 + n) * 0.2, -9 - n * 2)
          m.scale.setScalar(1.15 - n * 0.2)
        },
      )
    c.swarm(
      4,
      (q) =>
        q
          .cut(
            key,
            0,
            0,
            0,
            soft([
              [-0.6, 0],
              [0.8, 0],
              [0.5, 1.6],
              [-0.5, 3],
              [-1.6, 3.2],
              [-1.2, 1.6],
            ]),
            0.08,
          )
          .bright()
          .cut(
            paper,
            0,
            0,
            0.05,
            [
              [-1.1, 1.9],
              [0.2, 1.9],
              [0, 2.2],
              [-1.15, 2.2],
            ],
            0.05,
          ),
      (i, t, p) => {
        const n = i >> 1
        const s = (p - 0.8 - n * 0.03) * 210
        const f = Math.sin(t * 5 + n)
        return [
          G - 22 + s,
          10.6 - n * 1.8 + f * 0.2,
          (i % 2 ? -8.8 : -9.3) - n * 2,
          0,
          s > 0 ? 1.15 - n * 0.2 : 0.001,
          (i % 2 ? 1 : 0.7) * f + 0.05,
          0,
        ]
      },
    )
  },
  // Round islands that drift, thin boats, pink light.
  MN(k, c) {
    c.ground(-0.15, sky)
    c.ride()
    // Behind the shore the valley is dry land, wider than the hills from the satellites, or the lake would shine above them.
    k.box(land, 0, -0.15, -2531, 9000, 0.06, 5000)
    for (const [z, h, ink] of [
      [-172, 15, deep],
      [-160, 7, land],
    ] as const) {
      const ridge: P2[] = [[-230, -2]]
      for (let x = -230; x <= 230; x += 11)
        ridge.push([x, h + Math.sin(x * 0.043 + z) * 3.4 + Math.sin(x * 0.11 + h) * 1.8 + c.rnd() * 1.5])
      ridge.push([230, -2])
      k.cut(ink, 0, 0, z, ridge, 1)
    }
    // The shore is not a line: reeds, trees, a few roofs.
    for (let i = 0; i < 34; i++) {
      const w = 4 + c.rnd() * 5
      k.cut(i % 3 ? land : deep, -72 + i * 4.4 + c.rnd() * 2, -0.2, -30.2 - (i % 2) * 0.7, cloud(c.rnd, 5, w, 0.7 + c.rnd() * 1.1), 0.2)
      if (i % 5 === 1) k.box(land, -72 + i * 4.4, -0.1, -29.8, 1.6, 0.8, 1).roof(key, -72 + i * 4.4, 0.66, -29.8, 1.6, 0.7, 1, 0.2)
    }
    // Mats of grass and roots that float. In the night they went somewhere else, and in the morning they still do.
    const far = (p: number) => 1 - ease(0.06, 0.32, p)
    const ring = (x: number, z: number, r: number, home: boolean, i: number) =>
      c.move(
        (q) => {
          q.add(ringG(r + 0.12, r * 0.7, 0.2).rotateX(Math.PI / 2), key, at(0, 0, 0)).add(
            ringG(r, r * 0.74, 0.34).rotateX(Math.PI / 2),
            land,
            at(0, 0.05, 0),
          )
          for (let a = 0; a < 15; a++)
            q.place(Math.cos((a / 15) * T) * r * 0.87, 0.14, Math.sin((a / 15) * T) * r * 0.87, a).cut(
              a % 3 ? deep : land,
              0,
              0,
              0,
              REED,
              0.04,
              0,
              1,
              0.5,
            )
          q.home()
          if (home)
            q.place(0, 0.12, -r * 0.86, 0, 0.9)
              .box(paper, 0, 0.3, 0, 2.5, 1.2, 1.7)
              .roof(hot, 0, 1.45, 0, 2.5, 1.1, 1.7, 0.35)
              .box(key, 0.2, 0.3, 0.87, 0.6, 0.95, 0.04)
              .home()
        },
        (m, t, p) => {
          const f = far(p)
          m.position.set(
            x + Math.sign(x - 2) * f * 7 + Math.sin(t * 0.16 + i * 1.7) * 0.5,
            -0.15,
            z + Math.sign(z) * f * 5 + Math.cos(t * 0.13 + i * 2.3) * 0.4,
          )
          m.rotation.y = Math.sin(t * 0.09 + i) * 0.3 + f * 1.4
        },
      )
    ring(11, -16, 4.6, true, 0)
    ring(-11, -14, 4, true, 1)
    ring(0.5, -24, 5, true, 2)
    ring(-22, -20, 4.6, true, 3)
    ring(24, -20, 5, true, 4)
    ring(-12, 5.5, 3, false, 5)
    ring(20, -4, 3.4, false, 6)
    // Two of them close on his boat. The sangai, who live on floating grass and nowhere else, have waited for this.
    const [AX, AZ, BX, BZ] = [-2.6, -6.2, 8.4, 4.4]
    /** They drift along with him for as long as it takes. */
    const along = (p: number) => (Math.min(0.48, Math.max(0.24, p)) - 0.33) * 25
    const near = (p: number) => ease(0.1, 0.27, p) * (1 - ease(0.48, 0.58, p))
    const mat = (x: number, z: number, r: number, dx: number, dz: number, i: number) =>
      c.move(
        (q) => {
          const edge = Array.from({ length: 22 }, (_, n): P2 => {
            const a = (n / 22) * T
            const w = r * (1 + Math.sin(a * 3 + i) * 0.1 + Math.sin(a * 5) * 0.05)
            return [Math.cos(a) * w * 1.25, Math.sin(a) * w * 0.8]
          })
          q.bright()
            .add(sheetOf(edge.map(([u, v]): P2 => [u * 1.05, v * 1.07 + 0.1])), key, at(0, 0.02, 0))
            .add(sheetOf(edge), land, at(0, 0.16, 0))
            .light(null)
          for (let n = 0; n < 26; n++) {
            const [u, v] = edge[(n * 5) % 22] as P2
            const d = n % 3 === 0 ? 0.6 : 0.9
            q.place(u * d, 0.15, v * d, 0, 0.9 + (n % 4) * 0.2).cut(n % 3 ? deep : key, 0, 0, 0, REED, 0.04, 0, 1, 0.5)
          }
          q.home()
        },
        (m, t, p) => {
          const f = 1 - near(p)
          m.position.set(x + dx * f + along(p), -0.13 + Math.sin(t * 0.8 + i) * 0.02, z + dz * f)
        },
      )
    mat(AX, AZ, 3.9, -5, -6, 0)
    mat(BX, BZ, 3.2, 7, 5, 2)
    // One after the other, over his bow.
    const N = 4
    const deer = (i: number, p: number) => {
      const s = (p - 0.28 - i * 0.043) / 0.056
      // When he is through they are gone, and not in front of the lens.
      if (p > 0.7) return { x: 0, y: -40, z: 0, jump: false, tip: 0, turn: 0 }
      const f = 1 - near(p)
      const a: P3 = [AX + along(p) - 5 * f + ((i * 3) % 4) * 2 - 3.4, 0, AZ - 6 * f + 0.6 - (i % 3) * 1.1]
      const b: P3 = [BX + along(p) + 7 * f + ([1.9, -0.2, 0.4, -1.6][i] ?? 0), 0, BZ + 5 * f - 1.2 + (i % 3) * 1.1]
      const [x0, z0, x1, z1] = [AX + along(p) + 2.4, AZ + 2.4, BX + along(p) - 2, BZ - 1.9]
      // To the edge, over, and on to a place of its own.
      if (s <= -1) return { x: a[0], y: 0, z: a[2], jump: false, tip: 0, turn: i % 2 ? 0.2 : -0.3 }
      if (s < 0)
        return { x: mix(a[0], x0, s + 1), y: Math.abs(Math.sin(s * 9)) * 0.35, z: mix(a[2], z0, s + 1), jump: true, tip: 0, turn: -0.4 }
      if (s < 1)
        return {
          x: mix(x0, x1, s),
          y: Math.sin(s * Math.PI) * 3.5,
          z: mix(z0, z1, s),
          jump: true,
          tip: Math.cos(s * Math.PI) * 0.42,
          turn: -0.42,
        }
      if (s < 1.6)
        return {
          x: mix(x1, b[0], (s - 1) / 0.6),
          y: Math.abs(Math.sin((s - 1) * 6)) * 0.25,
          z: mix(z1, b[2], (s - 1) / 0.6),
          jump: true,
          tip: 0,
          turn: -0.3,
        }
      return { x: b[0], y: 0, z: b[2], jump: false, tip: 0, turn: i % 2 ? 0.2 : Math.PI - 0.2 }
    }
    const beast = (q: Kit, jump: boolean, stag: boolean) => {
      q.cut(hot, 0, 0, 0, soft(DEER, 3), 0.4)
        .cut(
          paper,
          0,
          0,
          0,
          [
            [-0.55, 1.12],
            [0.65, 1.12],
            [0.5, 1.0],
            [-0.45, 1.0],
          ],
          0.46,
        )
        .ball(key, 1.24, 2.04, 0.19, 0.06)
      for (const [n, l] of (jump ? LEAP : STAND).entries()) q.cut(hot, 0, 0, n % 2 ? 0.12 : -0.12, l, 0.13)
      if (stag) for (const s of [-1, 1]) q.cut(key, 1.05, 2.15, s * 0.1, soft(ANTLER, 3), 0.07, 0, 0.72)
    }
    for (const stag of [true, false])
      for (const jump of [true, false])
        c.swarm(
          stag ? 2 : N - 2,
          (q) => beast(q, jump, stag),
          (n, t, p) => {
            const i = stag ? n * 3 : n + 1
            const d = deer(i, p)
            return d.jump === jump
              ? [d.x, d.y, d.z, d.turn, stag ? 1.18 : 1, 1, d.tip + (jump ? 0 : Math.sin(t * 1.3 + i * 2) * 0.025)]
              : [0, -40, 0, 0, 0.001]
          },
        )
    const shade: P2[] = Array.from({ length: 14 }, (_, n): P2 => [Math.cos((n / 14) * T) * 1.2, Math.sin((n / 14) * T) * 0.42])
    c.swarm(
      N,
      (q) => q.bright().add(sheetOf(shade), deep, at(0, 0, 0)),
      (i, _, p) => {
        const d = deer(i, p)
        return [d.x, 0.06, d.z, d.turn, 1 - d.y * 0.1]
      },
    )
    for (const [x, z, i] of [
      [15, -9, 1],
      [-16, -8, 2],
    ] as const)
      c.move(
        (q) => {
          q.cut(
            key,
            0,
            0,
            0,
            [
              [-3, 0.5],
              [-2.4, 0.05],
              [2.4, 0.05],
              [3.1, 0.6],
              [2.4, 0.3],
              [-2.4, 0.3],
            ],
            0.6,
          )
          person(q, 0.8, 0.2, 0, hot, null, 0.95)
          q.beam(key, [0.9, 1.3, 0.2], [2.7, 4.2, 0.3], 0.035)
            .beam(key, [0.9, 1.3, 0.2], [4.2, 2.2, 0.3], 0.035)
            .cut(
              paper,
              2.4,
              1.5,
              0.3,
              [
                [-0.8, 0],
                [1.6, 0.7],
                [0.4, 2.4],
              ],
              0.02,
              0,
              1,
              0.2,
            )
        },
        (m, t) => {
          m.position.set(x + Math.sin(t * 0.12 + i * 2) * 2, -0.15 + Math.sin(t + i) * 0.03, z)
          m.rotation.y = i % 2 ? Math.PI : 0
        },
      )
    c.inst(
      (q) => q.cyl(land, 0, 0, 0, 0.5, 0.5, 0.04, 8).cone(hot, 0, 0.03, 0, 0.2, 0.36, 6),
      spread(46, c.rnd, -32, 32, 8, -9, -0.13, 0.5, 1.1, not(-5, 9, -9, 1.5)),
    )
    birds(c, 7, -18)

    // When the deer have gone the whole lake opens at once.
    const G = spotX('MN')
    c.swarm(
      72,
      (q) => {
        q.bright().cyl(land, 0, -0.03, 0, 0.95, 0.95, 0.04, 10)
        for (let i = 0; i < 7; i++) {
          const a = (i - 3) * 0.42
          q.cut(
            i % 2 ? hot : paper,
            0,
            0,
            Math.abs(i - 3) * -0.05,
            soft(
              [
                [0, 0],
                [Math.sin(a) * 0.4 + Math.cos(a) * 0.15, Math.cos(a) * 0.4],
                [Math.sin(a) * 0.82, Math.cos(a) * 0.82],
                [Math.sin(a) * 0.4 - Math.cos(a) * 0.15, Math.cos(a) * 0.4],
              ],
              2,
            ),
            0.03,
          )
        }
      },
      (i, t, p) => {
        const u = (i * 0.7548777) % 1
        const v = (i * 0.5698403) % 1
        const z = 7 - v * 21
        const x = G - 15 + u * 34
        const far = Math.hypot(x - G, z)
        const on = ease(0.825 + far * 0.004, 0.85 + far * 0.004, p) * (Math.abs(z) < 2 && Math.abs(x - G) < 6 ? 0 : 1)
        return [x, 0.04 + Math.sin(t * 0.9 + i) * 0.03, z, 0, 0.001 + on * (0.9 + (i % 4) * 0.2), 0.3 + on * 0.7]
      },
    )
  },
  // A hill in the forest, and he walks along it for a while before he sees that it has a face.
  TR(k, c) {
    c.ground(0, land)
    path(k)
    const node = (i: number) => 13 + Math.sin(i * 1.9) * 1.6 + (i > 6 && i < 12 ? 3.6 : 0)
    /** Height of the hill at x. Whatever grows on it stands on this line. */
    const crest = (x: number) => {
      const u = (x + 34) / 4
      const i = Math.floor(u)
      return mix(node(i), node(i + 1), u - i)
    }
    const hill: P2[] = [[-66, -0.5]]
    for (let i = -8; i <= 25; i++) hill.push([-34 + i * 4, node(i)])
    hill.push([66, -0.5])
    k.cut(deep, 0, 0, -11.5, hill, 5)
    // ledges and cracks in the stone
    for (let i = 0; i < 44; i++) {
      const x = -54 + i * 2.5
      if (x > -4 && x < 9.5) continue
      k.box(i % 3 ? key : land, x, 1.4 + c.rnd() * 10, -8.98, 1.4 + c.rnd() * 2.2, 0.12, 0.12)
    }
    // Shiva of Unakoti: broad face, three eyes, round earrings, and a crown as high again as the face.
    k.place(2.7, 0.7, -8.95, 0, 1.06)
      .cut(
        land,
        0,
        0,
        0.1,
        [
          [-1.7, 0],
          [1.7, 0],
          [3.1, 1.3],
          [3.6, 3.4],
          [3.5, 6.2],
          [3, 7.3],
          [-3, 7.3],
          [-3.5, 6.2],
          [-3.6, 3.4],
          [-3.1, 1.3],
        ],
        0.8,
      )
      .cut(
        land,
        0,
        7.5,
        0.05,
        [
          [-3.9, 0],
          [3.9, 0],
          [3.7, 1.1],
          [2.9, 5.2],
          [0, 5.9],
          [-2.9, 5.2],
          [-3.7, 1.1],
        ],
        0.6,
      )
      .box(sky, 0, 7.3, 0.4, 7.7, 0.34, 0.5)
      .box(sky, 0, 8.5, 0.36, 7.1, 0.22, 0.4)
    for (let i = -4; i <= 4; i++) k.beam(key, [i * 0.78, 8.8, 0.42], [i * 0.58, 12.5 - Math.abs(i) * 0.16, 0.38], 0.1)
    for (let i = -4; i <= 4; i++)
      k.cut(
        sky,
        i * 0.8,
        7.72,
        0.44,
        [
          [-0.26, 0],
          [0.26, 0],
          [0, 0.62],
        ],
        0.16,
      )
    const eye: P2[] = [
      [-1.12, 0],
      [-0.5, 0.42],
      [0.2, 0.5],
      [1.12, 0.02],
      [0.4, -0.36],
      [-0.5, -0.34],
    ]
    for (const m of [-1, 1]) {
      const flip = eye.map(([a, b]): P2 => [a * m, b])
      k.cut(
        key,
        m * 1.62,
        4.75,
        0.5,
        flip.map(([a, b]): P2 => [a * 1.18, b * 1.34]),
        0.14,
      )
        .cut(sky, m * 1.62, 4.75, 0.6, flip, 0.14)
        .ball(key, m * 1.58, 4.8, 0.68, 0.33, 1, 1)
        .cut(
          key,
          m * 1.62,
          5.62,
          0.52,
          [
            [-1.3 * m, 0],
            [0, 0.52],
            [1.4 * m, 0.1],
            [1.3 * m, -0.06],
            [0, 0.3],
          ],
          0.12,
        )
      // earlobes that carry a wheel each
      k.cut(
        land,
        m * 4.05,
        2.1,
        0,
        [
          [-0.42, 0],
          [0.42, 0],
          [0.56, 3.4],
          [-0.3, 3.7],
        ],
        0.5,
      )
        .add(ringG(1.02, 0.52, 0.4), sky, at(m * 4.25, 1.7, 0.3))
        .ball(key, m * 4.25, 1.7, 0.2, 0.42, 1, 1)
    }
    k.cut(
      sky,
      0,
      5.55,
      0.6,
      [
        [0, -0.62],
        [0.3, 0.1],
        [0, 0.95],
        [-0.3, 0.1],
      ],
      0.16,
    )
      .ball(key, 0, 5.62, 0.7, 0.14, 1.7, 1)
      .cut(
        key,
        0,
        2.55,
        0.6,
        [
          [-1.02, 0],
          [1.02, 0],
          [0.62, 0.55],
          [0.36, 2.3],
          [-0.36, 2.3],
          [-0.62, 0.55],
        ],
        0.1,
      )
      .cut(
        land,
        -0.06,
        2.66,
        0.78,
        [
          [-0.92, 0],
          [0.86, 0],
          [0.46, 0.52],
          [0.24, 2.2],
          [-0.3, 2.2],
          [-0.54, 0.52],
        ],
        0.4,
      )
      .cut(
        key,
        0,
        1.42,
        0.55,
        [
          [-1.7, 0.42],
          [-0.8, 0.62],
          [0, 0.44],
          [0.8, 0.62],
          [1.7, 0.42],
          [0.9, -0.24],
          [0, -0.38],
          [-0.9, -0.24],
        ],
        0.14,
      )
      .box(sky, 0, 1.52, 0.6, 2.2, 0.12, 0.16)
      .home()
    // The rest of the crowd is still asleep, half back in the hill, each with a crown and a dream of its own.
    const sleeper = (x: number, y: number, s: number, lean: number, crown: number) => {
      const face: P2[] = [
        [-1.3, 0.15],
        [0, -0.25],
        [1.3, 0.15],
        [2.7, 1.5],
        [3.2, 3.6],
        [3.1, 5.8],
        [2.7, 6.9],
        [-2.7, 6.9],
        [-3.1, 5.8],
        [-3.2, 3.6],
        [-2.7, 1.5],
      ]
      k.place(x, y, -8.95, 0, s, lean)
        .cut(key, 0.12, -0.12, 0, soft(face.map(([a, b]): P2 => [a * 1.09, b * 1.03])), 0.5)
        .cut(land, 0, 0, 0.1, soft(face), 0.8)
        .box(sky, 0, 6.5, 0.45, 6.5, 0.36, 0.4)
      if (crown === 0) {
        k.cut(
          land,
          0,
          6.8,
          0.05,
          soft([
            [-3, 0],
            [3, 0],
            [2.6, 2.6],
            [1.2, 5],
            [0, 5.6],
            [-1.2, 5],
            [-2.6, 2.6],
          ]),
          0.6,
        )
        for (let i = -2; i <= 2; i++) k.beam(key, [i * 1.05, 7.1, 0.4], [i * 0.5, 11.2 - Math.abs(i) * 0.7, 0.4], 0.11)
      } else if (crown === 1) {
        for (const [w, b] of [
          [2.9, 6.8],
          [2.3, 8.2],
          [1.5, 9.5],
        ] as const)
          k.cut(
            land,
            0,
            b,
            0.05,
            soft([
              [-w, 0],
              [w, 0],
              [w * 0.92, 1],
              [-w * 0.92, 1],
            ]),
            0.6,
          ).box(key, 0, b + 1.12, 0.4, w * 1.8, 0.16, 0.12)
        k.ball(sky, 0, 11.1, 0.2, 0.55)
      } else {
        k.cut(
          land,
          0,
          6.8,
          0.05,
          soft([
            [-2.9, 0],
            [2.9, 0],
            [2.7, 1.7],
            [0, 2.6],
            [-2.7, 1.7],
          ]),
          0.6,
        ).cut(
          land,
          0,
          9.1,
          0,
          soft([
            [-1.3, 0],
            [1.3, 0],
            [1.6, 1.2],
            [0, 2.3],
            [-1.6, 1.2],
          ]),
          0.5,
        )
        for (let i = -3; i <= 3; i++)
          k.cut(
            sky,
            i * 0.78,
            7.1,
            0.4,
            [
              [-0.26, 0],
              [0.26, 0],
              [0, 0.66],
            ],
            0.12,
          )
      }
      for (const m of [-1, 1])
        k
          // the heavy lid, and the line where it is shut
          .cut(
            sky,
            m * 1.45,
            4.1,
            0.55,
            soft([
              [-0.95, 0.1],
              [0, -0.34],
              [0.95, 0.1],
              [0, 0.62],
            ]),
            0.08,
          )
          .cut(
            key,
            m * 1.45,
            4.1,
            0.6,
            soft([
              [-1.1, 0.16],
              [0, -0.36],
              [1.1, 0.16],
              [0, -0.1],
            ]),
            0.12,
          )
          .cut(
            key,
            m * 1.5,
            5.25,
            0.55,
            soft([
              [-1.15, -0.1],
              [0, 0.42],
              [1.15, -0.1],
              [0, 0.2],
            ]),
            0.1,
          )
          .cut(
            land,
            m * 3.4,
            2.2,
            0,
            soft([
              [-0.34, 0],
              [0.34, 0],
              [0.4, 2.6],
              [-0.3, 2.8],
            ]),
            0.5,
          )
          .add(ringG(0.86, 0.42, 0.36), sky, at(m * 3.55, 1.7, 0.3))
      k.cut(
        key,
        0,
        2.3,
        0.55,
        soft([
          [-0.82, 0],
          [0, -0.16],
          [0.82, 0],
          [0.4, 0.66],
          [0.26, 2.2],
          [-0.26, 2.2],
          [-0.4, 0.66],
        ]),
        0.1,
      )
        .cut(
          land,
          -0.05,
          2.42,
          0.72,
          soft([
            [-0.66, 0],
            [0, -0.1],
            [0.62, 0],
            [0.28, 0.6],
            [0.14, 2],
            [-0.22, 2],
            [-0.36, 0.6],
          ]),
          0.3,
        )
        .cut(
          key,
          0,
          1.12,
          0.55,
          soft([
            [-1.15, 0.36],
            [-0.4, 0.3],
            [0, 0.2],
            [0.4, 0.3],
            [1.15, 0.36],
            [0.5, -0.2],
            [-0.5, -0.2],
          ]),
          0.12,
        )
        .cut(
          sky,
          0,
          5.5,
          0.55,
          [
            [0, -0.42],
            [0.2, 0.1],
            [0, 0.6],
            [-0.2, 0.1],
          ],
          0.12,
        )
        .home()
    }
    const sleepers = [
      [-10.5, 1.1, 0.4, 0.05, 1],
      [-15.6, 3.5, 0.42, -0.07, 0],
      [-20.8, -0.9, 0.44, 0.09, 2],
      [-26.5, 2.4, 0.4, -0.04, 1],
      [-33, 0.6, 0.44, 0.06, 0],
      [12.6, 0.9, 0.44, -0.06, 0],
      [17.6, 4.1, 0.36, 0.08, 2],
      [21.4, -1, 0.46, -0.1, 1],
      [26.6, 2.7, 0.42, 0.05, 0],
      [32.4, 0.4, 0.42, -0.05, 2],
      [39, 2.6, 0.42, 0.06, 1],
    ] as const
    for (const [x, y, s, lean, crown] of sleepers) sleeper(x, y, s, lean, crown)
    // The forest holds the hill together: roots over the edge, ferns at its foot.
    for (let i = 0; i < 15; i++) {
      const x = -50 + i * 7.1
      if (x > -4 && x < 9) continue
      const top = crest(x)
      for (const [side, long, r] of [
        [0.5, 5.4 - (i % 3), 0.17],
        [-0.9, 3.4 + (i % 2), 0.11],
        [1.5, 2.6, 0.08],
      ] as const) {
        let from: P3 = [x, top + 0.25, -9.1]
        for (let n = 1; n <= 4; n++) {
          const u = n / 4
          const to: P3 = [x + side * u ** 0.7 + Math.sin(n * 2.6 + i) * 0.16, top + 0.25 - long * u, -8.85]
          k.beam(key, from, to, r * (1.15 - u * 0.75))
          from = to
        }
      }
    }
    c.inst(
      (q) => tree(q, 0, 0, 0, 1.7, key, c.rnd),
      spread(34, c.rnd, -62, 62, -9.6, -12, 0, 0.9, 1.5, not(-3, 8, -20)).map(([x, , z, ry, size]) => [x, crest(x) - 0.4, z, ry, size]),
    )
    c.inst(
      (q) => {
        for (let i = 0; i < 6; i++)
          q.cut(
            i % 2 ? deep : key,
            0,
            0,
            0,
            [
              [-0.07, 0],
              [0.07, 0],
              [(i - 2.5) * 0.42 + 0.12, 1.1 - Math.abs(i - 2.5) * 0.16],
              [(i - 2.5) * 0.46, 1 - Math.abs(i - 2.5) * 0.2],
            ],
            0.04,
            0,
            1,
            0.4,
          )
      },
      spread(64, c.rnd, -32, 32, -4, -8.3, 0, 0.8, 1.6, not(-1.6, 10.4, -12, -3)),
    )
    // Someone has been here this morning already.
    for (let i = 0; i < 7; i++)
      k.cyl(hot, 0.4 + i * 0.78, 0, -7.4 + Math.abs(i - 3) * 0.12, 0.16, 0.1, 0.1, 7).ball(
        sky,
        0.4 + i * 0.78,
        0.2,
        -7.4 + Math.abs(i - 3) * 0.12,
        0.09,
        1.6,
      )
    person(k, 8, 0, -7.2, hot, null, 1)
    person(k, 9, 0, -6.9, paper, null, 0.96)
    // On his side of the road the forest has gone further. Heads that rolled down the hill long ago lie in the grass,
    // one with a frog on it, and a stream has found its way between them.
    k.add(
      sheetOf(
        soft([
          [-34, 5.4],
          [-24, 6.6],
          [-14, 5.6],
          [-5, 6.8],
          [4, 5.7],
          [13, 6.7],
          [23, 5.5],
          [34, 6.4],
          [34, 8.4],
          [23, 7.3],
          [13, 8.6],
          [4, 7.5],
          [-5, 8.7],
          [-14, 7.4],
          [-24, 8.5],
          [-34, 7.2],
        ]),
      ),
      deep,
      at(0, 0.02, 0),
    )
    for (let i = 0; i < 26; i++) {
      const x = -32 + i * 2.5
      k.box(sky, x, 0.03, 6.2 + Math.sin(i * 1.7) * 0.5 + 0.7, 0.9 + (i % 3) * 0.5, 0.02, 0.07)
    }
    const fallen = (x: number, z: number, size: number, lean: number, frog: boolean) => {
      k.place(x, -0.28 * size, z, 0, size, lean)
        .cut(
          key,
          0,
          0,
          -0.06,
          soft([
            [-1.1, 0],
            [1.1, 0],
            [1.32, 0.9],
            [1.1, 1.62],
            [0, 1.86],
            [-1.1, 1.62],
            [-1.32, 0.9],
          ]),
          0.5,
        )
        .cut(
          land,
          0,
          0,
          0.04,
          soft([
            [-1, 0],
            [1, 0],
            [1.2, 0.9],
            [1, 1.52],
            [0, 1.74],
            [-1, 1.52],
            [-1.2, 0.9],
          ]),
          0.6,
        )
        .box(sky, 0, 1.3, 0.34, 2.1, 0.12, 0.1)
        .cut(
          key,
          0,
          0.5,
          0.36,
          [
            [-0.26, 0],
            [0.26, 0],
            [0.09, 0.62],
            [-0.09, 0.62],
          ],
          0.08,
        )
      for (const m of [-1, 1])
        k.cut(
          key,
          m * 0.55,
          0.86,
          0.36,
          soft([
            [-0.36, 0.1],
            [0, -0.12],
            [0.36, 0.1],
            [0, 0],
          ]),
          0.08,
        ).cut(
          deep,
          m * 0.95,
          1.5,
          0.36,
          soft([
            [-0.4, 0],
            [0.3, 0.12],
            [0.34, 0.26],
            [-0.2, 0.3],
          ]),
          0.1,
        )
      if (frog) k.ball(hot, 0.1, 1.86, 0.1, 0.2, 0.7, 1).ball(hot, 0.24, 2.02, 0.16, 0.08).ball(hot, 0.02, 2.04, 0.2, 0.08)
      k.home()
    }
    for (const [x, z, size, lean, frog] of [
      [-26, 3.4, 0.32, 0.24, false],
      [-13.4, 3.6, 0.32, -0.3, true],
      [3.6, 3.5, 0.36, -0.24, true],
      [10.6, 3.6, 0.34, 0.32, false],
      [18.4, 3.4, 0.32, -0.18, false],
      [27, 3.6, 0.34, 0.26, true],
    ] as const)
      fallen(x, z, size, lean, frog)
    // Ferns on both banks, low enough to leave him his legs.
    c.inst(
      (q) => {
        for (let i = 0; i < 7; i++) {
          const a = (i - 3) * 0.36
          q.cut(
            i % 2 ? deep : key,
            0,
            0,
            i * 0.02,
            soft(
              [
                [-0.04, 0],
                [0.04, 0],
                [a * 0.9 + 0.1, 0.42],
                [a * 1.7, 0.56 - Math.abs(a) * 0.3],
                [a * 0.9 - 0.08, 0.5],
              ],
              2,
            ),
            0.03,
            0,
            1,
            0.4,
          )
        }
      },
      [
        ...spread(24, c.rnd, -32, 32, 4.6, 5.3, 0, 0.8, 1.3, (x) => [-26, -13.4, 3.6, 10.6, 18.4, 27].some((f) => Math.abs(x - f) < 1)),
        ...spread(26, c.rnd, -32, 32, 7.9, 8.8, 0, 0.8, 1.2),
      ],
    )
    // The last of the night mist lies on the path behind him, bright against the hill, so nobody loses him in the green.
    const low = cloud(c.rnd, 6, 9, 1.5)
    c.swarm(
      13,
      (q) => q.bright().cut(sky, 0, 0, 0, low, 0.05),
      (i, t) => [
        -33 + i * 5.6 + Math.sin(t * 0.12 + i * 1.7) * 1.3,
        -0.25,
        -4.4 - (i % 3) * 0.7,
        0,
        0.8 + (i % 3) * 0.16,
        1.15 + Math.sin(t * 0.3 + i) * 0.12,
      ],
    )
    // One woke in time, says the slip. But he has walked past the others too, and one after the other they open their eyes.
    const lids = sleepers.filter(([x]) => x > 9)
    c.swarm(
      lids.length * 2,
      (q) =>
        q
          .bright()
          .cut(
            key,
            0,
            0,
            0,
            soft([
              [-1.3, 0],
              [0, -0.72],
              [1.3, 0],
              [0, 0.86],
            ]),
            0.06,
          )
          .cut(
            sky,
            0,
            0,
            0.06,
            soft([
              [-1.06, 0],
              [0, -0.5],
              [1.06, 0],
              [0, 0.62],
            ]),
            0.06,
          ),
      (i, t, p) => {
        const [x, y, s, lean] = lids[i >> 1] as (typeof lids)[number]
        const m = i % 2 ? 1.45 : -1.45
        const from = 0.835 + (i >> 1) * 0.016
        const open = ease(from, from + 0.02, p) * (Math.sin(t * 0.9 + (i >> 1) * 2) > 0.985 ? 0.1 : 1)
        return [
          x + (m * Math.cos(lean) - 4.1 * Math.sin(lean)) * s,
          y + (4.1 * Math.cos(lean) + m * Math.sin(lean)) * s,
          -8.3,
          0,
          0.001 + s * (open > 0.02 ? 1 : 0),
          0.02 + open,
          lean,
        ]
      },
    )
    c.swarm(
      lids.length * 2,
      (q) => q.ball(key, 0, 0, 0, 0.36, 1, 1),
      (i, _, p) => {
        const [x, y, s, lean] = lids[i >> 1] as (typeof lids)[number]
        const m = (i % 2 ? 1.45 : -1.45) - 0.34
        const from = 0.845 + (i >> 1) * 0.016
        return [
          x + (m * Math.cos(lean) - 4.05 * Math.sin(lean)) * s,
          y + (4.05 * Math.cos(lean) + m * Math.sin(lean)) * s,
          -8.18,
          0,
          0.001 + s * ease(from, from + 0.01, p),
        ]
      },
    )
  },
  // Shops with nobody in them. He pays all the same. The coin goes up as big as a moon, and when it falls into the box
  // every empty shop on the road lifts its roof to him like a hat, and the whole hill puts its lights on.
  MZ(k, c) {
    const HIT = 0.4
    const X0 = 2.35
    c.glow(3, 3, -6, (p) => 8.5 + ease(HIT, HIT + 0.12, p) * 30)
    c.ground(0, deep)
    path(k)
    const ridge = (x: number) => 13.4 - ((x - 6) / 17) ** 2 * 6
    const pts: P2[] = [[-32, 0]]
    for (let x = -32; x <= 32; x += 4) pts.push([x, Math.max(0.6, ridge(x))])
    pts.push([32, 0])
    k.cut(deep, 0, 0, -24, pts, 9)
    const r = c.rnd
    const cells: [number, number, number, number, number][][] = [[], [], []]
    for (let row = 0; row < 9; row++)
      for (let i = 0; i < 17; i++) {
        const x = -19 + i * 3 + (row % 2) * 1.4 + (r() - 0.5) * 0.9
        if (ridge(x) < 2.4) continue
        const y = ridge(x) * (0.05 + row * 0.108) + r() * 0.3
        cells[(i * 5 + row * 3) % 3]?.push([x, y, -17 - row * 0.3, (r() - 0.5) * 0.16, 0.8 + r() * 0.35])
      }
    const box = (q: Kit, wall: Ink, top: Ink) => {
      for (const a of [-0.85, 0.85]) q.beam(key, [a, -1.6, 0.8], [a, 0.1, 0.8], 0.06)
      q.box(wall, 0, 0, 0, 2.1, 1.5, 1.7).roof(top, 0, 1.5, 0, 2.1, 0.72, 1.7)
      for (const a of [-0.55, 0.2, 0.75]) q.box(key, a, 0.55, 0.87, 0.34, 0.45, 0.05)
    }
    c.inst((q) => box(q, paper, hot), cells[0] ?? [])
    c.inst((q) => box(q, land, key), cells[1] ?? [])
    c.inst((q) => box(q, sky, land), cells[2] ?? [])
    c.inst((q) => pine(q, 0, 0, 0, 4.6), spread(20, c.rnd, -32, 32, -10, -14, 0, 0.7, 1.3, not(-3, 14)))
    for (const x of [-24.5, 25]) bamboo(k, x, 0, -9, c.rnd, 7)

    // The stalls: bamboo, three shelves of fruit, and a price on every heap. The roof is a thing of its own.
    const heap = (q: Kit, x: number, y: number, z: number, ink: Ink, s: number) => {
      for (const [a, b, d] of [
        [-1, 0, 0],
        [0, 0, 0.3],
        [1, 0, 0],
        [-0.5, 1, 0.1],
        [0.5, 1, 0.1],
        [0, 2, 0.1],
      ] as const)
        q.ball(ink, x + a * s * 1.75, y + s * 0.95 + b * s * 1.55, z + d * 0.3, s, 0.94, 1)
    }
    const stall = (q: Kit) => {
      for (const [x, z] of [
        [-1.4, -0.7],
        [1.4, -0.7],
        [-1.4, -2.3],
        [1.4, -2.3],
      ] as const)
        q.beam(land, [x, 0, z], [x, z < -1 ? 3.05 : 2.75, z], 0.07)
      for (const [y, z] of [
        [0.62, -0.75],
        [1.08, -1.25],
        [1.54, -1.75],
      ] as const) {
        q.box(paper, 0, y - 0.08, z, 2.9, 0.08, 0.62)
        for (let i = 0; i < 4; i++) q.box(key, -1.03 + i * 0.68, y - 0.34, z + 0.34, 0.36, 0.24, 0.02)
      }
      heap(q, -0.93, 0.62, -0.75, hot, 0.13)
      heap(q, 0, 0.62, -0.75, hot, 0.15)
      heap(q, 0.93, 0.62, -0.75, land, 0.13)
      heap(q, -0.85, 1.08, -1.25, paper, 0.12)
      heap(q, 0.85, 1.08, -1.25, hot, 0.13)
      for (let i = 0; i < 5; i++)
        q.cyl(i % 2 ? hot : land, -0.85 + i * 0.42, 1.54, -1.75, 0.09, 0.11, 0.44, 7).cyl(
          paper,
          -0.85 + i * 0.42,
          1.98,
          -1.75,
          0.05,
          0.05,
          0.1,
          6,
        )
      for (let i = 0; i < 3; i++) q.ball(land, -0.3 + i * 0.3, 1.26, -1.2, 0.14, 1.5).cone(deep, -0.3 + i * 0.3, 1.42, -1.2, 0.1, 0.26, 5)
      // The lamp hangs where a head would be.
      q.beam(key, [-1.4, 2.72, -1.4], [1.4, 2.72, -1.4], 0.03)
        .beam(key, [0, 2.72, -1.4], [0, 2.5, -1.4], 0.02)
        .ball(hot, 0, 2.36, -1.4, 0.17)
    }
    const shops = [X0, -8.4, 9.2, -15.2, 16.2, -21.6, 23.2, 29.8]
    c.inst(
      stall,
      shops.map((x, i): [number, number, number, number, number] => [x, 0, i ? -1.1 : 0, 0, 1]),
    )
    for (const x of shops.slice(1))
      k.beam(land, [x - 1.15, 0, -1], [x - 1.15, 0.98, -1], 0.06)
        .box(paper, x - 1.15, 0.96, -1, 0.62, 0.5, 0.46)
        .box(hot, x - 1.15, 1.46, -1, 0.72, 0.09, 0.56)
    /** How far shop i has taken its hat off, 0..1. The one he paid is first, the others hear of it. */
    const hat = (i: number, p: number) => {
      const from = HIT + 0.012 + Math.abs((shops[i] ?? 0) - X0) * 0.0042
      return ease(from, from + 0.03, p) * (1 - ease(0.93, 0.98, p))
    }
    c.swarm(
      shops.length,
      (q) => {
        q.cut(
          land,
          0,
          0.02,
          0,
          [
            [-1.95, 0],
            [1.95, 0],
            [1.6, 0.95],
            [-1.6, 0.95],
          ],
          2.3,
        )
        for (let i = 0; i < 15; i++) q.beam(i % 2 ? paper : deep, [-1.85 + i * 0.265, 0, 1.18], [-1.63 + i * 0.235, 0.95, 1.14], 0.05)
        q.box(hot, 0, 0.95, 0, 3.3, 0.12, 2.34)
      },
      (i, t, p) => {
        const h = hat(i, p)
        // Up, over to one side, and a small bow that does not quite stop.
        const bow = Math.sin(t * 2.6 + i) * 0.07 * h
        return [(shops[i] ?? 0) - h * 0.75, 2.6 + h * 1.55, -1.5 - (i ? 1.1 : 0), 0, 1, 1, h * 0.5 + bow]
      },
    )
    // Where he walks past and there is no stall: more road, and the lamps of the next bend.
    for (const x of [-28.5, -18.4, -11.8, 12.7, 19.7, 26.5]) k.beam(key, [x, 0, -4.4], [x, 2.6, -4.4], 0.045).ball(hot, x, 2.7, -4.4, 0.15)
    front(c, 16, key, 0.26)

    // The money box stands in front of it all. It jumps when it is paid.
    k.beam(land, [1.2, 0, 0.1], [1.2, 0.98, 0.1], 0.06)
    c.move(
      (q) =>
        q
          .box(paper, 0, 0, 0, 0.62, 0.5, 0.46)
          .box(hot, 0, 0.5, 0, 0.72, 0.09, 0.56)
          .box(key, 0, 0.592, 0, 0.36, 0.01, 0.1)
          .box(key, 0, 0.16, 0.235, 0.2, 0.16, 0.02),
      (m, _t, p) => {
        const hit = p < HIT ? 0 : Math.max(0, 1 - (p - HIT) / 0.06)
        m.position.set(1.2, 0.96 + Math.sin(hit * Math.PI) * 0.4, 0.1)
        m.rotation.z = Math.sin(hit * 14) * 0.24 * hit
      },
    )
    c.move(
      (q) => q.ball(hot, 0, 0, 0, 0.2, 0.94, 2).beam(deep, [0, 0.17, 0], [0.03, 0.27, 0], 0.025),
      (m, _t, p) => {
        const s = ease(0.17, 0.24, p)
        m.position.set(mix(2.35, 0.32, s), mix(1.2, 1.12, s) + Math.sin(s * Math.PI) * 0.9, mix(-0.7, 0.3, s))
        m.scale.setScalar(p < 0.25 ? 1 : Math.max(0.001, 1 - (p - 0.25) / 0.02))
      },
    )
    // A coin as big as the thought behind it. It leaves his hand, hangs over the hill like a moon, and comes down on the slot.
    c.move(
      (q) => {
        const disc = (rad: number, d: number) => new CylinderGeometry(rad, rad, d, 40).rotateX(Math.PI / 2)
        q.bright()
          .add(disc(0.37, 0.05), paper)
          .add(disc(0.325, 0.06), hot)
          .add(ringG(0.27, 0.245, 0.09), paper)
        // A one that reads as a one from either side.
        for (const f of [1, -1])
          q.box(paper, 0.01 * f, -0.16, 0.02 * f, 0.075, 0.32, 0.035)
            .box(paper, -0.045 * f, 0.085, 0.02 * f, 0.09, 0.06, 0.035, 0, 0.6 * f)
            .box(paper, 0.01 * f, -0.17, 0.02 * f, 0.2, 0.055, 0.035)
      },
      (m, t, p) => {
        const s = clamp01((p - 0.27) / (HIT - 0.27))
        const up = Math.sin(s * Math.PI) ** 0.75
        m.visible = p > 0.27 && s < 1
        m.position.set(mix(0.42, 1.2, s) + up * 3.4, mix(1.3, 1.5, s) + up * 9.2, mix(0.3, 0.1, s) - up * 9)
        // Edge on when it flies, full face when it hangs.
        m.rotation.y = (s < 0.5 ? -1 : 1) * Math.abs(s - 0.5) ** 1.5 * 34 + Math.sin(t * 0.9) * 0.22 * up
        m.rotation.z = -0.12 * up
        m.scale.setScalar(Math.min(1, s / 0.06) * (1 + up ** 1.5 * 6.4))
      },
    )
    // What the coin says when it lands.
    c.move(
      (q) => {
        for (let i = 0; i < 13; i++) {
          const a = (i / 12) * Math.PI
          q.beam(
            hot,
            [Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0],
            [Math.cos(a) * (i % 2 ? 1.5 : 1.1), Math.sin(a) * (i % 2 ? 1.5 : 1.1), 0],
            0.045,
          )
        }
      },
      (m, _t, p) => {
        const s = p < HIT || p > HIT + 0.06 ? 0 : Math.sin(((p - HIT) / 0.06) * Math.PI)
        m.position.set(1.2, 1.62, 0.12)
        m.scale.setScalar(0.001 + s * 1.5)
      },
    )
    // One window in seven is lit when he comes. Then it runs up the hill from the shop, house by house.
    const homes = cells.flat()
    c.swarm(
      homes.length * 2,
      (q) => q.box(hot, 0, 0, 0, 0.38, 0.5, 0.05),
      (i, t, p) => {
        const [x, y, z, ry, size] = homes[i >> 1] as [number, number, number, number, number]
        const a = (i % 2 ? 0.2 : -0.55) * size
        const early = i % 7 === 0
        const at0 = early ? 0.02 + ((i * 37) % 100) * 0.0015 : HIT + 0.015 + Math.hypot(x - X0, y) * 0.0052 + ((i * 37) % 10) * 0.0012
        const blink = p > at0 && p < at0 + 0.012 ? Math.sin(t * 40) * 0.5 + 0.5 : 1
        return [
          x + a * Math.cos(ry) + 0.9 * size * Math.sin(ry),
          y + 0.55 * size,
          z + 0.9 * size,
          ry,
          p > at0 ? size * blink + 0.001 : 0.001,
        ]
      },
    )
  },
}

// ---------- round things ----------
import { CylinderGeometry, IcosahedronGeometry, Matrix4, TorusGeometry } from 'three'

const at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z)
function wheel(r: number, d: number) {
  return new CylinderGeometry(r, r, d, 18).rotateX(Math.PI / 2)
}
function ringG(outer: number, inner: number, d: number, round = 26) {
  const g = new TorusGeometry((outer + inner) / 2, (outer - inner) / 2, 5, round)
  g.scale(1, 1, Math.max(0.4, d / (outer - inner)))
  return g
}
function bush(w: number, h: number, d: number, detail = 2) {
  return new IcosahedronGeometry(1, detail).scale(w * 0.62, h * 0.62, d * 0.62).translate(0, h * 0.42, 0)
}
