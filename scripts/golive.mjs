// One command from here to live:  npm run golive            (site + your encrypted trip)
//                                 npm run golive -- --sync   (also sync between devices and public pages)
//                                 npm run golive -- --dry    (everything except touching Vercel)
//                                 npm run golive -- --yes --scope=<team>   (asks nothing; the team is needed once, if you have several)
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomInt } from 'node:crypto'
import fs from 'node:fs'
import { createInterface } from 'node:readline/promises'
import QRCode from 'qrcode'

const dry = process.argv.includes('--dry')
const sync = process.argv.includes('--sync')
const sure = process.argv.includes('--yes')
const scope = process.argv.find((a) => a.startsWith('--scope='))?.slice(8)
const NAME = 'aawara-musafir'
const say = (s) => console.log(`\n${s}`)
const stop = (s) => {
  console.error(`\nStopped. ${s}`)
  process.exit(1)
}
const run = (cmd, args, opt = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opt })
  if (r.status !== 0) stop(`This step did not work: ${cmd} ${args.join(' ')}`)
  return r
}
const team = scope ? ['--scope', scope] : []
const vercel = (args, opt) => run('npx', ['--yes', 'vercel@latest', ...args, ...team], opt)
const quiet = (args) => spawnSync('npx', ['--yes', 'vercel@latest', ...args, ...team], { encoding: 'utf8' })

if (!fs.existsSync('private/trip.json') || !fs.existsSync('private/pack-key.json')) stop('Your trip is not in private/. Run: npm run pack')
const { id, key } = JSON.parse(fs.readFileSync('private/pack-key.json', 'utf8'))
if (!fs.existsSync(`public/pack/${id}.bin`)) stop('The sealed trip is missing. Run: npm run pack')

say('1. Building, and looking for anything private in the build.')
// Shared links need the full address of the picture. It is known for sure only after the first upload, so it is remembered.
const SITE = 'private/site.txt'
const guess = () => (fs.existsSync(SITE) ? fs.readFileSync(SITE, 'utf8').trim() : `https://${NAME}.vercel.app`)
const env = { ...process.env, VITE_SITE: guess(), ...(sync ? { VITE_LIVE: '1' } : {}) }
run('npx', ['vite', 'build', '--logLevel', 'warn'], { env })
run('node', ['scripts/leaks.mjs'])

if (dry) {
  say('Dry run: the build is ready and clean. Nothing was sent anywhere.')
  process.exit(0)
}

say('2. Vercel. If you are not logged in, it asks you now.')
if (quiet(['whoami']).status !== 0) vercel(['login'])
// With several teams Vercel would choose one by itself, and everyone in that team can open the project.
const linked = fs.existsSync('.vercel/project.json')
if (!linked && !scope) {
  const teams = quiet(['teams', 'ls'])
  // The list comes on the error stream.
  const list = `${teams.stdout}${teams.stderr}`
  const n = list.split('\n').filter((l) => /^\S+\s{2,}\S/.test(l.trim()) && !/^id\s/.test(l.trim())).length
  if (n > 1) stop(`You have several teams. Say which one:  npm run golive -- --scope=<id>\n${list}`)
}
if (!sure) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const yes = await rl.question(
    `\nThis puts the site online as "${NAME}", under your Vercel account${sync ? ', and creates one private Blob store for sync' : ''}. Type yes to go on: `,
  )
  rl.close()
  if (yes.trim().toLowerCase() !== 'yes') stop('Nothing was sent.')
}
if (!linked || scope) vercel(['link', '--yes', '--project', NAME])

if (sync) {
  say('3. Switching on sync.')
  const f = 'private/sync-phrase.txt'
  if (!fs.existsSync(f)) {
    const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
    const p = Array.from({ length: 20 }, () => abc[randomInt(abc.length)]).join('')
    fs.writeFileSync(f, `${p.match(/.{5}/g).join('-')}\n`, { mode: 0o600 })
    vercel(['blob', 'create-store', NAME, '--access', 'private', '--yes'])
  }
  const phrase = fs.readFileSync(f, 'utf8').trim().replace(/-/g, '')
  const token = createHash('sha256').update(`aawara-token:${phrase}`).digest('hex')
  const hash = createHash('sha256').update(token).digest('hex')
  const has = /AAWARA_KEY/.test(quiet(['env', 'ls', 'production']).stdout ?? '')
  vercel(['env', has ? 'update' : 'add', 'AAWARA_KEY', '--environment', 'production', '--yes'], {
    input: hash,
    stdio: ['pipe', 'inherit', 'inherit'],
  })
}

