import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Writes the service worker with an exact list of what this build contains. */
function offline(): Plugin {
  let out = 'dist'
  return {
    name: 'aawara-offline',
    apply: 'build',
    configResolved(c) {
      out = path.resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      const all: string[] = []
      const walk = (d: string) => {
        for (const f of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, f.name)
          if (f.isDirectory()) walk(p)
          else all.push(`/${path.relative(out, p).split(path.sep).join('/')}`)
        }
      }
      walk(out)
      // The same page answers for unknown addresses, but with status 404.
      fs.copyFileSync(path.join(out, 'index.html'), path.join(out, '404.html'))
      const skip = /^\/(index\.html|404\.html|sw\.js|og\.png|icon-mask\.png|heights\.png|pack\/|land\/|photos\/.*-l\.webp)/
      const world = /^\/(assets\/(World|three)|land\.bin|prints\/|photos\/)/
      const list = all.filter((f) => !skip.test(f)).sort()
      const core = ['/', ...list.filter((f) => !world.test(f))]
      const far = list.filter((f) => world.test(f))
      const h = createHash('sha256')
      for (const f of ['/index.html', ...core.slice(1)]) h.update(fs.readFileSync(path.join(out, f)))
      const mark = (f: string) =>
        createHash('sha256')
          .update(fs.readFileSync(path.join(out, f)))
          .digest('hex')
          .slice(0, 8)
      const sw = fs
        .readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', h.digest('hex').slice(0, 12))
        .replace('__CORE__', JSON.stringify(core.map((f) => [f, mark(f === '/' ? 'index.html' : f)])))
        .replace('__WORLD__', JSON.stringify(far.map((f) => [f, mark(f)])))
      fs.writeFileSync(path.join(out, 'sw.js'), sw)
      const kb = (l: string[]) =>
        Math.round(l.reduce((n, f) => n + fs.statSync(path.join(out, f === '/' ? 'index.html' : f)).size, 0) / 1024)
      console.log(`offline: core ${core.length} files ${kb(core)} KB, world ${far.length} files ${kb(far)} KB`)
    },
  }
}

// Filled in by `npm run golive`, which knows the real address. A build from git asks Vercel for it.
const live = process.env.VERCEL_PROJECT_PRODUCTION_URL
process.env.VITE_SITE ??= live ? `https://${live}` : ''

export default defineConfig({
  plugins: [react(), offline()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules\/three/ }] } } },
  },
  test: { include: ['tests/unit/**/*.test.ts'], setupFiles: ['tests/unit/setup.ts'], environment: 'node', testTimeout: 30_000 },
})
