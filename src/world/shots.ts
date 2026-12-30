import type { StateCode } from '../core/types'

/**
 * How each place is framed. A flat salt desert and a temple tower should not be looked at the same way.
 * far: how far back the camera stands (1 = near him). up: its height. aim: how high it looks.
 * at: where he stands across the frame, -1 left edge .. 1 right edge. lean: a slight tilt in degrees.
 */
export interface Shot {
  far: number
  up: number
  aim: number
  at: number
  lean?: number
  /** How far along his stretch of road he slows down, 0..1. Later where the camera stands close. 0.42 if not given. */
  slow?: number
  /** How near the camera may come on a wide screen. 0.98 if not given, so he never wears the words. */
  floor?: number
  /** The one thing this camera does and no other: added on top while he crosses the place. turn: degrees round him. */
  move?: Partial<Record<'far' | 'up' | 'aim' | 'at' | 'lean' | 'turn', number>>
  /** He stops for a while: from and to on the scroll (0..1), and where on his road (0..1). */
  stay?: [number, number, number]
  /** What he does while he stops. */
  does?: 'sit' | 'look' | 'sneeze' | 'pay'
  /** His pace, where it is his own: on the scroll (0..1), and where on his road he then is (0..1). Up to the photographs. */
  road?: [number, number][]
  /** He climbs here instead of walking: from and to on the scroll. */
  climbs?: [number, number]
  /** He puts his shoulder to something: from and to on the scroll. */
  pushes?: [number, number]
  /** He leans back and hauls on a rope: from and to on the scroll. */
  pulls?: [number, number]
  /** He beats a drum: from and to on the scroll. The drum throws him up a little further every time. */
  drums?: [number, number]
  /** He sits among oarsmen and rows: from and to on the scroll. */
  rows?: [number, number]
  /** Every paddle goes up in the air, his too: from and to on the scroll. */
  wins?: [number, number]
  /** Somebody else has his turban: from and to on the scroll. */
  bare?: [number, number]
  /** The way down again, behind the photographs. */
  down?: [number, number]
  /** His pace after the photographs, like `road`. */
  exit?: [number, number][]
  /** What the camera does under his thumb: from and to on the scroll, and what is added by then. */
  thumb?: [number, number, Partial<Record<'far' | 'up' | 'aim' | 'at', number>>]
  /** How much of his climb the camera leaves to him alone, 0..0.92. */
  keeps?: number
  /** Size of the sun or the moon here. 1 if not given, 0 for a sky without one. */
  disc?: number
  /** Other inks for the same print: from, to on the scroll, and the five of them. A place may be another one when he leaves. */
  inks?: [number, number, [string, string, string, string, string]][]
  /** He dances with everybody: from and to on the scroll. */
  dances?: [number, number]
  /** Cloth winds itself round his head: from and to on the scroll, and how big his turban is then. */
  crowned?: [number, number, number]
  /** When his name lands and when it goes, on the scroll. Some places show themselves first and say who they are later. */
  words?: [number, number]
  /** From when to when the photographs are open, on the scroll. */
  photos?: [number, number]
  /** The moment that says most about the place: its flat print is taken here. 0.445 if not given. */
  best?: number
  /** Added on a screen with little height, where the words would lie on the one thing to see. */
  short?: Partial<Record<'far' | 'up' | 'aim' | 'at', number>>
  /** Where his road leaves the straight line: along (0..1), height, depth. Flat and straight before the first and after the last. */
  way?: [number, number, number][]
}
/** Which part of a state's share of the scroll is what: walk in, look at photographs, walk out. */
export const photosAt = (c: StateCode): [number, number] => SHOTS[c].photos ?? [0.5, 0.86]
/** When the name of the place is on the screen. */
export const wordsAt = (c: StateCode): [number, number] => {
  // Read once, it leaves before the thing happens that he came for.
  return SHOTS[c].words ?? [0.02, 0.27]
}
export const bestOf = (c: StateCode) => SHOTS[c].best ?? 0.445
/** Screens a second when he walks by himself: about the same stride everywhere, and time to look at a photograph. */
export const stroll = (c: StateCode, u: number) => {
  const [from, to] = photosAt(c)
  return u < 0.1 || u > to ? 0.105 : u < from ? 0.23 : 0.13
}
const line = (way: [number, number, number][], w: number, k: 1 | 2) => {
  const first = way[0] as [number, number, number]
  const last = way[way.length - 1] as [number, number, number]
  if (w <= first[0]) return first[k]
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1] as [number, number, number]
    const b = way[i] as [number, number, number]
    if (w <= b[0]) return a[k] + ((w - a[0]) / (b[0] - a[0])) * (b[k] - a[k])
  }
  return last[k]
}
/** Height and depth of his road at this point, with the corners walked round, not turned on the spot. */
export function wayAt(way: Shot['way'], w: number): [number, number] {
  if (!way) return [0, 0]
  let y = 0
  let z = 0
  for (const d of [-0.012, -0.006, 0, 0.006, 0.012]) {
    y += line(way, w + d, 1) / 5
    z += line(way, w + d, 2) / 5
  }
  return [y, z]
}
export const SHOTS: Record<StateCode, Shot> = {
  RJ: {
    // The name has been read when the ground begins to move.
    words: [0.02, 0.15],
    best: 0.4,
    at: -0.62,
    far: 1.45,
    up: 1.9,
    aim: 6.4,
    disc: 1.45,
    thumb: [0.12, 0.25, { far: 1.42, aim: 3.2, at: -0.04 }],
    stay: [0.3, 0.47, 0.44],
    does: 'look',
  },
  GJ: {
    // The name is gone before anybody comes.
    words: [0.02, 0.13],
    best: 0.38,
    at: -0.4,
    far: 1.05,
    up: 1.9,
    aim: 5.6,
    disc: 2.1,
    stay: [0.2, 0.47, 0.47],
    dances: [0.25, 0.46],
    thumb: [0.12, 0.28, { up: 4.4, far: 0.34, aim: -1.6, at: 0.4 }],
  },
  MP: {
    inks: [[0.58, 0.86, ['#f4b88a', '#d63c22', '#8a7a48', '#4a3f63', '#1c1428']]],
    words: [0.02, 0.12],
    // The name is gone before the wall wakes up.
    best: 0.436,
    disc: 0,
    at: -0.42,
    far: 1.05,
    up: 1.5,
    aim: 5,
    stay: [0.22, 0.46, 0.5],
    does: 'pay',
  },
  // The roar and the name in the mist, then the falls, and he goes in under them.
  CG: {
    inks: [[0.58, 0.86, ['#d5ecf2', '#f25a24', '#6fae52', '#2b6a5a', '#0f221b']]],
    words: [0.02, 0.2],
    best: 0.43,
    disc: 0,
    at: -0.62,
    far: 1.05,
    up: 2.2,
    aim: 6.4,
    road: [
      [0.1, 0.4],
      [0.46, 0.54],
    ],
    move: { aim: 2.6 },
    way: [
      [0.41, 0, 0],
      [0.5, 0, -5.5],
      [0.6, 0, -5.5],
      [0.65, 0, -0.4],
      [0.68, 0, 0],
    ],
  },
  TG: {
    words: [0.02, 0.15],
    best: 0.41,
    at: -0.5,
    far: 0.72,
    up: 1.3,
    aim: 3.6,
    disc: 0,
    floor: 0.76,
    stay: [0.16, 0.46, 0.5],
    does: 'pay',
    move: { far: 0.34, aim: 1.9 },
    thumb: [0.2, 0.42, { aim: 1, far: 0.1 }],
  },
  MH: {
    words: [0.02, 0.08],
    best: 0.33,
    // The name is gone before he starts to climb.
    at: -0.1,
    far: 0.95,
    up: 1.7,
    aim: 4.2,
    disc: 0,
    // To the foot of the wall, up the rope, and along the top.
    road: [
      [0.1, 0.45],
      [0.15, 0.497],
      [0.44, 0.545],
    ],
    climbs: [0.14, 0.45],
    // Behind the photographs a second rope takes him down again.
    photos: [0.5, 0.78],
    down: [0.81, 0.93],
    exit: [
      [0.78, 0.63],
      [0.82, 0.652],
      [0.93, 0.688],
    ],
    way: [
      [0.4, 0, 0],
      [0.47, 0, -5.7],
      [0.505, 0, -5.7],
      [0.535, 12, -5.7],
      [0.56, 12, -8.4],
      [0.622, 12, -8.4],
      [0.645, 12, -5.7],
      [0.655, 12, -5.7],
      [0.685, 0, -5.7],
      [0.697, 0, -5.4],
      [0.735, 0, 0],
    ],
  },
  GA: {
    inks: [[0.58, 0.86, ['#ffb08a', '#ff3d6e', '#2a8f9c', '#12406e', '#0d1838']]],
    words: [0.02, 0.18],
    best: 0.24,
    at: -0.5,
    far: 0.95,
    up: 2.4,
    aim: 4.8,
    move: { at: 0.5, turn: -10 },
  },
  KA: {
    words: [0.02, 0.24],
    best: 0.33,
    // Gone before he has climbed up to it.
    at: -0.55,
    far: 1.25,
    up: 2.4,
    aim: 4.6,
    move: { up: 2.6, aim: -1.6, far: 0.45 },
    // Up over the boulders, to look down on the ruins.
    way: [
      [0.33, 0, 0],
      [0.4, 1.1, 0],
      [0.455, 3.4, -0.4],
      [0.52, 5, -0.6],
      [0.67, 5, -0.4],
      [0.75, 2.4, 0],
      [0.83, 0, 0],
    ],
  },
  KL: {
    words: [0.02, 0.14],
    // The name is gone before the long boat is beside him.
    best: 0.4,
    disc: 0,
    at: -0.3,
    far: 1.1,
    up: 3.4,
    aim: 3.6,
    road: [
      [0.12, 0.2],
      [0.24, 0.3],
      [0.47, 0.66],
    ],
    exit: [
      [0.9, 0.74],
      [0.95, 0.94],
    ],
    // The camera leaves him his height in the boat, so he sits clear of the buttons beside the photographs.
    keeps: 0.5,
    rows: [0.215, 0.95],
    wins: [0.45, 0.62],
    way: [
      [0.27, 0, 0],
      [0.3, 0.78, -1.3],
      [0.93, 0.78, -1.3],
      [0.97, 0, 0],
    ],
    thumb: [0.2, 0.36, { at: 0.24, far: 0.12 }],
  },
  TN: {
    words: [0.02, 0.13],
    // The name is gone before the camera goes up to where the gods sit.
    best: 0.43,
    at: -0.55,
    far: 1.2,
    up: 1,
    aim: 9.4,
    short: { far: 0.12, aim: 1 },
    disc: 0,
    stay: [0.2, 0.46, 0.5],
    thumb: [0.17, 0.33, { up: 17, far: 0.35, aim: -22, at: 0.52 }],
  },
  AP: {
    inks: [[0.58, 0.86, ['#ffe6b0', '#e0142f', '#c9c05a', '#2f7a45', '#1e1a22']]],
    words: [0.02, 0.18],
    best: 0.375,
    disc: 0,
    at: -0.5,
    far: 1.35,
    up: 11,
    aim: 0.4,
    stay: [0.22, 0.44, 0.48],
    does: 'sneeze',
    move: { up: -9, aim: 4, far: -0.35 },
  },
  OD: {
    inks: [[0.58, 0.86, ['#ff8f7a', '#ff5a24', '#b9788c', '#33508c', '#16173a']]],
    words: [0.02, 0.1],
    // The name is gone before the horses wake.
    best: 0.47,
    // The sun is a thing here, not a mark on the sky.
    disc: 0,
    at: -0.62,
    far: 0.86,
    up: 2,
    aim: 5,
    short: { far: 0.75, aim: 3 },
    move: { turn: -12, far: 0.3 },
  },
  WB: {
    inks: [[0.58, 0.86, ['#ff9d7c', '#e2222b', '#f8b400', '#2b3a86', '#10132c']]],
    words: [0.02, 0.15],
    best: 0.33,
    at: -0.66,
    far: 1.22,
    up: 2,
    aim: 5.4,
    disc: 1.2,
    // Up to the taxi, and then on with it, a hand's breadth at a time.
    road: [
      [0.1, 0.42],
      [0.2, 0.46],
      [0.4, 0.53],
    ],
    pushes: [0.19, 0.43],
  },
  JH: {
    words: [0.02, 0.15],
    // The name is gone before she puts out her trunk.
    best: 0.38,
    disc: 0,
    at: -0.6,
    far: 1,
    up: 2.6,
    aim: 5,
    stay: [0.25, 0.46, 0.52],
    does: 'look',
    bare: [0.325, 0.437],
    move: { turn: 16 },
    thumb: [0.16, 0.3, { far: 0.3, at: -0.12 }],
  },
  BR: {
    words: [0.02, 0.17],
    best: 0.4,
    // Brown, all of it, until he sits down and understands.
    inks: [[0.245, 0.35, ['#ffd9a0', '#ff4f2e', '#ffc42e', '#1f7f86', '#2a1645']]],
    disc: 0,
    at: 0.1,
    far: 1.6,
    up: 3,
    aim: 6.4,
    slow: 0.34,
    move: { far: -0.3, up: -1.6, at: -0.2 },
    // There is one empty place in the row under the tree. He takes it.
    stay: [0.21, 0.44, 0.418],
    does: 'sit',
    way: [
      [0.28, 0, 0],
      [0.36, 0, -5],
      [0.408, 0, -11],
      [0.43, 0, -11],
      [0.5, 0, -4],
      [0.56, 0, 0],
    ],
  },
  UP: {
    words: [0.02, 0.17],
    // The name is gone before he puts the lamp on the water.
    best: 0.41,
    disc: 1.5, // Sunset first. The night comes while the lamp is still in her hand.
    inks: [
      [-1, -0.5, ['#ffc98a', '#ff5a2e', '#e58a6c', '#94467c', '#2a1440']],
      [0.19, 0.31, ['#ffd2ac', '#ff7510', '#daa578', '#7c4b7a', '#1f1434']],
    ],
    at: -0.55,
    far: 0.95,
    up: 2.6,
    aim: 4.2,
    stay: [0.2, 0.47, 0.5],
    does: 'pay',
    // Close to him while it is one lamp, and back when it is all of them.
    thumb: [0.31, 0.45, { far: 0.5, up: 1.6, aim: 1.2 }],
  },
  HR: {
    inks: [[0.58, 0.86, ['#ffd9a0', '#ff5a1c', '#e8b52e', '#6f7f34', '#2a1d1c']]],
    words: [0.02, 0.14],
    // The name is gone before anybody is thrown.
    best: 0.42,
    at: -0.68,
    far: 1.08,
    up: 1.7,
    aim: 4,
    disc: 0,
    // Up to the pit, on to a flat hand, over a wrestler's head and down on the other side.
    road: [
      [0.1, 0.45],
      [0.2, 0.476],
      [0.344, 0.476],
      [0.36, 0.4825],
      [0.485, 0.55],
      [0.5, 0.564],
    ],
    stay: [0.392, 0.455, 0.516],
    does: 'sit',
    // The camera stays below, so that up there he has nothing behind him but the sky.
    keeps: 0.92,
    thumb: [0.31, 0.39, { at: 0.42, up: -0.7, far: 0.22, aim: 1.4 }],
    way: [
      [0.485, 0, 0],
      [0.491, 1.7, 0],
      [0.5, 3.7, 0],
      [0.511, 4.5, 0],
      [0.521, 4.5, 0],
      [0.532, 3.7, 0],
      [0.541, 1.7, 0],
      [0.547, 0, 0],
    ],
  },
  PB: {
    words: [0.02, 0.17],
    // Five turbans round one head.
    best: 0.345,
    inks: [[0.56, 0.84, ['#ffd3b0', '#ff2a7a', '#ffc900', '#33428f', '#1a1a2f']]],
    disc: 0,
    at: -0.56,
    far: 0.8,
    up: 1.2,
    aim: 4.6,
    stay: [0.25, 0.47, 0.47],
    does: 'look',
    crowned: [0.32, 0.43, 3.1],
    move: { turn: -10, far: 0.3 },
    thumb: [0.2, 0.3, { far: 0.2, aim: 0.8, at: 0.2 }],
  },
  HP: {
    words: [0.02, 0.16],
    // The name is gone before the hill opens.
    best: 0.3,
    disc: 0,
    at: -0.7,
    far: 1.08,
    up: 3.4,
    aim: 3.6,
    // He holds out the hoop, and the engine takes it from his hand.
    stay: [0.18, 0.47, 0.5],
    does: 'pay',
    thumb: [0.3, 0.44, { up: -1.3, aim: 0.8 }],
  },
  UK: {
    inks: [[0.58, 0.86, ['#ffdfa8', '#ffaa10', '#3fa39a', '#2a4a78', '#14183a']]],
    words: [0.02, 0.16],
    // The name is gone before the river stands up.
    best: 0.375,
    disc: 0,
    at: -0.62,
    far: 1.3,
    up: 2.2,
    aim: 6,
    stay: [0.2, 0.45, 0.5],
    does: 'look',
    move: { aim: 1.6, up: -0.6 },
  },
  SK: {
    inks: [[0.58, 0.86, ['#ffab94', '#ffcf33', '#c48fc0', '#4a3a86', '#1a1540']]],
    words: [0.02, 0.16],
    best: 0.44,
    at: -0.5,
    far: 1.4,
    up: 1.8,
    aim: 5.4,
    disc: 0,
    stay: [0.24, 0.47, 0.5],
    does: 'look',
    thumb: [0.2, 0.42, { aim: 16, far: 0.45 }],
  },
  ML: {
    inks: [[0.58, 0.86, ['#fff0c0', '#ff8a3d', '#7ccf8a', '#2f8f86', '#12333a']]],
    words: [0.02, 0.14],
    // The name is gone before he sets foot on what is not there yet.
    best: 0.34,
    disc: 0,
    at: -0.45,
    far: 1.1,
    up: 1.6,
    aim: 3.6,
    road: [
      [0.1, 0.36],
      [0.19, 0.41],
      [0.47, 0.655],
    ],
    thumb: [0.12, 0.24, { far: -0.24 }],
    move: { up: 1.6, far: 0.35, turn: -14 },
    // Off the path, up the steps and over the bridge itself.
    way: [
      [0.31, 0, 0],
      [0.415, 3.2, -10.7],
      [0.47, 2.86, -10.7],
      [0.52, 2.52, -10.7],
      [0.57, 2.42, -10.7],
      [0.62, 2.52, -10.7],
      [0.67, 2.82, -10.7],
      [0.73, 3.2, -10.7],
      [0.85, 0, 0],
    ],
  },
  // He stops for the beast. It has the right of way, and he has tea.
  AS: {
    inks: [[0.58, 0.86, ['#ffe0a0', '#ff542f', '#4fae52', '#1c5a44', '#0a2520']]],
    words: [0.02, 0.16],
    best: 0.36,
    at: -0.72,
    far: 1.36,
    up: 7,
    aim: 2.8,
    slow: 0.47,
    stay: [0.2, 0.455, 0.5],
    does: 'pay',
    move: { up: -5, aim: 3.2 },
  },
  AR: {
    inks: [[0.58, 0.86, ['#d8f0e4', '#ff5726', '#6fb878', '#2a6a86', '#0e1a31']]],
    words: [0.02, 0.17],
    // The name is gone before the sun comes to where it stood.
    best: 0.445,
    disc: 0,
    at: -0.58,
    far: 1.05,
    up: 2.2,
    aim: 5.4,
    stay: [0.22, 0.475, 0.5],
    pulls: [0.23, 0.47],
    thumb: [0.2, 0.3, { at: 0.34, aim: 1 }],
  },
  NL: {
    words: [0.02, 0.15],
    // The name is gone before he strikes.
    best: 0.406,
    disc: 0,
    at: -0.52,
    far: 0.98,
    up: 1.5,
    aim: 4.8,
    stay: [0.19, 0.48, 0.5],
    drums: [0.2, 0.48],
    thumb: [0.24, 0.4, { far: 0.3, up: 0.3, aim: 0.8 }],
  },
  MN: {
    inks: [[0.58, 0.86, ['#ffd9e0', '#ff4f94', '#5aa9b8', '#2f4f8c', '#141a3d']]],
    words: [0.02, 0.22],
    disc: 0,
    at: -0.45,
    far: 1.14,
    up: 9,
    aim: 0.2,
    move: { up: 5, far: 0.25 },
  },
  TR: {
    words: [0.02, 0.12],
    // The words are gone before the hill looks at him.
    best: 0.44,
    inks: [[-1, -0.5, ['#fff1a2', '#e73028', '#8fcb47', '#2c8157', '#0d1c17']]],
    at: -0.5,
    far: 0.68,
    up: 1.3,
    aim: 2.4,
    disc: 0,
    floor: 0.7,
    // Past one that sleeps while the name is read, and then on to a wall that is somebody, seen whole from further back.
    road: [
      [0.08, 0.32],
      [0.15, 0.36],
      [0.27, 0.5],
    ],
    stay: [0.28, 0.46, 0.5],
    does: 'look',
    thumb: [0.13, 0.27, { far: 1.05, up: 1.6, aim: 4.2 }],
  },
  MZ: {
    words: [0.02, 0.14],
    // The name is gone before he pays.
    best: 0.5,
    at: -0.56,
    far: 0.66,
    up: 1.7,
    aim: 2.5,
    disc: 0,
    floor: 0.74,
    stay: [0.15, 0.56, 0.5],
    does: 'pay',
    // The last place of all has more time before its photographs.
    photos: [0.6, 0.93],
    // Close to him while he chooses, and far back for what one coin does.
    thumb: [0.26, 0.36, { aim: 4.4, far: 0.86, up: 0.5 }],
  },
}
/**
 * Where he is in a state's stretch of road, 0..1. Brisk over the border, slow where the place opens up,
 * so its name lands together with the thing that makes it. `slow` is where he slows down.
 */
