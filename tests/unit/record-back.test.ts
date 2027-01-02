import { beforeEach, describe, expect, it } from 'vitest'
import { shelf } from '../../src/core/shelf'
import { bringProof, openProof, wordsOf } from '../../src/record/back'
import { facts, readBook, setPlace, setWitness } from '../../src/record/book'
import { packProof } from '../../src/record/log'
import { shaOf } from '../../src/record/sha'

const AT = Date.UTC(2031, 0, 5, 6, 30, 7)
const put = async (id: string, words: string, over = {}) => {
  const blob = new Blob([words], { type: 'image/jpeg' })
  await shelf.proof.add({
    id,
    journey: 'trip',
    code: 'GA',
    kind: 'photo',
    at: AT,
    spot: { lat: 15.2, lng: 73.9, acc: 12 },
    station: '',
    name: 'IMG.jpg',
    type: 'image/jpeg',
    size: blob.size,
    sha: await shaOf(blob),
    blob,
    thumb: null,
    ...over,
  })
}
const pack = async (words: boolean, journey = 'trip') => {
  const book = await readBook(journey)
  const all = await packProof(
    book.rows,
    ['GA', 'KA'],
    () => {},
    () => false,
    book.witness,
    undefined,
    words ? await wordsOf(journey) : undefined,
    'Two, Hills!',
  )
  return all[0]!
}
const wipe = async () => {
  await shelf.proof.clear()
  await facts.facts.clear()
}
beforeEach(async () => {
  await wipe()
  await put('a', 'the sea')
  await put('b', 'a long film', { kind: 'video', code: 'KA', type: 'video/mp4', at: AT + 5000 })
  await facts.facts.put({ id: 'a', from: 'camera' })
  await setPlace('trip', 'GA', 'Madgaon')
  await setWitness('trip', 'GA', [{ name: 'Asha', phone: '000', line: 'I saw it' }])
})

describe('the record comes back from its own box', () => {
  for (const card of [true, false])
    it(card ? 'with everything it had' : 'also from a box that was packed before there was a card in it', async () => {
      const before = (await readBook('trip')).rows
      const { blob, name } = await pack(card)
      expect(name).toContain('two-hills')
      await wipe()
      const box = await openProof(blob, 'trip')
      expect([box?.photos, box?.reels]).toEqual([1, 1])
      expect(await bringProof(box!)).toEqual({ came: 2, had: 0, bad: 0, left: 0 })
      const { rows, witness } = await readBook('trip')
      const look = ({ code, kind, at, spot, sha, size, station, type }: (typeof rows)[number]) => ({
        code,
        kind,
        at,
        spot,
        sha,
        size,
        station,
        type,
      })
      expect(rows.map(look)).toEqual(before.map(look))
      expect(rows[0]?.from).toBe('camera')
      expect(await rows[0]?.blob.text()).toBe('the sea')
      if (card) expect(witness.GA?.[0]?.name).toBe('Asha')
      // A second time, nothing is doubled.
      expect(await bringProof((await openProof(blob, 'trip'))!)).toMatchObject({ came: 0, had: 2 })
      expect(await shelf.proof.count()).toBe(2)
    })
  it('puts nothing double on a phone that has the pictures under another name', async () => {
    const { blob } = await pack(false)
    // An old box does not know the name a picture has on the shelf. Its seal tells.
    expect(await bringProof((await openProof(blob, 'trip'))!)).toMatchObject({ came: 0, had: 2 })
  })
  for (const card of [true, false])
    it(`brings one film back for every state it stands for, ${card ? 'new' : 'old'} box`, async () => {
      await put('c', 'a long film', { kind: 'video', code: 'GA', type: 'video/mp4', at: AT + 9000 })
      const { blob } = await pack(card)
      await wipe()
      const box = await openProof(blob, 'trip')
      expect(await bringProof(box!)).toMatchObject({ came: 3, had: 0, bad: 0 })
      expect(
        (await readBook('trip')).rows
          .filter((r) => r.kind === 'video')
          .map((r) => r.code)
          .sort(),
      ).toEqual(['GA', 'KA'])
      // And a second time nothing is doubled.
      expect(await bringProof(box!)).toMatchObject({ came: 0, had: 3 })
    })
  it('does not let a changed picture in under the old seal', async () => {
    const { blob } = await pack(true)
    const b = new Uint8Array(await blob.arrayBuffer())
    const at = new TextDecoder('latin1').decode(b).indexOf('the sea')
    b[at] = 'T'.charCodeAt(0)
    await wipe()
    expect(await bringProof((await openProof(new Blob([b]), 'trip'))!)).toMatchObject({ came: 1, bad: 1 })
  })
  it('keeps the name he gave a place on this phone', async () => {
    const { blob } = await pack(true)
    await setPlace('trip', 'GA', 'Thivim')
    await bringProof((await openProof(blob, 'trip'))!)
    expect((await readBook('trip')).places.GA).toBe('Thivim')
  })
  it('knows what is no box of ours', async () => {
    expect(await openProof(new Blob(['PK nothing']), 'trip')).toBeNull()
    expect(await openProof(new Blob([]), 'trip')).toBeNull()
    const { blob } = await pack(true)
    expect(await openProof(blob.slice(0, blob.size - 30), 'trip')).toBeNull()
  })
})
