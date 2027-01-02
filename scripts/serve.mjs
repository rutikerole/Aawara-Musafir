// Serves the finished build exactly as the live site will: same headers, same rewrites, same API.
// node scripts/serve.mjs [--port 4173] [--store dir --key hex]   Without a store, sync and publishing are off, as by default.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import zlib from 'node:zlib'

const val = (n, d) => {
  const i = process.argv.indexOf(n)
  return i < 0 ? d : process.argv[i + 1]
}
const port = +val('--port', 4173)
const root = path.resolve(val('--dir', 'dist'))
if (val('--store')) process.env.AAWARA_STORE_DIR = val('--store')
if (val('--key')) process.env.AAWARA_KEY = val('--key')
const conf = JSON.parse(fs.readFileSync('vercel.json', 'utf8'))
const rx = (s) => new RegExp(`^${s}$`)
const heads = conf.headers.map((h) => [rx(h.source), h.headers])
const pages = conf.rewrites.map((r) => rx(r.source))
const page = { test: (p) => pages.some((r) => r.test(p)) }
const TYPE = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml',
  png: 'image/png',
  webp: 'image/webp',
  woff2: 'font/woff2',
  bin: 'application/octet-stream',
}
const api = {}
for (const f of fs.readdirSync('api'))
  if (!f.startsWith('_')) api[`/api/${f.replace(/\.js$/, '')}`] = await import(pathToFileURL(path.resolve('api', f)))

http
  .createServer(async (q, r) => {
    const u = new URL(q.url, `http://localhost:${port}`)
    const h = {}
    for (const [re, list] of heads) if (re.test(u.pathname)) for (const { key, value } of list) h[key.toLowerCase()] = value
    try {
      const mod = api[u.pathname]
      if (mod) {
        const fn = mod[q.method]
        if (!fn) return r.writeHead(405).end()
        const body = q.method === 'GET' ? undefined : Buffer.concat(await q.toArray())
        const res = await fn(new Request(u, { method: q.method, headers: q.headers, body }))
        r.writeHead(res.status, { ...h, ...Object.fromEntries(res.headers) })
        return r.end(Buffer.from(await res.arrayBuffer()))
      }
      let f = path.join(root, decodeURIComponent(u.pathname))
      if (!f.startsWith(root)) return r.writeHead(400).end()
      if (u.pathname === '/' || (!fs.existsSync(f) && page.test(u.pathname))) f = path.join(root, 'index.html')
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
        // As on the live site: an address nobody knows gets the burnt match, and an honest 404.
        h['content-type'] = TYPE.html
        return r.writeHead(404, h).end(fs.readFileSync(path.join(root, '404.html')))
      }
      const ext = f.split('.').pop()
      let b = fs.readFileSync(f)
      h['content-type'] = TYPE[ext] ?? 'application/octet-stream'
      if (/html|js|css|json|svg|webmanifest/.test(ext) && /gzip/.test(q.headers['accept-encoding'] ?? '')) {
        b = zlib.gzipSync(b)
        h['content-encoding'] = 'gzip'
      }
      r.writeHead(200, h).end(b)
    } catch (e) {
      console.error(e)
      // An answer that has begun cannot begin again. Trying to would end the whole server.
      if (!r.headersSent) r.writeHead(500)
      r.end()
    }
  })
  .listen(port, () => console.log(`http://localhost:${port}`))
