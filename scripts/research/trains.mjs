// Trains between two stations, or one train's stops, from erail.in (a public timetable mirror).
//   node scripts/research/trains.mjs between FROM TO YYYY-MM-DD
//   node scripts/research/trains.mjs route 12345
// Cross-check anything you rely on against NTES / a second source. erail lags real changes.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143 Safari/537.36'
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const get = async (u) => {
  const r = await fetch(u, { headers: { 'user-agent': UA } })
  if (!r.ok) throw new Error(`${r.status} ${u}`)
  return r.text()
}
const [, , cmd, a, b, date] = process.argv
const runs = (m) => (m === '1111111' ? 'daily' : DAYS.filter((_, i) => m[i] === '1').join(','))

if (cmd === 'between') {
  const t = await get(`https://erail.in/rail/getTrains.aspx?Station_From=${a}&Station_To=${b}&DataSource=0&Language=0&Cache=true`)
  const rows = t
    .split('^')
    .slice(1)
    .map((r) => r.split('~'))
    .filter((f) => f.length > 20)
  if (!rows.length) {
    console.log('no direct trains found', t.slice(0, 200))
    process.exit(0)
  }
  const dow = date ? (new Date(date + 'T12:00:00+05:30').getUTCDay() + 6) % 7 : null
  for (const f of rows) {
    const mask = f[13]
    if (dow !== null && mask[dow] !== '1') continue
    console.log(
      JSON.stringify({
        no: f[0],
        name: f[1],
        origin: f[3],
        terminus: f[5],
        from: f[7],
        to: f[9],
        dep: f[10],
        arr: f[11],
        dur: f[12],
        runsOnBoardingDay: runs(mask),
        id: f[33],
        km: f[39],
      }),
    )
  }
} else if (cmd === 'route') {
  const t = await get(`https://erail.in/rail/getTrains.aspx?TrainNo=${a}&DataSource=0&Language=0&Cache=true`)
  const f = t.split('^')[1]?.split('~') ?? t.split('~')
  const id = f[33]
  console.log(
    JSON.stringify({
      no: f[0] || a,
      name: f[1],
      origin: f[3],
      terminus: f[5],
      dep: f[10],
      arr: f[11],
      dur: f[12],
      runsFromOrigin: runs(f[13] ?? ''),
      id,
    }),
  )
  const r = await get(`https://erail.in/data.aspx?Action=TRAINROUTE&Password=2012&Data1=${id}&Data2=0&Cache=true`)
  for (const s of r.split('^')) {
    const c = s.split('~').filter((x, i) => i < 10)
    if (c.length > 6) console.log([c[1], c[2], 'arr', c[3], 'dep', c[4], 'km', c[6], 'day', c[7]].join('  '))
  }
} else console.log('usage: between FROM TO [YYYY-MM-DD] | route TRAINNO')
