import fs from 'node:fs'

const f = process.argv[2]
const d = JSON.parse(fs.readFileSync(f, 'utf8'))
const e = [],
  w = []
const ST = new Set('MH GA KA KL TN AP TG CG OD JH WB SK AS ML AR NL MN MZ TR BR UP UK HP PB HR RJ GJ MP'.split(' '))
const ids = new Set((d.sources ?? []).map((s) => s.id))
const T = /^([01]\d|2[0-3]):[0-5]\d$/
const C = new Set(['verified', 'single', 'unverified'])
for (const s of d.sources ?? []) {
  if (!/^https?:\/\//.test(s.url)) e.push(`source ${s.id} bad url`)
  if (!/^2026-12-/.test(s.checkedOn)) e.push(`source ${s.id} checkedOn`)
}
const conf = (o, at) => {
  if (!o) return
  if (!C.has(o.confidence)) e.push(`${at}: confidence`)
  if (o.confidence === 'unverified' && !o.howToCheck) e.push(`${at}: unverified needs howToCheck`)
  if (o.confidence !== 'unverified' && !o.sourceIds?.length) e.push(`${at}: ${o.confidence} with no source`)
  for (const i of o.sourceIds ?? []) if (!ids.has(i)) e.push(`${at}: unknown source ${i}`)
  if (
    o.confidence === 'verified' &&
    new Set(
      (o.sourceIds ?? []).map((i) => {
        try {
          return new URL(d.sources.find((s) => s.id === i).url).hostname
        } catch {
          return i
        }
      }),
    ).size < 2 &&
    !(o.sourceIds ?? []).some((i) => d.sources.find((s) => s.id === i)?.official)
  )
    e.push(`${at}: verified needs 2 hosts or an official source`)
}
const tm = (t, at) => {
  if (t != null && !T.test(t)) e.push(`${at}: time ${t}`)
}
const inIndia = (p, at) => {
  if (p?.lat == null) return w.push(`${at}: no coords`)
  if (p.lat < 6 || p.lat > 37.2 || p.lng < 68 || p.lng > 97.6) e.push(`${at}: coords outside India ${p.lat},${p.lng}`)
}
for (const y of d.days ?? []) {
  const at = `day ${y.day}`
  const want = new Date(Date.UTC(2026, 11, 30 + y.day)).toISOString().slice(0, 10)
  if (y.date !== want) e.push(`${at}: date ${y.date} should be ${want}`)
  for (const s of y.states ?? []) if (!ST.has(s)) e.push(`${at}: state ${s}`)
  let last = -1
  for (const t of y.timeline ?? []) {
    tm(t.at, at)
    conf(t, `${at} ${t.at}`)
    if (t.legId && !d.legs.some((l) => l.id === t.legId)) e.push(`${at}: leg ${t.legId} missing`)
    const m = t.at ? +t.at.slice(0, 2) * 60 + +t.at.slice(3) : last
    if (m < last) e.push(`${at}: timeline goes back at ${t.at}`)
    last = m
    if ((t.text ?? '').length > 110) w.push(`${at} ${t.at}: text long`)
  }
  if (y.stay) {
    conf(y.stay, `${at} stay`)
    inIndia(y.stay, `${at} stay`)
  }
  for (const x of y.eat ?? []) conf(x, `${at} eat ${x.dish}`)
  if (!y.planB) e.push(`${at}: no planB`)
  if (!y.covering) e.push(`${at}: no covering`)
}
for (const l of d.legs ?? [])
  for (const [i, o] of [l.primary, ...(l.planB ?? [])].entries()) {
    const at = `leg ${l.id} ${i ? 'planB' + i : 'primary'}`
    if (!o) {
      e.push(`${at} missing`)
      continue
    }
    conf(o, at)
    tm(o.dep, at)
    tm(o.arr, at)
    inIndia(o.from, at + ' from')
    inIndia(o.to, at + ' to')
    if (o.mode === 'train' && o.confidence !== 'unverified' && !/^\d{5}$/.test(o.number ?? '')) e.push(`${at}: train number`)
    if (!i && !l.planB?.length) e.push(`leg ${l.id}: no plan B`)
    if (!l.ifItBreaks) e.push(`leg ${l.id}: ifItBreaks`)
  }
console.log(`${f}: ${d.days?.length ?? 0} days, ${d.legs?.length ?? 0} legs, ${ids.size} sources`)
for (const x of w) console.log('  warn ', x)
for (const x of e) console.log('  ERROR', x)
console.log(e.length ? `${e.length} errors` : 'OK')
process.exit(e.length ? 1 : 0)