say(`${sync ? 4 : 3}. Uploading only the finished build. The private folder never leaves this laptop.`)
vercel(['pull', '--yes', '--environment=production'])
const upload = () => {
  vercel(['build', '--prod'], { env })
  const out = execFileSync('npx', ['--yes', 'vercel@latest', 'deploy', '--prebuilt', '--prod', '--archive=tgz', ...team], {
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'inherit'],
  })
  const one = out.match(/https:\/\/[^\s"]+\.vercel\.app/)?.[0]
  if (!one) stop('Vercel gave no address back. Look at the lines above.')
  // The short address is open to everyone. The long one may ask for a Vercel login.
  const r = quiet(['inspect', one])
  const all = `${r.stdout ?? ''}${r.stderr ?? ''}`.match(/https:\/\/[a-z0-9.-]+\.[a-z]+/g) ?? []
  return [...all.filter((u) => u.endsWith('.vercel.app')), one].sort((a, b) => a.length - b.length)[0]
}
let site = upload()
if (site !== env.VITE_SITE) {
  say(`Your address is ${site}. Building once more, so shared links show the picture.`)
  fs.writeFileSync(SITE, site)
  env.VITE_SITE = site
  site = upload()
}
fs.writeFileSync(SITE, site)

say('Checking the live site.')
const checks = {
  'the site opens': (await (await fetch(`${site}/`)).text()).includes('Aawara Musafir'),
  // Only the headers: a body nobody reads keeps the line open, and this script would never end.
  'shared links show the picture': (await fetch(`${site}/og.png`, { method: 'HEAD' })).headers.get('content-type') === 'image/png',
  'your trip is there, sealed':
    (await fetch(`${site}/pack/${id}.bin`, { method: 'HEAD' })).headers.get('content-type') !== 'text/html; charset=utf-8',
  'the private folder is not': !(await (await fetch(`${site}/private/trip.json`)).text()).includes('aawara-pack'),
  'sync answers as it should': (await (await fetch(`${site}/api/status`)).json()).sync === sync,
}
for (const [k, v] of Object.entries(checks)) console.log(`  ${v ? 'ok ' : 'NO '} ${k}`)
if (Object.values(checks).includes(false)) stop('The site is up, but a check failed. Do not share it yet.')

// From now on a push to main puts the new code online too. The sealed trip is not in git, so such a build needs its name (scripts/carry-pack.mjs).
const repo = spawnSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).stdout?.trim()
if (repo) {
  say('Connecting the GitHub repository.')
  const named = spawnSync(
    'npx',
    [
      '--yes',
      'vercel@latest',
      'env',
      'add',
      'PACK_ID',
      '--environment',
      'production',
      '--sensitive',
      '--force',
      '--confirm-name',
      'PACK_ID',
      '--yes',
      ...team,
    ],
    { input: id, stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const joined = named.status === 0 && quiet(['git', 'connect', repo, '--yes'])
  // Joined before counts as joined, though Vercel calls it an error.
  const fine = joined && (joined.status === 0 || /already connected/.test(`${joined.stdout}${joined.stderr}`))
  say(
    fine
      ? 'GitHub is connected: a push to main goes online.'
      : 'GitHub is not connected. The site is online all the same. Vercel: Project, Settings, Git.',
  )
}

const link = `${site}/go#pack=${id}.${key}`
const svg = await QRCode.toString(link, { type: 'svg', margin: 1 })
fs.writeFileSync(
  'private/open-on-phone.html',
  `<!doctype html><meta charset="utf-8"><title>Open on your phone</title><body style="font:20px system-ui;max-width:32rem;margin:3rem auto;text-align:center"><div style="width:20rem;margin:auto">${svg}</div><p>Scan this with your phone camera. It opens your trip.<p><a href="${link}" style="display:inline-block;background:#f4452a;color:#1c1230;font-weight:700;padding:.8rem 1.4rem;border:2px solid #1c1230;text-decoration:none">Open it on this laptop</a><p><b>Do not share this page.</b> Anyone with this code can read your whole plan.${sync ? `<p>Sync phrase: <b>${fs.readFileSync('private/sync-phrase.txt', 'utf8').trim()}</b>` : ''}`,
)
console.log(await QRCode.toString(link, { type: 'terminal', small: true }))
say(
  `Live: ${site}\nScan the code above with your phone. It is also in private/open-on-phone.html. Do not share the code: it opens your whole plan.\nThe address without the code is safe to send to anyone.${sync ? `\nSync phrase, to type once on each device: ${fs.readFileSync('private/sync-phrase.txt', 'utf8').trim()}` : ''}`,
)
