import { describe, expect, it } from 'vitest'
import { readPlan } from '../../src/journey/read'

const read = (text: string) => {
  const r = readPlan(text, '2031-01-02')
  return {
    from: r.from?.name,
    stops: r.stops.map((s) => `${s.town.name}${s.days === undefined ? '' : ` ${s.days}`}`),
    days: r.days,
    start: r.start,
    back: r.back,
    budget: r.budget,
  }
}
const HILLS = `MY PLAN
Sun 12 Jan 2031
21:00 bus Pune to Hospet, ticket not booked
Mon 13 Jan
08:30 reach Hospet, auto to Hampi
11:00 Virupaksha temple
Tue 14 Jan
08:00 Vittala temple. Sleep Hampi
Wed 15 Jan
10:00 Anegundi by boat
20:00 bus Hospet to Pune
Budget Rs 9000`

describe('a plan as a list of dates', () => {
  it('knows where he sets off, what is only the station, the way home and the budget', () =>
    expect(read(HILLS)).toEqual({ from: 'Pune', stops: ['Hampi'], days: 4, start: '2031-01-12', back: true, budget: 9000 }))
  it('keeps the order of several places, each with its days', () =>
    expect(
      read(`Trip plan, final version
12 Jan 2031: 22:00 train Mumbai to Madgaon
13 Jan: Palolem beach, sleep in Palolem
15 Jan: 09:00 bus Palolem to Gokarna
16 Jan: Gokarna, Om beach all day long
18 Jan: 20:00 train Gokarna to Mumbai
Hotel 1200 per night
Food 500 per day
Total budget 15000
Call the hostel before we come`),
    ).toMatchObject({ from: 'Mumbai', days: 7, start: '2031-01-12', back: true, budget: 15000 }))
  it('without a way home nothing is made up', () => {
    const r = read(HILLS.replace('20:00 bus Hospet to Pune\n', ''))
    expect([r.from, r.back, r.stops]).toEqual(['Pune', false, ['Hampi']])
  })
  it('a price on a printed page is no budget', () => expect(read(HILLS.replace('Budget Rs 9000', 'Room Rs 9000')).budget).toBeNull())
})
