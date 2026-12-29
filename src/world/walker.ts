import { BoxGeometry, ExtrudeGeometry, Group, Mesh, type Object3D, Shape, Vector2 } from 'three'
import { Kit, type P2 } from './kit'
import { INK, printMaterial } from './print'

/** The same cut-out figure as the logo, jointed at hip, knee and shoulder. Units: 1.9 tall. */
export interface WalkerRig {
  group: Group
  pose: (x: number, y: number, stride: number, going: number, riding: boolean, time: number) => void
}
const S = 2.5 / 132
const pts = (s: string, ox: number, oy: number): P2[] =>
  s.split(' ').map((q) => {
    const [a = 0, b = 0] = q.split(',').map(Number)
    return [(100 - a - ox) * S, (134 - b - oy) * S]
  })

export function makeWalker(): WalkerRig {
  const mat = printMaterial()
  const group = new Group()
  // The drawing walks left; the world is walked to the right, so x is mirrored here.
  const part = (list: [string, number, number?][], jx: number, jy: number, parent: Object3D): Group => {
    const g = new Group()
    const k = new Kit()
    for (const [d, ink, depth = 0.16] of list) {
      const sh = new Shape(pts(d, 100 - jx, 134 - jy).map(([a, b]) => new Vector2(a, b)))
      k.add(new ExtrudeGeometry(sh, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2), ink as 4)
    }
    const m = new Mesh(k.build(), mat)
    g.add(m)
    parent.add(g)
    return g
  }
  const place = (g: Group, jx: number, jy: number, px = 0, py = 0, z = 0) => g.position.set((100 - jx) * S - px, (134 - jy) * S - py, z)
  const root = new Group()
  group.add(root)
  root.position.x = -0.85
  const K = INK.key
  const back = part([['46,78 57,78 63,103 53,106', K]], 51, 80, root)
  place(back, 51, 80, 0, 0, -0.09)
  const backShin = part(
    [
      ['53,99 62,100 60,127 52,127', K],
      ['60,124 61,132 42,132 43,128 52,125', K],
    ],
    58,
    102,
    back,
  )
  backShin.position.set((51 - 58) * S, (80 - 102) * S, 0)
  const front = part([['41,78 53,78 50,104 39,104', K]], 47, 80, root)
  place(front, 47, 80, 0, 0, 0.09)
  const shin = part(
    [
      ['40,100 50,101 47,127 39,127', K],
      ['47,124 48,132 29,132 30,128 39,125', K],
    ],
    45,
    102,
    front,
  )
  shin.position.set((47 - 45) * S, (80 - 102) * S, 0)
  const body = part(
    [
      ['60,36 76,35 81,44 81,60 77,72 66,76 56,74', INK.deep, 0.42],
      ['56,24 82,27 85,33 82,39 56,36 53,30', INK.hot, 0.52],
      ['39,38 50,32 62,37 61,62 64,87 50,92 37,86 41,60', K, 0.3],
      ['43,29 55,29 56,41 43,41', K, 0.2],
      ['37,21 38,12 48,8 58,11 60,20 57,29 49,33 41,31 39,27 34,25', K, 0.3],
      ['33,14 40,6 50,3 60,8 66,16 58,18 46,14 36,19', INK.hot, 0.38],
      ['55,34 66,34 73,42 69,46 62,40 53,41', INK.hot, 0.34],
    ],
    50,
    80,
    root,
  )
  place(body, 50, 80)
  const arm = part(
    [
      ['43,41 50,41 51,47 42,65 25,64 25,56 36,56', K, 0.12],
      ['22,33 26,33 17,134 13,134', INK.deep, 0.07],
    ],
    46,
    44,
    body,
  )
  arm.position.set((50 - 46) * S, (80 - 44) * S, 0.24)
  // His shadow is the line: it stays on the ground behind the stick.
  const lineK = new Kit()
  lineK.add(new BoxGeometry(60, 0.03, 0.1).translate(-30.4, 0.03, 0.34), INK.key)
  const line = new Mesh(lineK.build(), mat)
  group.add(line)
  const boatK = new Kit()
  boatK.cut(
    INK.key,
    0,
    -0.5,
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
  boatK.box(INK.hot, -1.7, -0.02, 0, 0.8, 0.08, 1.0)
  const boat = new Mesh(boatK.build(), mat)
  group.add(boat)
  group.traverse((o) => {
    o.frustumCulled = false
  })
  return {
    group,
    pose(x, y, stride, going, riding, time) {
      const a = Math.sin(stride * Math.PI * 2)
      const g = riding ? 0 : going
      const rock = riding ? Math.sin(time * 0.9) * 0.05 : 0
      group.position.set(x, y + rock, 0)
      front.rotation.z = 0.02 + a * 0.46 * g
      back.rotation.z = -0.02 - a * 0.46 * g
      shin.rotation.z = -Math.max(0, Math.sin(stride * Math.PI * 2 - 1.3)) * 0.62 * g - 0.04
      backShin.rotation.z = -Math.max(0, -Math.sin(stride * Math.PI * 2 - 1.3)) * 0.62 * g - 0.04
      root.position.y = Math.abs(a) * -0.045 * g + 0.02
      body.rotation.z = -0.05 * g + (g < 0.1 ? Math.sin(time * 1.1) * 0.008 : 0)
      arm.rotation.z = Math.sin(stride * Math.PI * 2 + 0.6) * 0.16 * g - 0.02
      line.visible = !riding
      boat.visible = riding
    },
  }
}
