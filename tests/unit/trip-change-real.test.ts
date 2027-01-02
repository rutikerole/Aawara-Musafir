import { existsSync, readFileSync } from 'node:fs'
import { describe } from 'vitest'
import type { TripPack } from '../../src/core/types'
import { shake } from '../shake'

/** The trip itself is not in the repository. Where it lies next to the code, it is shaken too. */
const FILE = 'private/trip.json'
describe.skipIf(!existsSync(FILE))('changing the real trip', () =>
  shake(existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as TripPack) : ({ days: [] } as unknown as TripPack), 900),
)
