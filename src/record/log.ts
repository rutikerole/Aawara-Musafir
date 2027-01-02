import { STATES } from '../atlas/states'
import { istDate, istTime, prettyDate } from '../core/clock'
import type { StateCode } from '../core/types'
import { CARD, type Cards, cardsOf } from './back'
import { type Book, mega, missing, type Proof, tally, uncounted, type Witness } from './book'
import { shaOf } from './sha'
import { deal, zip } from './zip'

export interface Line {
  file: string
  row: Proof
}
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/3gpp': '3gp',
  'video/x-matroska': 'mkv',
}
const extOf = (r: Proof) =>
  EXT[r.type.split(';')[0] ?? ''] ?? r.name.match(/\.(\w{2,4})$/)?.[1]?.toLowerCase() ?? (r.kind === 'photo' ? 'jpg' : 'mp4')

/** In the order of the journey, then in the order they were taken: 01-MH-photo-1.jpg, 01-MH-reel-2.mp4 */
export function nameAll(rows: Proof[], codes: StateCode[]): Line[] {
  const out: Line[] = []
  for (const [n, c] of [...codes, ...uncounted(rows, codes)].entries()) {
    const seen = { photo: 0, video: 0 }
    for (const row of rows.filter((r) => r.code === c).sort((a, b) => a.at - b.at)) {
      seen[row.kind]++
      const no = String(n + 1).padStart(2, '0')
      out.push({ file: `${no}-${c}-${row.kind === 'photo' ? 'photo' : 'reel'}-${seen[row.kind]}.${extOf(row)}`, row })
    }
  }
  return out
}
const utc = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z')
const HEAD = [
  'no',
  'state',
  'place',
  'kind',
  'kept_date_ist',
  'kept_time_ist',
  'kept_utc',
  'came_from',
  'file_dated_utc',
  'latitude',
  'longitude',
  'accuracy_m',
  'file',
  'bytes',
  'sha256',
]
const cell = (v: string | number) => {
  // A name that starts like a formula would be run by a spreadsheet.
  const s = typeof v === 'string' && /^[=+\-@\t]/.test(v) ? `'${v}` : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export function csv(lines: Line[], counted: StateCode[]): string {
  const codes = withRest(lines, counted)
  const rows = lines.map(({ file, row: r }) => [
    codes.indexOf(r.code) + 1,
    STATES[r.code].name,
    r.station,
    r.kind === 'photo' ? 'photo' : 'reel',
    istDate(r.at),
    istTime(r.at),
    utc(r.at),
    r.from ?? '',
    r.made ? utc(r.made) : '',
    r.spot?.lat ?? '',
    r.spot?.lng ?? '',
    r.spot?.acc ?? '',
    file,
    r.size,
    r.sha || 'not counted',
  ])
  return `\ufeff${[HEAD, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`
}
/** Names and numbers of strangers stay in a list of their own, so that the log can be shown without them. */
export const people = (witness: Book['witness'], codes: StateCode[]) =>
  `\ufeff${[
    ['state', 'name', 'phone', 'what_they_saw'],
    ...codes.flatMap((c) => (witness[c] ?? []).map((w) => [STATES[c].name, w.name, w.phone, w.line])),
  ]
    .map((r) => r.map(cell).join(','))
    .join('\r\n')}\r\n`
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

const seen = (list: Witness[]) =>
  `${list
    .map(
      (w) =>
        `<p class="w"><b>Witness: ${safe(w.name) || 'no name'}</b>${w.phone ? `, ${safe(w.phone)}` : ''}${w.line ? `<br>"${safe(w.line)}"` : ''}</p>`,
    )
    .join(
      '',
    )}${list.length < 2 ? '<p class="w">Witness, name and phone: ______________________________ Signature: ____________________</p>' : ''}`

/** A log that a person can read and print. It needs nothing but the files beside it. */
const withRest = (lines: Line[], codes: StateCode[]) => [
  ...codes,
  ...uncounted(
    lines.map((l) => l.row),
    codes,
  ),
]
export function html(lines: Line[], codes: StateCode[], made = Date.now(), witness: Book['witness'] = {}): string {
  const { by, full } = tally(
    lines.map((l) => l.row),
    codes,
  )
  const rest = tally(
    lines.map((l) => l.row),
    withRest(lines, codes),
  ).by
  const out = missing(codes)
  const part = withRest(lines, codes)
    .map((c, n) => {
      const mine = lines.filter((l) => l.row.code === c)
      const s = STATES[c]
      const t = by.get(c) ?? rest.get(c)
      const items = mine
        .map(({ file, row: r }) => {
          const f = encodeURI(file)
          const spot = r.spot
            ? `<a href="https://www.google.com/maps/search/?api=1&query=${r.spot.lat},${r.spot.lng}">${r.spot.lat}, ${r.spot.lng}</a>, give or take ${r.spot.acc} m`
            : 'The phone gave no position'
          return `<li>${r.kind === 'photo' ? `<a href="${f}"><img src="${f}" alt="" loading="lazy"></a>` : `<video src="${f}" controls preload="metadata"></video>`}
<p><b>${prettyDate(istDate(r.at))} ${istDate(r.at).slice(0, 4)}, ${istTime(r.at)} IST</b> <span>${utc(r.at)}</span><br>${
            r.from === 'gallery'
              ? `Added from the gallery at this time.${r.made ? ` The file itself is dated ${utc(r.made)}.` : ''}`
              : 'Taken with the camera and kept at this time.'
          }<br>${spot}<br>${safe(file)}, ${mega(r.size)}<br><code>${r.sha || 'SHA-256 not counted'}</code></p></li>`
        })
        .join('\n')
      return `<section style="--sky:${s.inks.sky};--hot:${s.inks.hot};--key:${s.inks.key}"><h2><i>${n + 1}</i> ${safe(s.name)} <span lang="${s.lang}">${s.own === s.name ? '' : s.own}</span></h2>
<p>${by.has(c) ? '' : '<b>Kept, but not counted in this journey.</b> '}${safe(mine.at(-1)?.row.station || '')}${t?.has === 2 ? ' Photo and reel.' : t?.has ? ' One of the two is missing.' : ' Nothing yet.'}</p>${items ? `<ul>${items}</ul>` : ''}
${seen(witness[c] ?? [])}</section>`
    })
    .join('\n')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Aawara Musafir: the log</title>
<style>body{font:16px/1.45 system-ui,sans-serif;color:#1a1020;background:#fff6df;max-width:900px;margin:0 auto;padding:24px}h1{font-size:2.2rem;margin:0}section{border-top:10px solid var(--hot);margin:28px 0;padding-top:8px;break-inside:avoid}h2{margin:0;color:var(--key)}h2 i{font-style:normal;background:var(--sky);padding:0 10px}ul{list-style:none;padding:0;display:grid;gap:14px}li{display:grid;grid-template-columns:220px 1fr;gap:14px}img,video{width:220px;max-height:260px;object-fit:cover;background:#1a1020}li p{margin:0}li span{color:#6b5a66}code{font-size:.75rem;word-break:break-all}.w{color:#6b5a66}@media(max-width:560px){li{grid-template-columns:1fr}}</style>
<h1>The log</h1><p><b>${full} of ${codes.length} states</b> with a photo and a reel. Written ${prettyDate(istDate(made))} ${istDate(made).slice(0, 4)}, ${istTime(made)} IST.${
    out.length ? ` This journey leaves out ${out.map((c) => STATES[c].name).join(', ')}.` : ''
  }</p>
<p>The times come from the clock of the phone, the positions from its GPS. The long number under each file is its SHA-256: if one dot of the file is changed later, the number is a different one.</p>
${part}</html>`
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\d]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
const text = (s: string, type: string) => new Blob([s], { type: `${type};charset=utf-8` })
/** Everything in one box, or in several when there is more than one box can hold. Each box has the whole log in it. */
export async function packProof(
  rows: Proof[],
  codes: StateCode[],
  say: (done: number, of: number) => void,
  stopped: () => boolean,
  witness: Book['witness'] = {},
  limit?: number,
  /** Given: the box can be brought back into the app. */
  words?: Cards['words'],
  /** Whose record it is, for the name of the file. */
  of = '',
): Promise<{ name: string; blob: Blob }[]> {
  const counted: Proof[] = []
  for (const r of rows) {
    if (stopped()) throw new DOMException('Stopped', 'AbortError')
    counted.push(r.sha ? r : { ...r, sha: await shaOf(r.blob).catch(() => '') })
  }
  const lines = nameAll(counted, codes)
  const at = Date.now()
  const logs = [
    { name: 'log.html', blob: text(html(lines, codes, at, witness), 'text/html'), at },
    { name: 'log.csv', blob: text(csv(lines, codes), 'text/csv'), at },
    ...(words ? [{ name: CARD, blob: text(JSON.stringify(cardsOf(lines, words)), 'application/json'), at }] : []),
    ...(Object.keys(witness).length ? [{ name: 'witnesses.csv', blob: text(people(witness, codes), 'text/csv'), at }] : []),
  ]
  const boxes = deal(
    lines.map((l) => ({ name: l.file, blob: l.row.blob, at: l.row.at, size: l.row.size })),
    limit,
  )
  const out: { name: string; blob: Blob }[] = []
  let done = 0
  for (const [n, files] of boxes.entries()) {
    const before = done
    const blob = await zip([...logs, ...files], (k) => say(before + Math.max(0, k - logs.length), lines.length), stopped)
    done += files.length
    out.push({
      name: `aawara-proof-${of ? `${slug(of)}-` : ''}${istDate(at)}${boxes.length > 1 ? `-${n + 1}-of-${boxes.length}` : ''}.zip`,
      blob,
    })
  }
  return out
}
