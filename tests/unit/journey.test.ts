import { describe, expect, it } from 'vitest'
import { STATES } from '../../src/atlas/states'
import { CODES, gateOf, hop, sightsNear, TOWNS, townOf } from '../../src/journey/atlas'
import {
  asCalendar,
  asText,
  bestOrder,
  honest,
  legsOf,
  skipNext,
  spread,
  statesOf,
  stayOn,
  totalDays,
  wayLength,
  write,
} from '../../src/journey/plan'
import { datesIn, readPlan, readTries, steps, suggest } from '../../src/journey/read'

const TODAY = '2031-03-10'
const read = (s: string) => readPlan(s, TODAY)
const names = (s: string) => read(s).stops.map((x) => (x.onlyState ? STATES[x.town.code].name : x.town.name))

describe('what a plan says', () => {
  it('finds towns and states in their order', () => {
    expect(names('Pune, Goa, then Kerala for 10 days')).toEqual(['Pune', 'Goa', 'Kerala'])
    expect(read('Pune, Goa, then Kerala for 10 days').days).toBe(10)
    expect(names('Jaipur → Jodhpur → Jaisalmer → Bikaner')).toEqual(['Jaipur', 'Jodhpur', 'Jaisalmer', 'Bikaner'])
    expect(names('I want to see Hampi and Badami and then maybe Gokarna')).toEqual(['Hampi', 'Badami', 'Gokarna'])
  })
  it('knows the old names and the other spellings', () => {
    expect(names('Bombay, Banaras, Calcutta, Trivandrum, Vizag, Simla, Cochin, Mysore, Alleppey, Pondicherry')).toEqual([
      'Mumbai',
      'Varanasi',
      'Kolkata',
      'Thiruvananthapuram',
      'Visakhapatnam',
      'Shimla',
      'Kochi',
      'Mysuru',
      'Alappuzha',
      'Puducherry',
    ])
  })
  it('reads Hindi and Marathi', () => {
    expect(names('मुंबई, गोवा, केरल और राजस्थान')).toEqual(['Mumbai', 'Goa', 'Kerala', 'Rajasthan'])
    expect(names('पुणे से वाराणसी, पंजाब, छत्तीसगढ')).toEqual(['Varanasi', 'Punjab', 'Chhattisgarh'])
    expect(read('पुणे से वाराणसी, पंजाब').from?.name).toBe('Pune')
    expect(read('राजस्थान 7 दिन').days).toBe(7)
  })
  it('reads through the mistakes of a camera and of a tired hand', () => {
    const garbled =
      'Rajasthn, Tamii Nadu, Chattisgarh, Uttrakhand, Karnatka, Himachai Pradesh, Meghalya, Arunachai Pradesh, Maharashtr, Andra Pradesh, Telengana, Jharkhnad, Nagaiand, Mizorarn, Orisa, Gujrat, Punjub, Hariyana'
    expect(new Set(read(garbled).stops.map((s) => s.town.code))).toEqual(
      new Set(['RJ', 'TN', 'CG', 'UK', 'KA', 'HP', 'ML', 'AR', 'MH', 'AP', 'TG', 'JH', 'NL', 'MZ', 'OD', 'GJ', 'PB', 'HR']),
    )
    expect(names('Varansi, Jaisalmar, Darjeling, Rishikes, Amritser')).toEqual([
      'Varanasi',
      'Jaisalmer',
      'Darjeeling',
      'Rishikesh',
      'Amritsar',
    ])
    expect(read('Varansi').stops[0]?.read).toBe('Varansi')
    expect(read('Varanasi').stops[0]?.read).toBeUndefined()
  })
  it('keeps neighbours in the alphabet apart', () => {
    expect(names('Kanpur, Kannur')).toEqual(['Kanpur', 'Kannur'])
    expect(names('Chitrakoot and Chitrakote')).toEqual(['Chitrakoot', 'Chitrakote Falls'])
    expect(names('Udaipur, Udaipur Tripura')).toEqual(['Udaipur', 'Udaipur (Tripura)'])
    expect(names('Bilaspur, Berhampur, Raigarh, Raigad')).toEqual(['Bilaspur', 'Berhampur', 'Raigarh', 'Raigad Fort'])
  })
  it('follows the numbers of a garbled list, also when two carry the same one', () => {
    const r = read(`INDIA IN 28 DAYS
1. Maharashtra   15. Nagalnd
2. Goa           16. Manipur
3. Karnatka      17. Mizorm
4. Kerala        18. Tripurra
5. Tamil Nadu    19. Bihar
6. Andhra Pradsh 20. Utar Pradesh
7. Telangna      21. Uttrakhand
7. Chattisgarh   22. Himachal Pradsh
9. Odisa         23. Punjab
10. Jharkhnd     24. Haryna
11. West Bengl   25. Rajsthan
12. Sikim        26. Gujrat
13. Meghalya     27. Madhya Pradsh
14. Asam         28. Arunachl Pradesh`)
    expect(r.stops.map((s) => s.town.code)).toEqual(
      'MH GA KA KL TN AP TG CG OD JH WB SK ML AS NL MN MZ TR BR UP UK HP PB HR RJ GJ MP AR'.split(' '),
    )
    expect(r.days).toBe(28)
    expect(r.notes.join()).toContain('7')
  })
  it('finds the place of a line whose number could not be read, also in two columns read across', () => {
    const across = '1. Goa 5) Kerala\n2. Bihar @ Punjab\n3. Assam 7) Sikkim\n4. Odisha 8) Gujarat'
    expect(read(across).stops.map((s) => s.town.code)).toEqual(['GA', 'BR', 'AS', 'OD', 'KL', 'PB', 'SK', 'GJ'])
    expect(read('1. Goa\n2. Bihar\n@ Assam\n4. Odisha\n5. Kerala').stops.map((s) => s.town.code)).toEqual(['GA', 'BR', 'AS', 'OD', 'KL'])
  })
  it('takes a state beside its towns for a heading', () => {
    expect(names('Kerala: Kochi, Munnar\nTamil Nadu: Madurai\nGoa')).toEqual(['Kochi', 'Munnar', 'Madurai', 'Goa'])
    expect(names('Jaipur, Rajasthan')).toEqual(['Jaipur'])
  })
  it('knows where he sets off and when he comes home', () => {
    expect(read('From Pune to Goa and Hampi').from?.name).toBe('Pune')
    expect(names('From Pune to Goa and Hampi')).toEqual(['Goa', 'Hampi'])
    expect(read('Starting point: Nagpur. Raipur, Puri, Kolkata').from?.name).toBe('Nagpur')
    const home = read('Delhi, Agra, Jaipur, Delhi')
    expect(home.from?.name).toBe('Delhi')
    expect(home.stops.map((s) => s.town.name)).toEqual(['Delhi', 'Agra', 'Jaipur'])
  })
  it('says so when a place comes twice', () => {
    const r = read('Goa, Hampi, Goa, Mumbai')
    expect(r.stops).toHaveLength(3)
    expect(r.notes.join()).toContain('Goa')
  })
  it('puts two looks at one picture together, and says what it is not sure of', () => {
    const r = readTries(['Jaipur\nUdaipur\nJodhpur', 'Jodhpur\nJaipur\nBundi\nUdaipur'], TODAY)
    expect(r.stops.map((s) => s.town.name)).toEqual(['Jaipur', 'Udaipur', 'Jodhpur', 'Bundi'])
    expect(r.notes.join()).toContain('Bundi')
    expect(readTries(['Goa', 'Mumbai, Hampi, Kochi'], TODAY).stops.map((s) => s.town.code)).toEqual(['MH', 'KA', 'KL', 'GA'])
    expect(readTries([], TODAY).stops).toEqual([])
  })
  it('a place named twice in one breath is one stop and no mistake', () => {
    const r = read('Day 1-2: Kochi - Explore Fort Kochi\nDay 3: Thekkady - Periyar boats')
    expect(r.stops.map((s) => [s.town.name, s.days])).toEqual([
      ['Kochi', 2],
      ['Thekkady', 1],
    ])
    expect(r.notes).toEqual([])
  })
  it('gives each place its days', () => {
    const d = (s: string) => read(s).stops.map((x) => [x.town.name, x.days])
    expect(d('3 days in Hampi, then 2 days in Mumbai')).toEqual([
      ['Hampi', 3],
      ['Mumbai', 2],
    ])
    expect(d('Munnar - 2 nights, Kochi - 1 night, Varkala (3N/4D)')).toEqual([
      ['Munnar', 2],
      ['Kochi', 1],
      ['Varkala', 4],
    ])
    expect(d('Day 1: Agra\nDay 2-3: Jaipur\nDay 4: Pushkar, Ajmer\nDay 5: Udaipur')).toEqual([
      ['Agra', 1],
      ['Jaipur', 2],
      ['Pushkar', 0],
      ['Ajmer', 1],
      ['Udaipur', 1],
    ])
    expect(read('3 days in Hampi, then Mumbai').days).toBeNull()
    expect(read('10 day trip: Leh and Kargil').days).toBe(10)
  })
  it('reads dates the Indian way, and an unwritten year is the next one', () => {
    expect(datesIn('5/4 and 12-05-2031, 1st June, Jul 3, 2031-08-09', TODAY).map((x) => x.date)).toEqual([
      '2031-04-05',
      '2031-05-12',
      '2031-06-01',
      '2031-07-03',
      '2031-08-09',
    ])
    expect(datesIn('2 Jan', TODAY)[0]?.date).toBe('2032-01-02')
    expect(datesIn('31/2, 45/3, 12.30, 1/2/3', TODAY)).toEqual([])
    const r = read('5 April Agra, 7 April Jaipur, 10 April Udaipur')
    expect(r.start).toBe('2031-04-05')
    expect(r.stops.map((s) => s.days)).toEqual([2, 3, 1])
  })
  it('reads letters for states only in a list of them', () => {
    expect(names('MP, UP, RJ, GJ')).toEqual(['Madhya Pradesh', 'Uttar Pradesh', 'Rajasthan', 'Gujarat'])
    expect(names('Go UP the hill in Shimla, HP laptop')).toEqual(['Shimla'])
  })
  it('all 28 is a plan', () => {
    for (const s of ['All 28 states', 'I want to visit all states of India in 60 days', '28 states in 28 days'])
      expect(read(s).stops, s).toHaveLength(28)
    expect(read('28 states in 5 days').days).toBe(5)
  })
  it('does not find towns where there are none', () => {
    const page = `We start in the morning after breakfast and take the train from the station. The hotel has a garden, hot water and a
      sunset view over the river. Walk to the market, buy marble and spices, eat dal and rice, and rest. In the evening there is music and dance.
      Local people are kind. The temple is on a mountain above the forest. Bring a jacket, medicine, a power bank and some cash. The flight leaves on
      Monday at 10:30, the ticket costs 4500 rupees. Call the driver before the bus goes. Pure vegetarian lunch included. Total distance 1200 km.
      Boat ride, elephants, tigers, old palace, museum closed on Friday. Terms and conditions apply. Please confirm the booking and pay at the counter.
      Name, age, gender, phone number, payment method. Page 1 of 3. Thank you for travelling with us and have a pleasant journey all along.`
    expect(names(page)).toEqual([])
    expect(names('')).toEqual([])
    expect(names('12345 !!! ### ||| lorem ipsum dolor')).toEqual([])
  })
  it('counts steps between words', () => {
    expect(steps('goa', 'goa', 1)).toBe(0)
    expect(steps('jharkhnad', 'jharkhand', 2)).toBe(1)
    expect(steps('abcdef', 'uvwxyz', 2)).toBe(3)
  })
  it('helps him type', () => {
    expect(suggest('ker')[0]?.label).toBe('Kerala')
    expect(suggest('bomb')[0]?.label).toBe('Mumbai')
    expect(suggest('jaip')[0]?.label).toBe('Jaipur')
    expect(suggest('Varansi')[0]?.label).toBe('Varanasi')
    expect(suggest('zzzz')).toEqual([])
  })
})

