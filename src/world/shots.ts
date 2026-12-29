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
  /** The one thing this camera does and no other: added on top while he crosses the place. turn: degrees round him. */
  move?: Partial<Record<'far' | 'up' | 'aim' | 'at' | 'lean' | 'turn', number>>
  /** He stops for a while: from and to on the scroll (0..1), and where on his road (0..1). */
  stay?: [number, number, number]
  /** What he does while he stops. */
  does?: 'sit' | 'look' | 'sneeze'
  /** Size of the sun or the moon here. 1 if not given. */
  disc?: number
  /** Where his road leaves the straight line: along (0..1), height, depth. Flat and straight before the first and after the last. */
  way?: [number, number, number][]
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
  RJ: { at: -0.55, far: 1.45, up: 2.2, aim: 6.4, disc: 1.45, move: { far: 0.5, up: 3 } },
  GJ: { at: -0.12, far: 1.75, up: 1.7, aim: 8.6, disc: 2.1, move: { far: 1.1, up: 0.6 } },
  MP: { at: -0.6, far: 1.15, up: 1.5, aim: 6, move: { turn: 12, far: 0.25 } },
  CG: { at: -0.62, far: 1.05, up: 1.1, aim: 7.6, move: { aim: 4.5, up: -0.4 } },
  TG: { at: -0.6, far: 1.2, up: 0.9, aim: 8.4, move: { turn: 24, up: 1.6 } },
  MH: { at: -0.5, far: 1.3, up: 8.5, aim: 2.2, move: { up: -6.5, aim: 4 } },
  GA: { at: -0.5, far: 0.95, up: 2.4, aim: 4.8, move: { at: 0.5, turn: -10 } },
  KA: {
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
  KL: { at: -0.4, far: 0.86, up: 1.5, aim: 4.2, move: { up: -0.8, turn: 14 } },
  TN: { at: -0.6, far: 1.2, up: 1, aim: 9.4, disc: 0.75, stay: [0.24, 0.45, 0.47], does: 'look', move: { aim: 6, far: 0.35 } },
  AP: { at: -0.5, far: 1.35, up: 11, aim: 0.4, stay: [0.22, 0.44, 0.48], does: 'sneeze', move: { up: -9, aim: 4, far: -0.35 } },
  OD: { at: -0.62, far: 0.86, up: 2, aim: 5, move: { turn: -20, far: 0.3 } },
  WB: { at: -0.5, far: 1.4, up: 2.2, aim: 6, move: { at: 0.7, far: -0.25 } },
  JH: { at: -0.6, far: 1, up: 2.6, aim: 5, move: { turn: 16 } },
  BR: {
    at: 0.1,
    far: 1.6,
    up: 3,
    aim: 6.4,
    slow: 0.34,
    move: { far: -0.45, up: -1.6, at: -0.2 },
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
  UP: { at: -0.55, far: 1.4, up: 6.6, aim: 3.4, move: { up: -4.8, turn: -10 } },
  HR: { at: -0.5, far: 0.62, up: 0.15, aim: 6.4, slow: 0.53, disc: 1.3, move: { far: 0.75, up: 0.5, turn: 14 } },
  PB: { at: -0.6, far: 0.8, up: 1, aim: 5, move: { turn: -16, far: 0.4 } },
  HP: { at: -0.62, far: 1.2, up: 7, aim: 3, move: { up: -4, turn: 12 } },
  UK: { at: -0.5, far: 1.3, up: 2.6, aim: 6, move: { aim: 5, up: -1.4 } },
  SK: { at: -0.5, far: 1.6, up: 1.8, aim: 9, move: { up: 7, far: 0.4 } },
  ML: {
    at: -0.45,
    far: 1.1,
    up: 1.6,
    aim: 3.6,
    slow: 0.35,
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
  AS: { at: -0.5, far: 1.3, up: 9, aim: 1.2, slow: 0.47, move: { up: -7, far: -0.3, aim: 3 } },
  AR: { at: -0.55, far: 1, up: 5, aim: 2.8, lean: 1.5, slow: 0.47, move: { turn: -22 } },
  NL: {
    at: -0.5,
    far: 0.9,
    up: 1.4,
    aim: 4.6,
    slow: 0.53,
    move: { far: -0.05, turn: -15, at: 0.1 },
    // Guests sit by the fire.
    stay: [0.2, 0.47, 0.634],
    does: 'sit',
    way: [
      [0.53, 0, 0],
      [0.6, 0, -4.4],
      [0.627, 0, -6],
      [0.645, 0, -6],
      [0.71, 0, -4],
      [0.82, 0, 0],
    ],
  },
  MN: { at: -0.45, far: 1.4, up: 11, aim: 0.2, move: { up: 9, far: 0.5 } },
  TR: { at: 0, far: 1.2, up: 1.7, aim: 4.6, move: { far: 0.8, up: 2.4 } },
  MZ: { at: -0.5, far: 1.35, up: 1.3, aim: 10, move: { aim: -5, up: 3.4, far: 0.3 } },
}
