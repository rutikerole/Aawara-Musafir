import { createHash } from 'node:crypto'
import { crc32 as nodeCrc } from 'node:zlib'
import { beforeEach, expect, it } from 'vitest'
import { shelf } from '../../src/core/shelf'
import type { StateCode } from '../../src/core/types'
import { facts, kindOf, missing, NotOnShelf, type Proof, putProof, readBook, setPlace, tally } from '../../src/record/book'
import { csv, html, nameAll, packProof } from '../../src/record/log'
import { crc32, crcOf, Sha256, shaOf } from '../../src/record/sha'
import { deal, zip } from '../../src/record/zip'

const bytes = (n: number, seed = 7) => {
  const b = new Uint8Array(n)
  let x = seed
  for (let i = 0; i < n; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0
    b[i] = x >>> 16
  }
  return b
}
const proof = (code: StateCode, kind: 'photo' | 'video', at: number, more: Partial<Proof> = {}): Proof => ({
  id: `${code}${kind}${at}`,
  journey: 'trip',
  code,
  kind,
  at,
  spot: null,
  station: '',
  name: 'x',
  type: kind === 'photo' ? 'image/jpeg' : 'video/mp4',
  size: 10,
  sha: '',
  blob: new Blob([bytes(10)]),
  thumb: null,
  ...more,
})
const file = (n: number, name: string, type: string) => new File([bytes(n)], name, { type, lastModified: 1_500_000_000_000 })

beforeEach(async () => {
  await shelf.proof.clear()
  await facts.facts.clear()
})

it('counts a file as the rest of the world counts it, in pieces of any length', async () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 5_000_003]) {
    const b = bytes(n)
    const right = createHash('sha256').update(b).digest('hex')
    expect(new Sha256().add(b).hex()).toBe(right)
    const h = new Sha256()
    for (let at = 0; at < n; at += 977) h.add(b.subarray(at, at + 977))
    expect(h.hex()).toBe(right)
    expect(await shaOf(new Blob([b]))).toBe(right)
    expect(crc32(b)).toBe(nodeCrc(b))
    expect(await crcOf(new Blob([b]))).toBe(nodeCrc(b))
  }
})

/** Reads a ZIP the way an unpacker does: from the list at its end. */
async function unzip(z: Blob) {
  const v = new DataView(await z.arrayBuffer())
  const end = v.byteLength - 22
  expect(v.getUint32(end, true)).toBe(0x06054b50)
  const out = new Map<string, Uint8Array>()
  let at = v.getUint32(end + 16, true)
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    expect(v.getUint32(at, true)).toBe(0x02014b50)
    const len = v.getUint16(at + 28, true)
    const name = new TextDecoder().decode(new Uint8Array(v.buffer, at + 46, len))
    const from = v.getUint32(at + 42, true)
    expect(v.getUint32(from, true)).toBe(0x04034b50)
    const size = v.getUint32(at + 24, true)
    const body = new Uint8Array(v.buffer, from + 30 + v.getUint16(from + 26, true), size)
    expect(nodeCrc(body)).toBe(v.getUint32(at + 16, true))
    out.set(name, body)
    at += 46 + len
  }
  expect(at).toBe(end)
  return out
}

it('packs a box that opens again, byte for byte', async () => {
  const at = Date.UTC(2020, 1, 3, 4, 5, 6)
  const z = await zip([
    { name: 'a.jpg', blob: new Blob([bytes(70_000, 3)]), at },
    { name: 'नमस्ते.txt', blob: new Blob(['hello']), at },
    { name: 'nothing', blob: new Blob([]), at },
  ])
  const got = await unzip(z)
  expect([...got.keys()]).toEqual(['a.jpg', 'नमस्ते.txt', 'nothing'])
  expect(got.get('a.jpg')).toEqual(bytes(70_000, 3))
})
it('stops packing when he says stop', async () => {
  await expect(zip([{ name: 'a', blob: new Blob(['1']), at: 0 }], undefined, () => true)).rejects.toThrow('Stopped')
})
it('deals too much into several boxes and tears no file apart', () => {
  const f = [5, 5, 3, 9, 20, 1].map((size, n) => ({ size, n }))
  const d = deal(f, 10)
  expect(d.map((b) => b.map((x) => x.size))).toEqual([[5, 5], [3], [9], [20], [1]])
  expect(d.flat()).toEqual(f)
  expect(deal([], 10)).toEqual([[]])
})

it('a state is done with a photo and a reel, and half with one of them', () => {
  const t = tally(
    [proof('GA', 'photo', 1), proof('GA', 'photo', 2), proof('GA', 'video', 3), proof('KL', 'photo', 4), proof('PB', 'video', 5)],
    ['GA', 'KL', 'TN'],
  )
  expect([t.full, t.half]).toEqual([1, 1])
  expect(t.by.get('GA')?.photo.length).toBe(2)
  expect(t.by.get('TN')?.has).toBe(0)
  expect(missing(['GA', 'KL'])).toHaveLength(26)
  expect(kindOf({ type: '', name: 'IMG.HEIC' })).toBe('photo')
  expect(kindOf({ type: 'video/quicktime', name: 'a' })).toBe('video')
  expect(kindOf({ type: 'application/pdf', name: 'a.pdf' })).toBeNull()
})