describe('the plan that comes out', () => {
  const plan = (s: string) => {
    const r = read(s)
    return { r, stays: spread(r.stops, r.days) }
  }
  it('shares out the days', () => {
    expect(totalDays(plan('Goa, Hampi, Mumbai in 10 days total').stays)).toBe(10)
    expect(plan('3 days in Goa, Hampi, 8 days in total').stays.map((s) => s.days)).toEqual([3, 5])
    expect(totalDays(plan('Agra, Mathura, Vrindavan, Jaipur in 3 days total').stays)).toBe(3)
    expect(plan('Agra, Mathura, Vrindavan, Jaipur in 3 days total').stays.map((s) => s.days)).toEqual([1, 0, 1, 1])
  })
  it('says when it does not work', () => {
    const five = plan('28 states in 5 days')
    expect(honest(null, five.stays)[0]).toContain('does not work')
    const month = plan('28 states in 28 days')
    expect(honest(null, bestOrder(null, month.stays)).join(' ')).toMatch(/hard|leaves no day/)
    expect(honest(null, plan('Goa, Hampi for 6 days total').stays)).toEqual([])
  })
  it('finds a shorter way and keeps the start', () => {
    const mixed = plan('Kochi, Amritsar, Chennai, Jaipur, Madurai, Agra').stays
    const from = townOf('Pune') ?? null
    const best = bestOrder(from, mixed)
    expect(new Set(best.map((s) => s.town.name))).toEqual(new Set(mixed.map((s) => s.town.name)))
    expect(wayLength(from, best)).toBeLessThan(wayLength(from, mixed) * 0.6)
    expect(bestOrder(null, mixed)[0]?.town.name).toBe('Kochi')
  })
  it('writes one page for every day, and shows nothing twice', () => {
    const { stays } = plan('4 days in Jaipur, Pushkar 1 day, Udaipur 2 days')
    const days = write(stays, '2031-04-01')
    expect(days.map((d) => d.date)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `2031-04-0${n}`))
    const all = days.flatMap((d) => d.stops.flatMap((s) => s.see.map((x) => x.name)))
    expect(new Set(all).size).toBe(all.length)
    expect(legsOf(days).map((l) => [l.stop.town, l.first, l.last])).toEqual([
      ['Jaipur', 0, 3],
      ['Pushkar', 4, 4],
      ['Udaipur', 5, 6],
    ])
  })
  it('bends when he is late', () => {
    const days = write(plan('Agra 1 day, Jaipur 2 days, Pushkar 1 day').stays, '2031-04-01')
    const longer = stayOn(days, 0)
    expect(longer.map((d) => d.stops[0]?.town)).toEqual(['Agra', 'Agra', 'Jaipur', 'Jaipur', 'Pushkar'])
    expect(longer.at(-1)?.date).toBe('2031-04-05')
    const all = (l: typeof days) => l.flatMap((d) => d.stops.flatMap((s) => s.see.map((x) => x.name))).sort()
    expect(all(longer)).toEqual(all(days))
    expect(skipNext(days, 0).map((d) => [d.date, d.stops[0]?.town])).toEqual([
      ['2031-04-01', 'Agra'],
      ['2031-04-02', 'Pushkar'],
    ])
    expect(skipNext(days, 3)).toEqual(days)
  })
  it('a union territory is none of the 28', () => {
    const days = write(plan('Delhi, Agra, Leh').stays, '2031-04-01')
    expect(statesOf(days)).toEqual(['UP'])
  })
  it('goes out as words and as a calendar', () => {
    const days = write(plan('Agra 1 day, Jaipur 2 days').stays, '2031-04-01')
    const j = { id: 'x', title: 'Forts, and tea', from: 'Delhi', days }
    expect(asText(j)).toContain('Jaipur, Rajasthan')
    const cal = asCalendar(j, new Date('2031-01-01T00:00:00Z'))
    expect(cal).toContain('DTSTART;VALUE=DATE:20310402\r\nDTEND;VALUE=DATE:20310404')
    expect(cal).toContain('X-WR-CALNAME:Forts\\, and tea')
    for (const l of cal.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
  })
})

