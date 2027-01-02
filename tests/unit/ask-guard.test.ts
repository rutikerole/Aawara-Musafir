import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { careOf, isCard } from '../../src/ask/guard'
import { linesOf, see } from '../../src/ask/see'
import { tiltOf } from '../../src/ask/tilt'
import type { Kind, Line } from '../../src/ask/types'

/** Every name, number and address here is made up. */
const TODAY = '2027-02-06'
const care = (lines: Line[], said?: Kind) => careOf(lines, lines.length ? see(lines, { today: TODAY }) : null, said)
const inside = (w: { x: number; y: number; w: number; h: number }, b: typeof w) =>
  b.x <= w.x && b.y <= w.y && b.x + b.w >= w.x + w.w && b.y + b.h >= w.y + w.h
/** The words somebody else could still read. */
const open = (lines: Line[], said?: Kind) => {
  const c = care(lines, said)
  if (c.how === 'never') return ''
  return lines
    .flatMap((l) => l.words)
    .filter((w) => !c.bars.some((b) => inside(w, b.box)) && (c.how !== 'rest' || c.open.some((o) => inside(w, o))))
    .map((w) => w.text)
    .join(' ')
}
const TICKET = `Electronic Reservation Slip (ERS)
PNR No: 4512367890        Train No: 90417
Date of Journey: 11-Feb-2027
Departure: 21:10          Arrival: 08:30
Passenger Details
1. Anil Sample  31  Male  CNF/S4/23
Mobile: 9000012345
Total Fare: Rs. 485.00`
/** What a slanted or blurred picture makes of it: labels broken, numbers cut, names read well. */
const TORN = `Electronic Reservation Slip (ERS)
PNP Nc 45123 b789O        Train No: 90417
Date of Journey: 11-Feb-2027
Passencer Detals
Anil Sample   3l   Ma1e   CNF/S4/23
Mcbile 90000 l23
Total Fare: Rs. 485.00`

