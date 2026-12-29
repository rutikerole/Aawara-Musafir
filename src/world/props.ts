import type { Kit, P2 } from './kit'
import { INK, type Ink } from './print'

const { hot, land, deep, key, paper, sky } = INK
type R = () => number

const FROND: P2[] = [
  [0, 0.05],
  [0.8, 0.42],
  [1.7, 0.3],
  [2.5, -0.35],
  [2.7, -0.9],
  [2.05, -0.35],
  [1.4, -0.02],
  [0.7, 0.08],
  [0, -0.1],
]
export function palm(k: Kit, x: number, y: number, z: number, h = 6, lean = 0.6, leaf: Ink = deep, s = 1) {
  let px = x
  let py = y
  for (let i = 1; i <= 4; i++) {
    const nx = x + lean * (i / 4) ** 1.8 * h * 0.35
    const ny = y + (h * i) / 4
    k.home().beam(key, [px, py, z], [nx, ny, z], 0.16 - i * 0.02)
    px = nx
    py = ny
  }
  for (let i = 0; i < 9; i++)
    k.place(px, py, z, (i / 9) * Math.PI * 2 + 0.3, s * (0.85 + (i % 3) * 0.12), i % 2 ? 0.22 : -0.12).cut(
      i % 3 === 0 ? key : leaf,
      0,
      0,
      0,
      FROND,
      0.05,
      0,
      1,
      0.9,
    )
  k.place(px, py - 0.12, z)
    .ball(hot, 0.15, -0.1, 0.12, 0.16)
    .ball(land, -0.12, -0.14, 0.1, 0.15)
    .home()
}
export function tree(k: Kit, x: number, y: number, z: number, s = 1, leaf: Ink = deep, r: R = () => 0.5) {
  k.place(x, y, z, r() * 6, s)
    .beam(key, [0, 0, 0], [0.1, 1.7, 0], 0.13)
    .beam(key, [0.05, 1.1, 0], [0.7, 2, 0.1], 0.07)
    .ball(leaf, 0, 2.5, 0, 1.15, 0.8, 1, 0.25)
    .ball(leaf, 0.85, 2.2, 0.2, 0.75, 0.8, 1, 0.25)
    .ball(leaf, -0.75, 2.15, -0.1, 0.8, 0.75, 1, 0.25)
    .home()
}
/** Khejri, babul: a flat wide crown on a thin crooked stem. */
export function acacia(k: Kit, x: number, y: number, z: number, s = 1, leaf: Ink = deep) {
  k.place(x, y, z, 0, s)
    .beam(key, [0, 0, 0], [0.25, 1.4, 0], 0.09)
    .beam(key, [0.25, 1.4, 0], [1, 2.2, 0], 0.05)
    .beam(key, [0.25, 1.4, 0], [-0.7, 2.3, 0], 0.05)
    .ball(leaf, 0.9, 2.4, 0, 0.8, 0.36, 1, 0.3)
    .ball(leaf, -0.6, 2.5, 0.1, 0.9, 0.34, 1, 0.3)
    .ball(leaf, 0.2, 2.75, -0.1, 0.8, 0.32, 1, 0.3)
    .home()
}
export function pine(k: Kit, x: number, y: number, z: number, h = 5, snow = false, leaf: Ink = deep) {
  k.home().cyl(key, x, y, z, 0.1, 0.16, h * 0.25, 5)
  for (let i = 0; i < 4; i++) {
    const b = y + h * (0.16 + i * 0.2)
    const r = h * (0.24 - i * 0.045)
    k.cone(leaf, x, b, z, r, h * 0.32, 7)
    if (snow) k.cone(paper, x - 0.05, b + h * 0.09, z + 0.03, r * 0.68, h * 0.235, 7)
  }
}
export function bamboo(k: Kit, x: number, y: number, z: number, r: R, h = 6) {
  for (let i = 0; i < 9; i++) {
    const a = (r() - 0.5) * 1.6
    const t: [number, number, number] = [x + a * 1.9, y + h * (0.75 + r() * 0.35), z + (r() - 0.5) * 1.4]
    k.home().beam(i % 3 ? land : deep, [x + a * 0.35, y, z + (r() - 0.5) * 0.7], t, 0.055)
    k.place(t[0], t[1], t[2], r() * 6)
      .cut(
        deep,
        0,
        0,
        0,
        [
          [-0.9, -0.5],
          [0, 0.35],
          [0.95, -0.6],
          [0.2, -0.1],
          [0, -0.7],
          [-0.2, -0.1],
        ],
        0.03,
        0,
        1.1,
        0.9,
      )
      .home()
  }
}
export function hut(k: Kit, x: number, y: number, z: number, wall: Ink = land, top: Ink = deep, s = 1, ry = 0) {
  k.place(x, y, z, ry, s)
    .box(wall, 0, 0, 0, 2.6, 1.5, 2)
    .roof(top, 0, 1.45, 0, 2.6, 1.2, 2, 0.35)
    .box(key, 0.2, 0, 1.01, 0.6, 1.05, 0.05)
    .box(key, -0.75, 0.6, 1.01, 0.42, 0.42, 0.05)
    .home()
}
/** People are small, plain and turned towards their own business. */
export function person(k: Kit, x: number, y: number, z: number, cloth: Ink = hot, load: Ink | null = null, s = 1) {
  k.place(x, y, z, 0, s).cyl(cloth, 0, 0, 0, 0.17, 0.3, 1.15, 7).cyl(cloth, 0, 1.1, 0, 0.1, 0.2, 0.25, 7).ball(key, 0, 1.52, 0, 0.17)
  if (load !== null)
    k.turn(
      load,
      0,
      1.68,
      0,
      [
        [0.1, 0],
        [0.26, 0.14],
        [0.22, 0.32],
        [0.12, 0.38],
        [0.16, 0.44],
      ],
      8,
    )
  k.home()
}
export function cow(k: Kit, x: number, y: number, z: number, body: Ink = paper, s = 1, ry = 0) {
  k.place(x, y, z, ry, s)
    .box(body, 0, 0.62, 0, 1.5, 0.72, 0.55)
    .ball(body, 0.35, 1.38, 0, 0.26)
    .box(body, 0.95, 1.0, 0, 0.5, 0.36, 0.3)
    .box(key, 1.05, 1.35, 0.14, 0.05, 0.28, 0.05, 0, -0.4)
    .box(key, 1.05, 1.35, -0.14, 0.05, 0.28, 0.05, 0, -0.4)
  for (const [a, b] of [
    [-0.6, 0.18],
    [-0.6, -0.18],
    [0.6, 0.18],
    [0.6, -0.18],
  ] as const)
    k.box(body, a, 0, b, 0.14, 0.65, 0.14)
  k.home()
}
export function boat(k: Kit, x: number, y: number, z: number, hull: Ink = key, s = 1, stripe: Ink = hot) {
  k.place(x, y, z, 0, s)
    .cut(
      hull,
      0,
      0,
      0,
      [
        [-2.6, 0.9],
        [-1.9, 0.1],
        [1.9, 0.1],
        [2.8, 1.05],
        [1.9, 0.55],
        [-1.9, 0.5],
      ],
      0.95,
    )
    .cut(
      stripe,
      0,
      0,
      0.02,
      [
        [-2.1, 0.52],
        [-2.0, 0.4],
        [2.05, 0.44],
        [2.2, 0.6],
      ],
      1.0,
    )
    .home()
}
/** North Indian temple tower. */
export function shikhara(k: Kit, x: number, y: number, z: number, h: number, ink: Ink = land, flag: Ink = hot) {
  const r = h * 0.24
  k.home().box(ink, x, y, z, r * 2.3, h * 0.24, r * 2.3)
  k.turn(
    ink,
    x,
    y + h * 0.24,
    z,
    [
      [r, 0],
      [r * 1.02, h * 0.1],
      [r * 0.9, h * 0.28],
      [r * 0.66, h * 0.46],
      [r * 0.4, h * 0.58],
      [r * 0.26, h * 0.63],
    ],
    8,
  )
  k.turn(
    deep,
    x,
    y + h * 0.86,
    z,
    [
      [r * 0.2, 0],
      [r * 0.46, h * 0.02],
      [r * 0.46, h * 0.045],
      [r * 0.2, h * 0.07],
    ],
    12,
  )
  k.turn(
    flag,
    x,
    y + h * 0.93,
    z,
    [
      [0.02, 0],
      [r * 0.16, h * 0.03],
      [0.01, h * 0.08],
    ],
    6,
  )
  k.beam(key, [x, y + h * 0.95, z], [x, y + h * 1.17, z], 0.03)
    .place(x, y + h * 1.08, z)
    .cut(
      flag,
      0,
      0,
      0,
      [
        [0, 0],
        [0, h * 0.09],
        [-h * 0.15, h * 0.045],
      ],
      0.03,
      0,
      1,
      1.4,
    )
    .home()
}
export function onion(k: Kit, x: number, y: number, z: number, r: number, ink: Ink = paper, tip: Ink = hot) {
  k.home().turn(
    ink,
    x,
    y,
    z,
    [
      [r * 0.8, 0],
      [r, r * 0.25],
      [r * 1.04, r * 0.55],
      [r * 0.86, r * 0.95],
      [r * 0.45, r * 1.3],
      [r * 0.12, r * 1.55],
      [0.01, r * 1.62],
    ],
    14,
  )
  k.cone(tip, x, y + r * 1.55, z, r * 0.1, r * 0.55, 6)
}
export function flock(k: Kit, n: number, r: R, ink: Ink = key, s = 1) {
  for (let i = 0; i < n; i++)
    k.place(r() * 9, r() * 3.4, r() * 4, 0, s * (0.7 + r() * 0.5)).cut(
      ink,
      0,
      0,
      0,
      [
        [-0.6, 0.3],
        [-0.25, 0.34],
        [0, 0.08],
        [0.25, 0.34],
        [0.6, 0.28],
        [0.27, 0.22],
        [0, -0.08],
        [-0.27, 0.22],
      ],
      0.03,
      0,
      1,
      2.2,
    )
  k.home()
}
export function train(k: Kit, coaches: number, body: Ink, band: Ink, s = 1) {
  k.place(0, 0, 0, 0, s)
    .box(body, 0, 0.35, 0, 5.4, 1.75, 1.3)
    .box(band, 0, 1.25, 0, 5.44, 0.4, 1.34)
    .box(key, 2.2, 1.2, 0, 0.7, 0.55, 1.36)
    .box(key, 0, 0.1, 0, 5, 0.3, 1.1)
  for (let c = 1; c <= coaches; c++) {
    const x = -c * 5.75
    k.box(body, x, 0.35, 0, 5.4, 1.65, 1.3).box(band, x, 1.6, 0, 5.44, 0.2, 1.34).box(key, x, 0.1, 0, 5, 0.3, 1.1)
    for (let w = 0; w < 7; w++) k.box(paper, x - 2.1 + w * 0.7, 1.05, 0.64, 0.42, 0.4, 0.06)
  }
  k.home()
}
export function tufts(k: Kit, r: R, ink: Ink = key, h = 0.9) {
  for (let i = 0; i < 6; i++) {
    const a = (r() - 0.5) * 0.7
    k.cut(
      ink,
      (r() - 0.5) * 0.8,
      0,
      (r() - 0.5) * 0.3,
      [
        [-0.06, 0],
        [0.06, 0],
        [a, h * (0.6 + r() * 0.6)],
      ],
      0.02,
      0,
      1,
      0.8,
    )
  }
}
export function lamp(k: Kit, x: number, y: number, z: number, ink: Ink = hot, r = 0.12) {
  k.ball(ink, x, y, z, r)
}
export const spread = (
  n: number,
  r: R,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y = 0,
  s0 = 0.8,
  s1 = 1.3,
  skip?: (x: number, z: number) => boolean,
) => {
  const out: [number, number, number, number, number][] = []
  for (let i = 0, guard = 0; i < n && guard < n * 6; guard++) {
    const z = z1 + (z0 - z1) * Math.sqrt(r())
    const x = x0 + (x1 - x0) * r()
    if (skip?.(x, z)) continue
    out.push([x, y, z, r() * 6.28, s0 + (s1 - s0) * r()])
    i++
  }
  return out
}
export { deep, hot, key, land, paper, sky }
