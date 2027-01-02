import { describe, expect, it } from 'vitest'
import { blind, blotLines, blotText, foreign, secrets } from '../../src/ask/blot'
import { linesOf, see } from '../../src/ask/see'
import READ from '../data/pictures-read.json'
import { type Read, unpack } from '../data/read'

/** Every name, number and address here is made up. */
const kinds = (t: string) => [...new Set(secrets(linesOf(t)).map((s) => s.what))].sort()
/** The words of a picture that no box covers. */
const open = (t: string) => {
  const lines = linesOf(t)
  const boxes = secrets(lines).map((s) => s.box)
  return lines
    .flatMap((l) => l.words)
    .filter((w) => !boxes.some((b) => b.x <= w.x && b.y <= w.y && b.x + b.w >= w.x + w.w && b.y + b.h >= w.y + w.h))
    .map((w) => w.text)
    .join(' ')
}

describe('blotText', () => {
  it.each([
    ['PNR No: 4512367890', '4512367'],
    ['PNR: 451-2367890', '2367'],
    ['Aadhaar 9876 5432 1098', '5432'],
    ['Aadhaar: 987654321098', '98765'],
    ['98l2 34S6 78', '34S6'],
    ['98l2 34S6 7812', '34S6'],
    ['Call +91 90000 12345', '12345'],
    ['Ph 90000-12345', '12345'],
    ['mob:9000012345', '90000'],
    ['Card 4111 1111 1111 1234', '1111'],
    ['write to anil.sample@example.com', 'sample@'],
    ['UPI anil@okbank', 'anil@'],
    ['Passenger: Anil Sample', 'Sample'],
    ['PAN ABCDE1234F', 'ABCDE1234F'],
    ['Booking ID: NH7204815536721', '720481'],
  ])('%s', (text, gone) => {
    expect(blotText(text)).not.toContain(gone)
    expect(blotText(text)).toContain('•')
  })
  it.each([
    ['booking ABC123', 'ABC123'],
    ['my booking is abc123x', 'abc123x'],
    ['write to ravi at gmail dot com', 'ravi'],
    ['ravi dot k at example dot co dot in', 'example'],
    ['call nine eight two three four five six seven eight nine', 'seven'],
    ['ninety eight twenty three forty five sixty seven eighty nine', 'sixty'],
    ['नौ आठ दो तीन चार पांच छह सात आठ नौ पर', 'पांच'],
    ['my otp is four eight two one', 'eight'],
    ['I am at 13.58291, 79.31702', '58291'],
    ['PAN abcde1234f', 'abcde'],
    ['45123 45678', '45678'],
  ])('written out, on the phone and on the server alike: %s', async (text, gone) => {
    const file = '../../api/_ask.js'
    const server = (await import(file)) as { blot: (s: string) => string }
    for (const s of [blotText(text), server.blot(text)]) {
      expect(s).not.toContain(gone)
      expect(s).toContain('•')
    }
  })
  it.each([
    'one or two days in Hampi',
    'from nine to five',
    'booking for 3 people on 12 Jan',
    'trains 90007, 90012 and 90015',
    'ticket status',
  ])('leaves alone on both sides: %s', async (text) => {
    const file = '../../api/_ask.js'
    const server = (await import(file)) as { blot: (s: string) => string }
    expect([blotText(text), server.blot(text)]).toEqual([text, text])
  })
  it('keeps the last four of a PNR and no more', () => {
    expect(blotText('PNR No: 4512367890')).toBe('PNR No: ••••••7890')
  })
  it.each([
    '12345 TUNGA EXPRESS',
    'Departure 22:10  11-Feb-2027',
    'Masala Dosa 120',
    'Total Fare ₹ 1,042.50',
    'Platform No 4',
    'Saturday, 13 March 2027',
    'Hampi, 583239',
  ])('leaves alone: %s', (text) => {
    expect(blotText(text)).toBe(text)
  })
})

describe('secrets', () => {
  const ERS = `PNR                      Train No./Name           Class
4512367890               90417/TUNGA EXPRESS      SLEEPER CLASS (SL)
#   Name            Age   Gender   Booking Status      Current Status
1.  ANIL SAMPLE     31    M        CNF/S4/25/LOWER     CNF/S4/25/LOWER
Passenger Mobile Number: 9000012345`
  it('covers the number under its label, the name and the age in a table, and the phone', () => {
    const left = open(ERS)
    for (const x of ['4512367890', 'ANIL', 'SAMPLE', ' 31 ', '9000012345']) expect(left).not.toContain(x)
    expect(left).toContain('TUNGA')
    expect(kinds(ERS)).toEqual(['name', 'phone', 'pnr'])
  })
  it('covers every part of a number that is split over several words', () => {
    expect(open('Aadhaar 98l2 34S6 7812')).toBe('Aadhaar')
    expect(kinds('98l2 34S6 7812')).toEqual(['aadhaar'])
  })
  it('tells what it is', () => {
    expect(kinds('Card 4111 1111 1111 1234')).toEqual(['card'])
    expect(kinds('anil@example.com')).toEqual(['mail'])
    expect(kinds('anil@okbank')).toEqual(['upi'])
  })
  it('gives every box a margin', () => {
    const [, line] = linesOf('HAPPY JOURNEY\nPNR 4512367890')
    const word = line?.words[1]
    const box = secrets(line ? [line] : [])[0]?.box
    expect(box && word && box.x < word.x && box.y < word.y && box.x + box.w > word.x + word.w && box.y + box.h > word.y + word.h).toBe(true)
  })
  it('finds nothing on a menu or a time table', () => {
    expect(secrets(linesOf('MENU\nIdli    30\nMasala Dosa    60\nVeg Biryani   120'))).toEqual([])
    expect(secrets(linesOf('HAMPI    06:30  07:15\nBADAMI   07:45'))).toEqual([])
  })
  it('works on nothing', () => {
    expect(secrets([])).toEqual([])
    expect(blotText('')).toBe('')
    expect(blotLines([])).toEqual([])
  })
})

it('no secret of a ticket reaches the text of the picture', () => {
  const p = see(linesOf('PNR:6123456780,TRN:90417,DOJ:11-02-27,SL,SBC-HPT,DP:22:10,\nAnil Sample,S4 25 ,Fare:305'), { today: '2027-02-06' })
  const all = p.text.join('\n')
  for (const x of ['612345', 'Anil', 'Sample']) expect(all).not.toContain(x)
  expect(p.ticket?.pnr?.value).toBe('6123456780')
})

const all = Object.entries(READ as Record<string, Read[]>).flatMap(([g, l]) => l.map((r) => [`${g} ${r.id}`, r] as const))
describe('pictures as they were really read', () => {
  it.each(all)('%s', (_, r) => {
    const lines = r.lines.map(unpack)
    const sent = blotLines(lines).join('').replace(/\s/g, '')
    expect(r.hide.filter((h) => sent.includes(h))).toEqual([])
    expect([blind(lines), foreign(lines)]).toEqual([r.blind, r.foreign])
  })
  it('puts the bars where the words are, also on a picture taken sideways', () => {
    const lines = (all.find(([id]) => id === 'papers 16-flight-pass') as (typeof all)[number])[1].lines.map(unpack)
    const name = lines.flatMap((l) => l.words).find((w) => w.text === 'DEMO/R')
    expect(name && secrets(lines).some((s) => s.box.x <= name.x && s.box.y <= name.y && s.box.y + s.box.h >= name.y + name.h)).toBe(true)
  })
  it('knows that it cannot know', () => expect([blind([]), foreign([])]).toEqual([true, false]))
})
