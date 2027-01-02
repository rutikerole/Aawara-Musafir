// Switches on the online part of "Ask Musafir":   node scripts/ask-on.mjs
//                                                 node scripts/ask-on.mjs --dry      (only says what it would do)
//                                                 node scripts/ask-on.mjs --usd=1       (another limit for a day, in dollars)
//                                                 node scripts/ask-on.mjs --model=sonnet (half the price, a little more often wrong)
//                                                 node scripts/ask-on.mjs --scope=<team>   (only if the project is not linked to the right one)
// It asks for a key from Anthropic and never shows or keeps it: the key goes straight to Vercel, which cannot show it again either.
// Without a keyboard the key can come from a file or a password program:   pass show anthropic | node scripts/ask-on.mjs
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import Anthropic from '@anthropic-ai/sdk'
import { markOf } from '../src/core/mark.ts'

const NAME = 'aawara-musafir'
const flag = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
/** Opus is the careful one. Sonnet costs half and is a little more often wrong. */
const MODEL = { opus: 'claude-opus-5-6', sonnet: 'claude-sonnet-5-6' }[flag('model') ?? 'opus']
const dry = process.argv.includes('--dry')
const say = (s) => console.log(`\n${s}`)
const stop = (s) => {
  console.error(`\nStopped. ${s}`)
  process.exit(1)
}
if (!MODEL) stop('The model is opus or sonnet.')
if (process.argv.some((a) => a.includes('sk-ant-')))
  stop(
    'A key on the command line stays in the memory of this terminal. Delete that key in the Console, make a new one, and start this without it.',
  )

const usd = Number(flag('usd') ?? 2)
// One question reserves up to 0.80 until its real price is known. Below that nothing could be asked at all.
if (!(usd >= 1 && usd <= 20)) stop('The limit for a day has to be between 1 and 20 dollars.')
// The name of the team stays out of this file: the code is public.
const scope =
  flag('scope') ?? (fs.existsSync('private/vercel-scope.txt') ? fs.readFileSync('private/vercel-scope.txt', 'utf8').trim() : undefined)
const team = scope ? ['--scope', scope] : []
// No other program started from here gets to see a key.
const { ANTHROPIC_API_KEY: _, ...env } = process.env
const vercel = (args, input) =>
  spawnSync('npx', ['--yes', 'vercel@latest', ...args, ...team], {
    env,
    encoding: 'utf8',
    input,
    stdio: [input === undefined ? 'inherit' : 'pipe', 'pipe', 'pipe'],
  })
const sha = (s) => createHash('sha256').update(s).digest('hex')
const SYNC = 'private/sync-phrase.txt'
/** The trip itself is the key: the phone makes the same mark from the trip it carries (src/core/mark.ts). Nothing has to be typed there. */
const MARK = 'private/ask-mark.txt'
const setOn = (name, value, secret) => {
  const r = vercel(['env', 'add', name, '--environment', 'production', ...(secret ? ['--sensitive'] : []), '--force', '--yes'], value)
  // What the program answered could repeat the value. So only the name is shown.
  if (r.status !== 0) stop(`Vercel did not take ${name}. Nothing is online yet. Try again, or look at: npx vercel env ls production`)
  console.log(`  ok  ${name}`)
}

const OFF = `To switch it off again
  At once:   disable the key on https://platform.claude.com/settings/keys
  For good:  npx vercel env remove ANTHROPIC_API_KEY --environment production --confirm-name ANTHROPIC_API_KEY
             and then npm run golive (with -- --sync if you use sync). Everything else on the site stays as it is.`
const COST = `It stops at $${usd.toFixed(2)} a day, or at 30 questions. A usual question should cost about ${MODEL.includes('opus') ? '5 to 15' : '3 to 8'} cents, a picture about ${MODEL.includes('opus') ? 5 : 3}.
What is asked goes to Anthropic, who can keep it for 30 days.
Set a limit for the month too, as a second lock: https://platform.claude.com/spending/spend-limits`

if (dry) {
  say(`Dry run: nothing is asked, sent or changed. This is what would happen.
  1. Ask for your key from Anthropic, without showing it, and check its form. Then ask Anthropic whether it works. That is free.
  2. Look whether the project "${NAME}" has a private Blob store. If not: npx vercel blob create-store ${NAME} --access private --yes
     It is a small private box for the day's count. It is free on the free plan.
  3. Who may ask: only a phone that carries your trip. Vercel gets a hash of a mark of the trip, never the trip.
  4. Put ANTHROPIC_API_KEY, ASK_KEYS, ASK_MODEL (${MODEL}) and ASK_DAILY_USD (${usd}) on Vercel, for production only.
  5. Put the site online the usual way: npm run golive
  6. Look whether it answers, with one real question for about 5 to 15 cents.`)
  say(COST)
  say(OFF)
  process.exit(0)
}

/* ---------- before the key ---------- */
if (!fs.existsSync('private/trip.json')) stop('Start this in the folder of the project, on the laptop that has your trip.')
if (!fs.existsSync('.vercel/project.json') && !scope)
  stop('This folder is not connected to Vercel yet. Run npm run golive once, then this.')
const linked = fs.existsSync('.vercel/project.json') ? JSON.parse(fs.readFileSync('.vercel/project.json', 'utf8')).projectName : NAME
if (linked && linked !== NAME) stop(`This folder is connected to "${linked}", not to "${NAME}".`)
if (vercel(['whoami']).status !== 0) stop('You are not logged in to Vercel. Run npx vercel login, then this.')
if (scope && vercel(['link', '--yes', '--project', NAME]).status !== 0) stop(`The project "${NAME}" was not found in that team.`)
const list = vercel(['env', 'ls', 'production'])
if (list.status !== 0) stop('Vercel did not say what is set for this project. Try again in a minute.')
const has = (name) => new RegExp(`\\b${name}\\b`).test(`${list.stdout}${list.stderr}`)
const sync = has('AAWARA_KEY')
// golive would make a new phrase, and then no device could open the old box any more.
if (sync && !fs.existsSync(SYNC)) stop(`Sync is on, but ${SYNC} is not on this laptop. Use the laptop that has it.`)

