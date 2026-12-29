import { addDays, istToMs, prettyDate } from './clock'
import type { Plan } from './planner'
import type { TripPack } from './types'

export interface CheckItem {
  id: string
  text: string
  why?: string
  url?: string | null
  deadline?: string | null
}
export interface CheckList {
  id: string
  title: string
  sub: string
  items: CheckItem[]
  /** Lists that matter right now come first. */
  weight: number
}

const PACKING: [string, string, string?][] = [
  ['aadhaar', 'Aadhaar card, the real one', 'Trains, hotels and permit checks all ask for it'],
  ['id2', 'A second photo ID (PAN, licence or voter card)', 'Keep it in a different pocket'],
  ['photos', '8 passport photos and 4 photocopies of your ID', 'Permit counters still want paper'],
  ['paper', 'The paper card, printed twice', 'It works when the phone is dead'],
  ['cash', 'Cash in two places, mostly ₹100 and ₹500', 'UPI fails exactly where there is no signal'],
  ['power', '20,000 mAh power bank and two cables', 'Goes in cabin bags only, never checked in'],
  ['sim', 'A second SIM on another network'],
  ['jacket', 'Down jacket, thermals, cap, gloves', 'Sikkim nights and foggy platforms are near freezing'],
  ['rain', 'Light rain shell and a bin bag for the backpack'],
  ['layers', '3 T-shirts, 2 trousers, 4 underwear, 4 socks', 'Wash every third night'],
  ['shoes', 'One pair of walked-in shoes and slippers'],
  ['liner', 'Sheet liner or a clean bedsheet, and a blow-up pillow'],
  ['lock', 'Chain and padlock for the bag on trains'],
  ['ors', 'ORS sachets (6), paracetamol, your own medicines', 'With the prescription'],
  ['aid', 'Plasters, antiseptic, blister pads'],
  ['water', '1-litre steel bottle'],
  ['torch', 'Small torch and a whistle'],
  ['snack', 'Dry food for one stuck night'],
  ['maps', 'Offline Google Maps for every area on the route', 'Do it on Wi-Fi tonight'],
  ['share', 'Give one person at home your full plan and a daily check-in time'],
  ['nomatch', 'No matches, no lighter', 'Not allowed on trains or planes. Yours are in here.'],
]
const TONIGHT: [string, string, string?][] = [
  ['charge', 'Phone and power bank on charge'],
  ['tomorrow', 'Read tomorrow once'],
  ['alarm', 'Two alarms set'],
  ['ticket', "Tomorrow's ticket opens without signal"],
  ['checkin', 'Tell your person you are in'],
  ['sleep', 'Log your water, then lights out'],
]
const MORNING: [string, string, string?][] = [
  ['sleep', 'Log how you slept'],
  ['live', 'Check the train or flight status before leaving'],
  ['bag', 'Bed, socket, bathroom: look back once'],
  ['bottle', 'Fill the bottle'],
  ['id', 'ID, phone, wallet, power bank: touch each one'],
  ['cash', 'Enough cash for today'],
]

const pack3 = (list: [string, string, string?][], prefix: string): CheckItem[] =>
  list.map(([id, text, why]) => ({ id: `${prefix}.${id}`, text, why }))

/** The right lists for this hour. Tonight and morning start fresh every day. */
export function listsFor(pack: TripPack | null, plan: Plan | null, at: number, today: string): CheckList[] {
  const out: CheckList[] = []
  const start = pack?.startDate
  const beforeTrip = !start || today < start
  const hour = (at - istToMs(today)) / 3600_000
  // Once he has left, only what still lies ahead matters. The bookings page looks after the trains.
  const todo = (pack?.todo ?? []).filter((t) => beforeTrip || (t.on ?? '') >= today)
  if (todo.length)
    out.push({
      id: 'todo',
      title: beforeTrip || todo.some((t) => t.on === today) ? 'Do today' : 'Do on the way',
      sub: 'In this order',
      weight: beforeTrip || todo.some((t) => t.on === today) ? 100 : 40,
      items: todo.map((t) => ({ id: `todo.${t.id}`, text: t.title, why: t.why, url: t.url, deadline: t.deadline })),
    })
  if (pack) {
    const permits = pack.permits.filter((p) => p.needed)
    if (permits.length)
      out.push({
        id: 'permits',
        title: 'Permits',
        sub: 'Carry two printed copies of each',
        weight: beforeTrip ? 90 : 30,
        items: permits.map((p) => ({
          id: `permit.${p.state}`,
          text: p.name,
          why: [p.processing, p.ifRefusedOrLate].filter(Boolean).join(' '),
          url: p.portal,
          deadline: p.applyBy ? prettyDate(p.applyBy) : null,
        })),
      })
  }
  out.push({ id: 'packing', title: 'Bag', sub: 'One backpack, under 9 kg', weight: beforeTrip ? 80 : 5, items: pack3(PACKING, 'pack') })
  if (!beforeTrip) {
    const day = plan?.days.find((d) => d.date === today)
    const tomorrow = plan?.days.find((d) => d.date === addDays(today, 1))
    // After midnight "tonight" is still the evening that has not ended yet.
    const eve = hour < 4 ? addDays(today, -1) : today
    out.push({
      id: 'tonight',
      title: 'Tonight',
      sub: 'Before you sleep',
      weight: hour >= 18 || hour < 4 ? 95 : 45,
      items: pack3(TONIGHT, `eve.${eve}`),
    })
    out.push({
      id: 'morning',
      title: hour < 12 ? 'This morning' : 'Tomorrow morning',
      sub: 'Before you walk out',
      weight: hour >= 4 && hour < 12 ? 95 : 44,
      items: pack3(MORNING, `morn.${hour < 12 ? today : addDays(today, 1)}`),
    })
    if (day?.type === 'trip' && day.src.beforeLeaving?.length) {
      const leaving = tomorrow?.type !== 'trip' || tomorrow.src.states.some((s) => !day.src.states.includes(s)) || day.src.states.length > 1
      out.push({
        id: 'leaving',
        title: 'Before you leave',
        sub: day.src.base,
        weight: leaving ? 70 : 20,
        items: day.src.beforeLeaving.map((text, i) => ({ id: `leave.${day.src.day}.${i}`, text })),
      })
    }
  }
  return out.filter((l) => l.items.length).sort((a, b) => b.weight - a.weight)
}
