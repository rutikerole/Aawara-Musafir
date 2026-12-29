import type { Object3D } from 'three'
import type { StateCode } from '../core/types'
import type { Kit, P2 } from './kit'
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
  lamp,
  land,
  onion,
  palm,
  paper,
  person,
  pine,
  shikhara,
  sky,
  spread,
  train,
  tree,
  tufts,
} from './props'
import { SHOTS, wayAt } from './shots'

export interface Mover {
  /** t: seconds. p: how far he is through this place, 0..1, so a thing can wait for him. */
  path: (m: Object3D, t: number, p: number) => void
}
/** Where each one of a crowd is: x, y, z, then turned by, size, and how far the wings are open. */
export type SwarmPath = (i: number, t: number, p: number) => [number, number, number, number?, number?, number?]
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
  /** Lamplight or fire: a pool that pushes the night back. */
  glow: (x: number, y: number, z: number, r: number) => void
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
const not =
  (x0: number, x1: number, z0 = -26, z1 = 2) =>
  (x: number, z: number) =>
    x > x0 && x < x1 && z > z0 && z < z1

export const SCENES: Record<StateCode, Scene> = {
  // Camels on the crest of a dune, a yellow fort behind them.
  RJ(k, c) {
    c.ground(0, land)
    path(k, sky)
    for (const [x, z, s] of [
      [-16, -16, 1.2],
      [9, -13, 1.5],
      [27, -20, 1.6],
      [-4, -27, 1.9],
    ] as const)
      k.place(x, 0, z, 0, [s, s, 1])
        .cut(
          land,
          0,
          -0.4,
          0,
          [
            [-13, 0],
            [-8, 1.1],
            [-3, 2.5],
            [0.5, 3.1],
            [3, 2.1],
            [7, 0.9],
            [13, 0],
          ],
          5,
        )
        .home()
    for (let i = 0; i < 9; i++)
      k.cyl(land, -10 + i * 4.4, 3.4, -33, 1.5, 1.8, 5 + (i % 3), 9)
        .box(land, -8 + i * 4.4, 3.4, -33.4, 4, 4.2, 1)
        .cyl(deep, -10 + i * 4.4, 8.3 + (i % 3), -33, 1.65, 1.55, 0.5, 9)
    k.box(land, 6, 7, -35, 9, 4.5, 3).box(hot, 6, 11.2, -35, 9.4, 0.5, 3.4)
    onion(k, 3, 11.6, -35, 1.1, land)
    onion(k, 9, 11.6, -35, 1.1, land)
    c.move(
      (q) => {
        for (let i = 0; i < 4; i++) {
          q.place(-i * 3.4, 0, 0, 0, 0.95).cut(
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
          q.box(hot, 0.1, 2.35, 0, 1.0, 0.35, 0.55)
          if (i % 2 === 0) q.cyl(paper, 0.1, 2.7, 0, 0.14, 0.24, 0.75, 6).ball(hot, 0.1, 3.6, 0, 0.22)
        }
        q.home()
      },
      (m, t) =>
        m.position.set(-2 + ((t * 0.55 + 12) % 30), 3.9 + Math.sin(t * 2.2) * 0.05 - Math.abs(((t * 0.55 + 12) % 30) - 11) * 0.13, -12.6),
    )
    c.inst((q) => acacia(q, 0, 0, 0, 1.3), spread(9, c.rnd, -32, 32, -5, -22, 0, 0.8, 1.4, not(-3, 16)))
    front(c, 16, deep, 0.8)
  },
  // The white Rann by moonlight: mud huts with pointed hats, paper kites, salt.
  GJ(k, c) {
    c.glow(4, 1.4, -8, 9)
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
    c.inst((q) => q.cone(paper, 0, 0, 0, 0.8, 0.9, 7), spread(16, c.rnd, -32, 32, -8, -40, 0, 0.8, 2))
    person(k, 1, 0, -8.5, hot, land)
    person(k, 2.3, 0, -9, deep, hot)
    cow(k, -8, 0, -9, key, 1.1, 0.3)
  },
  // Cenotaphs on the Betwa.
  MP(k, c) {
    c.ground(-0.7, deep)
    bank(k)
    path(k)
    k.box(land, 4, -0.7, -19, 34, 1.5, 9)
    for (const [x, z, s] of [
      [-7, -20, 0.85],
      [1, -18, 1.15],
      [9.5, -19.5, 1.0],
      [17, -21, 0.8],
    ] as const) {
      k.place(x, 0.8, z, 0, s).box(land, 0, 0, 0, 5, 3.4, 4.4).box(deep, 0, 3.4, 0, 5.5, 0.3, 4.9).box(land, 0, 3.7, 0, 4, 1.7, 3.6)
      for (const a of [-1.55, 0, 1.55])
        k.cut(
          key,
          a,
          0.2,
          2.22,
          [
            [-0.55, 0],
            [0.55, 0],
            [0.55, 1.5],
            [0, 2.2],
            [-0.55, 1.5],
          ],
          0.05,
        )
      for (const [a, b] of [
        [-2.1, 1.8],
        [2.1, 1.8],
        [-2.1, -1.8],
        [2.1, -1.8],
      ] as const)
        k.turn(
          land,
          a,
          3.7,
          b,
          [
            [0.5, 0],
            [0.5, 1.2],
            [0.62, 1.25],
            [0.45, 1.8],
            [0.02, 2.4],
          ],
          8,
        )
      k.turn(
        land,
        0,
        5.4,
        0,
        [
          [1.15, 0],
          [1.2, 1.2],
          [0.95, 2.7],
          [0.5, 4],
          [0.12, 4.7],
          [0.01, 5.3],
        ],
        8,
      ).home()
    }
    c.inst((q) => tree(q, 0, 0, 0, 1.1, deep, c.rnd), spread(12, c.rnd, -32, 32, -16, -27, 0.4, 0.8, 1.3, not(-11, 21)))
    c.inst((q) => q.ball(key, 0, 0, 0, 0.8, 0.5), spread(14, c.rnd, -32, 32, -3.5, -12, -0.7, 0.5, 1.5))
    boat(k, -4, -0.7, -7, key, 0.8)
    front(c, 14, deep, 0.9)
    const perch = [
      [-7, 10.2, -20],
      [1, 13.2, -18],
      [9.5, 11.8, -19.5],
    ] as const
    // They keep watch from the domes, and leave when they have seen enough.
    startle(
      c,
      9,
      key,
      1.25,
      (i) => {
        const [x, y, z] = perch[i % 3] as (typeof perch)[number]
        return [x - 0.9 + Math.floor(i / 3) * 0.9, y - (i > 2 ? 0.9 : 0), z + 0.6]
      },
      { x: 2, y: 9.5, z: -15, r: 11, high: 0.8 },
      0.2,
      1.6,
    )
  },
  // A horseshoe of falling water.
  CG(k, c) {
    c.ground(-0.9, deep)
    bank(k, land, 0.9)
    path(k)
    const n = 15
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.06 + (0.88 * i) / (n - 1))
      const x = 5 - Math.cos(a) * 15
      const z = -17 - Math.sin(a) * 9
      const falls = i > 2 && i < 12
      k.box(i % 2 ? land : deep, x, -0.9, z - 1.2, 3.6, 7.4 + (i % 3) * 0.35, 3, -a + Math.PI / 2)
      if (falls)
        k.cut(
          paper,
          x,
          -0.9,
          z + 0.6,
          [
            [-1.25, 0],
            [1.25, 0],
            [1.05, 7.3],
            [0.3, 7.5],
            [-0.9, 7.35],
          ],
          0.3,
          0,
          1,
          0.05,
        ).cut(
          sky,
          x + 0.2,
          -0.9,
          z + 0.85,
          [
            [-0.5, 0],
            [-0.1, 0],
            [-0.15, 6.8],
            [-0.35, 6.9],
          ],
          0.2,
        )
    }
    for (let i = 0; i < 9; i++)
      c.move(
        (q) => q.ball(paper, 0, 0, 0, 1.5, 0.55),
        (m, t) => {
          const f = (t * 0.22 + i / 9) % 1
          m.position.set(-3 + i * 1.9 + Math.sin(i * 4) * 0.8, -0.8 + f * 2.2, -19 + Math.sin(i * 7) * 2)
          m.scale.setScalar(0.5 + Math.sin(f * Math.PI) * 0.7)
        },
      )
    c.inst(
      (q) => tree(q, 0, 0, 0, 1.25, deep, c.rnd),
      [
        ...spread(16, c.rnd, -32, -11, -10, -26, 0, 0.9, 1.5),
        ...spread(10, c.rnd, 21, 32, -10, -26, 0, 0.9, 1.5),
        ...spread(16, c.rnd, -12, 24, -29, -33, 6, 0.8, 1.2),
      ],
    )
    c.move(
      (q) => {
        boat(q, 0, 0, 0, key, 0.75, land)
        person(q, 0.6, 0.35, 0, hot, null, 0.8)
      },
      (m, t) => m.position.set(-2 + Math.sin(t * 0.15) * 4, -0.95 + Math.sin(t) * 0.04, -9),
    )
    front(c, 20, deep, 1.1)
  },
  // Four minarets, and boulders balanced since before anyone counted.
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
    front(c, 10, deep, 0.7)
    startle(c, 34, key, 0.62, (i) => [-7 + ((i * 3.7) % 13), 0.12, -3 - ((i * 1.9) % 4.6)], { x: 4, y: 7.5, z: -14, r: 9 }, 0.2)
  },
  // Flat-topped forts of the Sahyadri, and a train on a high viaduct.
  MH(k, c) {
    c.ground(0, land)
    path(k)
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
    k.place(-13, 0, -27, 0, 1.15)
      .cut(deep, 0, 0, 0, mesa, 5)
      .box(land, -0.2, 6.2, 0, 8.2, 0.5, 4)
      .box(key, -3, 6.7, 1, 0.8, 1.3, 0.8)
      .box(key, 2.4, 6.7, 1, 0.8, 1.3, 0.8)
      .box(key, -0.3, 6.7, 1, 5, 0.6, 0.4)
      .beam(key, [2.4, 8, 1], [2.4, 10.6, 1], 0.05)
      .cut(
        hot,
        2.4,
        9.2,
        1,
        [
          [0, 0],
          [0, 1.4],
          [-2.1, 1.05],
          [-1.5, 0.7],
          [-2.1, 0.3],
        ],
        0.04,
        0,
        1,
        0.25,
      )
      .home()
    k.place(20, 0, -29, 0, 0.95).cut(deep, 0, 0, 0, mesa, 5).home()
    for (let i = -8; i <= 8; i++) k.box(land, i * 4, 0, -17, 0.9, 4.6, 1.3)
    for (let i = -8; i < 8; i++)
      k.cut(
        land,
        i * 4 + 2,
        3,
        -17,
        [
          [-2, 2],
          [2, 2],
          [2, 0],
          [1.55, 0.05],
          [1.1, 0.75],
          [0, 1.15],
          [-1.1, 0.75],
          [-1.55, 0.05],
          [-2, 0],
        ],
        1.2,
      )
    k.box(deep, 0, 4.9, -17, 64, 0.25, 1.9)
    c.move(
      (q) => train(q, 6, paper, hot, 0.72),
      (m, t) => m.position.set(((t * 5.5) % 130) - 45, 5.1, -17),
    )
    for (const x of [-26, 13, 29])
      c.move(
        (q) => {
          for (let b = 0; b < 3; b++)
            q.place(0, 0, 0, 0, 1, (b / 3) * T).cut(
              paper,
              0,
              0,
              0,
              [
                [-0.12, 0],
                [0.12, 0],
                [0.05, 3],
                [-0.03, 3],
              ],
              0.06,
            )
          q.home().ball(hot, 0, 0, 0, 0.22)
        },
        (m, t) => {
          m.position.set(x, 9.2, -23)
          m.rotation.z = -t * 0.9 - x
        },
      )
    for (const x of [-26, 13, 29]) k.cyl(paper, x, 0, -23.3, 0.09, 0.2, 9.2, 6)
    c.inst(
      (q) => {
        for (let i = 0; i < 5; i++)
          q.cut(
            i % 2 ? deep : land,
            (i - 2) * 0.22,
            0,
            0,
            [
              [-0.05, 0],
              [0.05, 0],
              [0.3 - i * 0.14, 1.7],
            ],
            0.03,
            0,
            1,
            0.5,
          )
      },
      spread(110, c.rnd, -32, 32, -4, -13, 0, 0.8, 1.3),
    )
    c.inst((q) => tree(q, 0, 0, 0, 1, deep, c.rnd), spread(9, c.rnd, -32, 32, -14, -22))
    front(c, 20, deep, 1)
  },
  // A white church, coloured boats, palms leaning to the sea.
  GA(k, c) {
    c.ground(0, land)
    k.box(land, 0, -0.05, -8, 64.02, 0.06, 13)
    path(k, sky, 3)
    for (let i = 0; i < 3; i++)
      c.move(
        (q) => q.box(paper, 0, 0, 0, 64, 0.06, 0.35 + i * 0.1),
        (m, t) => m.position.set(0, 0.06, -14.6 - i * 2.6 + Math.sin(t * 0.7 + i * 1.5) * 0.8),
      )
    k.place(8, 0, -14.5, -0.12, 1.12)
      .box(paper, 0, 0, -3, 6.4, 5.4, 8)
      .roof(hot, 0, 5.3, -3, 0.1, 0.1, 0.1)
      .cut(
        paper,
        0,
        0,
        1.2,
        [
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
        ],
        0.5,
      )
    for (const s of [-1, 1])
      k.box(paper, s * 4.1, 0, 0.9, 1.9, 7.4, 1.9)
        .box(land, s * 4.1, 7.4, 0.9, 2.2, 0.25, 2.2)
        .turn(
          paper,
          s * 4.1,
          7.6,
          0.9,
          [
            [0.8, 0],
            [0.85, 0.5],
            [0.4, 1.3],
            [0.03, 1.7],
          ],
          8,
        )
        .cut(
          deep,
          s * 4.1,
          5,
          1.86,
          [
            [-0.4, 0],
            [0.4, 0],
            [0.4, 0.9],
            [0, 1.3],
            [-0.4, 0.9],
          ],
          0.06,
        )
    k.cut(
      deep,
      0,
      0,
      1.5,
      [
        [-0.75, 0],
        [0.75, 0],
        [0.75, 1.9],
        [0, 2.7],
        [-0.75, 1.9],
      ],
      0.06,
    )
      .cyl(land, 0, 4.4, 1.48, 0.7, 0.7, 0.05)
      .box(key, 0, 9.1, 1.2, 0.12, 1.3, 0.12)
      .box(key, 0, 9.75, 1.2, 0.8, 0.12, 0.12)
      .home()
    // The tide comes in over his feet, lifts the boats, and thinks better of it.
    const tide = (p: number, t: number) => ease(0.12, 0.33, p) * (1 - 0.75 * ease(0.38, 0.52, p)) + Math.sin(t * 0.8) * 0.03
    c.move(
      (q) => {
        q.box(sky, 0, 0, -7.5, 64, 0.03, 15)
        for (let i = 0; i < 27; i++) q.ball(paper, -31 + i * 2.4, 0.01, Math.sin(i * 2.1) * 0.3 - 0.6, 1.45, 0.03)
      },
      (m, t, p) => m.position.set(Math.sin(t * 0.4) * 0.4, 0.07, -13 + tide(p, t) * 14.4),
    )
    for (const [x, z, body, band, s, reach] of [
      [-6, -6.5, deep, hot, 0.95, 0.45],
      [-11, -8, hot, paper, 0.85, 0.35],
    ] as const)
      c.move(
        (q) => boat(q, 0, 0, 0, body, s, band),
        (m, t, p) => {
          const up = ease(reach, reach + 0.25, tide(p, t))
          m.position.set(x + up * 0.8, up * (0.28 + Math.sin(t * 1.3 + x) * 0.07), z)
          m.rotation.z = up * Math.sin(t * 1.1 + x) * 0.05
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
      (m, t) => m.position.set(((t * 0.5 + 20) % 76) - 38, Math.sin(t * 1.1) * 0.12, -30),
    )
    c.inst(
      (q) => palm(q, 0, 0, 0, 7.4, 0.9),
      [
        [-15, 0, -7, 0.2, 1],
        [-20, 0, -10, 2.6, 1.1],
        [-3, 0, -11, 0.4, 1.15],
        [16, 0, -9, 2.9, 1.05],
        [21, 0, -12, 0.3, 1.2],
        [26, 0, -7, 2.7, 0.95],
        [-28, 0, -8, 0.1, 1.05],
      ],
    )
    front(c, 9, deep, 0.7)
    birds(c, 9, -25)
  },
  // Hampi: the stone chariot among boulders.
  KA(k, c) {
    c.ground(0, land)
    path(k)
    // The chariot is stone and its wheels are stone. While he climbs, it goes for a drive.
    const BIG = 2.1
    const drive = (p: number) => 13 - ease(0.13, 0.5, p) * 17
    const go = (m: Object3D, p: number, x = 0, y = 0, z = 0) => {
      const d = drive(p) + x
      m.position.set(5 + d * Math.cos(0.35) - z * Math.sin(0.35), y, -23 + d * Math.sin(0.35) + z * Math.cos(0.35))
    }
    c.move(
      (k) => {
        k.place(0, 0, 0, 0, BIG)
          .box(deep, 0, 0, 0, 5.4, 0.5, 3.6)
          .box(land, 0, 0.5, 0, 4.6, 0.7, 3)
          .box(land, 0, 1.2, 0, 3.2, 2.2, 2.3)
          .box(deep, 0, 3.3, 0, 4.2, 0.35, 3.2)
          .box(land, 0, 3.65, 0, 3, 0.7, 2.1)
          .turn(
            land,
            0,
            4.3,
            0,
            [
              [1.4, 0],
              [1.2, 0.7],
              [0.7, 1.5],
              [0.35, 1.8],
              [0.02, 2.4],
            ],
            8,
          )
        for (const x of [-1.05, 0, 1.05]) k.box(key, x, 1.4, 1.17, 0.5, 1.5, 0.04)
        k.box(deep, 3.6, 0.2, 0, 1.3, 1.3, 0.8).ball(deep, 4.3, 1.6, 0, 0.55).home()
      },
      (m, _, p) => {
        go(m, p)
        m.rotation.y = -0.35
      },
    )
    for (const a of [-1.7, 1.7])
      c.move(
        (q) => {
          q.add(wheel(1.15 * BIG, 0.3 * BIG), paper, at(0, 0, 0)).add(wheel(0.42 * BIG, 0.42 * BIG), hot, at(0, 0, 0))
          for (let s = 0; s < 8; s++)
            q.beam(
              key,
              [0, 0, 0.17 * BIG],
              [Math.cos((s / 8) * T) * 1.02 * BIG, Math.sin((s / 8) * T) * 1.02 * BIG, 0.17 * BIG],
              0.05 * BIG,
            )
        },
        (m, _, p) => {
          go(m, p, a * BIG, 1.15 * BIG, 1.75 * BIG)
          m.rotation.set(0, -0.35, -drive(p) / (1.15 * BIG))
        },
      )
    for (let i = 0; i < 8; i++) k.box(land, 13 + (i % 4) * 2, 0, -14 - Math.floor(i / 4) * 3.4, 0.55, 3.6, 0.55)
    k.box(deep, 16, 3.6, -15.7, 7.6, 0.45, 4.6)
    const pile = (x: number, z: number, s: number) =>
      k
        .ball(land, x, s, z, 2 * s, 0.75, 1)
        .ball(deep, x + 2.4 * s, 0.7 * s, z + 0.5, 1.4 * s, 0.8, 1)
        .ball(land, x + 0.7 * s, 2.9 * s, z, 1.3 * s, 0.85, 1)
        .ball(hot, x + 0.4 * s, 4.4 * s, z, 0.55 * s, 0.9, 1)
    pile(-14, -14, 1.4)
    pile(-22, -20, 1.9)
    pile(26, -17, 1.6)
    pile(-9, -33, 1.7)
    c.inst((q) => palm(q, 0, 0, 0, 5, 0.3), spread(8, c.rnd, -32, 32, -16, -25, 0, 0.8, 1.1, not(0, 22)))
    c.inst((q) => q.ball(deep, 0, 0.3, 0, 0.7, 0.7), spread(24, c.rnd, -32, 32, -4, -20, 0, 0.4, 1.6, not(0, 20)))
    birds(c, 10, -26)
    front(c, 12, deep, 0.8)
    // The boulders he climbs, to look down on it all.
    for (let i = 0; i < 13; i++) {
      const w = 0.385 + i * 0.035
      const [y, z] = wayAt(SHOTS.KA.way, w)
      if (y < 0.5) continue
      const x = (w - 0.5) * 64
      const r = 1.75 + (i % 3) * 0.2
      k.ball(land, x, y - r * 0.72, z + 0.2, r, 0.72, 2)
      if (y > 2.2) k.ball(i % 2 ? deep : land, x + 0.9, y - 3.5, z + 0.5, 2.3, 0.7, 2)
      if (y > 4.4) k.ball(i % 2 ? land : deep, x - 0.4, y - 5.3, z + 0.8, 2.5, 0.6, 2)
    }
  },
  // Backwaters. He goes by canoe.
  KL(k, c) {
    c.ground(-0.2, deep)
    c.ride()
    k.box(land, 0, -0.3, -15.5, 64.02, 0.75, 5)
    c.inst(
      (q) => palm(q, 0, 0, 0, 7.6, 0.8, land),
      [
        ...Array.from({ length: 13 }, (_, i): [number, number, number, number, number] => [
          -30 + i * 5 + c.rnd() * 2,
          0.4,
          -14 - c.rnd() * 2.6,
          i % 3 ? 0.2 : 2.9,
          0.85 + c.rnd() * 0.4,
        ]),
      ],
    )
    c.move(
      (q) => {
        q.place(0, 0, 0, 0, 1.15).cut(
          key,
          0,
          0,
          0,
          [
            [-6.4, 1.6],
            [-5, 0.1],
            [5, 0.1],
            [6.6, 1.9],
            [5, 0.75],
            [-5, 0.7],
          ],
          2.2,
        )
        q.cut(
          hot,
          0,
          0.7,
          0,
          [
            [-4.6, 0],
            [4.4, 0],
            [4.2, 1.4],
            [3, 2.3],
            [0.4, 2.7],
            [-2.6, 2.4],
            [-4.3, 1.5],
          ],
          2,
        )
        for (const x of [-3, -1.5, 0, 1.5])
          q.cut(
            key,
            x,
            0.95,
            1.01,
            [
              [-0.42, 0],
              [0.42, 0],
              [0.42, 0.75],
              [0, 1.05],
              [-0.42, 0.75],
            ],
            0.05,
          )
        q.box(hot, 3, 0.75, 1.02, 1.5, 0.3, 0.06).home()
        person(q, 6, 1.2, 0, paper, null, 0.9)
        q.beam(key, [6.3, 3.4, 0.2], [7.2, -0.3, 0.2], 0.04)
      },
      (m, t) => m.position.set(9 - ((t * 0.32) % 18), -0.2 + Math.sin(t * 0.8) * 0.05, -9),
    )
    // Chinese net on the left bank
    k.place(-13, 0, -12).beam(key, [0, 0, 0], [3.8, 5.4, 0], 0.09).beam(key, [0, 0, 0], [-3, 3.8, 0], 0.07)
    for (const [a, b] of [
      [-2.2, -1.5],
      [2.2, -1.5],
      [-2.2, 1.5],
      [2.2, 1.5],
    ] as const)
      k.beam(key, [3.8, 5.4, 0], [3.8 + a, 2.2, b], 0.045)
    k.box(sky, 3.8, 1.9, 0, 4, 0.08, 2.7).home()
    hut(k, 14, 0.4, -15, paper, hot, 1.15)
    hut(k, 20, 0.4, -16, land, deep, 1)
    c.inst(
      (q) => q.cyl(land, 0, 0, 0, 0.55, 0.55, 0.05, 9).ball(hot, 0.1, 0.12, 0, 0.13),
      spread(46, c.rnd, -32, 32, 5, -8, -0.18, 0.6, 1.3),
    )
    birds(c, 8, -20, paper)
  },
  // A gateway tower crowded with painted gods.
  TN(k, c) {
    c.ground(0, land)
    path(k)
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
    // kolam on the ground
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) k.box(paper, -2 + i * 0.7, 0.01, -5.2 - j * 0.8, 0.34, 0.03, 0.4, Math.PI / 4)
    cow(k, 14, 0, -9, paper, 1, 2.7)
    front(c, 8, deep, 0.7)
  },
  // Red chillies drying to the horizon.
  AP(k, c) {
    c.ground(0, land)
    path(k, sky)
    // beds of red, with people-wide alleys between
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 5; j++) if ((i * 3 + j) % 7 !== 0) k.box(hot, -29 + i * 7.2 + (j % 2) * 1.4, 0, -4.6 - j * 3.7, 5.9, 0.22, 2.9)
    for (const [x, z, s] of [
      [3.4, -9, 1.15],
      [9.4, -12, 1.45],
      [-6, -12.6, 1.3],
      [15.5, -9.6, 1.1],
      [-15, -14, 1.5],
      [24, -14, 1.5],
    ] as const)
      k.cyl(paper, x, 0.2, z, 2.75 * s, 2.75 * s, 0.1, 14)
        .cone(hot, x, 0.25, z, 2.3 * s, 2.1 * s, 13)
        .cone(deep, x + 1.1 * s, 0.2, z - 0.9, 1.8 * s, 1.5 * s, 11)
    for (let i = 0; i < 12; i++)
      person(
        k,
        -15 + i * 3.1 + c.rnd() * 1.6,
        0.1,
        -6.4 - (i % 4) * 3.7,
        ([paper, deep, land, paper] as const)[i % 4],
        i % 2 ? hot : null,
        1.12,
      )
    c.inst((q) => q.box(paper, 0, 0, 0, 1.1, 1.5, 0.8).ball(hot, 0, 1.5, 0, 0.5, 0.5), spread(12, c.rnd, -32, 32, -20, -24, 0, 0.9, 1.2))
    // the temple gate on the hill, far off
    k.cut(
      deep,
      9,
      -0.2,
      -34,
      [
        [-18, 0],
        [-10, 2.4],
        [-4, 4.4],
        [5, 4.6],
        [11, 2.2],
        [18, 0],
      ],
      4,
    )
    k.place(9, 4.2, -33.5, 0, 1.15).box(paper, 0, 0, 0, 5, 1.6, 2)
    for (let i = 0; i < 6; i++) k.box(i % 2 ? hot : paper, 0, 1.6 + i * 0.9, 0, 4.5 - i * 0.56, 0.9, 1.8 - i * 0.16)
    k.turn(
      hot,
      0,
      7,
      0,
      [
        [0.9, 0],
        [1, 0.3],
        [0.4, 0.9],
        [0.02, 1.3],
      ],
      8,
    ).home()
    c.inst((q) => palm(q, 0, 0, 0, 7.6, 0.15), spread(9, c.rnd, -32, 32, -20, -28, 0, 0.9, 1.25, not(-1, 19, -40)))
    // an ox cart with the day's load
    k.box(key, -1.6, 0.75, -6.9, 3.2, 0.3, 1.5).cone(hot, -1.6, 1, -6.9, 1.5, 1.3, 9)
    k.add(wheel(0.72, 0.16), key, at(-1.6, 0.72, -6.05))
    cow(k, 1.5, 0, -6.9, paper, 0.95)
    birds(c, 11, -26)
  },
  // The great wheel at Konark, first light off the sea.
  OD(k, c) {
    c.ground(0, land)
    path(k)
    k.box(land, 6, 0, -16.6, 17, 4.6, 4).box(deep, 6, 4.6, -16.6, 17.6, 0.5, 4.6).box(deep, 6, -0.05, -16.3, 18, 0.7, 4.6)
    // The sun parked its chariot here. When he walks past, the wheels remember.
    for (const x of [1.2, 9.4])
      c.move(
        (q) => {
          const r = 2.35
          q.add(ringG(r, r - 0.34, 0.5), deep, at(0, 0, 0))
            .add(ringG(r * 0.6, r * 0.52, 0.42), deep, at(0, 0, 0))
            .add(wheel(0.5, 0.75), hot, at(0, 0, 0))
          for (let n = 0; n < 16; n++)
            q.beam(
              n % 2 ? land : deep,
              [0, 0, 0.15],
              [Math.cos((n / 16) * T) * (r - 0.2), Math.sin((n / 16) * T) * (r - 0.2), 0.15],
              n % 2 ? 0.05 : 0.11,
            )
        },
        (m, _t, p) => {
          m.position.set(x, 2.6, -14.4)
          m.rotation.z = -ease(0.08, 0.5, p) * T * 0.8
        },
      )
    // pyramid roof of the hall
    for (let i = 0; i < 9; i++) k.box(i % 3 === 2 ? deep : land, 6, 5.1 + i * 0.72, -18, 13 - i * 1.32, 0.66, 5.4 - i * 0.42)
    k.turn(
      land,
      6,
      11.5,
      -18,
      [
        [1.4, 0],
        [1.9, 0.5],
        [1.5, 1],
        [0.5, 1.3],
        [0.5, 1.7],
        [0.02, 2.3],
      ],
      12,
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
      spread(18, c.rnd, -32, 32, -10, -26, 0, 0.8, 1.3, not(-5, 17)),
    )
    for (let i = 0; i < 9; i++)
      k.place(-17 + i * 1.15, 0.02, -7 + Math.sin(i * 2) * 1.4, i, 0.6)
        .ball(deep, 0, 0.2, 0, 0.6, 0.4, 1)
        .ball(key, 0.62, 0.16, 0, 0.18)
        .home()
    person(k, -4, 0, -9, hot, land)
    person(k, -5.2, 0, -9.6, paper)
    birds(c, 10, -24)
    front(c, 16, deep, 1)
  },
  // Howrah Bridge, a yellow taxi, the ferry.
  WB(k, c) {
    c.ground(-0.9, deep)
    bank(k, key, 0.9)
    path(k, sky)
    const bz = -22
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
    k.box(key, 4, 3.6, bz, 64, 0.5, 3.4)
    for (let i = 0; i < 6; i++)
      c.move(
        (q) => {
          q.box(i % 2 ? hot : land, 0, 0, 0, 1.7, 0.75, 0.9)
        },
        (m, t) => m.position.set((((i % 2 ? 1 : -1) * t * 2.2 + i * 11 + 640) % 64) - 32, 4.1, bz + (i % 2 ? 0.6 : -0.6)),
      )
    c.move(
      (q) => {
        q.box(land, 0, 0.32, 0, 3.4, 0.62, 1.5)
          .cut(
            land,
            -0.1,
            0.9,
            0,
            [
              [-1.2, 0],
              [1.15, 0],
              [0.75, 0.68],
              [-0.8, 0.68],
            ],
            1.3,
          )
          .cut(
            sky,
            -0.1,
            0.96,
            0,
            [
              [-0.95, 0],
              [0.9, 0],
              [0.62, 0.5],
              [-0.65, 0.5],
            ],
            1.36,
          )
          .box(deep, 0, 0.52, 0, 3.42, 0.1, 1.54)
        for (const x of [-1.05, 1.05]) q.add(wheel(0.36, 1.6), key, at(x, 0.36, 0))
      },
      // It passes when he does, however fast the thumb is.
      (m, _, p) => m.position.set(21 - clamp01((p - 0.12) / 0.36) * 50, 0, -1.0),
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
    boat(k, -9, -0.9, -7.5, key, 0.85, land)
    // far bank
    for (let i = 0; i < 15; i++) k.box(i % 3 ? deep : land, -30 + i * 4.3, -0.9, -36 - (i % 2) * 2, 3.4, 3.4 + ((i * 7) % 5), 3)
    birds(c, 13, -24)
    front(c, 6, key, 0.7)
  },
  // Red earth, elephants at the edge of the forest, a steel town glowing behind.
  JH(k, c) {
    c.glow(6, 6, -27, 22)
    c.ground(0, land)
    path(k)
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
    const elephant = (q: Kit, s: number) =>
      q
        .place(0, 0, 0, 0, s)
        .cut(
          key,
          0,
          0,
          0,
          [
            [-1.7, 0],
            [-1.75, 1.4],
            [-1.95, 0.8],
            [-1.95, 1.7],
            [-1.4, 2.35],
            [-0.2, 2.6],
            [0.8, 2.45],
            [1.35, 2.65],
            [1.95, 2.5],
            [2.35, 1.95],
            [2.45, 1.0],
            [2.6, 0.35],
            [2.4, 0.25],
            [2.2, 0.9],
            [2.0, 1.45],
            [1.6, 1.2],
            [1.05, 1.1],
            [1.0, 0],
            [0.5, 0],
            [0.45, 0.95],
            [-0.95, 0.95],
            [-1.15, 0],
          ],
          1,
        )
        .cut(
          deep,
          1.25,
          1.35,
          0.56,
          [
            [-0.5, 0],
            [0.3, 0.1],
            [0.35, 0.9],
            [-0.3, 1.05],
          ],
          0.1,
        )
        .cut(
          paper,
          2.05,
          1.2,
          0.3,
          [
            [0, 0],
            [0.55, -0.25],
            [0.5, -0.1],
            [0.05, 0.16],
          ],
          0.08,
        )
        .home()
    c.move(
      (q) => {
        elephant(q, 1.35)
        q.place(0, 0, 0)
      },
      (m, t) => m.position.set(-3 + ((t * 0.3) % 14), Math.abs(Math.sin(t * 1.4)) * 0.05, -10.5),
    )
    c.move(
      (q) => elephant(q, 0.72),
      (m, t) => m.position.set(-7.4 + ((t * 0.3) % 14), Math.abs(Math.sin(t * 2 + 1)) * 0.06, -10.2),
    )
    c.inst((q) => tree(q, 0, 0, 0, 1.5, deep, c.rnd), spread(30, c.rnd, -32, 32, -12.5, -24, 0, 0.8, 1.4, not(-6, 16, -20)))
    front(c, 24, key, 1.2)
    // And one that nobody saw coming: it crosses between him and us, and takes the light with it.
    c.move(
      (q) => elephant(q, 2.5),
      (m, t, p) => {
        m.position.set(8.4 + (0.485 - p) * 190, Math.abs(Math.sin(t * 1.5)) * 0.1 - 0.2, 5)
        m.rotation.y = Math.PI
        m.visible = p > 0.3 && p < 0.62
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
      (m, t) => m.position.set(((t * 1.6 + 10) % 60) - 30, 0, -3.6),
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
  },
  // The ghats at sunrise, seen the way everyone first sees them: from the steps.
  UP(k, c) {
    c.ground(-1.1, deep)
    k.box(land, 0, -1.1, 0.3, 64.02, 1.1, 3.4)
    path(k)
    // steps climb away to the left, the river opens to the right
    for (let s = 0; s < 9; s++) k.box(s % 2 ? sky : land, 1, -1.1, -17 - s * 0.85, 44, 0.9 + s * 0.62, 0.9)
    const z = -25.5
    const wall: [number, number, number, Ink][] = [
      [-18, 7, 8, hot],
      [-10.5, 6, 6.2, paper],
      [-4, 5.4, 9.2, land],
      [2, 5, 6.8, hot],
      [8, 6, 8.6, paper],
      [14.4, 5.6, 7, land],
      [20.4, 5.4, 9, hot],
    ]
    for (const [x, w, h, ink] of wall) {
      k.box(ink, x, 4.4, z, w, h, 3)
      for (let r = 0; r < 3; r++)
        for (let q = 0; q < 4; q++)
          k.cut(
            key,
            x - w / 2 + (w * (q + 0.5)) / 4,
            5.2 + r * (h / 3.2),
            z + 1.53,
            [
              [-0.28, 0],
              [0.28, 0],
              [0.28, 0.7],
              [0, 1],
              [-0.28, 0.7],
            ],
            0.05,
          )
    }
    shikhara(k, -7.4, 4.2, -21.5, 8.5, land)
    shikhara(k, 5, 3.8, -21, 10.5, hot, land)
    shikhara(k, 11.4, 4.2, -21.5, 7.5, paper)
    for (let i = 0; i < 9; i++) {
      const x = -15 + i * 3.9
      k.beam(key, [x, -0.4, -15.8], [x, 1.7, -15.8], 0.05)
        .place(x, 1.4, -15.8, i)
        .cone(i % 2 ? hot : land, 0, 0, 0, 1.25, 0.6, 9)
        .home()
    }
    for (let i = 0; i < 12; i++)
      person(k, -16 + i * 3 + c.rnd(), -0.3 + (i % 3) * 0.62, -16.8 - (i % 3) * 0.85, ([paper, hot, land, key] as const)[i % 4])
    for (let i = 0; i < 4; i++)
      c.move(
        (q) => {
          boat(q, 0, 0, 0, i % 2 ? key : deep, 1.05, hot)
          for (let j = 0; j < 3; j++) person(q, -1 + j, 0.35, 0, ([paper, hot, land] as const)[j % 3], null, 0.75)
        },
        (m, t) => {
          m.position.set(-18 + i * 10 + Math.sin(t * 0.1 + i) * 4, -1.15 + Math.sin(t * 0.9 + i) * 0.05, -6 - i * 1.9)
          m.rotation.y = i % 2 ? Math.PI : 0
        },
      )
    for (let i = 0; i < 10; i++)
      c.move(
        (q) => q.cyl(hot, 0, 0, 0, 0.2, 0.12, 0.1, 7).ball(paper, 0, 0.18, 0, 0.08),
        (m, t) => m.position.set(((i * 6.3 + t * 0.35) % 60) - 30, -1.08, -3.2 - (i % 4) * 0.9),
      )
    // The winter gulls come for him, as they come for every boat.
    startle(
      c,
      30,
      paper,
      0.6,
      (i) => [-16 + ((i * 5.7) % 34), -0.9, -6 - ((i * 2.3) % 8)],
      { x: -1, y: 2.6, z: -5.5, r: 7, high: 0.9 },
      0.14,
      7,
    )
  },
  // Water gushing from a tubewell, a tractor, white egrets.
  HR(k, c) {
    c.ground(0, land)
    path(k)
    k.place(5, 0, -10.5, 0, 1.25)
      .box(paper, 0, 0, 0, 3, 2.5, 2.4)
      .box(hot, 0, 2.5, 0, 3.4, 0.22, 2.8)
      .box(key, -0.4, 0, 1.22, 0.8, 1.6, 0.05)
      .cyl(deep, 2.4, 0, 0.2, 0.2, 0.2, 1.7, 8)
      .box(deep, 2.95, 1.55, 0.2, 1.2, 0.36, 0.36)
    k.box(sky, 4.7, 0, 0.2, 2.6, 0.85, 2.2).box(deep, 4.7, 0.86, 0.2, 2.2, 0.03, 1.8).home()
    c.move(
      (q) =>
        q.cut(
          paper,
          0,
          0,
          0,
          [
            [0, 1.0],
            [0, 1.4],
            [0.7, 1.3],
            [1.25, 0.8],
            [1.5, 0],
            [0.95, 0],
            [0.7, 0.65],
            [0.3, 0.95],
          ],
          0.36,
        ),
      (m, t, p) => {
        // The power comes on as he passes: a cough, then the whole field's water.
        const on = ease(0.12, 0.15, p) * (p < 0.2 ? 0.35 + 0.35 * Math.sin(t * 13) : 1)
        m.position.set(9.4, 1.1, -10.2)
        m.scale.set(on + 0.001 + Math.sin(t * 9) * 0.03 * on, on + 0.001 + Math.sin(t * 7) * 0.04 * on, 1)
      },
    )
    k.box(deep, 0, 0.03, -7.2, 64, 0.03, 0.8)
    c.move(
      (q) => {
        q.box(hot, 0.4, 0.95, 0, 1.9, 0.75, 0.8)
          .box(hot, -0.9, 0.9, 0, 1, 0.5, 1.2)
          .box(key, 1.2, 1.7, 0, 0.12, 0.8, 0.12)
          .box(key, 1.36, 1.0, 0, 0.1, 0.62, 0.7)
        for (const zz of [-0.66, 0.66])
          q.add(wheel(0.95, 0.36), key, at(-0.95, 0.95, zz))
            .add(wheel(0.4, 0.42), land, at(-0.95, 0.95, zz))
            .add(wheel(0.52, 0.26), key, at(1.1, 0.52, zz))
        person(q, -0.7, 1.3, 0, paper, null, 0.85)
        q.ball(hot, -0.7, 2.68, 0, 0.2)
        q.box(deep, -3.4, 0.9, 0, 3, 1, 1.6).add(wheel(0.5, 1.7), key, at(-3.4, 0.5, 0))
        for (let i = 0; i < 6; i++) q.ball(land, -4.3 + i * 0.36, 2.0 + (i % 2) * 0.2, 0, 0.55)
      },
      (m, t) => m.position.set(((t * 1.5 + 14) % 66) - 33, Math.abs(Math.sin(t * 6)) * 0.03, -15.5),
    )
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
              [0.12 - i * 0.07, 0.8],
            ],
            0.03,
            0,
            1,
            0.7,
          )
      },
      spread(190, c.rnd, -32, 32, -3, -6.2, 0, 0.8, 1.2),
    )
    c.inst(
      (q) => {
        q.ball(paper, 0, 0.72, 0, 0.24, 0.75)
          .beam(paper, [0.16, 0.8, 0], [0.32, 1.25, 0], 0.045)
          .ball(paper, 0.34, 1.28, 0, 0.09)
          .box(hot, 0.5, 1.24, 0, 0.24, 0.05, 0.05)
          .beam(key, [0, 0, 0], [0, 0.6, 0], 0.025)
      },
      spread(13, c.rnd, -26, 26, -7.6, -14, 0, 0.8, 1.2, not(1, 13)),
    )
    c.inst((q) => acacia(q, 0, 0, 0, 1.7), spread(9, c.rnd, -32, 32, -18, -27, 0, 0.9, 1.4))
    c.inst((q) => tree(q, 0, 0, 0, 1.2, deep, c.rnd), spread(12, c.rnd, -32, 32, -22, -29))
    for (const x of [-20, -17.6, 20, 23])
      k.turn(
        land,
        x,
        0,
        -13,
        [
          [0.95, 0],
          [1.05, 0.9],
          [0.7, 1.8],
          [0.06, 2.4],
        ],
        9,
      )
    front(c, 20, deep, 0.8)
    startle(c, 15, paper, 0.72, (i) => [-9 + ((i * 4.1) % 17), 0.5, -7.4 - ((i * 1.7) % 4)], { x: 1, y: 5, z: -11, r: 9 }, 0.2, 6)
    // Wheat close enough to lie down in.
    c.inst(
      (q) => {
        for (let i = 0; i < 5; i++) {
          const x = (i - 2) * 0.2
          q.cut(
            i % 2 ? deep : land,
            x,
            0,
            (i % 3) * 0.14,
            [
              [-0.03, 0],
              [0.03, 0],
              [0.1 - i * 0.05, 1.15 + (i % 3) * 0.2],
            ],
            0.03,
            0,
            1,
            0.55,
          )
          q.ball(hot, x + 0.08 - i * 0.05, 1.2 + (i % 3) * 0.2, (i % 3) * 0.14, 0.075, 2.2, 0, 0.6)
        }
      },
      spread(44, c.rnd, -32, 32, 2.4, 5.4, -0.2, 0.85, 1.35),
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
      [...spread(230, c.rnd, -32, 32, -2.4, -11, 0, 0.9, 1.35), ...spread(70, c.rnd, -32, 32, 3.2, 6, 0, 0.8, 1.1)],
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
    const truck = (q: Kit) => {
      q.box(hot, 0, 0.75, 0, 4.6, 2.3, 1.9)
        .box(land, 0, 3.0, 0, 4.7, 0.3, 2)
        .box(deep, 0, 1.6, 0, 4.64, 0.45, 1.94)
        .box(hot, 3.1, 0.75, 0, 1.5, 1.6, 1.9)
        .cut(
          land,
          3.0,
          2.3,
          0,
          [
            [-0.8, 0],
            [0.9, 0],
            [1.1, 1.0],
            [0.4, 1.35],
            [-0.6, 1.1],
          ],
          1.9,
        )
        .box(sky, 3.88, 1.55, 0, 0.06, 0.65, 1.5)
      for (let i = 0; i < 7; i++)
        q.ball(([paper, deep, land] as const)[i % 3] as Ink, -1.9 + i * 0.62, 1.2, 0.98, 0.17).ball(
          ([land, paper, deep] as const)[i % 3] as Ink,
          -1.9 + i * 0.62,
          2.5,
          0.98,
          0.17,
        )
      for (const x of [-1.6, -0.6, 2.9]) q.add(wheel(0.55, 2), key, at(x, 0.55, 0))
    }
    c.move(truck, (m, t) => m.position.set(36 - ((t * 2.1 + 12) % 72), Math.abs(Math.sin(t * 5)) * 0.03, -12.6))
    // The other one is late. Horn OK please.
    c.move(truck, (m, t, p) => {
      m.position.set(1.5 + (p - 0.37) * 150, Math.abs(Math.sin(t * 9)) * 0.05, 3)
      m.scale.setScalar(1.12)
      m.visible = p > 0.15 && p < 0.7
    })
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
  },
  // Snow, deodars, a wooden temple and the little train that refuses to hurry.
  HP(k, c) {
    c.ground(0, paper)
    path(k, sky)
    k.cut(
      deep,
      -2,
      0,
      -24,
      [
        [-32, 0],
        [-32, 4.6],
        [-20, 5.6],
        [-6, 4.8],
        [8, 6],
        [22, 5],
        [34, 6],
        [34, 0],
      ],
      3,
    )
    k.cut(
      paper,
      -2,
      4.2,
      -23.8,
      [
        [-32, 0.4],
        [-20, 1.4],
        [-6, 0.6],
        [8, 1.8],
        [22, 0.8],
        [34, 1.8],
        [34, 1.2],
        [22, 0.1],
        [8, 1.1],
        [-6, 0],
        [-20, 0.8],
        [-32, -0.1],
      ],
      3.6,
    )
    for (let i = -6; i < 7; i++) {
      k.box(land, i * 4.6, 0, -17, 0.8, 3.4, 1.2).cut(
        land,
        i * 4.6 + 2.3,
        1.9,
        -17,
        [
          [-2.3, 2],
          [2.3, 2],
          [2.3, 0],
          [1.8, 0],
          [1.3, 0.9],
          [0, 1.35],
          [-1.3, 0.9],
          [-1.8, 0],
          [-2.3, 0],
        ],
        1.1,
      )
    }
    k.box(paper, 0, 3.85, -17, 64, 0.2, 1.7)
    c.move(
      (q) => train(q, 4, hot, paper, 0.5),
      // He is faster on foot, and he knows it.
      (m, t, p) => m.position.set(-3.5 + (p - 0.1) * 9 + Math.sin(t * 0.3) * 0.4, 4.05, -17),
    )
    // kath-kuni tower
    k.place(6.5, 0, -11.5, -0.2, 1.05)
    for (let i = 0; i < 9; i++) k.box(i % 2 ? key : land, 0, i * 0.55, 0, 3.4, 0.55, 3.2)
    k.box(land, 0, 4.95, 0, 4.9, 1.5, 4.6).box(key, 0, 4.9, 0, 5.1, 0.18, 4.8)
    for (let i = 0; i < 6; i++) k.box(key, -2 + i * 0.8, 5.25, 2.32, 0.4, 0.85, 0.05)
    k.roof(deep, 0, 6.4, 0, 4.9, 2.4, 4.6, 0.75).roof(paper, 0, 6.62, 0, 4.7, 2.35, 4.2, 0.55).home()
    c.inst(
      (q) => pine(q, 0, 0, 0, 7, true),
      [...spread(30, c.rnd, -32, 32, -8, -15, 0, 0.7, 1.2, not(1, 12)), ...spread(16, c.rnd, -32, 32, -19, -22, 0, 0.9, 1.4)],
    )
    c.inst((q) => pine(q, 0, 0, 0, 5, false, key), spread(26, c.rnd, -32, 32, -25, -28, 4, 0.7, 1.1))
    c.inst(
      (q) => q.ball(paper, 0, 0, 0, 0.8, 0.45),
      spread(26, c.rnd, -32, 32, 5, -7, 0, 0.5, 1.6, (_x, z) => z > -2 && z < 3),
    )
  },
  // A thread of a bridge over green water, bells, lamps going downstream.
  UK(k, c) {
    c.ground(-1, land)
    bank(k, sky, 1)
    path(k, paper)
    const top = (x: number) => 4.2 + ((x - 4) / 17) ** 2 * 6
    for (const s of [-1, 1])
      for (const z of [-19, -21]) k.box(hot, 4 + s * 17, -1, z, 1.1, 12.2, 1.1).box(paper, 4 + s * 17, 11.2, z, 1.5, 0.4, 1.5)
    for (const s of [-1, 1]) k.box(hot, 4 + s * 17, 9.4, -20, 0.9, 0.6, 3)
    for (const z of [-19, -21])
      for (let i = 0; i < 24; i++) {
        const a = -13 + (i * 34) / 24
        const b = a + 34 / 24
        k.beam(key, [a, top(a), z], [b, top(b), z], 0.09).beam(key, [a, top(a), z], [a, 3.4, z], 0.035)
      }
    k.box(key, 4, 3.2, -20, 35, 0.22, 2.2).box(hot, -21, 3.2, -20, 16, 0.22, 2.2).box(hot, 29, 3.2, -20, 16, 0.22, 2.2)
    for (let i = 0; i < 5; i++)
      c.move(
        (q) => person(q, 0, 0, 0, ([hot, paper, land, hot, deep] as const)[i] as Ink, null, 0.85),
        (m, t) => m.position.set(-11 + ((i * 7 + (i % 2 ? t : -t) * 0.6 + 300) % 30), 3.42, -20),
      )
    // the temple with its many floors
    for (let i = 0; i < 6; i++) k.box(i % 2 ? hot : paper, 15.5, -0.2 + i * 1.5, -28, 9 - i * 1.1, 1.5, 5 - i * 0.5)
    shikhara(k, 15.5, 8.6, -28, 5, hot)
    for (let i = 0; i < 6; i++) k.box(i % 2 ? sky : paper, 4, -1 + i * 0.16, -14.6 - i * 0.5, 26, 0.16, 0.6)
    c.inst((q) => q.ball(paper, 0, 0, 0, 0.75, 0.6), spread(34, c.rnd, -32, 32, -3, -13, -1, 0.4, 1.8))
    c.move(
      (q) => {
        q.cut(
          hot,
          0,
          0,
          0,
          [
            [-1.9, 0.75],
            [-1.4, 0],
            [1.4, 0],
            [2, 0.8],
            [1.4, 0.55],
            [-1.4, 0.55],
          ],
          1.2,
        )
        for (let i = 0; i < 4; i++) {
          q.cyl(deep, -0.9 + i * 0.6, 0.4, 0, 0.16, 0.22, 0.55, 6).ball(land, -0.9 + i * 0.6, 1.12, 0, 0.15)
        }
      },
      (m, t) => {
        m.position.set(((t * 1.9) % 66) - 33, -1 + Math.sin(t * 2.3) * 0.13, -8.5)
        m.rotation.z = Math.sin(t * 2) * 0.07
      },
    )
    for (let i = 0; i < 9; i++)
      c.move(
        (q) => q.cyl(deep, 0, 0, 0, 0.22, 0.12, 0.1, 7).cone(hot, 0, 0.08, 0, 0.09, 0.34, 6),
        (m, t) => m.position.set(((i * 7.1 + t * 0.8) % 62) - 31, -0.98, -4 - (i % 3)),
      )
    c.inst(
      (q) =>
        q
          .ball(deep, 0, 0.9, 0, 1.9, 0.85, 1, 0.1)
          .ball(deep, 1.7, 0.4, 0.5, 1.4, 0.85, 1, 0.1)
          .ball(land, -1.2, 0.2, 0.8, 1.2, 0.8, 1, 0.1),
      spread(64, c.rnd, -32, 32, -23, -33, 0.2, 0.7, 1.35, not(9, 22, -30)),
    )
    // Evening on the river: everyone puts one small flame on the water and lets go.
    c.swarm(
      46,
      (q) => q.cyl(deep, 0, 0, 0, 0.2, 0.12, 0.1, 6).cone(hot, 0, 0.08, 0, 0.1, 0.4, 5),
      (i, t, p) => {
        const lit = ease(0.12 + (i % 23) * 0.012, 0.16 + (i % 23) * 0.012, p)
        return [
          ((i * 7.3 + t * (0.5 + (i % 5) * 0.09)) % 62) - 31,
          -0.97 + Math.sin(t * 1.4 + i) * 0.03,
          -6.5 - ((i * 1.37) % 9.5),
          i,
          lit * 1.9 + 0.001,
          0.8 + Math.abs(Math.sin(t * 7 + i)) * 0.5,
        ]
      },
    )
  },
  // Prayer flags, a monastery, and the third highest mountain on earth.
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
    k.string(F, [-20, 7.6, -11], [-2, 5.8, -12.5], 26, 1.8, 0.5, key)
      .string(F, [-20, 7.6, -11], [6, 9.4, -17], 34, 2.6, 0.46, key)
      .string(F, [15, 9, -14], [28, 5, -9], 20, 1.7, 0.55, key)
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
    for (let i = 0; i < 3; i++)
      c.move(
        (q) => {
          for (let j = 0; j < 5; j++) q.ball(paper, j * 1.9 - 4, Math.sin(j * 2) * 0.3, 0, 1.4, 0.42)
        },
        (m, t) => m.position.set(((t * 0.35 + i * 24) % 76) - 38, 3.4 + i * 0.7, -30 - i * 2),
      )
    front(c, 14, key, 0.9)
  },
  // A bridge that is still growing.
  ML(k, c) {
    c.ground(-1.7, deep)
    k.box(land, 0, -1.7, 0.3, 64.02, 1.7, 3.2)
    path(k)
    const r = c.rnd
    // two banks and pale water falling a long way behind
    k.cut(
      land,
      -14,
      -1.7,
      -14,
      [
        [-18, 0],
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
        [7, 9],
        [8, 0],
      ],
      6,
    )
    for (const [x, w, h] of [
      [-0.5, 0.9, 12],
      [6.4, 1.5, 14.5],
      [12, 0.7, 11],
    ] as const)
      k.cut(
        paper,
        x,
        -1.6,
        -27,
        [
          [-w, 0],
          [w, 0],
          [w * 0.6, h],
          [-w * 0.5, h],
        ],
        0.4,
      )
    k.cut(
      deep,
      5,
      -1.7,
      -28.4,
      [
        [-37, 0],
        [-37, 11],
        [-20, 13],
        [-6, 11.6],
        [2, 14.6],
        [12, 12],
        [24, 13.4],
        [37, 10],
        [37, 0],
      ],
      2,
    )
    const X0 = -5
    const W = 19.5
    const deck = (u: number) => 3.1 - Math.sin(Math.PI * u) * 0.85
    // roots, plaited: a floor and two rails
    for (let j = 0; j < 17; j++) {
      const rail = j > 8
      const side = j % 2 ? -10.1 : -11.7
      const z0 = rail ? side : -10.2 - (j % 5) * 0.36
      const lift = rail ? 1.25 + ((j - 9) % 4) * 0.14 : (j % 3) * -0.12
      let p: [number, number, number] = [X0, deck(0) + lift, z0]
      for (let i = 1; i <= 12; i++) {
        const u = i / 12
        const n: [number, number, number] = [X0 + W * u, deck(u) + lift + (r() - 0.5) * 0.2, z0 + (r() - 0.5) * 0.24]
        k.beam(j % 4 === 0 ? deep : key, p, n, rail ? 0.07 : 0.17 - (j % 3) * 0.03)
        p = n
      }
    }
    for (let i = 1; i < 26; i++) {
      const u = i / 26
      for (const z of [-10.1, -11.7])
        k.beam(key, [X0 + W * u + (r() - 0.5) * 0.5, deck(u), z], [X0 + W * u + (r() - 0.5) * 1.1, deck(u) + 1.35, z], 0.035)
      if (i % 3 === 0) k.beam(key, [X0 + W * u, deck(u), -10.6], [X0 + W * u + (r() - 0.5) * 0.6, deck(u) - 0.8 - r() * 1.6, -10.6], 0.03)
    }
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
      (m, t) => {
        const u = 1 - ((0.2 + t * 0.022) % 1)
        m.position.set(X0 + W * u, deck(u) + 0.12, -11.5)
        m.rotation.y = Math.PI
      },
    )
    c.inst(
      (q) => q.ball(land, 0, 0.2, 0, 1, 0.65, 1).ball(key, 0.7, 0.1, 0.3, 0.7, 0.7, 1),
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
  },
  // Clipped rows of tea under thin shade trees.
  AS(k, c) {
    c.ground(0, deep)
    path(k)
    for (let row = 0; row < 9; row++) {
      const z = -4.6 - row * 2.1
      const n = 22
      c.inst(
        (q) => q.add(bush(1.55, 0.95, 1.3), row % 2 ? land : land),
        Array.from({ length: n }, (_, i): [number, number, number, number, number] => [
          -31 + i * 2.95 + (row % 2) * 0.7,
          0,
          z,
          0,
          0.95 + ((i * 7 + row * 3) % 5) * 0.035,
        ]),
      )
    }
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
    for (let i = 0; i < 7; i++) {
      const x = -6 + i * 3.3
      const z = -5.7 - (i % 3) * 2.1
      person(k, x, 0.25, z, ([hot, paper, sky, hot] as const)[i % 4], null, 1.05)
      k.place(x + 0.02, 1.0, z - 0.34)
        .cone(land, 0, 0, 0, 0.01, 0.01)
        .turn(
          land,
          0,
          0,
          0,
          [
            [0.18, 0],
            [0.36, 0.75],
            [0.4, 0.8],
          ],
          8,
        )
        .home()
    }
    // One horn, two tonnes, and an egret that rides for free. It crosses the garden as if he were not there.
    c.move(
      (q) => {
        q.place(0, 0, 0, 0, 1.45)
          .cut(
            deep,
            0,
            0,
            0,
            [
              [-1.6, 0],
              [-1.75, 0.95],
              [-1.6, 1.5],
              [-1.05, 1.78],
              [-0.3, 1.66],
              [0.45, 1.84],
              [0.95, 1.62],
              [1.12, 1.5],
              [1.16, 1.82],
              [1.34, 1.44],
              [1.72, 1.12],
              [2.02, 1.72],
              [2.1, 0.98],
              [2.2, 0.72],
              [2.02, 0.5],
              [1.5, 0.52],
              [1.12, 0.62],
              [1.05, 0],
              [0.56, 0],
              [0.5, 0.58],
              [-0.82, 0.58],
              [-1.0, 0],
            ],
            0.9,
          )
          .beam(land, [0.52, 0.62, 0.47], [0.62, 1.7, 0.47], 0.05)
          .beam(land, [-0.78, 0.62, 0.47], [-0.95, 1.7, 0.47], 0.05)
          .ball(paper, -0.4, 1.86, 0, 0.2, 0.75)
          .beam(paper, [-0.24, 1.9, 0], [-0.14, 2.2, 0], 0.06)
          .ball(paper, -0.1, 2.24, 0, 0.08)
          .home()
      },
      (m, _, p) => {
        const d = clamp01((p - 0.14) / 0.34)
        m.position.set(15 - d * 24, Math.abs(Math.sin(d * 34)) * 0.07, -2.9)
        m.rotation.set(0, Math.PI, Math.sin(d * 34) * 0.012)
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
            [-3, 1],
            [-2.6, 0],
            [2.6, 0],
            [3.2, 1.1],
          ],
          1.6,
        )
          .box(paper, 0, 1, 0, 4.4, 1, 1.3)
          .box(hot, 0, 2, 0, 5, 0.18, 1.6)
      },
      (m, t) => m.position.set(((t * 0.6) % 80) - 40, 0, -32),
    )
    birds(c, 9, -20, paper)
    front(c, 18, key, 0.9)
  },
  // Terraces, pinewood houses, a hanging bridge. The sun gets here first.
  AR(k, c) {
    c.ground(0, land)
    path(k)
    for (let i = 0; i < 6; i++)
      k.cut(
        i % 2 ? deep : land,
        0,
        0,
        -23 - i * 1.6,
        [
          [-32, 0],
          [-32, 1.2 + i * 0.95],
          [-18, 0.7 + i * 0.95],
          [-4, 1 + i * 0.95],
          [12, 0.5 + i * 0.95],
          [32, 1.4 + i * 0.95],
          [32, 0],
        ],
        1.6,
      )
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
    apatani(4, -11, 1.35, -0.1)
    apatani(11, -14, 1.2, 0.15)
    apatani(17.5, -12, 1.25)
    apatani(-9, -17, 1.1)
    apatani(24, -17, 1.1, -0.2)
    // babo: tall poles raised for the festival
    for (const [x, z, h] of [
      [0.2, -14, 10.5],
      [14.6, -17, 9],
      [-12.4, -14, 8.4],
    ] as const) {
      k.beam(land, [x, 0, z], [x + 0.2, h, z], 0.09)
      for (let i = 0; i < 5; i++) k.box(paper, x + 0.2, h - 0.3 - i * 0.7, z, 1.5 - i * 0.2, 0.05, 0.05)
      k.beam(key, [x + 0.2, h, z], [x + 4, 0, z + 1], 0.02)
    }
    // hanging bridge
    for (let i = 0; i < 20; i++) {
      const a = -30 + i * 1.0
      const y = (x: number) => 2.2 + ((x + 20) / 10) ** 2 * 1.7
      k.beam(key, [a, y(a), -9], [a + 1, y(a + 1), -9], 0.06)
        .beam(key, [a, y(a) + 1.1, -9.5], [a + 1, y(a + 1) + 1.1, -9.5], 0.04)
        .beam(key, [a, y(a), -9], [a, y(a) + 1.1, -9.5], 0.025)
        .box(land, a + 0.5, y(a + 0.5), -9.2, 0.6, 0.07, 0.8)
    }
    c.inst((q) => pine(q, 0, 0, 0, 6.6), spread(54, c.rnd, -32, 32, -18, -34, 1.4, 0.8, 1.5, not(-1, 16, -20)))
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
      spread(60, c.rnd, -10, 32, -3, -8),
    )
    c.move(
      (q) => {
        for (let j = 0; j < 7; j++) q.ball(paper, j * 2 - 6, Math.sin(j * 2) * 0.25, 0, 1.6, 0.36)
      },
      (m, t) => m.position.set(Math.sin(t * 0.06) * 10, 3.4, -21),
    )
    front(c, 18, key, 1)
  },
  // Dusk on the ridge: crossed horns on the gables, a log drum, a fire.
  NL(k, c) {
    c.glow(10.6, 1.2, -7.4, 17)
    c.ground(0, land)
    path(k, sky)
    k.cut(
      key,
      0,
      -0.1,
      -20,
      [
        [-32, 0],
        [-32, 2.4],
        [-18, 1.7],
        [-6, 2.6],
        [10, 1.6],
        [22, 2.9],
        [32, 2],
        [32, 0],
      ],
      6,
    )
    const morung = (x: number, y: number, z: number, s: number) => {
      k.place(x, y, z, 0, s)
      k.cut(
        land,
        0,
        0,
        0,
        [
          [-3.4, 0],
          [3.4, 0],
          [3.4, 1.6],
          [0, 6.6],
          [-3.4, 1.6],
        ],
        0.4,
      ).cut(
        key,
        0,
        0,
        -2.4,
        [
          [-4.3, 0.9],
          [0, 7.4],
          [4.3, 0.9],
          [3.7, 0.7],
          [0, 6.4],
          [-3.7, 0.7],
        ],
        5,
      )
      k.cut(
        paper,
        0,
        6.5,
        0.5,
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
      k.cut(
        key,
        0,
        0,
        0.24,
        [
          [-0.8, 0],
          [0.8, 0],
          [0.8, 2],
          [-0.8, 2],
        ],
        0.05,
      )
      for (const a of [-2.3, 2.3])
        k.cut(
          hot,
          a,
          0.35,
          0.25,
          [
            [-0.45, 0],
            [0.45, 0],
            [0.55, 1.5],
            [-0.55, 1.5],
          ],
          0.05,
        ).ball(paper, a, 1.35, 0.32, 0.2)
      for (let i = 0; i < 5; i++) k.box(i % 2 ? hot : paper, -1.6 + i * 0.8, 2.5, 0.26, 0.42, 0.42, 0.04, 0, Math.PI / 4)
      k.home()
    }
    morung(6, 0, -13, 1.25)
    morung(17, 0.8, -17, 1.05)
    morung(-11, 1, -18, 1.1)
    k.place(-3.4, 0, -9.4, 0.15)
      .cut(
        key,
        0,
        0.55,
        0,
        [
          [-3, 0],
          [3, 0],
          [3.5, 0.7],
          [3, 1],
          [-3, 1],
          [-3.6, 0.5],
        ],
        1.1,
      )
      .cut(
        hot,
        0,
        1.2,
        0,
        [
          [-2.4, 0],
          [2.4, 0],
          [2.4, 0.16],
          [-2.4, 0.16],
        ],
        1.14,
      )
      .box(key, -2, 0, 0, 0.3, 0.6, 1.2)
      .box(key, 2, 0, 0, 0.3, 0.6, 1.2)
      .home()
    // fire
    for (let i = 0; i < 5; i++) k.beam(key, [10.6 + Math.cos(i * 1.26) * 0.8, 0, -7.6 + Math.sin(i * 1.26) * 0.8], [10.6, 0.7, -7.6], 0.09)
    for (let i = 0; i < 4; i++)
      c.move(
        (q) => q.cone(i % 2 ? hot : paper, 0, 0, 0, 0.5 - i * 0.06, 1.7 - i * 0.2, 6),
        (m, t) => {
          m.position.set(10.6 + Math.sin(i * 2) * 0.24, 0.2, -7.6 + i * 0.04)
          m.scale.set(1, 0.8 + Math.abs(Math.sin(t * (5 + i) + i)) * 0.5, 1)
          m.rotation.z = Math.sin(t * 4 + i) * 0.14
        },
      )
    for (const [x, z] of [
      [8.3, -8],
      [12.8, -8.2],
      [9.4, -9.4],
      [12, -9.6],
    ] as const)
      k.place(x, 0, z)
        .cone(x > 10 ? hot : key, 0, 0, 0, 0.5, 1.05, 7)
        .ball(key, 0, 1.2, 0, 0.18)
        .home()
    c.inst(
      (q) => {
        q.box(deep, 0, 0, 0, 2.2, 1.3, 1.6)
          .roof(key, 0, 1.3, 0, 2.2, 0.9, 1.6)
          .box(hot, 0.4, 0.5, 0.82, 0.4, 0.4, 0.04)
          .box(paper, -0.5, 0.5, 0.82, 0.36, 0.4, 0.04)
      },
      spread(22, c.rnd, -32, 32, -20.5, -23.5, 2.1, 0.7, 1.1).map(([x, y, z, , s]) => [x, y, z, 0, s]),
    )
    c.inst((q) => pine(q, 0, 0, 0, 5.6, false, key), spread(26, c.rnd, -32, 32, -17, -25, 1, 0.8, 1.4, not(-1, 21, -21)))
    front(c, 18, key, 1.1)
  },
  // Round islands that drift, thin boats, pink light.
  MN(_k, c) {
    c.ground(-0.15, deep)
    c.ride()
    const ring = (x: number, z: number, r: number, home: boolean, i: number) =>
      c.move(
        (q) => {
          q.add(ringG(r, r * 0.74, 0.34).rotateX(Math.PI / 2), land, at(0, 0.02, 0))
          for (let a = 0; a < 16; a++)
            q.place(Math.cos((a / 16) * T) * r * 0.87, 0.1, Math.sin((a / 16) * T) * r * 0.87, a).cut(
              a % 3 ? land : deep,
              0,
              0,
              0,
              [
                [-0.5, 0],
                [0.5, 0],
                [0.2, 0.75],
                [0, 0.5],
                [-0.25, 0.85],
              ],
              0.04,
              0,
              1,
              0.5,
            )
          q.home()
          if (home) {
            q.box(key, r * 0.86, 0.1, 0, 0.1, 0.5, 0.1)
              .place(0, 0.12, -r * 0.86, 0, 0.8)
              .box(land, 0, 0.3, 0, 2.5, 1.2, 1.7)
              .roof(key, 0, 1.45, 0, 2.5, 1.1, 1.7, 0.35)
              .box(key, 0.2, 0.3, 0.87, 0.6, 0.95, 0.04)
              .home()
          }
        },
        (m, t) => {
          m.position.set(x + Math.sin(t * 0.07 + i) * 0.7, -0.15, z)
          m.rotation.y = Math.sin(t * 0.05 + i) * 0.12
        },
      )
    ring(6, -13, 4.6, true, 0)
    ring(-8, -11, 3.4, true, 1)
    ring(17, -11, 3.2, false, 2)
    ring(-19, -17, 4.6, true, 3)
    ring(24, -20, 5, true, 4)
    ring(0.5, -22, 4.4, false, 5)
    ring(-29, -9, 3, false, 6)
    for (const [x, z, i] of [
      [0.2, -7, 0],
      [12, -8, 1],
      [-15, -8, 2],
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
          q.beam(land, [0.9, 1.3, 0.2], [2.7, 4.2, 0.3], 0.035)
            .beam(land, [0.9, 1.3, 0.2], [4.2, 2.2, 0.3], 0.035)
            .cut(
              sky,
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
      (q) => q.cyl(land, 0, 0, 0, 0.5, 0.5, 0.04, 8).cone(hot, 0, 0.03, 0, 0.17, 0.32, 6),
      spread(70, c.rnd, -32, 32, 6, -9, -0.13, 0.5, 1.2),
    )
    birds(c, 7, -18)
  },
  // Neermahal: a palace standing in a lake.
  TR(k, c) {
    c.ground(-0.8, deep)
    bank(k, land, 0.8)
    path(k)
    k.box(key, 5, -0.79, -21, 29, 0.03, 8)
    c.move(
      (q) => {
        q.box(hot, 5, -0.8, -21, 30, 1.6, 7)
        for (const [x, w, h] of [
          [-7, 5, 4],
          [-1.5, 6, 3.2],
          [5, 7, 5],
          [11.5, 6, 3.2],
          [17, 5, 4],
        ] as const) {
          q.box(paper, x, 0.8, -21, w, h, 5).box(hot, x, 0.8 + h, -21, w + 0.4, 0.3, 5.4)
          const n = Math.round(w / 1.25)
          for (let i = 0; i < n; i++)
            q.cut(
              deep,
              x - w / 2 + (w * (i + 0.5)) / n,
              1,
              -18.45,
              [
                [-0.38, 0],
                [0.38, 0],
                [0.38, 1.3],
                [0, 1.95],
                [-0.38, 1.3],
              ],
              0.06,
            )
        }
        onion(q, 5, 6.1, -21, 2, hot, land)
        for (const x of [-7, 17]) {
          q.cyl(paper, x, 5, -21, 1.35, 1.35, 1, 10)
          onion(q, x, 6, -21, 1.35, hot, land)
        }
        for (const x of [-9.4, -4.6, 1.8, 8.2, 14.6, 19.4]) {
          q.cyl(paper, x, 0.8, -18.6, 0.5, 0.6, 5, 9).cyl(hot, x, 5.8, -18.6, 0.75, 0.6, 0.25, 9)
          onion(q, x, 6, -18.6, 0.6, paper, hot)
        }
      },
      // It learnt to float. It has not forgotten.
      (m, t, p) => m.position.set(0, ease(0.12, 0.46, p) * 1.5 + Math.sin(t * 0.7) * 0.08 * ease(0.12, 0.4, p), 0),
    )
    c.move(
      (q) => {
        boat(q, 0, 0, 0, key, 1.05, hot)
        q.cut(
          land,
          -0.2,
          0.9,
          0,
          [
            [-1.4, 0],
            [1.2, 0],
            [1.1, 0.6],
            [-0.1, 0.95],
            [-1.3, 0.6],
          ],
          1,
        )
        person(q, 1.9, 0.45, 0, paper, null, 0.8)
      },
      (m, t) => m.position.set(-8 + ((t * 0.5) % 28), -0.85 + Math.sin(t) * 0.05, -10),
    )
    c.inst(
      (q) => q.cyl(land, 0, 0, 0, 0.6, 0.6, 0.04, 9).ball(hot, 0, 0.14, 0, 0.16),
      spread(54, c.rnd, -32, 32, -2.4, -12, -0.78, 0.5, 1.3),
    )
    for (const [x, z] of [
      [-17, -14],
      [-24, -12],
      [25, -13],
    ] as const)
      bamboo(k, x, -0.6, z, c.rnd, 8)
    k.box(land, -25, -0.8, -14, 20, 0.6, 7).box(land, 29, -0.8, -14, 14, 0.6, 7)
    for (const x of [-20, -28]) hut(k, x, -0.2, -15.5, land, deep, 1.05)
    c.inst(
      (q) => palm(q, 0, 0, 0, 5.5, 0.35),
      [
        [-15, -0.3, -16, 0.4, 1],
        [28, -0.3, -15, 2, 1.1],
        [31, -0.3, -12, 1, 0.95],
      ],
    )
    birds(c, 9, -16)
    front(c, 16, deep, 1)
  },
  // A town hung on a ridge, lights coming on.
  MZ(k, c) {
    c.glow(6, 7, -19, 15)
    c.ground(0, deep)
    path(k)
    const ridge = (x: number) => 6.6 - ((x - 6) / 15) ** 2 * 4.2
    const pts: P2[] = [[-32, 0]]
    for (let x = -32; x <= 32; x += 4) pts.push([x, Math.max(0.6, ridge(x))])
    pts.push([32, 0])
    k.cut(deep, 0, 0, -24, pts, 9)
    const r = c.rnd
    const cells: [number, number, number, number, number][][] = [[], [], []]
    for (let row = 0; row < 7; row++)
      for (let i = 0; i < 16; i++) {
        const x = -17 + i * 3 + (r() - 0.5) * 1.2
        const y = ridge(x) * (0.12 + row * 0.15) + 0.2
        if (ridge(x) < 1.6) continue
        cells[(i * 5 + row * 3) % 3]?.push([x, y, -17.9 - row * 0.9, (r() - 0.5) * 0.16, 0.8 + r() * 0.35])
      }
    const box = (q: Kit, wall: Ink, top: Ink) => {
      for (const a of [-0.85, 0.85]) q.beam(key, [a, -1.6, 0.8], [a, 0.1, 0.8], 0.06)
      q.box(wall, 0, 0, 0, 2.1, 1.5, 1.7).roof(top, 0, 1.5, 0, 2.1, 0.72, 1.7)
      q.box(land, 0, 0, 0, 0.01, 0.01, 0.01)
      for (const a of [-0.55, 0.2, 0.75]) q.box(key, a, 0.55, 0.87, 0.34, 0.45, 0.05)
    }
    c.inst((q) => box(q, paper, hot), cells[0] ?? [])
    c.inst((q) => box(q, land, key), cells[1] ?? [])
    c.inst((q) => box(q, sky, land), cells[2] ?? [])
    k.place(6, ridge(6) + 0.6, -23)
      .box(paper, 0, 0, 0, 3.4, 2.7, 5)
      .roof(hot, 0, 2.7, 0, 3.4, 1.5, 5)
      .box(paper, 0, 0, 2.7, 1.6, 4.6, 1.6)
      .cone(hot, 0, 4.6, 2.7, 1.25, 2.6, 4)
      .box(key, 0, 7, 2.7, 0.1, 1, 0.1)
      .box(key, 0, 7.5, 2.7, 0.55, 0.1, 0.1)
      .home()
    k.beam(key, [-5, ridge(-5) - 0.4, -26], [-5, 11.4, -26], 0.09)
    for (let i = 0; i < 3; i++)
      c.move(
        (q) => {
          for (let j = 0; j < 8; j++) q.ball(sky, j * 2.6 - 9, Math.sin(j * 1.7) * 0.4, 0, 2, 0.4)
        },
        (m, t) => m.position.set(((t * 0.3 + i * 26) % 84) - 42, 0.7 + i * 0.35, -13.6 - i * 0.9),
      )
    c.inst((q) => pine(q, 0, 0, 0, 4.6), spread(20, c.rnd, -32, 32, -10, -14, 0, 0.7, 1.3, not(-2, 14)))
    for (const x of [-22, 25]) bamboo(k, x, 0, -9, c.rnd, 7)
    for (let i = 0; i < 9; i++) lamp(k, -26 + i * 6.6, 2.7, -4.4, hot, 0.15)
    for (let i = 0; i < 9; i++) k.home().beam(key, [-26 + i * 6.6, 0, -4.4], [-26 + i * 6.6, 2.6, -4.4], 0.045)
    front(c, 18, key, 1.1)
    const homes = cells.flat().filter(([, , z]) => z > -23.5)
    c.swarm(
      homes.length * 2,
      (q) => q.box(hot, 0, 0, 0, 0.36, 0.47, 0.05),
      (i, t, p) => {
        const [x, y, z, ry, size] = homes[i >> 1] as [number, number, number, number, number]
        const a = (i % 2 ? 0.2 : -0.55) * size
        const at0 = 0.1 + (((i * 37) % 100) / 100) * 0.36
        const blink = p > at0 && p < at0 + 0.015 ? Math.sin(t * 40) * 0.5 + 0.5 : 1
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
function ringG(outer: number, inner: number, d: number) {
  const g = new TorusGeometry((outer + inner) / 2, (outer - inner) / 2, 5, 26)
  g.scale(1, 1, Math.max(0.4, d / (outer - inner)))
  return g
}
function bush(w: number, h: number, d: number) {
  return new IcosahedronGeometry(1, 2).scale(w * 0.62, h * 0.62, d * 0.62).translate(0, h * 0.42, 0)
}
