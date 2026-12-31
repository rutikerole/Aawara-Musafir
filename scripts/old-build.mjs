// Builds the last good release once more, as the "live version" the upgrade test starts from.
//   node scripts/old-build.mjs [tag]     the newest good-* tag if none is named
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const git = (...a) => execFileSync('git', a, { cwd: root, maxBuffer: 1 << 30 })
const tag = process.argv[2] ?? git('tag', '--list', 'good-*', '--sort=-creatordate').toString().split('\n')[0]
if (!tag) throw new Error('No good-* tag here. Name a commit: node scripts/old-build.mjs <commit>')
const src = path.join(root, '.cache', `old-src-${tag.replace(/[^\w.-]/g, '_')}`)
const out = path.join(root, '.cache', 'live-base')
if (!fs.existsSync(src)) {
  fs.mkdirSync(src, { recursive: true })
  execFileSync('tar', ['-x', '-C', src], { input: git('archive', '--format=tar', tag), maxBuffer: 1 << 30 })
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(src, 'node_modules'))
}
execFileSync(path.join(root, 'node_modules/.bin/vite'), ['build', '--outDir', out, '--emptyOutDir'], { cwd: src, stdio: 'inherit' })
console.log(`${tag} is built in ${path.relative(root, out)}`)
