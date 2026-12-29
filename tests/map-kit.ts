import type { Sheet } from '../src/companion/map/code.ts'
import { packLine } from '../src/companion/map/code.ts'
import type { TripPack } from '../src/core/types.ts'
import { fixture, town } from './fixture.ts'

/** An invented town: the tracks run from west to east through the station, streets every 150 m, one bridge 600 m to the east. */
export function sheet(at: [number, number]): Sheet {
  const lines: Record<number, string[]> = { 0: [`0:${packLine([-1500, 0, 1500, 0])}`], 1: [], 2: [], 3: [], 4: [], 5: [] }
  const steps = [-900, -750, -600, -450, -300, -150, 150, 300, 450, 600, 750, 900]
  steps.forEach((y, i) => {
    lines[Math.abs(y) === 150 ? 2 : 4]?.push(`${i + 1}:${packLine(steps.flatMap((x) => [x, y]))}`)
  })
  steps.forEach((x, i) => {
    const up = steps.filter((y) => y > 0).flatMap((y) => [x, y])
    const down = steps.filter((y) => y < 0).flatMap((y) => [x, y])
    if (x === 600) lines[1]?.push(`${i + 13}:${packLine([...down, ...up])}`)
    else lines[4]?.push(`${i + 13}:${packLine(up)}`, `${i + 13}:${packLine(down)}`)
  })
  return {
    at,
    spots: [[0, 0, 1000]],
    names: ['', ...steps.map((y) => `Cross Street ${y}`), ...steps.map((x) => `Long Road ${x}`)],
    ways: [0, 1, 2, 3, 4, 5].map((c) => (lines[c] ?? []).join(' ')),
    water: '',
    park: '',
    pois: [
      ['s', 0, 0, 'Station'],
      ['p', 160, 310, 'Corner Chemist'],
      ['p', -460, -310, ''],
      ['a', -160, 160, 'Test Bank'],
      ['w', 40, 60, ''],
      ['c', 310, -160, 'Police post'],
      ['h', -310, 460, 'Town Hospital'],
      ['h', -160, 310, 'Bright Eye Hospital'],
    ],
    marks: [
      ['m', 460, 460, 'Old Market'],
      ['g', -610, 610, 'Lake Garden'],
    ],
  }
}

/** The invented trip, with streets in every town and the room ten minutes north of the station. */
export function streetsTrip(): TripPack {
  const pack = fixture()
  const streets: Record<string, Sheet> = {}
  for (let n = 1; n <= pack.days.length + 1; n++) streets[town(n).name] = sheet([town(n).lat, town(n).lng])
  for (const d of pack.days) if (d.stay?.lat != null) d.stay = { ...d.stay, lat: d.stay.lat + 0.0055, lng: 78.0014 }
  return { ...pack, streets: streets as never }
}
