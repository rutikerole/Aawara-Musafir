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
      const skip = /^\/(index\.html|404\.html|sw\.js|og\.png|icon-mask\.png|heights\.png|pack\/|ocr\/|photos\/.*-l\.webp)/
      // The living print behind the app belongs to the app: its engine and the 28 small prints are there without a signal too.
      const world = /^\/(assets\/World(?!3D)|land\.bin|prints\/(?!..-s\.webp)|photos\/)/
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

/**
 * What reads a plan from a photo or a PDF. Big, and wanted once, so it is no part of the offline list:
 * it comes from node_modules, lies under /ocr/ and is fetched when he adds such a file. Nothing of his file ever goes there.
 */
const pkg = (p: string) => path.resolve(import.meta.dirname, 'node_modules', p)
const READERS: Record<string, string> = {
  'tesseract.js': pkg('tesseract.js/dist/tesseract.esm.min.js'),
  'worker.min.js': pkg('tesseract.js/dist/worker.min.js'),
  'tesseract-core-lstm.wasm.js': pkg('tesseract.js-core/tesseract-core-lstm.wasm.js'),
  'tesseract-core-simd-lstm.wasm.js': pkg('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
  'tesseract-core-relaxedsimd-lstm.wasm.js': pkg('tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js'),
  'eng.traineddata.gz': pkg('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  'pdf.js': pkg('pdfjs-dist/legacy/build/pdf.min.mjs'),
  'pdf.worker.js': pkg('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
  'wasm/jbig2.wasm': pkg('pdfjs-dist/wasm/jbig2.wasm'),
  'wasm/openjpeg.wasm': pkg('pdfjs-dist/wasm/openjpeg.wasm'),
  'wasm/qcms_bg.wasm': pkg('pdfjs-dist/wasm/qcms_bg.wasm'),
}
const READER_LICENCES = [
  'tesseract.js/LICENSE.md',
  'tesseract.js-core/LICENSE',
  'pdfjs-dist/LICENSE',
  'pdfjs-dist/wasm/LICENSE_JBIG2',
  'pdfjs-dist/wasm/LICENSE_OPENJPEG',
  'pdfjs-dist/wasm/LICENSE_QCMS',
]
function readers(): Plugin {
  const licences = () =>
    READER_LICENCES.filter((l) => fs.existsSync(pkg(l)))
      .map((l) => `${l}\n\n${fs.readFileSync(pkg(l), 'utf8')}`)
      .join('\n\n----------\n\n')
  return {
    name: 'aawara-readers',
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const file = READERS[(req.url ?? '').split('?')[0]?.slice(1) ?? '']
        if (!file) return next()
        res.setHeader(
          'Content-Type',
          file.endsWith('js') ? 'text/javascript' : file.endsWith('wasm') ? 'application/wasm' : 'application/octet-stream',
        )
        fs.createReadStream(file).pipe(res)
      })
    },
    generateBundle() {
      for (const [name, file] of Object.entries(READERS))
        this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: fs.readFileSync(file) })
      this.emitFile({ type: 'asset', fileName: 'ocr/LICENCES.txt', source: licences() })
    },
  }
}

// Filled in by `npm run golive`, which knows the real address. A build from git asks Vercel for it.
const live = process.env.VERCEL_PROJECT_PRODUCTION_URL
process.env.VITE_SITE ??= live ? `https://${live}` : ''

export default defineConfig({
  plugins: [react(), readers(), offline()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules\/three/ }] } } },
  },
  test: { include: ['tests/unit/**/*.test.ts'], setupFiles: ['tests/unit/setup.ts'], environment: 'node', testTimeout: 30_000 },
})
