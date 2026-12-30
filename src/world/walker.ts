import { BoxGeometry, ExtrudeGeometry, Group, Mesh, type Object3D, Shape, Vector2 } from 'three'
import { Kit, type P2 } from './kit'
import { INK, printMaterial } from './print'

export interface Pose {
  x: number
  y: number
  z: number
  /** Which way he faces, in radians. 0 is along his road. */
  turn: number
  stride: number
  going: number
  riding: boolean
  /** Somebody else has his turban. */
  bare: boolean
  /** How big his turban is. 1 as he came. */
  crown: number
  /** 0 .. 1 clapping his hands over his head, in time with the others. */
  dance: number
  time: number
  /** 0 standing .. 1 on the ground with his legs crossed. */
  sit: number
  /** 0 .. 1 leaning back to look all the way up. */
  look: number
  /** Seconds since the tickle in his nose began. Below 0: no tickle. */
  sneeze: number
  /** 0 .. 1 hanging on a rope and pulling himself up. */
  climb: number
  /** 0 .. 1 holding out a hand. */
  pay: number
  /** 0 .. 1 with his whole weight against something heavy. */
  push: number
  /** 0 .. 1 leaning back on a rope. */
  pull: number
  /** 0 .. 1 with a mallet in his hand, and how high he has raised it, 0 .. 1. */
  drum: number
  raised: number
  /** 0 .. 1 with a paddle in his hands, where in the stroke he is, and 0 .. 1 with the paddle in the air. */
  row: number
  stroke: number
  win: number
  /** 0 .. 1: the paddle goes down into the boat while the photographs are open. */
  rest: number
}
/** The same cut-out figure as the logo, jointed at hip, knee and shoulder. Units: 1.9 tall. */
export interface WalkerRig {
  group: Group
  /** Only the figure, without his line on the ground, the boat or the red cloud. */
  figure: Object3D
  /** The line behind him. It lies on his own road and never crosses a photograph. */
  line: Object3D
  pose: (p: Pose) => void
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
      ['55,34 66,34 73,42 69,46 62,40 53,41', INK.hot, 0.34],
    ],
    50,
    80,
    root,
  )
  place(body, 50, 80)
  const turban = part([['33,14 40,6 50,3 60,8 66,16 58,18 46,14 36,19', INK.hot, 0.38]], 50, 80, body)
  const arm = part([['43,41 50,41 51,47 42,65 25,64 25,56 36,56', K, 0.12]], 46, 44, body)
  // The stick is its own piece: when he sits down it stays upright and his hand slides down it.
  const stick = part([['22,33 26,33 17,134 13,134', INK.deep, 0.07]], 46, 44, arm)
  const malletK = new Kit()
  malletK.beam(INK.key, [0.36, -0.3, 0.1], [1.02, -0.08, 0.1], 0.05).beam(INK.hot, [0.92, -0.12, 0.1], [1.28, 0, 0.1], 0.13)
  const mallet = new Mesh(malletK.build(), mat)
  const paddleK = new Kit()
  paddleK
    .light([0, 0, 1])
    .beam(INK.key, [0, 0.4, 0], [0, -1, 0], 0.055)
    .cut(
      INK.hot,
      0,
      -1.95,
      0,
      [
        [-0.11, 1.1],
        [-0.24, 0.8],
        [-0.2, 0.12],
        [0, 0],
        [0.2, 0.12],
        [0.24, 0.8],
        [0.11, 1.1],
      ],
      0.06,
    )
  const paddle = new Mesh(paddleK.build(), mat)
  paddle.position.set(0.42, -0.35, 0.3)
  // What he does not hold is not on him at all: a hidden paddle would still count as a part of his outline.
  const holds = (tool: Mesh, on: boolean) => {
    if (on === (tool.parent === arm)) return
    if (on) arm.add(tool)
    else arm.remove(tool)
  }
  const puffK = new Kit()
  for (const [px, py, pz, r] of [
    [0, 0, 0, 0.3],
    [0.45, 0.16, 0.1, 0.24],
    [0.4, -0.2, -0.1, 0.2],
    [0.85, 0.02, 0, 0.17],
    [0.75, 0.36, 0.05, 0.12],
    [1.15, -0.14, 0, 0.1],
  ] as const)
    puffK.ball(INK.hot, px, py, pz, r)
  const puff = new Mesh(puffK.build(), mat)
  group.add(puff)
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
  // Beside a photograph he is a cut-out, and whoever is cut out sitting in a boat takes a piece of the boat with him.
  const pieceK = new Kit()
  pieceK
    .cut(
      INK.key,
      0,
      0,
      0.42,
      [
        [-1.42, 0.42],
        [-1.12, 0.12],
        [1.0, 0.12],
        [1.38, 0.52],
        [1.16, -0.2],
        [0.9, -0.44],
        [-0.92, -0.44],
        [-1.2, -0.16],
      ],
      0.3,
    )
    .box(INK.hot, 0, -0.1, 0.6, 1.9, 0.1, 0.04)
  const piece = new Mesh(pieceK.build(), mat)
  group.add(piece)
  for (const tool of [mallet, paddle]) tool.frustumCulled = false
  group.traverse((o) => {
    o.frustumCulled = false
  })
  return {
    group,
    figure: root,
    line,
    pose({
      x,
      y,
      z,
      turn,
      stride,
      going,
      riding,
      bare,
      crown,
      dance,
      time,
      sit,
      look,
      sneeze,
      climb,
      pay,
      push,
      pull,
      drum,
      raised,
      row,
      stroke,
      win,
      rest,
    }) {
      const a = Math.sin(stride * Math.PI * 2)
      const g = Math.max(riding ? 0 : going, push * 0.9) * (1 - sit) * (1 - climb) * (1 + push * 0.45)
      const rock = riding ? Math.sin(time * 0.9) * 0.05 : 0
      group.position.set(x, y + rock, z)
      group.rotation.y = turn
      const fold = (to: number, walk: number) => walk + (to - walk) * sit
      const hang = (to: number, else_: number) => else_ + (to - else_) * climb
      front.rotation.z = hang(1.0 + a * 0.5, fold(1.42, 0.02 + a * 0.46 * g))
      back.rotation.z = hang(0.75 - a * 0.5, fold(1.2, -0.02 - a * 0.46 * g))
      shin.rotation.z = hang(-1.35 - a * 0.35, fold(-2.55, -Math.max(0, Math.sin(stride * Math.PI * 2 - 1.3)) * 0.62 * g - 0.04))
      backShin.rotation.z = hang(-1.2 + a * 0.35, fold(-2.3, -Math.max(0, -Math.sin(stride * Math.PI * 2 - 1.3)) * 0.62 * g - 0.04))
      // He hangs his whole weight on the rope, heels in the ground.
      const heave = pull * (0.27 + Math.sin(time * 2.2) * 0.06)
      root.rotation.z = heave
      root.position.x = -0.85 + pull * 0.4
      front.rotation.z += pull * 0.34
      back.rotation.z -= pull * 0.1
      root.position.y = Math.abs(a) * -0.045 * g + 0.02 - sit * 0.84
      // The breath in, the breath held, and then all of it at once.
      const draw = sneeze < 0 ? 0 : sneeze < 0.75 ? (sneeze / 0.75) ** 2 : Math.max(0, 1 - (sneeze - 0.75) / 0.07)
      const burst = sneeze < 0.75 ? 0 : Math.min(1, (sneeze - 0.75) / 0.07) * Math.max(0, 1 - Math.max(0, sneeze - 0.95) / 0.7)
      body.rotation.z =
        -0.05 * g +
        (g < 0.1 ? Math.sin(time * 1.1) * 0.008 : 0) +
        look * 0.2 +
        draw * 0.17 -
        burst * 0.5 +
        climb * 0.1 -
        push * (0.46 + a * 0.03) -
        row * (1 - rest) * (1 - win) * (0.14 + Math.cos(stroke * Math.PI * 2) * 0.2)
      arm.rotation.z =
        Math.sin(stride * Math.PI * 2 + 0.6) * 0.16 * g -
        0.02 -
        look * 0.2 -
        draw * 0.17 +
        burst * 0.5 +
        climb * (1.75 + a * 0.22) +
        pay * 0.7 +
        push * 0.62 +
        pull * 0.5 +
        drum * (0.28 + raised * 1.25) +
        row * (1 - rest) * (Math.max(0, Math.sin(stroke * Math.PI * 2)) * 0.45 + 0.1) * (1 - win) +
        win * (1 - rest) * 1.5 +
        dance * (1.2 + Math.sin(time * Math.PI * 3) * 0.5)
      // Both hands belong to the rope, and an outstretched hand holds a coin, not a stick.
      stick.visible = climb < 0.4 && push < 0.4 && pull < 0.4 && drum < 0.4 && row < 0.4 && dance < 0.4
      holds(paddle, row > 0.4 && rest < 0.9)
      const dip = Math.cos(stroke * Math.PI * 2) * 0.62
      paddle.rotation.z = dip + (Math.PI - 0.25 - dip) * win - arm.rotation.z - body.rotation.z
      turban.visible = !bare
      // It grows on his head, not on his hips: what lies on his brow stays there.
      const wound = crown ** 0.72
      turban.scale.set(wound, crown, crown)
      turban.position.set(2 * S * (1 - wound), 60 * S * (1 - crown), 0)
      holds(mallet, drum > 0.4)
      stick.rotation.z = -pay * 0.7
      stick.position.y = sit * 0.84
      const cloud = sneeze < 0.8 ? 0 : (sneeze - 0.8) / 1.5
      puff.visible = cloud > 0 && cloud < 1
      if (puff.visible) {
        puff.position.set(0.75 + cloud ** 0.5 * 1.7, 1.75 + cloud * 0.5, 0.1)
        puff.scale.setScalar(Math.sin(Math.min(1, cloud ** 0.45) * Math.PI) * 1.25 + 0.02)
      }
      line.visible = !riding && climb < 0.05 && y < 0.05 && Math.abs(turn) < 0.3
      boat.visible = riding
      piece.visible = row * rest > 0.3
      piece.scale.setScalar(Math.max(0.01, Math.min(1, (row * rest - 0.3) * 3)))
    },
  }
}
