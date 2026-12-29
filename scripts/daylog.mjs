// The day-by-day log of the lived trip, written from what the browser really showed. It holds the real route, so it goes to private/.
// node scripts/daylog.mjs phone=a.json,b.json desk=c.json,d.json [--short]
import fs from 'node:fs'

const read = (s) => s.split(',').flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')))
const runs = process.argv
  .slice(2)
  .filter((a) => a.includes('='))
  .map((a) => a.split('='))
  .map(([name, files]) => ({ name, days: new Map(read(files).map((d) => [d.day, d])) }))
if (!runs.length) throw new Error('No runs named')
const trip = JSON.parse(fs.readFileSync('private/trip.json', 'utf8'))
const numbers = [...new Set(runs.flatMap((r) => [...r.days.keys()]))].sort((a, b) => a - b)
const missing = numbers.length
  ? runs.flatMap((r) => numbers.filter((n) => !r.days.has(n)).map((n) => `${r.name} day ${n}`))
  : ['everything']
if (missing.length) throw new Error(`Not lived: ${missing.join(', ')}`)

const mark = (d) =>
  `${d.pages} pages${d.pressed ? `, ${d.pressed} presses` : ''}, journal ${d.journal ? 'kept' : 'LOST'}, ${d.faults.length} faults`
const out = [
  '# Day by day, lived in a browser',
  '',
  `Written ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' })} IST by \`scripts/daylog.mjs\` from the recorded runs: ${runs.map((r) => r.name).join(', ')}.`,
  'Every step: the clock is set one minute after it begins, the first screen is opened and read. Then every page. Then the journal is written in airplane mode and the tab is killed.',
  '',
]
for (const n of numbers) {
  const d = runs[0].days.get(n)
  const plan = trip.days.find((x) => x.date === d.date)
  out.push(`## Day ${n} · ${d.date} · ${d.title}${plan ? ` (${plan.states.join(', ')})` : ''}`, '')
  for (const r of runs) out.push(`- ${r.name}: ${mark(r.days.get(n))}`)
  out.push('', '| Time | The first screen says | Next | Sleep | Book |', '| --- | --- | --- | --- | --- |')
  for (const s of d.steps)
    out.push(`| ${s.time} | ${[s.says, s.next, s.sleep, s.book].map((x) => (x ?? '').replaceAll('|', '/')).join(' | ')} |`)
  for (const r of runs) for (const f of r.days.get(n).faults) out.push('', `Fault (${r.name}): ${f}`)
  out.push('')
}
fs.writeFileSync('private/DAYLOG.md', out.join('\n'))
for (const n of numbers) {
  const d = runs[0].days.get(n)
  console.log(
    `${String(n).padStart(2)} ${d.date} ${d.title}: ${d.steps.length} steps; ${runs.map((r) => `${r.name} ${mark(r.days.get(n))}`).join('; ')}`,
  )
}
