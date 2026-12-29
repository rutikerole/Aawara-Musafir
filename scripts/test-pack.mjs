// Writes the invented trip from tests/fixture.ts as a loadable file, for trying the app without real plans.
import fs from 'node:fs'
import { fixture } from '../tests/fixture.ts'

fs.mkdirSync('.cache', { recursive: true })
fs.writeFileSync('.cache/test-trip.json', JSON.stringify(fixture()))
console.log('.cache/test-trip.json')