describe('the lists behind it', () => {
  it('has something to see in every state, in towns that exist', () => {
    for (const c of CODES) {
      expect(gateOf(c).code).toBe(c)
      expect(sightsNear(gateOf(c)).length, c).toBeGreaterThanOrEqual(3)
      expect(sightsNear(gateOf(c))[0]?.km, c).toBeLessThan(60)
    }
  })
  it('writes no town twice and keeps every one in India', () => {
    expect(new Set(TOWNS.map((t) => t.name)).size).toBe(TOWNS.length)
    for (const t of TOWNS) {
      expect(t.lat).toBeGreaterThan(6)
      expect(t.lat).toBeLessThan(37.2)
      expect(t.lng).toBeGreaterThan(68)
      expect(t.lng).toBeLessThan(97.5)
    }
  })
  it('every town is found under its own name', () => {
    for (const t of TOWNS) for (const w of [t.name, ...t.alias]) expect(readPlan(w, TODAY).stops[0]?.town.name, w).toBe(t.name)
  })
  it('guesses the way with a wide hand', () => {
    const h = hop(townOf('Mumbai') as never, townOf('Kolkata') as never)
    expect(h.way).toBe('far')
    expect(h.to).toBeGreaterThan(h.from)
    expect(hop(townOf('Port Blair') as never, townOf('Chennai') as never).way).toBe('sea')
    expect(hop(townOf('Mathura') as never, townOf('Vrindavan') as never).way).toMatch(/near|day/)
  })
})
