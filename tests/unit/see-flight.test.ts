import { describe, expect, it } from 'vitest'
import { linesOf, see } from '../../src/ask/see'

const read = (text: string, sure = 95) => see(linesOf(text, sure), { today: '2031-01-10' })
const DEL = 'Your flight 6E-345 is confirmed. PNR: ABC123. DEL 06:20 - PNQ 08:30, 27 Jan 2031'

describe('a flight told only by the letters of its airports', () => {
  it('is a ticket, with both towns, both hours and the code of the booking', () => {
    const p = read('Air India Express\nBooking reference QWERTY\nIX 1213 GAU - IMF 15 Jan 2031 dep 09:45 arr 10:55')
    expect(p.kind).toBe('ticket')
    expect(p.ticket).toMatchObject({
      mode: 'flight',
      pnr: { value: 'QWERTY' },
      number: { value: 'IX1213' },
      from: { value: 'Guwahati' },
      to: { value: 'Imphal' },
      dep: { value: '09:45' },
      arr: { value: '10:55' },
    })
  })
  it('does not take the landing for the start', () => {
    expect(read(DEL).ticket).toMatchObject({
      from: { value: 'Delhi' },
      to: { value: 'Pune' },
      dep: { value: '06:20' },
      arr: { value: '08:30' },
    })
  })
  it('claims nothing for certain on a picture it could hardly read', () => {
    const t = read(DEL, 40).ticket
    for (const f of [t?.from, t?.to, t?.dep, t?.arr]) expect(f?.sure ?? false).toBe(false)
  })
  it('does not choose between two flights', () => {
    const t = read('IndiGo\nPNR: ABC123\n6E 345 DEL 06:20 - PNQ 08:30\n6E 777 BOM 10:00 - GOX 11:20').ticket
    expect(t?.from?.sure && t?.dep?.sure).toBeFalsy()
  })
})
