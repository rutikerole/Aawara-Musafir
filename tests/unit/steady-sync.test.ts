import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeBackup } from '../../src/core/backup'
import { AawaraDB, db } from '../../src/core/db'
import { addFile, blankEntry, saveEntry } from '../../src/core/journal'
import { syncNow } from '../../src/core/sync'

const PHRASE = 'TESTT-TESTT-TESTT-TESTT'
/** The server as the phone sees it: one sealed copy, in parts. */
function server(first: Blob | null) {
  const s = { id: first ? 'first' : null, copy: first, coming: [] as Blob[], puts: 0 }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const q = new URL(url, 'http://x').searchParams
    if (init.method === 'PUT') {
      s.puts++
      if (init.body) s.coming.push(init.body as Blob)
      else Object.assign(s, { id: q.get('id'), copy: new Blob(s.coming), coming: [] })
      return new Response('{}')
    }
    if (q.has('part')) return new Response(s.copy)
    return Response.json({ id: s.id, of: s.id ? 1 : 0, at: 1 })
  })
  return s
}
let phone: AawaraDB
let n = 0
beforeEach(async () => {
  localStorage.clear()
  await db.delete()
  await db.open()
  phone = new AawaraDB(`phone${n++}`)
  const photos = []
  for (let i = 0; i < 3; i++)
    photos.push({ fileId: await addFile(new Blob([`photo ${i}`], { type: 'image/jpeg' }), `${i}.jpg`, phone), caption: '' })
  await saveEntry({ ...blankEntry('2027-01-01', 1, ['PB'], 1), text: 'from the phone', photos, rev: 1, updatedAt: 1 }, phone)
  localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sync with a second device', () => {
  it('brings everything over and leaves one fresh copy', async () => {
    const s = server(await makeBackup(PHRASE, phone))
    await syncNow(PHRASE)
    expect(await db.files.count()).toBe(3)
    expect(s.id).not.toBe('first')
  })
  it('without room for every photo here: the words come in, and the whole copy on the server is not replaced by a poorer one', async () => {
    const s = server(await makeBackup(PHRASE, phone))
    const put = db.files.put.bind(db.files)
    let room = 1
    const full = () => Object.assign(new Error('no room'), { name: 'QuotaExceededError' })
    const spy = vi.spyOn(db.files, 'put').mockImplementation(((f: never) => (room-- > 0 ? put(f) : Promise.reject(full()))) as never)
    await expect(syncNow(PHRASE)).rejects.toThrow(/2 photos or files found no room/)
    expect((await db.journal.get('2027-01-01'))?.text).toBe('from the phone')
    expect([s.id, s.puts]).toEqual(['first', 0])
    // With room again the same copy is asked for once more.
    spy.mockRestore()
    await syncNow(PHRASE)
    expect(await db.files.count()).toBe(3)
  })
  it('a copy on the server that is damaged is not made official', async () => {
    const whole = await makeBackup(PHRASE, phone)
    const s = server(whole.slice(0, whole.size - 6))
    await expect(syncNow(PHRASE)).rejects.toThrow(/damaged/)
    expect([s.id, s.puts]).toEqual(['first', 0])
    expect((await db.journal.get('2027-01-01'))?.text).toBe('from the phone')
  })
})