/* ---------- the key ---------- */
/** Reads without showing anything, not even how long it is. */
const hidden = () =>
  new Promise((done) => {
    const { stdin } = process
    let s = ''
    const end = (v) => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.off('data', on)
      process.stdout.write('\n')
      done(v)
    }
    const on = (b) => {
      // Some terminals put these signs around what is pasted.
      for (const c of b.toString('utf8').replaceAll('\x1b[200~', '').replaceAll('\x1b[201~', '')) {
        if (c === '\x03') {
          end(null)
          return
        }
        if (c === '\r' || c === '\n') {
          end(s)
          return
        }
        s = c === '\x7f' || c === '\b' ? s.slice(0, -1) : s + c
      }
    }
    stdin.setRawMode(true)
    stdin.resume()
    stdin.on('data', on)
  })
let key = null
if (process.stdin.isTTY) {
  say(`1. Your key from Anthropic. You make one here: https://platform.claude.com/settings/keys
   Paste it and press Enter. You will not see it.`)
  process.stdout.write('   Key: ')
  key = await hidden()
} else key = fs.readFileSync(0, 'utf8')
key = key?.trim()
if (!key) stop('No key, nothing was changed.')
if (/^sk-ant-admin/.test(key)) stop('That is an admin key. It can do far too much. Make a normal one.')
if (!/^sk-ant-[\w-]{20,300}$/.test(key)) stop('That does not look like a key from Anthropic. They begin with sk-ant-. Nothing was changed.')
const known = await new Anthropic({
  apiKey: key,
  authToken: null,
  baseURL: 'https://api.anthropic.com',
  maxRetries: 1,
  timeout: 20_000,
  logLevel: 'off',
}).models
  .retrieve(MODEL)
  .then(
    () => 200,
    (e) => e?.status ?? 0,
  )
if (known === 401 || known === 403) stop('Anthropic does not accept this key. Nothing was changed.')
if (known === 404) stop(`This key cannot use ${MODEL}. Nothing was changed.`)
console.log(known === 200 ? '   The key works.' : '   Anthropic did not answer, so the key is not tried yet. Going on.')

/* ---------- the store and the rest ---------- */
say('2. The private box for the day count.')
if (has('BLOB_READ_WRITE_TOKEN') || has('BLOB_STORE_ID')) console.log('  ok  it is there')
else {
  console.log('  Making a small private Blob store for this project. It is free on the free plan.')
  if (vercel(['blob', 'create-store', NAME, '--access', 'private', '--yes']).status !== 0)
    stop('Vercel did not make the store. Nothing else was changed. See: Vercel, Project, Storage.')
  console.log('  ok  it is made')
}

say('3. Who may ask, and for how much.')
const mark = fs.existsSync(MARK)
  ? fs.readFileSync(MARK, 'utf8').trim()
  : await markOf(JSON.parse(fs.readFileSync('private/trip.json', 'utf8')))
if (!/^[0-9a-f]{64}$/.test(mark)) stop(`${MARK} is damaged. Delete it and start this again.`)
// Kept, so that the next version of the trip carries the same mark (scripts/pack-build.mjs).
fs.writeFileSync(MARK, `${mark}\n`, { mode: 0o600 })
setOn('ASK_KEYS', sha(mark), true)
setOn('ASK_DAILY_USD', String(usd), false)
setOn('ASK_MODEL', MODEL, false)
setOn('ANTHROPIC_API_KEY', key, true)
key = null

say('4. Putting the site online, the usual way.')
const up = spawnSync('node', ['scripts/golive.mjs', '--yes', ...(sync ? ['--sync'] : []), ...(scope ? [`--scope=${scope}`] : [])], {
  env,
  stdio: 'inherit',
})
if (up.status !== 0)
  stop(
    `The site did not go online, so nothing has changed for you yet. Mend that, then run npm run golive${sync ? ' -- --sync' : ''}. The key is already on Vercel.\n\n${OFF}`,
  )

/* ---------- does it work ---------- */
say('5. Looking whether it answers.')
const site = fs.readFileSync('private/site.txt', 'utf8').trim()
const ask = (method, body, t) =>
  fetch(`${site}/api/ask`, {
    method,
    body: body && JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) },
    signal: AbortSignal.timeout(80_000),
  }).then(
    async (r) => ({ status: r.status, x: await r.json().catch(() => null) }),
    () => ({ status: 0, x: null }),
  )
const now = new Date(Date.now() + 19_800_000).toISOString().slice(0, 16)
const q = { v: 1, want: 'answer', q: 'Which number do I call for help on an Indian train?', now, facts: [] }
const checks = { 'it is on': (await ask('GET')).x?.on === true, 'a stranger gets nothing': (await ask('POST', q)).status === 401 }
const r = await ask('POST', q, mark)
checks['a real question gets an answer'] = r.status === 200 && typeof r.x?.say === 'string'
console.log(`  Asked:    ${q.q}\n  Answered: ${r.x?.say ?? r.x?.error ?? 'nothing'}`)
for (const [k, v] of Object.entries(checks)) console.log(`  ${v ? 'ok ' : 'NO '} ${k}`)
say(COST)
say(OFF)
if (Object.values(checks).includes(false))
  stop('It is not working yet. The rest of the site is fine. The log on Vercel has one word for the reason.')
say('Ask Musafir is on. Open the app on your phone once with signal, and ask. There is nothing to type in.')