it('names files by the order of the journey and writes a log nobody can misread', () => {
  const at = Date.UTC(2020, 1, 3, 20, 5, 6)
  const rows = [
    proof('KL', 'video', at + 1, { type: 'video/quicktime' }),
    proof('GA', 'photo', at, {
      station: '=Madgaon, "old" side',
      spot: { lat: 15.2673, lng: 73.9703, acc: 12 },
      sha: 'ab12',
      from: 'camera',
    }),
    proof('KL', 'photo', at + 3, { type: 'image/heic', from: 'gallery', made: at - 5000 }),
  ]
  const lines = nameAll(rows, ['GA', 'KL'])
  expect(lines.map((l) => l.file)).toEqual(['01-GA-photo-1.jpg', '02-KL-reel-1.mov', '02-KL-photo-1.heic'])
  const c = csv(lines, ['GA', 'KL']).split('\r\n')
  expect(c).toHaveLength(5)
  // 20:05 in London is already the next day in India.
  expect(c[1]).toBe(
    `1,Goa,"'=Madgaon, ""old"" side",photo,2020-02-04,01:35,2020-02-03T20:05:06Z,camera,,15.2673,73.9703,12,01-GA-photo-1.jpg,10,ab12`,
  )
  expect(c[2]).toContain('not counted')
  const h = html([{ file: 'x.jpg', row: proof('GA', 'photo', at, { station: '<script>' }) }], ['GA'])
  expect(h).toContain('0 of 1 states')
  expect(h).not.toContain('<script>')
  expect(h).toContain('leaves out')
})

it('keeps the file first, learns the rest later, and the box holds what was kept', async () => {
  const a = await putProof({ journey: 'trip', code: 'GA', file: file(5000, 'one.jpg', 'image/jpeg'), town: 'Panaji', from: 'camera' })
  expect((await shelf.proof.get(a.id))?.size).toBe(5000)
  await a.rest
  await (await putProof({ journey: 'trip', code: 'GA', file: file(900, 'two.mp4', 'video/mp4'), from: 'gallery' })).rest
  await (await putProof({ journey: 'other', code: 'GA', file: file(9, 'no.jpg', 'image/jpeg'), from: 'camera' })).rest
  await setPlace('trip', 'GA', ' Madgaon Junction ')
  const { rows, places } = await readBook('trip')
  expect(rows).toHaveLength(2)
  expect(places.GA).toBe('Madgaon Junction')
  expect(rows.map((r) => r.station)).toEqual(['Madgaon Junction', 'Madgaon Junction'])
  expect(rows[0]?.sha).toBe(createHash('sha256').update(bytes(5000)).digest('hex'))
  expect([rows[0]?.from, rows[1]?.made]).toEqual(['camera', 1_500_000_000_000])
  const seen: number[] = []
  const [box] = await packProof(
    rows,
    ['GA'],
    (n) => seen.push(n),
    () => false,
  )
  const got = await unzip(box!.blob)
  expect([...got.keys()]).toEqual(['log.html', 'log.csv', '01-GA-photo-1.jpg', '01-GA-reel-1.mp4'])
  expect(got.get('01-GA-photo-1.jpg')).toEqual(bytes(5000))
  expect(seen.at(-1)).toBe(2)
  const saw = { GA: [{ name: 'A <b>', phone: '+91 000', line: 'He stood there' }] }
  const none = () => {}
  const two = await packProof(rows, ['GA'], none, () => false, saw, 5000)
  const inside = await unzip(two[1]!.blob)
  expect([...inside.keys()]).toEqual(['log.html', 'log.csv', 'witnesses.csv', '01-GA-reel-1.mp4'])
  expect(new TextDecoder().decode(inside.get('log.html'))).toContain('Witness: A &lt;b&gt;')
  expect(new TextDecoder().decode(inside.get('witnesses.csv'))).toContain(`Goa,A <b>,'+91 000,He stood there`)
  expect(two.map((b) => b.name.match(/-\d-of-2/)?.[0])).toEqual(['-1-of-2', '-2-of-2'])
  await expect(
    packProof(
      rows,
      ['GA'],
      () => {},
      () => true,
    ),
  ).rejects.toThrow('Stopped')
})
it('says no to what is no picture, and gives the file back when the phone is full', async () => {
  await expect(putProof({ journey: 'trip', code: 'GA', file: file(5, 'a.pdf', 'application/pdf'), from: 'gallery' })).rejects.toThrow(
    'no photo',
  )
  await expect(putProof({ journey: 'trip', code: 'GA', file: file(0, 'a.jpg', 'image/jpeg'), from: 'camera' })).rejects.toThrow('empty')
  const add = shelf.proof.add
  shelf.proof.add = (() => Promise.reject(new DOMException('full', 'QuotaExceededError'))) as never
  const f = file(5, 'a.jpg', 'image/jpeg')
  const e = await putProof({ journey: 'trip', code: 'GA', file: f, from: 'camera' }).catch((x) => x)
  shelf.proof.add = add
  expect(e).toBeInstanceOf(NotOnShelf)
  expect((e as NotOnShelf).file).toBe(f)
  expect((e as NotOnShelf).message).toContain('full')
  expect(await shelf.proof.count()).toBe(0)
})

it('a picture of a state his plan does not count any more is in the box and in the log, and not in the count', async () => {
  const rows = [proof('GA', 'photo', 1000), proof('GA', 'video', 2000), proof('SK', 'photo', 3000)]
  const lines = nameAll(rows, ['GA', 'KL'])
  expect(lines.map((l) => l.file)).toEqual(['01-GA-photo-1.jpg', '01-GA-reel-1.mp4', '03-SK-photo-1.jpg'])
  const page = html(lines, ['GA', 'KL'])
  expect(page).toContain('1 of 2 states')
  expect(page).toContain('Kept, but not counted in this journey.')
  expect(page).toContain('03-SK-photo-1.jpg')
  expect(csv(lines, ['GA', 'KL'])).toContain('3,Sikkim')
})
