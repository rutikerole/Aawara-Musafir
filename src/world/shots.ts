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
}
export const SHOTS: Record<StateCode, Shot> = {
  RJ: { at: -0.55, far: 1.45, up: 2.2, aim: 6.4, move: { far: 0.5, up: 3 } },
  GJ: { at: -0.12, far: 1.75, up: 1.7, aim: 8.6, move: { far: 1.1, up: 0.6 } },
  MP: { at: -0.6, far: 1.15, up: 1.5, aim: 6, move: { turn: 12, far: 0.25 } },
  CG: { at: -0.62, far: 1.05, up: 1.1, aim: 7.6, move: { aim: 4.5, up: -0.4 } },
  TG: { at: -0.6, far: 1.2, up: 0.9, aim: 8.4, move: { turn: 24, up: 1.6 } },
  MH: { at: -0.5, far: 1.3, up: 8.5, aim: 2.2, move: { up: -6.5, aim: 4 } },
  GA: { at: -0.5, far: 0.95, up: 2.4, aim: 4.8, move: { at: 0.5, turn: -10 } },
  KA: { at: -0.55, far: 1.3, up: 7.4, aim: 2, move: { up: -5.4, aim: 5 } },
  KL: { at: -0.4, far: 0.86, up: 1.5, aim: 4.2, move: { up: -0.8, turn: 14 } },
  TN: { at: -0.6, far: 1.2, up: 1, aim: 9.4, move: { aim: 6, far: 0.35 } },
  AP: { at: -0.5, far: 1.35, up: 11, aim: 0.4, move: { up: -8.6, aim: 4 } },
  OD: { at: -0.62, far: 0.86, up: 2, aim: 5, move: { turn: -20, far: 0.3 } },
  WB: { at: -0.5, far: 1.4, up: 2.2, aim: 6, move: { at: 0.7, far: -0.25 } },
  JH: { at: -0.6, far: 1, up: 2.6, aim: 5, move: { turn: 16 } },
  BR: { at: 0.1, far: 1.6, up: 3, aim: 6.4, move: { far: -0.6, up: -1.6 } },
  UP: { at: -0.55, far: 1.4, up: 6.6, aim: 3.4, move: { up: -4.8, turn: -10 } },
  HR: { at: -0.62, far: 0.75, up: 1.1, aim: 3.6, slow: 0.51, move: { far: 0.6, up: 1.4 } },
  PB: { at: -0.6, far: 0.8, up: 1, aim: 5, move: { turn: -16, far: 0.4 } },
  HP: { at: -0.62, far: 1.2, up: 7, aim: 3, move: { up: -4, turn: 12 } },
  UK: { at: -0.5, far: 1.3, up: 2.6, aim: 6, move: { aim: 5, up: -1.4 } },
  SK: { at: -0.5, far: 1.6, up: 1.8, aim: 9, move: { up: 7, far: 0.4 } },
  ML: { at: -0.6, far: 0.84, up: 2, aim: 5.4, move: { up: 5, aim: -2 } },
  AS: { at: -0.5, far: 1.3, up: 9, aim: 1.2, slow: 0.47, move: { up: -7, far: -0.3, aim: 3 } },
  AR: { at: -0.55, far: 1, up: 5, aim: 2.8, lean: 1.5, slow: 0.47, move: { turn: -22 } },
  NL: { at: -0.64, far: 0.76, up: 1.2, aim: 5.2, slow: 0.52, move: { far: 0.35, turn: 18 } },
  MN: { at: -0.45, far: 1.4, up: 11, aim: 0.2, move: { up: 9, far: 0.5 } },
  TR: { at: 0, far: 1.2, up: 1.7, aim: 4.6, move: { far: 0.8, up: 2.4 } },
  MZ: { at: -0.5, far: 1.35, up: 1.3, aim: 10, move: { aim: -5, up: 3.4, far: 0.3 } },
}
