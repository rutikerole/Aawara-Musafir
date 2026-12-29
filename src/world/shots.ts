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
}
export const SHOTS: Record<StateCode, Shot> = {
  RJ: { at: -0.55, far: 1.45, up: 2.2, aim: 6.4 },
  GJ: { at: -0.12, far: 1.75, up: 1.7, aim: 8.6 },
  MP: { at: -0.6, far: 1.15, up: 1.5, aim: 6 },
  CG: { at: -0.62, far: 1.05, up: 1.1, aim: 7.6 },
  TG: { at: -0.6, far: 1.2, up: 0.9, aim: 8.4 },
  MH: { at: -0.5, far: 1.3, up: 8.5, aim: 2.2 },
  GA: { at: -0.5, far: 0.95, up: 2.4, aim: 4.8 },
  KA: { at: -0.55, far: 1.3, up: 7.4, aim: 2 },
  KL: { at: -0.4, far: 0.86, up: 1.5, aim: 4.2 },
  TN: { at: -0.6, far: 1.2, up: 1, aim: 9.4 },
  AP: { at: -0.5, far: 1.35, up: 11, aim: 0.4 },
  OD: { at: -0.62, far: 0.86, up: 2, aim: 5 },
  WB: { at: -0.5, far: 1.4, up: 2.2, aim: 6 },
  JH: { at: -0.6, far: 1, up: 2.6, aim: 5 },
  BR: { at: 0.1, far: 1.6, up: 3, aim: 6.4 },
  UP: { at: -0.55, far: 1.4, up: 6.6, aim: 3.4 },
  HR: { at: -0.62, far: 0.68, up: 1.1, aim: 3.6, slow: 0.51 },
  PB: { at: -0.6, far: 0.8, up: 1, aim: 5 },
  HP: { at: -0.62, far: 1.2, up: 7, aim: 3, lean: -2.5 },
  UK: { at: -0.5, far: 1.3, up: 2.6, aim: 6 },
  SK: { at: -0.5, far: 1.6, up: 1.8, aim: 9 },
  ML: { at: -0.6, far: 0.84, up: 2, aim: 5.4 },
  AS: { at: -0.5, far: 1.3, up: 9, aim: 1.2, slow: 0.47 },
  AR: { at: -0.55, far: 1, up: 5, aim: 2.8, lean: 1.5, slow: 0.47 },
  NL: { at: -0.64, far: 0.76, up: 1.2, aim: 5.2, slow: 0.52 },
  MN: { at: -0.45, far: 1.4, up: 11, aim: 0.2 },
  TR: { at: 0, far: 1.2, up: 1.7, aim: 4.6 },
  MZ: { at: -0.5, far: 1.35, up: 1.3, aim: 10 },
}