export function walkAt(c: StateCode, u: number): number {
  const { slow = 0.42, stay, road = [[0.1, slow]], exit } = SHOTS[c]
  const [from, to] = photosAt(c)
  const end = Math.max(0.6, (stay?.[2] ?? 0) + 0.012, (road[road.length - 1]?.[1] ?? 0) + 0.012)
  const rest: [number, number][] = stay
    ? [
        [stay[0], stay[2]],
        [stay[1], stay[2]],
      ]
    : []
  // He may stop in the middle of his own pace, so the halt is sorted into it.
  const own = [...road, ...rest].sort((a, b) => a[0] - b[0])
  const line = [0, 0, ...own.flat(), from, end, ...(exit?.flat() ?? [to, end + 0.05, to + 0.06, end + 0.07]), 1, 1]
  let k = 2
  while (k < line.length - 2 && u > (line[k] as number)) k += 2
  const [x0, y0, x1, y1] = line.slice(k - 2, k + 2) as [number, number, number, number]
  return y0 + ((u - x0) / (x1 - x0)) * (y1 - y0)
}
/** One stroke for every paddle on the water, 0..1. The first half is the reach through the air, the second the pull. */
export const rowOf = (t: number, u: number) => (((t * 0.8 + u * 30) % 1) + 1) % 1
/**
 * One beat for everyone who hears the same drum: how high they are, 0..1, and how high the stick is, 0..1.
 * It goes on by itself, and a thumb that scrolls makes it quicker.
 */
export function beatOf(t: number, u: number): [number, number] {
  const f = (((t * 0.95 + u * 26) % 1) + 1) % 1
  const hop = f < 0.72 ? Math.sin((f / 0.72) * Math.PI) : 0
  return [hop, f < 0.82 ? Math.min(1, f / 0.5) : 1 - (f - 0.82) / 0.18]
}
