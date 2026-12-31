// Vercel builds from git, and the sealed trip is never in git. A push would put a site online without it, and the phone's code would open nothing.
// So a production build there takes the sealed file over from the site that is live now. It stays sealed: the key is only in the code on the phone.
// If that does not work the build stops, and the last good site stays online.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export async function carry(env, dir, get = fetch) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.endsWith('.bin'))) return 'the sealed trip is here already'
  if (env.VERCEL_ENV !== 'production' || !env.PACK_ID) return 'no sealed trip for this build'
  if (!/^[\w-]{6,40}$/.test(env.PACK_ID)) throw new Error('PACK_ID does not look right')
  const r = await get(`https://${env.VERCEL_PROJECT_PRODUCTION_URL}/pack/${env.PACK_ID}.bin`, { cache: 'no-store' })
  const body = Buffer.from(await r.arrayBuffer())
  // A page instead of the file means that it is not there.
  if (!r.ok || /text\/html/.test(r.headers.get('content-type') ?? '') || body.length < 10_000)
    throw new Error(`the live site did not give the sealed trip (${r.status}, ${body.length} bytes)`)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, `${env.PACK_ID}.bin`), body)
  return `the sealed trip is carried over, ${Math.round(body.length / 1024)} KB`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  carry(process.env, 'public/pack').then(
    (s) => console.log(s),
    (e) => {
      console.error(`Stopped, so that the site that is online stays as it is: ${e.message}`)
      process.exit(1)
    },
  )