describe('a ticket', () => {
  it('is called clear only when it was read well and everything expected was found', () => {
    expect(care(linesOf(TICKET)).how).toBe('clear')
    for (const gone of [/^PNR.*\n/m, /^1\. .*\n/m, /^Mobile.*\n/m]) expect(care(linesOf(TICKET.replace(gone, ''))).how).toBe('rest')
  })
  it('is not called clear when it was hardly read, even if each kind was found once', () => {
    const lines = linesOf(TICKET).map((l) => ({ ...l, words: l.words.map((w) => (/^[A-Z]/.test(w.text) ? { ...w, sure: 30 } : w)) }))
    expect(care(lines).how).toBe('rest')
  })
  it('keeps every name, age and piece of a number covered when its labels are broken', () => {
    const left = open(linesOf(TORN))
    expect(left).not.toMatch(/Anil|Sample|3l|45123|789|90000|l23/)
    // What can harm nobody stays, so that something is left to be read.
    for (const x of ['90417', '11-Feb-2027', 'CNF/S4/23', '485.00', 'Reservation']) expect(left).toContain(x)
  })
  it('does not open a short word of the form, which can be a name in a blur', () => {
    expect(open(linesOf(`${TORN}\nAll Sample`))).not.toMatch(/All/)
  })
  it('opens no date of birth', () => expect(open(linesOf(`${TORN}\nDOB: 14-08-1995`))).not.toContain('1995'))
  it('covers a word that was only guessed', () => {
    const lines = linesOf(`${TICKET}\nNominee Kavita`)
    for (const w of lines.at(-1)?.words ?? []) if (w.text === 'Kavita') w.sure = 41
    expect(open(lines)).not.toContain('Kavita')
  })
  it('is a ticket also when he says it is one', () =>
    expect(care(linesOf('Kavita Sample\nsomething else here'), 'ticket').how).toBe('rest'))
})
describe('other pictures', () => {
  it('leaves a clear notice or menu alone', () => {
    expect(care(linesOf('NOTICE\nTrain No. 90005 Test Express 5\nis running late by 3 hours.')).how).toBe('clear')
    expect(care(linesOf('MENU\nIdli    30\nMasala Dosa    60\nVeg Biryani   120')).how).toBe('clear')
  })
  it('lets him cover it himself when it could not be read', () => {
    expect(care(linesOf('ew Ra} |= ~~ oI\nTa wm gt ;: ae', 30)).how).toBe('self')
    expect(care([]).how).toBe('self')
  })
})
describe('an identity card is never offered', () => {
  it.each([
    ['Aadhaar', 'Government of India\nAnil Sample\nDOB: 14/08/1995\nMALE\n2345 6789 0123\nAadhaar - Aam Aadmi ka Adhikar'],
    [
      'Aadhaar in Hindi, read as noise',
      'ARd TRHR\nvfd GAR\nAnil Sample\nwea fafa / DOB: 14/08/1995\ngeq / MALE\n2345 6789 0123\nART MHR, ART Ugara',
    ],
    ['Aadhaar without its number', 'भारत सरकार\nAnil Sample\nजन्म तिथि / DOB: 14/08/1995\nपुरुष / MALE'],
    [
      'the back of it',
      'Unique Identification Authority of India\nAddress: S/O Ramesh Sample, 12 Lake Road, Testpur 583239\n2345 6789 0123',
    ],
    ['PAN', 'INCOME TAX DEPARTMENT   GOVT. OF INDIA\nANIL SAMPLE\nRAMESH SAMPLE\n14/08/1995\nPermanent Account Number\nABCDE1234F'],
    ['voter card', "ELECTION COMMISSION OF INDIA\nABC1234567\nElector's Name: Anil Sample\nFather's Name: Ramesh Sample"],
    ['licence', 'UNION OF INDIA\nDRIVING LICENCE\nDL No KA01 20150001234\nName: ANIL SAMPLE\nDOB: 14-08-1995'],
    ['passport', 'REPUBLIC OF INDIA\nPassport No. M8812345\nSAMPLE\nANIL\nDate of Birth 14/08/1995\nP<INDSAMPLE<<ANIL<<<<<<<<<<<<'],
  ])('%s', (_, s) => expect(care(linesOf(s))).toEqual({ how: 'never' }))
  it.each([
    ['a ticket that tells him to carry one', `${TICKET}\nCarry an original ID proof: Aadhaar, passport, driving licence or voter card`],
    ['a shop', 'PHOTO SHOP\nPassport photo   60\nAadhaar print   30\nPAN card   50'],
    ['a sign', 'ARCHAEOLOGICAL SURVEY OF INDIA\nGovernment of India\nProtected monument'],
    ['a bill', 'TEST STORES\nTax Invoice\nPAN ABCDE1234F\nGSTIN 29ABCDE1234F1Z5\nTotal 450.00'],
  ])('but %s is none', (_, s) => expect(isCard(linesOf(s))).toBe(false))
})

describe('a crooked picture', () => {
  const W = 800
  const grey = async (deg: number, blur = 0, lines = TICKET.split('\n')) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700"><rect width="100%" height="100%" fill="#fff"/>${lines
      .map((s, i) => `<text xml:space="preserve" x="60" y="${90 + i * 65}" font-size="30" font-family="Arial">${s}</text>`)
      .join('')}</svg>`
    let b = await sharp(Buffer.from(svg)).png().toBuffer()
    b = await sharp(b).rotate(deg, { background: '#8a7a66' }).png().toBuffer()
    if (blur) b = await sharp(b).blur(blur).png().toBuffer()
    const { data, info } = await sharp(b).resize({ width: W }).greyscale().raw().toBuffer({ resolveWithObject: true })
    return tiltOf(data, info.width, info.height)
  }
  it.each([-12, -10, -7, -5, -3, 3, 5, 7, 10, 12])('is seen to lean by %i degrees', async (d) => {
    expect(Math.abs((await grey(d)) - d)).toBeLessThan(0.6)
    expect(Math.abs((await grey(d, 2.5)) - d)).toBeLessThan(0.6)
  })
  it('leaves a straight one, an empty one and one on its side as they are', async () => {
    expect([await grey(0), await grey(0, 2.5), await grey(0, 0, []), await grey(90)]).toEqual([0, 0, 0, 0])
  })
})
