// Draws every icon from the same walker. node scripts/icons.mjs
import fs from 'node:fs'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const src = fs.readFileSync('src/ui/Walker.tsx', 'utf8')
const body = src
  .slice(src.indexOf('<g fill="currentColor">'), src.indexOf('</svg>'))
  .replace(/className="w-(scarf|roll|stick|bag)"/g, 'data-p="$1"')
  .replace(/ className="[^"]*"/g, '')
  .replace('fill="currentColor"', '')
const man = (ink, hot) =>
  body
    .replaceAll('data-p="scarf"', `fill="${hot}"`)
    .replaceAll('data-p="roll"', `fill="${hot}"`)
    .replace(/ data-p="\w+"/g, '')
    .replace('<g', `<g fill="${ink}"`)
/** `safe` leaves room for round masks. */
const icon = (safe) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#ffc247"/><circle cx="286" cy="${safe ? 214 : 200}" r="${safe ? 128 : 158}" fill="#f0432a"/><rect y="${safe ? 392 : 430}" width="512" height="${safe ? 120 : 82}" fill="#1f1230"/><g transform="translate(${safe ? 378 : 402} ${safe ? 78 : 44}) scale(${safe ? -2.36 : -2.92} ${safe ? 2.36 : 2.92})">${man('#1f1230', '#fff6df')}</g><rect x="${safe ? 320 : 344}" y="${safe ? 386 : 424}" width="200" height="6" fill="#1f1230"/></svg>`
fs.writeFileSync('public/icon.svg', icon(false))
await sharp(Buffer.from(icon(false)))
  .resize(192)
  .png({ palette: true })
  .toFile('public/icon-192.png')
await sharp(Buffer.from(icon(false)))
  .resize(512)
  .png({ palette: true })
  .toFile('public/icon-512.png')
await sharp(Buffer.from(icon(true)))
  .resize(512)
  .png({ palette: true })
  .toFile('public/icon-mask.png')
// og: seven labels in a row and the name
const pick = ['PB', 'GJ', 'TN', 'KL', 'WB', 'SK', 'NL']
const W = 1200
const H = 630
const w = Math.ceil(W / pick.length)
const strips = await Promise.all(
  pick.map(async (c, i) => ({
    input: await sharp(`public/prints/${c}.webp`).resize({ height: 640 }).extract({ left: 150, top: 5, width: w, height: H }).toBuffer(),
    left: i * w,
    top: 0,
  })),
)
// Drawn in a browser, so the name is set in the site's own letters.
const b64 = (f) => fs.readFileSync(f).toString('base64')
const row = await sharp({ create: { width: W, height: H, channels: 3, background: '#0b1026' } })
  .composite(strips)
  .png()
  .toBuffer()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: W, height: H } })
await page.setContent(`<style>
@font-face{font-family:Yatra;src:url(data:font/woff2;base64,${b64('public/fonts/yatra.woff2')})}
@font-face{font-family:Anek;font-weight:100 900;src:url(data:font/woff2;base64,${b64('public/fonts/anek.woff2')})}
body{margin:0;width:${W}px;height:${H}px;background:url(data:image/png;base64,${row.toString('base64')});position:relative;overflow:hidden}
div{position:absolute;inset:auto 0 0 0;height:168px;background:#f0432a;color:#fff6df}
h1{position:absolute;left:186px;top:22px;margin:0;font:400 86px/1 Yatra}
p{position:absolute;left:190px;top:116px;margin:0;font:650 29px/1 Anek}
svg{position:absolute;inset:0}
</style><div><h1>Aawara Traveller</h1><p>28 states, one person walking. Which one is yours?</p></div>
<svg width="${W}" height="${H}"><g transform="translate(150 440) scale(-1.32 1.32)">${man('#1f1230', '#fff6df')}</g></svg>`)
await page.evaluate(() => document.fonts.ready)
await sharp(await page.screenshot())
  .png({ quality: 90, palette: true })
  .toFile('public/og.png')
await browser.close()
fs.writeFileSync(
  'public/manifest.webmanifest',
  JSON.stringify(
    {
      id: '/go',
      name: 'Aawara Traveller',
      short_name: 'Aawara',
      description: '28 states, one person walking.',
      start_url: '/go',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#0b1026',
      theme_color: '#0b1026',
      categories: ['travel'],
      lang: 'en',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      ],
      shortcuts: [
        { name: 'Help', url: '/help', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        { name: 'Write', url: '/journal', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        { name: 'Tickets', url: '/tickets', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      ],
    },
    null,
    1,
  ),
)
console.log('icons, manifest and og image drawn')
