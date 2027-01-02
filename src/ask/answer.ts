import { addDays, daysBetween, dowOf, duration, istDate, istTime, istToMs, prettyDate } from '../core/clock'
import { dayNumber } from '../core/days'
import { dueSay } from '../core/glance'
import { goodFor } from '../core/held'
import { inr, readMoney } from '../core/money'
import { buildPlan, goalOf, landing, lostTrack, type Night, nightAt, nightDate, permitNow, plainName, stateAt } from '../core/planner'
import { datesIn } from '../core/redate'
import { type Due, dueList } from '../core/todo'
import type { Permit, StateCode, TimelineItem, TripDay } from '../core/types'
import { CODES, dishOf, gateOf, hop, hopWords, PERMIT, type Sight, sightsNear } from '../journey/atlas'
import { hits } from '../journey/names'
import type { Change } from '../journey/route'
import { type Tag, talk } from '../journey/talk'
import { chainOf, threadOfTrip } from '../journey/trip'
import { knotsOf, previewTrip } from '../journey/tripdesk'
import { basicsOf } from './basics'
import { guess as listen, danger as risk, topicsOf } from './guess'
import {
  companySaid,
  everyday,
  hear,
  hourSaid,
  type Idea,
  maybe,
  nameKey,
  noBed,
  ordinary,
  ordinaryLittle,
  overcharged,
  type Place,
  plainly,
  priceSaid,
  seatSaid,
  wordsOf,
} from './hear'
import {
  type Ask,
  type AskTrip,
  type Button,
  brief,
  call,
  cap,
  clock,
  dayNo,
  daysIn,
  farSay,
  IRCTC,
  isPast,
  isSaved,
  list,
  namesOf,
  nearby,
  nightOf,
  numbersFor,
  onDay,
  online,
  open,
  pageOn,
  pages,
  phone,
  reply,
  rules,
  ruleTrust,
  same,
  screen,
  spotAt,
  srcOn,
  stateName,
  sunTimes,
  townNear,
  townsOf,
  troubleOf,
  trust,
  way,
  web,
} from './know'
import * as ride from './ride'
import type { Answer, From } from './types'

export type { AskTrip } from './know'
export interface More {
  /** Where the phone is, if he allows it. */
  here?: { lat: number; lng: number }
  /** The ticks of his lists (`useChecks()`). Without them, a thing he has done may still stand in the answer, and the answer says so. */
  checks?: ReadonlySet<string>
  /** Labels of the papers that hold something, as on the page of his papers: "Permits", "Aadhaar". Only used to say that one is there. */
  papers?: ReadonlySet<string>
  /** What a second listener thinks he asks, best first. It only weighs in where the answer asks back or stands under a label. */
  guesses?: Ask['guesses']
}
/**
 * Answers from what is saved on this phone, and from nothing else. A change of the plan comes back as a change, and the map shows it.
 * What nobody has looked up, or what only the railway knows at this minute, is said in one sentence, with the way to find out.
 */
export function answer(q: string, t: AskTrip, more: More = {}): { change: Change[] } | { answer: Answer } {
  const seen: Seen = {}
  const out = first(q, t, more, seen)
  if ('answer' in out) seen.raw = out.answer
  return weigh(q, gate(out, seen), seen, t, more)
}
function first(q: string, t: AskTrip, more: More, seen: Seen): { change: Change[] } | { answer: Answer } {
  const h = hear(q, t.now, namesOf(t.pack))
  const own = t.pack.days.every((d) => d.timeline.every((x) => !x.at))
  const nth = h.day && h.day <= t.plan.days.length ? t.plan.days[h.day - 1]?.date : undefined
  // "On the 1st I went by which train": the 1st of this trip, and not of next month.
  const day = h.date && !t.pack.days.some((d) => d.date === h.date) && !NAMES_MONTH.test(h.text) ? h.date.slice(8) : undefined
  const ours =
    day && h.dated && new RegExp(`(?:^|\\D)0?${Number(day)}(?:\\D|$)`).test(h.text)
      ? t.pack.days.filter((d) => d.date.slice(8) === day)
      : []
  const date = nth ?? (ours.length === 1 ? ours[0]?.date : h.date)
  const a: Ask = { t, h, own, here: more.here, checks: more.checks, papers: more.papers, guesses: more.guesses, date }
  // "Is 10001 late": a number that is a train, in the plan or not, speaks of a train. With money beside it, it is a sum.
  const kind = ['money', 'spend', 'price', 'paid', 'log', 'perday', 'trivia'].some((i) => h.ideas.has(i)) ? undefined : ride.kindOf(a)
  if (kind) (h.ideas as Set<Idea>).add(kind)
  const has = (...x: Idea[]) => x.some((i) => h.ideas.has(i))

  seen.a = a
  seen.free = true
  // A bite and a twisted foot have a first step of their own, and for a snake it is the opposite of the one for a dog.
  const common = everyday(h.text)
  if (common && FIRST_AID.has(common) && !CALM_BITE.test(h.text)) return { answer: firstAid(a, common) }
  // Life first. "I am vomiting blood" is no wish for one more day in this town.
  if (has('grave')) return { answer: danger(a) }
  if (has('low')) return { answer: trouble(a, 'alone-and-low') }
  // Before the fear: "nobody opens the door of the hotel" has a stranger and a door in it, and is no threat.
  if (SHUT_OUT.test(h.text) && !AT_MY_DOOR.test(h.text) && !has('if', 'when', 'may')) return { answer: lockedOut(a) }
  if (has('threat')) return { answer: trouble(a, 'feel-unsafe') }
  const off = ride.amThere(a)
  if (off) return { answer: off }
  // He tells how late it is. That is news for the plan, and no question.
  if (h.late && !has('refund', 'cancel')) return { answer: ride.toldLate(a, h.late) }
  if (STRANDED.some((all) => all.every((x) => x.test(h.text)))) return { answer: stranded(a) }
  if (PANIC.test(h.text)) return { answer: calm() }
  // No bed at night is as plain as danger is, and a question back helps nobody at two o'clock.
  if (noBed(h.text) && !has('if')) return { answer: noRoom(a) }
  const paper = ticketTold(a, has)
  if (paper) return { answer: paper }
  // "I get sick on the bus, make it a cab" wants the cab.
  if (common && basicsOf(common) && !/\b(?:kar ?(?:do|de|dijiye)|karo|kara|put me|make it)\b|कर (?:दो|दे)|करो|करा(?= |$)/.test(h.text))
    return { answer: basic(common) as Answer }
  if (overcharged(h.text) && !has('left', 'refund')) return { answer: tooMuch(a, has) }
  seen.free = false
  const woe = woes(a, has)
  if (woe) {
    if ('answer' in woe) seen.about = woe.about
    return woe
  }
  const { towns, from } = townsOf(t.pack)
  const spot = spotAt(a, t.now)
  const said = talk(plainly(q), {
    today: t.today,
    towns,
    from,
    here: (spot && (townNear(spot)?.name ?? hits(spot.name)[0]?.town?.name)) ?? '',
  })
  // "Can I catch the train to Kochi" wants to know something. It is no wish to go there by train.
  const question = (ASKING.test(h.text) && !/^had\b/.test(h.text)) || has('when', 'where', 'which', 'what', 'many', 'may', 'price', 'if')
  const wish = WISH.test(h.text) && !question
  const asks =
    question ||
    has(
      'tatkal',
      'cancelled',
      'refund',
      'catch',
      'miss',
      'late',
      'platform',
      'from',
      'long',
      'arrive',
      'off',
      'stops',
      'seat',
      'pnr',
      'ticket',
      'there',
    )
  // "No hotel in Kochi has a room", "any pharmacy open in Kochi": he needs help there, and no other plan.
  const needs = has('chemist', 'atm', 'police', 'toilet', 'wallet', 'papers', 'noroom', 'unsafe', 'emergency', 'rescue', 'deadphone')
  const ghost = said.change.some(
    (c) =>
      needs ||
      // "A train from here to Pune": he looks for one.
      (FROM_HERE.test(h.text) && has('ride', 'train', 'bus', 'flight') && !WISH.test(h.text)) ||
      // "Can I get off early at Bilaspur with this ticket" asks for a rule.
      (question && c.do !== 'undo' && !DOES.test(h.text)) ||
      // "Headache. Chemist nearby?"
      (c.do === 'stay' && c.why === 'ill' && has('near', 'hospital', 'phone', 'call')) ||
      // "Raipur to Panaji train", "a later train to Panaji": he looks for one, and has not said that he takes it.
      (c.do === 'ride' &&
        !WISH.test(h.text) &&
        (Boolean(h.ends.from) || has('earlier', 'after2', 'other', 'night') || (c.by === 'car' && has('ride')))) ||
      // "Train to Ranchi", and the plan has that train.
      (c.do === 'ride' && !WISH.test(h.text) && c.place !== undefined && c.by !== undefined && ride.planned(a, c.by, c.place)) ||
      // "So tired that I mix up the dates: which day is that train" asks for the train.
      (c.do === 'stay' &&
        c.why === 'rest' &&
        has('when', 'which', 'ticket', 'ride', 'train', 'bus', 'flight') &&
        !/\b(?:cha+h?iy?e|need|want|extra|ruk\w*|stay|day off|rest day)\b|चाहिए|चाहिये|हवा|हवी|रुक/.test(h.text)) ||
      // "Bukhar" and "petrol" are not the same pain: what only one of the two listeners heard is no illness.
      (c.do === 'stay' && c.why === 'ill' && /petrol|पेट्रोल|diesel|डिझेल/.test(h.text)) ||
      // "They have cancelled the one to Mumbai" is news about a ride. Mumbai stays in the plan.
      (c.do === 'remove' && has('cancelled') && !/\b(?:skip|hata\w*|chhod\w*|drop|remove|take out)\b|हटा|छोड़/.test(h.text)) ||
      // "Are we going to Indore too?" asks what the plan has. "Can we" and "add" want it in.
      (c.do === 'add' &&
        (question || has('ride', 'train', 'bus', 'flight')) &&
        !/\b(?:can|could|shall|should|may|what if|how about|why not|what about|possible|add|put|include|squeeze|fit|want|sak\w*|shak\w*|jam\w*|jod\w*|daal\w*|dal\w*|tak\w*|ghal\w*|let'?s|chal\w*|extra|also go|stop)\b|सक|शक|जम|जोड़|जोड|डाल|टाक|घाल|चल/.test(
          h.text,
        )) ||
      // "Leh, any train?", "does one go by Udaipur?"
      (c.do === 'add' &&
        !WISH.test(h.text) &&
        !/\b(?:add|put|include|jod\w*|daal\w*|dal\w*|tak\w*|ghal\w*)\b|जोड़|जोड|डाल|टाक/.test(h.text) &&
        (has('which', 'when') || /\b(?:any|koi|ek\S*adi)\b|कोई|एखादी/.test(h.text))) ||
      // "Tikit kadhla ka" is Marathi for "did I get a ticket", and the same verb takes a town out.
      (c.do === 'remove' && has('ticket', 'seat', 'pnr') && !has('cancel')) ||
      // "Gaya" is "went" far more often than the town.
      (c.do === 'add' &&
        /^gaya$/i.test(c.place) &&
        !/\b(?:to|via|in|add|visit) gaya\b|\bgaya (?:ko|me|mein|bhi|jana|jaana|add|jod\w*|chal\w*)\b/i.test(h.text)) ||
      // "Checkout time tomorrow"
      (c.do === 'leave' && question) ||
      (c.do === 'ride' && !wish && (asks || has('doit', 'see', 'eat', 'sleep', 'weather', 'near', 'before') || told(h))) ||
      ('place' in c &&
        c.place !== undefined &&
        (h.ghosts.includes(c.place) || (/ \(near /.test(c.place) && ordinary(c.place.replace(/ \(near .*/, ''))))),
  )
  if (said.change.length && !ghost) {
    // "I have fever": a day of rest is one button. What to do about the fever comes first.
    const ill = said.change.every((c) => c.do === 'stay' && c.why === 'ill')
    const page =
      ill && !has('rest', 'sleep', 'plan') && !/\b(days?|din|divas)\b|दिन|दिवस/i.test(h.text) ? (health(has) ?? 'ill') : undefined
    if (!page) return { change: said.change }
    seen.id = 'page'
    return { answer: trouble(a, page, { label: 'Stay here one more day', act: { do: 'change', change: said.change } }) }
  }
  // "No, leave it." With a permit or a life in the same sentence, "no" is not the whole of it.
  const only = h.odd.length < 2 && !h.places.length && [...h.ideas].every((i) => i === 'no' || i === 'still' || weight(a, i) === 0)
  if (!said.ask && !ghost && only)
    return { answer: reply('Good. Then nothing changes.', { more: ['The plan stays as it is.'], acts: [open('See today', '/go')] }) }
  const pick = topic(a, has, said.ask ?? { kind: 'other' })
  seen.pick = pick
  seen.id = pick?.id
  seen.about = pick?.about
  // A wrong answer said with confidence is worse than a question back.
  return { answer: pick && clear(a, pick.id) ? pick.say() : notSure(a, pick?.id) }
}

// ---------- what every traveller asks ----------
const FIRST_AID = new Set(['snake-bite', 'dog-monkey-bite', 'foot'])
/** "Are there snakes here", "the dog bit my shoe": nobody is hurt. */
const CALM_BITE = /\b(?:shoe|chappal|sandal|slipper|bag|biscuit|movie|film|joke)s?\b|जूता|चप्पल|बिस्कि|फिल्म/
/** Everyday knowledge, with the page it was read on. What no page confirmed is said as just that. */
function basic(id: string, acts: Button[] = [online]): Answer | undefined {
  const b = basicsOf(id)
  if (!b) return undefined
  const { source } = b
  return reply(b.say, {
    more: [
      ...(b.more ?? []).slice(0, source ? 4 : 2),
      !source && `Nobody has checked this. ${b.unsure ?? 'Ask there before you count on it.'}`,
    ],
    from: source
      ? { kind: 'web', what: source.name, url: source.url, at: istToMs(source.checked, '12:00') }
      : phone('everyday knowledge, not checked'),
    acts: [...acts, source && web('Read it there', source.url)],
    sure: Boolean(source) && !b.unsure,
  })
}
const SPRAIN = 'https://www.nhs.uk/conditions/sprains-and-strains/'
/** The first step for the one thing that has happened. A snake bite is never washed, and a dog bite is washed first of all. */
function firstAid(a: Ask, id: string): Answer {
  const { ambulance } = ring(a)
  const doctor = way({ name: 'hospital' }, 'Show the way to a hospital')
  const [first, second] = [call('Call 112', '112'), call(`Ambulance ${ambulance}`, ambulance)]
  if (id === 'foot')
    return reply('Sit down and take the weight off it. Cool it for up to 20 minutes, wrap it in a bandage, and keep it up high.', {
      more: [
        'Put a cloth between the ice and your skin. No heat and no massage for the first days.',
        'You heard a crack, it points the wrong way, or it is numb or blue: go to a hospital now, or call 112.',
        'You cannot walk more than a few steps: see a doctor today.',
      ],
      from: { kind: 'web', what: 'NHS, sprains and strains', url: SPRAIN, at: istToMs('2027-01-02', '12:00') },
      acts: [doctor, second, first],
    })
  const x = basic(id) as Answer
  if (id === 'snake-bite')
    return {
      ...x,
      say: 'Call 112 now. Keep still, and do not walk or drive yourself.',
      more: ['Keep the bitten limb from moving, and get carried to a hospital.', ...(x.more ?? [])].slice(0, 4),
      acts: [first, second, doctor],
    }
  // Blood or a deep wound: then help comes before the washing.
  if (a.h.ideas.has('grave') && BLEEDS.test(a.h.text))
    return {
      ...x,
      say: 'Call 112 now. Press a clean cloth on it, and wash it with soap and running water for 15 minutes as soon as you can.',
      more: ['You need the rabies vaccine today, at a hospital.', ...(x.more ?? [])].slice(0, 4),
      acts: [first, second, doctor],
    }
  return {
    ...x,
    say: `${x.say} Deep, or it bleeds hard? Call 112 now.`,
    acts: [doctor, first, second],
  }
}
const BLEEDS = /\b(?:bleed\w*|blood|deep|face|attack\w*|khoon|khun|rakta?)\b|खून|ख़ून|रक्त|चेहर|गहरा|खोल/
/** More is asked for than was agreed. What he can show, and who helps. */
function tooMuch(a: Ask, has: Has): Answer {
  const bed = has('sleep') ? bedOf(a) : undefined
  if (has('sleep'))
    return reply(
      bed?.price
        ? `Your booking says ${inr(bed.price)}. Show them that, and pay no more.`
        : 'Show them the price on your booking, and pay no more than that.',
      {
        more: [
          'Anything on top? Ask what it is for, and ask for it on a bill first.',
          'Did you book on a site? Call the site while you stand at the desk.',
          'The consumer helpline is 1915, from 8 in the morning to 8 at night.',
        ],
        from: [
          phone(bed?.price ? 'your booking' : 'everyday knowledge'),
          ...(basicsOf('hotel-full')?.source ? (basic('hotel-full') as Answer).from : []),
        ],
        acts: [...bedCall(a), call('Tourist helpline 1363', '1363'), online],
        sure: Boolean(bed?.price),
      },
    )
  return (ride.aboard(a)?.option?.mode === 'train' || has('train') ? basic('pantry-price') : undefined) ?? (basic('auto-fare') as Answer)
}
/**
 * "My bus is at half past seven from A to B, seat 14": that is his ticket, and no question. It is read back whole, so that he sees
 * it was heard, and the page of that ride opens with all of it in the address. Nothing is written before he says so there.
 */
function ticketTold(a: Ask, has: Has): Answer | undefined {
  const { h, t } = a
  const q = h.text
  if (
    !has('ride', 'train', 'bus', 'flight', 'ticket') ||
    h.late ||
    has('miss', 'cancelled', 'cancel', 'refund', 'if', 'waitlist', 'tatkal', 'many', 'which', 'catch', 'complaint')
  )
    return undefined
  if (
    /\?\s*$|\b(?:what|when|where|is it|kya|kab|kaha\w*|kadhi|kuthe|kitn\w*|kiti|konti|kaunsi)\b|क्या|कब|कहा|कधी|कुठ|कितन|किती|कौन|कोण/.test(q)
  )
    return undefined
  const clock = hourSaid(q)
  const seat = seatSaid(q)
  const paid = priceSaid(q)
  const name = companySaid(q)
  const pnr = q
    .match(/\bpnr\b\D{0,12}(\d{10})(?!\d)|पीएनआर\D{0,12}(\d{10})/)
    ?.slice(1)
    .find(Boolean)
  const { from, to } = h.ends
  const parts = [clock, seat, paid, name, pnr, from && to].filter(Boolean).length
  // A sum alone is money, and an hour alone can be a question without its question mark.
  if (parts < 2 || !(seat || pnr || (clock && ((from && to) || paid || name)))) return undefined
  const all = ride.ridesOf(a)
  const r = ride.named(a) ? ride.rideFor(a) : ride.nextRide(a)
  const mode = has('train') ? 'train' : has('flight') ? 'flight' : has('bus') ? 'bus' : (r?.b.option.mode ?? 'ride')
  const day = a.date ?? (r ? ride.dayOf(r) : undefined)
  const ends = from && to ? `${placeName(from)} to ${placeName(to)}` : r ? `${r.b.leg.from} to ${ride.goal(r)}` : ''
  const hour = clock && (clock.sure ? clock.hour : undefined)
  const said = [
    cap(mode),
    ends,
    clock && `${clock.hour}${day ? ` ${onDay(day, t.today)}` : ''}`,
    seat?.replace(/^S(?=eat)/, 's'),
    name,
    paid && inr(paid),
    pnr && `PNR ${pnr}`,
  ].filter(Boolean)
  const mine = r?.b.ticket
  const has1 = (x: string | undefined) =>
    !x || Boolean(mine && `${mine.title} ${mine.note} ${mine.pnr}`.toLowerCase().includes(x.toLowerCase().replace(/^seat /, '')))
  if (
    r &&
    mine &&
    has1(seat) &&
    has1(name) &&
    has1(pnr) &&
    (!hour || mine.boardAt === hour || r.b.option.dep === hour) &&
    (!paid || mine.costInr === paid)
  )
    return reply(`That is on your ticket here already: ${said.join(', ')}.`, {
      from: phone('your ticket'),
      acts: [open('Open the ticket', `/tickets/${r.b.leg.id}`)],
    })
  const told = new URLSearchParams(
    Object.entries({
      at: hour,
      seat,
      by: name,
      paid: paid && String(paid),
      pnr,
      from: from && placeName(from),
      to: to && placeName(to),
    }).filter((x): x is [string, string] => Boolean(x[1])),
  )
  const was = mine?.boardAt ?? (r && ride.timed(r) ? r.b.option.dep : undefined)
  const note = [name, seat].filter(Boolean).join(', ')
  return reply(`${said.join(', ')}. Shall I keep that with your ticket?`, {
    more: [
      hour && was && was !== hour && `On this phone that ride leaves at ${was}. Look at your ticket again: which one is right?`,
      clock && !clock.sure && `Is ${clock.hour} in the morning or in the evening? Say it with the hour.`,
      !r && 'Your plan has no such ride, so it stands with your tickets only.',
      all.length > 0 && !from && r && `I take it for the ride to ${ride.goal(r)}.`,
    ],
    from: phone('what you said'),
    acts: [
      open(r ? 'Open the ticket to keep it' : 'Open my tickets', `/tickets${r ? `/${r.b.leg.id}` : ''}?${told}`),
      paid !== undefined && { label: `Write down ${inr(paid)}`, act: { do: 'money', amount: paid, tag: 'Travel', note: note || mode } },
    ],
    sure: Boolean(r && (!clock || clock.sure)),
  })
}

// ---------- the gate: is it beyond doubt? ----------
/**
 * Rules cannot foresee every sentence. So no answer leaves here before it is held against the question: each word that
 * carries something has to be touched by the answer. And where something has gone wrong, half an answer is worse than none.
 */
interface Seen {
  a?: Ask
  id?: Id
  /** What an answer outside of the weighing speaks about, in the words of a topic. */
  about?: Id
  /** What the rules said before the gate. */
  raw?: Answer
  /** Something has gone wrong, by his words. */
  trouble?: boolean
  /** Danger, a sum to note, a delay he has told: these are never held back. */
  free?: boolean
  /** The best topic, also when it was not clear enough to answer. */
  pick?: Pick | undefined
}
const WRONG =
  /\b(?:not|no|never|nothing|none|no ?one|nobody|nowhere|without|can'?t|cannot|won'?t|don'?t|doesn'?t|didn'?t|isn'?t|aren'?t|wasn'?t|hasn'?t|haven'?t|couldn'?t|refus\w*|reject\w*|denied|closed|locked|shut|stuck|lost|losing|broke\w*|broken|burst|crash\w*|leak\w*|full|overbooked|miss|missed|missing|gone|cancel+ed|late|delay\w*|wrong|sick|ill|scared|afraid|stolen|robbed|cheat\w*|fraud|scam\w*|overcharg\w*|dirty|strike|blocked|landslide|flood\w*|strand\w*|trapped|problem|trouble|issue|fail\w*|dead|empty|expired|torn|help|emergency|moved|changed|shifted|resched\w*|force\w*|threw|kicked|unpaid|what now|now what)\b|\b(?:nahi+n?|nhi|nai|naahi|nako|bina|band|bandh?|kho|khoya|gum|harav\w*|chori|chh?(?:u|oo)t (?:ga|gy|ja|chu)\w*|chh?(?:u|oo)ti|sutl\w*|chukl\w*|phas\w*|fas gay\w*|adak\w*|atak\w*|toot\w*|tut\w*|kharab|ghabra\w*|dar lag\w*|bhiti|bimar|aajari|ab kya|aata kay|ata kay|kya kar[uo]\w*|kay kar[uo]\w*|radd|cancel|mana kar\w*|nakar\w*|jam|hadtal|hartal|gadbad|galat|chuk\w*|dikkat|pareshan\w*|samasya|musibat|lat+ak\w*|khatam|sampl\w*|thag\w*|loot\w*|thamb(?:nar|li|la|lay))\b|नहीं|नही|नाही|नको|बिना|बंद|खो |खोया|हरव|चोरी|छूट (?:ग|ज|च)|छूटी|सुटल|चुक|फंस|फँस|अडक|अटक|टूट|तुट|खराब|ख़राब|घबर|डर |भीती|बीमार|आजारी|रद्द|मना कर|नाकार|जाम|हड़ताल|संप(?= |$)|गड़बड़|गलत|ग़लत|चूक|दिक्कत|परेशान|समस्या|अब क्या|आता काय|क्या कर|काय कर|संपल|खत्म|ख़त्म|लूट|ठग|थांब(?:ल|णार)|रिजेक्ट|नामंजूर/
/** Answers that were written for something that has gone wrong, or for the very word that sounds like it. */
const AWARE = new Set<Id>(
  'sure page cancelled refund missed catch late blocked bandh noroom robbed lostPhone lostPapers lostTicket deadPhone permit offline net toBook others states open rules body news cannotBook'.split(
    ' ',
  ) as Id[],
)
/** Things people have trouble with. They belong to no topic, so the answer has to name the thing itself. */
const THINGS_SAID: [RegExp, RegExp][] = [
  [/\b(?:status|granted|sanction\w*)\b|स्टेटस|मंजूर|मंज़ूर/, /status|ticked|cannot see|booked|waitlist|waiting|confirm/],
  [/\bvisa\b|वीज़ा|वीजा|व्हिसा/, /visa/],
  [/\b(?:blankets?|pillow\w*|bedsheets?|bedroll|kambal|chadar|ghongdi|usha|takiya)\b|कंबल|चादर|तकिया|उशी/, /blanket|pillow|bedroll/],
  [/\b(?:gate|darwa[zj]a|darva[zj]a|door|main gate)\b|दरवाज|गेट/, /gate|door/],
  [/\b(?:keys?|chabi|chaabi|killi|lock|tala|kulup)\b|चाबी|चावी|किल्ली|ताला|कुलूप/, /key|lock/],
  [
    /\b(?:lights?|fan|ac|a\/c|geyser|heater|hot water|garam pani|tv|charging point|socket|bijli|veej|light nahi)\b|लाइट|बिजली|वीज|पंखा|गीज़र|गीझर|गरम पानी/,
    /light|fan|heater|hot water|power/,
  ],
  [
    /\b(?:bill|receipt|invoice|gst|deposit|advance|commission|bribe|tip|ghoos)\b|बिल|रसीद|पावती|डिपॉजिट|एडवांस|रिश्वत|लाच/,
    /bill|receipt|deposit|advance|bribe|tip/,
  ],
  [/\b(?:photocop\w*|xerox|print ?outs?|printed|photo|scan|form)\b|फोटोकॉपी|झेरॉक्स|प्रिंट|फॉर्म|फ़ॉर्म/, /photo|copy|print|form|paper/],
  [/\b(?:wedding|shaadi|lagna|party|function|festival|election|vip)\b|शादी|लग्न|चुनाव|निवडणूक/, /wedding|party|festival|election/],
  [
    /\b(?:driver|conductor|tte|tc|guard|agent|owner|manager|malik|boss|staff)\b|ड्राइवर|कंडक्टर|टीटी|गार्ड|एजेंट|मालिक|मैनेजर/,
    /driver|examiner|conductor|guard|agent|owner|manager|desk|staff|counter/,
  ],
  [
    /\b(?:tyres?|tires?|puncture|engine|brakes?|tracks?|signal fail\w*|derail\w*|rul|patri)\b|टायर|पंक्चर|पंचर|इंजन|पटरी|रूळ/,
    /tyre|engine|track/,
  ],
  [
    /\b(?:storage|memory|recharge|data pack|sim|otp|password|app|screen|camera|drone|gps|location|bluetooth|update)\b|रिचार्ज|रीचार्ज|सिम|ओटीपी|पासवर्ड|कैमरा|कॅमेरा/,
    /storage|recharge|data|otp|password|app|screen|camera|drone|gps|location/,
  ],
  [
    /\b(?:dog|dogs|kutta|kutte|kutra|monkey\w*|bandar|maakad|elephant|mosquito\w*|machhar|machchar|daas|leech\w*|bedbugs?|khatmal|dhekun|rats?|chuha|cockroach\w*)\b|कुत्त|कुत्रा|बंदर|माकड|मच्छर|डास|खटमल|ढेकूण|चूहा/,
    /dog|monkey|elephant|mosquito|leech|bug|rat/,
  ],
  [
    /\b(?:shoes?|joote?|chappal\w*|clothes|kapd\w*|laundry|glasses|chashma|watch|towel)\b|जूते|चप्पल|कपड|लॉन्ड्री|चश्मा|तौलिया|टॉवेल/,
    /shoe|cloth|laundry|glasses|towel|warm/,
  ],
  [
    /\b(?:bike|scooter|scooty|cycle|rent|rental|parking|petrol|diesel|toll)\b|बाइक|स्कूटर|किराये पर|भाड्याने|पेट्रोल|डिझेल/,
    /bike|scooter|rent|parking|petrol|toll/,
  ],
  [/\b(?:bridge|pul|tunnel|boat|ferry|ropeway|lift)\b|पुल|पूल|सुरंग|नाव|रोपवे/, /bridge|tunnel|boat|ferry|ropeway/],
  [
    /\b(?:friend|dost|mitra|wife|husband|mother|father|maa|papa|aai|baba|brother|sister|bhau|behen|cousin|kid|child|baby)\b|दोस्त|मित्र|पत्नी|बायको|माँ|मां|आई |पापा|भाऊ|बहन|बहीण|बच्च|मुल/,
    /friend|somebody|home|family|child/,
  ],
  [/\b(?:smell|noise|noisy|snor\w*|badbu|shor|loud|music)\b|बदबू|शोर|आवाज|वास /, /smell|noise|loud/],
  [/\b(?:name|naam|nav|spelling|age|gender|surname)\b|नाम|नाव |स्पेलिंग/, /name|spelling/],
]
/** They say how he speaks. An answer need not touch them. "No" and its like only open the gate. */
const MANNER = new Set<Idea>('no still need comes me done open2 help rescue call fine2 noise past rest2 say2'.split(' '))
/** Words that only hold a sentence together. */
const GLUE =
  /^(?:whens|wheres|whos|hows|takes?|taking|called|gets?|getting|liya|liye|lena|kiya|kadhla|kadhle|kadhli|ghetla|ghetle|ghetli|bana|bani|bane|cha|chi|che|chya|same|smth|something|wala|wale|wali|jaane|jane|sirf|only|just|hope|dear|please|aapka|apka|aapke|mujhe|humko|waise|matlab|says?|said|told|bol|bola|bole|bolte|bolat|kisko|kisse|konala|vatta|vatat|watte|जाने|लिया|लिए|किया|बना|बनी|बने|काढला|काढले|काढलं|घेतला|घेतले|घेतलं|सिर्फ|सिर्फ़|आपका|आपके|मुझे|वैसे|मतलब|बोल|बोला|बोले|बोलते|कहते|किसको|किसे|किससे|कोणाला|वाटतं|वाटते|फक्त|मला|जाण्यासाठी)$/
const ROMAN = /^[a-z]{3,}$/
const VOICE = new Map<Idea, string[]>()
/** Does the answer speak of this? The words of an idea are known in English too, and every answer is in English. */
function speaksOf(idea: Idea, said: string[]): boolean {
  let words = VOICE.get(idea)
  if (!words) {
    words = wordsOf(idea)
      .flatMap((w) => w.split(' '))
      .filter((w) => ROMAN.test(w) && !ordinaryLittle(w))
    VOICE.set(idea, words)
  }
  return words.some((w) => said.some((s) => s === w || (w.length > 4 && s.startsWith(w.slice(0, Math.max(4, w.length - 2))))))
}
/** What of his question the answer leaves out: things and towns and topics on one side, words nobody knows on the other. */
const aware = (id?: Id) => !id || AWARE.has(id)
function leftOut(a: Ask, id: Id | undefined, x: Answer): { hard: number; odd: string[]; things: string[] } {
  const things: string[] = []
  const { h } = a
  const dials = x.acts.some((b) => b.act.do === 'call')
  const text = [x.say, ...(x.more ?? []), ...x.acts.map((b) => b.label), dials ? 'phone call number' : ''].join(' ').toLowerCase()
  const said = nameKey(text).split(' ')
  // A button to the page of a ride speaks of both its towns, and one to a day of the town of that day.
  const rides = x.acts.flatMap((b) =>
    b.act.do === 'open' ? a.t.pack.legs.filter((l) => b.act.do === 'open' && b.act.to === `/tickets/${l.id}`) : [],
  )
  const days = x.acts.flatMap((b) =>
    b.act.do === 'open' ? a.t.pack.days.filter((d) => b.act.do === 'open' && b.act.to === `/plan/${d.day}`) : [],
  )
  const towns = [...rides.flatMap((l) => [l.from, l.to]), ...days.map((d) => d.base), ...rides.map((l) => l.primary.mode)]
    .join(' ')
    .toLowerCase()
  // What the rule itself was looking for, it has understood.
  // And "kya karu" asks for nothing but help.
  const known = new Set(
    [...(id ? (heardBy()[id] ?? []) : []).map((re) => h.text.match(re)?.[0] ?? ''), ...(h.text.match(NOW_WHAT) ?? [])].flatMap((x) =>
      nameKey(x).split(' '),
    ),
  )
  const topic = id && id !== 'sure' ? TOPICS[id] : undefined
  let hard = 0
  for (const u of h.units) {
    if (u.ideas.every((i) => LIGHT.has(i) || MANNER.has(i))) continue
    if (u.ideas.some((i) => topic?.key.has(i) || topic?.also.has(i) || speaksOf(i, said) || towns.includes(i))) continue
    hard += u.ideas.some((i) => !WEAK.has(i) && !LIGHT.has(i) && !MANNER.has(i)) ? 1 : 0.5
  }
  // A thing that is the very subject of the topic has been understood: "what do I show the driver".
  const own = new Set(topic ? [...topic.key].flatMap(wordsOf).flatMap((w) => w.split(' ')) : [])
  for (const [asked, told] of THINGS_SAID) {
    const at = h.text.match(asked)
    // "Light" stands inside of "flight" in Hindi, where no word border is known.
    const thing = at && !LETTER.test(h.text[(at.index ?? 0) - 1] ?? '') ? at[0].trim() : undefined
    if (thing && !own.has(thing) && !told.test(text)) {
      hard++
      things.push(thing)
    }
  }
  // He asked about one day, and the answer speaks of another.
  const day = h.dated && a.date && a.t.phase === 'during' ? onDay(a.date, a.t.today).toLowerCase().replace(/^on /, '') : undefined
  if (
    day &&
    DAY_SAID.test(h.text) &&
    !text.includes(day) &&
    !text.includes(prettyDate(a.date as string).toLowerCase()) &&
    /\b(?:today|tomorrow|tonight|(?:mon|tue|wed|thu|fri|sat|sun) \d)/.test(text) &&
    !(day === 'today' && /tonight|\bnow\b/.test(text))
  )
    hard++
  // "It left" is no answer for somebody who still wants to go.
  if (
    /\bit left at\b/.test(text) &&
    id !== 'missed' &&
    id !== 'late' &&
    (h.ideas.has('tonight') || h.ideas.has('other') || h.ideas.has('next'))
  )
    hard++
  const at = here(a)?.name
  for (const p of h.places) {
    // Goa is touched by Panaji, where the plan sleeps in Goa.
    const names = [p.name, p.code && stateName(p.code), placeName(p), ...daysIn(a.t, p).map((d) => d.src.base)]
      .filter((n): n is string => Boolean(n))
      .map((n) => n.toLowerCase())
    if (!names.some((n) => text.includes(n) || towns.includes(n)) && p.name !== at) {
      hard++
      things.push(placeName(p))
    }
  }
  return {
    things,
    hard,
    odd: h.odd.filter((w) => w.length > 2 && !GLUE.test(w) && !known.has(w) && !said.includes(w) && !nameKey(text).includes(w)),
  }
}
/** What is true at this minute, and the four doors. It claims nothing about what has happened, so it cannot be wrong. */
function offPlan(a: Ask): Answer {
  const { t } = a
  const next = t.phase === 'after' ? undefined : ride.nextRide(a)
  const on = t.phase === 'during' ? (inside(a) ?? undefined) : undefined
  const now = t.phase === 'during' ? whereOn({ ...a, h: { ...a.h, ideas: new Set() } }, t.today, false).say : undefined
  const src = srcOn(t, nightDate(t.now))
  const bed = bedOf(a)
  const r = on ?? next
  return {
    say: 'Something is not going to plan. I am not sure what, so I do not guess.',
    more: list2([
      now && `By the plan: ${now}`,
      next && `Next ride: ${ride.line(a, next)}`,
      src?.stay && `Tonight: ${bed?.name ? `${bed.name}, ` : ''}${src.base}.`,
    ]),
    from: [sub(a)],
    acts: [
      r ? { ...ride.choose(a, r), label: 'My ride' } : open('My ride', '/tickets'),
      src ? open('My bed tonight', `/plan/${src.day}`) : open('My bed tonight', '/plan'),
      open('Change my plan', '/map'),
      call('Help, 112', '112'),
      online,
    ],
    sure: false,
  }
}
/** One thing he names, no question word, and a word nobody knows: then that word is the question. "Kochi ticket", and then what? */
const bare = (h: Ask['h']) =>
  !(['when', 'where', 'which', 'many'] as const).some((x) => h.ideas.has(x)) &&
  h.places.length < 2 &&
  h.units.filter((u) => u.ideas.some((i) => !LIGHT.has(i) && !MANNER.has(i))).length < 2
// What he says around his question: to whom he speaks, how he feels, and why he wants to know. It is no content.
const CHAT =
  /\b(?:yaar|yar|bro|bhai|bhaiya|bhau|dude|man|mate|beta|dear|arre|are|sun na|suno|um+|uh+|hmm+|ok(?:ay)?|so|hey|hello|hi|namaste|good (?:morning|evening|night)|please|pls|plz|kindly|n|lol|haha+|gimme|batao na|bata(?:o|iye)?(?: na)?|sach bata|ab ye bata|sang na|(?:could|can|would) you (?:please )?tell me|(?:please )?tell me(?: straight)?|just|really|honestly|actually|basically|long story short|wtf|damn|ugh|omg|what a (?:joke|mess|day|shame)|why the hell|the hell|had h(?:ai|a)?|kamin\w*|sala|sale|seriously|idiots?|stupid|kripya|zara|jara|thoda|finally)\b|यार|भाई|भाऊ|अरे|सुनो|कृपया|प्लीज|बताओ ना|बताइए|सांग ना|हद है|ज़रा|जरा/g
/** "Dost ko bolna h", "need to tell my mother": why he asks. */
const WHY =
  /\b(?:dost|mummy|mumm?a|mom|maa|aai|papa|dad|baba|bhai|wife|husband|family|friends?|gharwal\w*|boss|unko|unhe|tyanna|auto (?:guy|wala)|cab guy)\s*(?:ko|la|ne)?\s*(?:bol\w*|bata\w*|kalav\w*|sang\w*|vichar\w*|puch\w*|pooch\w*|ask\w*)(?: (?:hai|h|ahe|aahe|ahet|rah\w* (?:hai|h)|na|padega|dena))*\b|\b(?:so (?:that )?)?(?:i |we )?(?:need|have|want) to (?:tell|inform|let|plan|finish|show)\b[^,.?]*|\bto (?:tell|show) (?:my|the|him|her|them)\b[^,.?]*|\b(?:for|to show) the (?:auto|cab|taxi) (?:guy|driver|wala)\b|\b(?:because|coz|cuz|bcoz|kyu?nki|karan)\b[^,.?]*|\btaki\b[^,.?]*|(?:दोस्त|मम्मी|माँ|आई|पापा|बाबा|घर)\S* (?:को|ला)? ?(?:बता|बोल|सांग|कळव|पूछ|विचार)\S*(?: (?:है|आहे|रही|रहे|ना))*|(?:क्योंकि|कारण|ताकि)[^,.?]*/g
/** "Im running behind", "dimag kharab h": how he is. What is dangerous in it has been heard before this. */
const MOOD =
  /\b(?:i ?a?'?m|we'?re|feeling|so|very|bahut|khup)? ?(?:so |very |really |just |bahut )?(?:tired|exhausted|scared|worried|nervous|bored|fed up|angry|confused|stressed|sleepy|frustrated|running (?:late|behind))\b|\bdima(?:g|agh?) (?:kharab|kaam nahi kar\w*|khar?ab ho\w*)(?: (?:hai|h|rah\w*))*|\b(?:neend|nind|zop)\b (?:nahi )?(?:aa rah\w*|yet\w*|ye\w*)(?: (?:hai|h|ahe))?|\bbor(?:e|ing) ho rah\w*(?: (?:hai|hu+|h))?|\bsubah se bhaag rah\w* h\w*|नींद (?:नहीं )?आ रही(?: है)?|थक गय\S*|कंटाळा आला/g
/** His question without what stands around it. If nothing of the topic is left, that was the question, and all of it stays. */
function pared(a: Ask, id?: Id): Ask {
  const text = [WHY, MOOD, CHAT]
    .reduce((s, re) => s.replace(re, ' '), ` ${a.h.text} `)
    .replace(/\s+/g, ' ')
    .trim()
  if (text === a.h.text || text.length < 3) return a
  const h = hear(text, a.t.now, namesOf(a.t.pack))
  const key = id && TOPICS[id]?.key
  return key && ![...h.ideas].some((i) => key.has(i)) ? a : { ...a, h }
}
/** Stuck where no help comes by itself. Then 112 is no guess. */
const STRANDED: RegExp[][] = [
  [
    /\b(?:broke down|broken down|break ?down|kharab ho\w*|band pad\w*|bighad\w*|puncture\w*|accident)\b|ख़?राब हो|बंद पड|बिघड/,
    /\b(?:nowhere|jungle|forest|deserted|no ?one (?:around|here)|nobody (?:around|here)|sunsaan?|veeran\w*|beech raste|beech me|highway|ghat road|dark)\b|जंगल|सुनसान|बीच रास्ते|घाटात|निर्जन/,
  ],
  [
    /\b(?:snow\w*|barf\w*|blizzard|landslide|flood\w*|avalanche)\b|बर्फ|भूस्खलन|दरड|बाढ़|पूर/,
    /\b(?:stuck|trapped|stranded|phas\w*|fas\w*|adak\w*|cut off)\b|फंस|फँस|अडक/,
  ],
  [/\bstranded\b/],
]
const PANIC = /\b(?:panic attack|panicking|i panic|ghabra?rahat|ghabrahat|ghabrahat|anxiety attack|can'?t calm)\b|घबराहट|घाबरल्यासारख/
function stranded(a: Ask): Answer {
  const { steps } = troubleOf('road-blocked')
  return reply('Call 112 now and say where you are.', {
    more: [
      'Say a kilometre stone, a village or a shop name.',
      ...steps.filter((s) => /^Keep warm|hours, or dark/.test(s)),
      'Stay with the other people.',
    ],
    from: phone('the help pages'),
    acts: [call('Call 112', '112'), call('Road help, 1033', '1033'), open('The road is blocked', '/help/road-blocked')],
    sure: a.t.phase === 'during',
  })
}
function calm(): Answer {
  return reply('Sit down where there are people, and breathe out slowly. Chest pain, or no air? Call 112 now.', {
    more: [
      'To talk to somebody, dial 14416. Free, any hour, in your language.',
      'Call one person at home, and stay on the phone.',
      'Drink water. Decide nothing now.',
    ],
    from: phone('the help pages'),
    acts: [call('Call 112', '112'), call('Talk to somebody, 14416', '14416'), open('Alone and low', '/help/alone-and-low')],
  })
}
/** Each of these has more than one question behind it, and the answer tells which one it was. */
function standsFor(a: Ask, id: Id | undefined, x: Answer): string | undefined {
  const { h } = a
  const has: Has = (...i) => i.some((k) => h.ideas.has(k))
  const page = x.acts.map((b) => (b.act.do === 'open' ? /^\/help\/([a-z-]+)$/.exec(b.act.to)?.[1] : undefined)).find(Boolean)
  if (id === 'page') return page ? `${troubleOf(page).title}. What now?` : 'I feel ill. What now?'
  if (
    !id ||
    id === 'sure' ||
    id === 'news' ||
    id === 'log' ||
    id === 'life' ||
    /^I have no rule about that|^I do not know that price/.test(x.say)
  )
    return undefined
  if (id === 'permit') {
    const p = h.places.find((y) => y.code && PERMIT[y.code] !== undefined)
    const to = p?.code ? ` for ${stateName(p.code)}` : ''
    if (/late or refused/.test(x.say)) return `My permit${to} is late or refused. What now?`
    if (/before it is there/.test(x.say)) return `My permit${to} has not come yet. What now?`
    if (/without a permit/.test(x.say)) return `My permit${to} was refused. What now?`
    if (/without it/.test(x.say)) return `What if I go without a permit${to}?`
    if (/^You apply/.test(x.say)) return `How do I get the permit${to}?`
    if (/^I cannot see/.test(x.say)) return `Is my permit${to} there?`
  }
  if (id === 'refund') {
    if (has('miss')) return 'Do I get money back for a train I missed?'
    if (has('flight', 'bus')) return `What do I get back for my ${has('flight') ? 'flight' : 'bus'}?`
    if (has('cancelled')) return 'They cancelled my train. Do I get the money back?'
    if (has('late')) return 'Do I get money back if the train is late?'
  }
  // The label follows the answer: what it speaks of is what the question was taken for.
  const none = /^There is no ride to ([^.]+?) in your plan/.exec(x.say)
  if (none) return `Is there a ride to ${none[1]}?`
  if (id === 'cancelled' && /\bairline\b/.test(x.say)) return 'My flight is cancelled. What now?'
  if (id === 'loss')
    return LONGER.test(h.text) && !LEAVEOUT.test(h.text)
      ? 'What do I lose with one more day?'
      : `What do I lose if I leave out ${/^Without (.+?) you lose/.exec(x.say)?.[1] ?? 'that'}?`
  if (id === 'noshow') {
    if (PICKUP.test(h.text)) return 'Nobody has picked me up. What now?'
    return /number is saved|number of the hotel/.test(x.say) ? 'Nobody opens at my hotel. What now?' : 'My ride has not come. What now?'
  }
  if (id === 'states' && LOST_ONES.test(h.text)) return 'Which states did I lose?'
  if (id === 'bandh' && OVER.test(h.text)) return 'Is the strike over?'
  if (id === 'rules' && /\b139\b/.test(x.say) && has('emergency')) return 'What is the number of the railway helpline?'
  if (id === 'rules') return [...MORE_LAWS, ...LAWS].find(([i]) => h.ideas.has(i))?.[1]
  return plain(a, id)
}
const MORE_LAWS: [Idea, string][] = [
  ['complaint', 'Where do I complain on the train?'],
  ['flame', 'What may I not take on the train?'],
  ['retiring', 'Can I get a room at the station?'],
  ['powerbank', 'Can I take my power bank?'],
  ['chart', 'When is the chart made?'],
  ['rac', 'What does RAC mean?'],
  ['waitlist', 'Can I board with a waiting list ticket?'],
]
/** Yes, no, "you need none" and a sum of money are not said on a guess. What is left of the sentence is a plain fact, or nothing. */
function fact(s: string): string | undefined {
  const rest = s.replace(/^(?:Yes, there is time\.|(?:Yes|No|None|Not yet|Not today|Good)[,.:])\s*/, '').trim()
  if (rest.length < 4 || /₹|\bRs\b/.test(rest) || /\b(?:do|does|did) not need|\bneeds? no\b|\basks? for none\b|\bno permit\b/i.test(rest))
    return undefined
  return rest[0]?.toUpperCase() + rest.slice(1)
}
interface Guess {
  label: string
  say: string
  more: string[]
  x: Answer
}
/** An answer under the question it belongs to. A wrong guess is then seen at once. */
function guess(a: Ask, id: Id | undefined, x: Answer): Guess | undefined {
  const label = standsFor(a, id, x)
  const say = fact(x.say)
  return label && say ? { label, say, more: (x.more ?? []).flatMap((m) => fact(m) ?? []), x } : undefined
}
const meant = (g: Guess) => `If you mean "${g.label}": ${g.say}`
/** A second question in the same breath: a part that is clear by itself, and about something else. */
function second(a: Ask, main: Guess | undefined, id?: Id, plainly = false): Guess | undefined {
  const parts = a.h.text
    .split(/[,;?]|\b(?:and|aur|ani|aani|also|but|or)\b|(?:^| )(?:और|आणि|लेकिन|पण)(?= )/)
    .filter((s) => s.trim().split(' ').length > 1)
  if (parts.length < 2) return undefined
  const more: More = { ...(a.here && { here: a.here }), ...(a.checks && { checks: a.checks }), ...(a.papers && { papers: a.papers }) }
  for (const s of parts) {
    const seen: Seen = {}
    const out = first(s.trim(), a.t, more, seen)
    const b = seen.a
    if (!b || seen.free || 'change' in out || BACKS.test(out.answer.say)) continue
    if (plainly && !(['when', 'where', 'which', 'many'] as const).some((i) => b.h.ideas.has(i))) continue
    const on = seen.id === 'page' ? 'page' : (seen.about ?? seen.id)
    if (on === id || (LATENESS.has(on as Id) && LATENESS.has(id as Id))) continue
    const { hard, odd } = leftOut(pared(b, seen.id), on, out.answer)
    const g = hard + odd.length <= 1 ? guess(b, on, out.answer) : undefined
    if (g && g.label !== main?.label && g.say !== main?.say) return g
  }
  return undefined
}
const BESIDE = /\b(?:and|aur|ani|aani)\b|(?:^| )(?:और|आणि)(?= )/
/** Neither question was clear beside the other. Each alone is: then both are answered, each under its own. */
function pairOf(a: Ask): Answer | undefined {
  const one = second(a, undefined, undefined, true)
  const two = one && second(a, one, undefined, true)
  if (!one || !two) return undefined
  const acts = [...one.x.acts.slice(0, 2), ...two.x.acts.slice(0, 2), online]
  return {
    say: meant(one),
    more: [...one.more.slice(0, 1), meant(two), ...two.more.slice(0, 1)],
    from: [...one.x.from, ...two.x.from].filter((f, i, all) => all.findIndex((x) => JSON.stringify(x) === JSON.stringify(f)) === i),
    acts: acts.filter((b, i) => acts.findIndex((c) => c.label === b.label) === i),
    sure: false,
  }
}
/**
 * It was not clear enough for a plain answer. Is it enough for a label? Only if this topic weighs more than all the rest
 * he said, and no other topic fits better. A joke that has the word "sleep" in it is no question about his bed.
 */
function holds(a: Ask, pick: Pick): boolean {
  const { h } = a
  const has: Has = (...i) => i.some((k) => h.ideas.has(k))
  if (has('art', 'trivia', 'safe') || (h.words < 4 && h.odd.length > 0)) return false
  if (pick.id === 'sure' || pick.id === 'page') return true
  const { key, also } = TOPICS[pick.id]
  let n = h.words > 9 ? -0.75 : 0
  for (const i of h.ideas) n += key.has(i) || also.has(i) ? weight(a, i) : weight(a, i) < 2 ? -weight(a, i) / 2 : -2
  n -= h.odd.filter((w) => !GLUE.test(w)).length / 2
  // He asks where, and this topic knows no place.
  if (has('where', 'which') && !also.has('whereis') && !also.has('where') && !key.has('where') && !also.has('which')) n--
  const near = likely(a)
  return n >= 1.5 && (near.find((x) => x.id === pick.id)?.n ?? 0) >= (near[0]?.n ?? 0) - 0.7
}
/** Something is wrong, and two or three things fit. He chooses, and the ways out stand beside them. */
function whichTrouble(a: Ask, id?: Id): Answer {
  const near = likely(a, id).filter((n) => n.n >= 1.3)
  if (!near.length) return offPlan(a)
  const card = offPlan(a)
  return {
    say: 'I am not sure what you mean. Is it one of these?',
    more: card.more ?? [],
    from: card.from,
    acts: [...near.slice(0, 3).map((n) => question(a, n.id)), ...card.acts.filter((b) => /^(?:My ride|Help)/.test(b.label)), online].filter(
      (b, i, all) => all.findIndex((x) => x.label === b.label) === i,
    ),
    sure: false,
  }
}
/** The answer stays, under the question it belongs to, and beside it the ways out. Without a question to stand under, there is the card. */
function labelled(a: Ask, seen: Seen, x: Answer, trouble: boolean, things: string[]): Answer | undefined {
  const id = seen.id === 'page' ? 'page' : (seen.about ?? seen.id)
  const main = guess(a, id, x)
  const beside = second(a, main, id)
  const one = main ?? beside
  if (!one) return undefined
  const pair = main && beside
  const own = (g?: Guess) => (g?.x.acts ?? []).filter((b) => b.act.do !== 'online' && b.act.do !== 'change')
  const others = likely(a, seen.id)
    .filter((n) => n.id !== seen.id && n.id !== seen.about && n.n >= 2)
    .slice(0, pair || trouble ? 1 : 2)
    .map((n) => question(a, n.id))
    .filter((b) => b.label !== one.label && b.label !== pair?.label)
  const card = trouble ? offPlan(a).acts : []
  const ways = card.filter((b) =>
    id === 'loss' || id === 'states'
      ? /plan|112/.test(b.label)
      : id === 'noroom' || seen.id === 'bedPhone'
        ? /bed|112/.test(b.label)
        : /ride|112/.test(b.label),
  )
  const all = [...own(one).slice(0, pair ? 2 : 3), ...own(pair).slice(0, 1), ...others, ...ways]
  const goal = (b: Button) => JSON.stringify(b.act)
  const acts = all.filter((b, i) => all.findIndex((c) => goal(c) === goal(b)) === i)
  // 112 never falls off the end.
  const help = trouble ? acts.find((b) => b.act.do === 'call' && b.act.number === '112') : undefined
  const shown = help && acts.indexOf(help) > 4 ? [...acts.slice(0, 4), help] : acts.slice(0, 5)
  return {
    say: meant(one),
    more: [
      ...(pair ? [...one.more.slice(0, 1), meant(pair), ...pair.more.slice(0, 1)] : one.more.slice(0, things.length ? 3 : 4)),
      ...(things.length && !pair
        ? [
            `I do not know about ${things
              .slice(0, 2)
              .map((w) => (/^[A-Z]/.test(w) ? w : `"${w}"`))
              .join(' and ')}.`,
          ]
        : []),
    ],
    from: one.x.from,
    acts: [...shown, online],
    sure: false,
  }
}
// ---------- the second listener ----------
/** Topics without a plain question of their own: under a label nobody could see what was meant. */
const NO_QUESTION = /^(?:sure|page|life|log|news|words|rules|people|noshow|cannotBook|loss)$/
const withHelp = (x: Answer): Answer =>
  x.acts.some((b) => b.act.do === 'call' && b.act.number === '112')
    ? x
    : {
        ...x,
        more: [...(x.more ?? []).slice(0, 3), 'If you are hurt or in danger, call 112.'],
        acts: [...x.acts.slice(0, 1), call('Call 112', '112'), ...x.acts.slice(1, 4)],
      }
/** One question more on a button. A long row stays as long as it is, and a call never falls out of it. */
function beside(x: Answer, b: Button): Answer {
  if (x.acts.some((y) => y.label === b.label)) return x
  if (x.acts.length < 3) return { ...x, acts: [b, ...x.acts] }
  const out = x.acts.findLastIndex((y) => y.act.do === 'open' && y.act.to.startsWith('/ask?q='))
  const old = x.acts[out]
  // What makes room for it stays as a line.
  return old ? { ...x, more: [...(x.more ?? []).slice(0, 3), `Or ask: "${old.label}"`], acts: x.acts.map((y) => (y === old ? b : y)) } : x
}
/**
 * The rules and the one that has learnt from examples. Together they are sure. Where they differ, his own question stands above the
 * answer, so that a wrong guess is seen. What the rules say about danger, a sum, a delay or a change of the plan is never touched.
 */
function weigh(q: string, out: { change: Change[] } | { answer: Answer }, seen: Seen, t: AskTrip, more: More): typeof out {
  const { a, id, about, free } = seen
  if (!a || free || 'change' in out || id === 'log' || id === 'life') return out
  const all = listen(q)
  const [top] = all
  if (!top) return out
  const safe = (x: Answer) => ({ answer: risk(all) > 0.25 ? withHelp(x) : x })
  const x = out.answer
  const back = BACKS.test(x.say) || x.say.startsWith(OFF_PLAN)
  // "My chest is tight": the rules are lost, he hears danger. Then the help comes first, and the doubt after it.
  if (back && risk(all) > 0.8) {
    const y = withHelp(x)
    const is112 = (b: Button) => b.act.do === 'call' && b.act.number === '112'
    return {
      answer: {
        ...y,
        say: 'If you are hurt or in danger, call 112 now. Say where you are first.',
        more: ['I am not sure what you mean. If it is nothing bad, ask again in other words.'],
        acts: [...y.acts.filter(is112), open('Open Help', '/help'), ...y.acts.filter((b) => !is112(b) && b.label !== 'Open Help')].slice(
          0,
          3,
        ),
      },
    }
  }
  const label = x.say.startsWith('If you mean "')
  const topics = topicsOf(top.id)
  const mine = [about, id].some((i) => i && topics.includes(i))
  if (mine) {
    const two = label && x.more?.some((m) => m.startsWith('If you mean "'))
    // A name or a word that nobody knows stays named, and then the label stays too.
    const strange = x.more?.some((m) => m.startsWith('I do not know about '))
    if (top.p <= 0.6 || !label || two || strange || seen.trouble) return safe(x)
    // The plain question of this topic, answered: then no stray word of his bends the answer.
    const on = [about, id].find((i): i is Id => Boolean(i && topics.includes(i) && !NO_QUESTION.test(i)))
    // Only the very question that stood above it. "How do I get the permit" is not "do I need one".
    const got = on && x.say.startsWith(`If you mean "${plain(a, on)}"`) && first(plain(a, on), t, more, {})
    // And only if it says the same: "if I skip 90007" must not lose its train. Food "here" may be in the train or in the town.
    const same = got && 'answer' in got && on !== 'eat' && x.say.endsWith(`: ${fact(got.answer.say)}`)
    return safe(same ? got.answer : x)
  }
  // A clear answer of the rules stands: they know his plan, and on the old questions the second listener was wrong where he differed.
  if (!(back || label) || top.p <= 0.8) return safe(x)
  const other = topics.find((i): i is Id => i in TOPICS && !NO_QUESTION.test(i))
  if (!other) return safe(x)
  const ask = plain(a, other)
  // The rules have a guess of their own, or a doubt about it. Then this one is a button beside it.
  if (label || (id && id !== 'sure')) return safe(beside(x, question(a, other)))
  const got = first(ask, t, more, {})
  if ('change' in got || BACKS.test(got.answer.say)) return safe(x)
  const say = fact(got.answer.say)
  const his = id && !NO_QUESTION.test(id) ? question(a, id) : undefined
  // A sum, or "you need nothing", is never said on a guess. Then the question itself is the button.
  if (!say) return safe(beside(x, question(a, other)))
  const acts = [
    ...got.answer.acts.filter((b) => b.act.do !== 'online' && b.act.do !== 'change').slice(0, 2),
    his,
    ...(seen.trouble ? offPlan(a).acts.filter((b) => /ride|112/.test(b.label)) : []),
    online,
  ].filter((b): b is Button => Boolean(b))
  return safe({
    say: `If you mean "${ask}": ${say}`,
    more: (got.answer.more ?? []).flatMap((m) => fact(m) ?? []),
    from: got.answer.from,
    acts: acts.filter((b, i) => acts.findIndex((c) => c.label === b.label) === i),
    sure: false,
  })
}
const OFF_PLAN = 'Something is not going to plan.'
/** Says an answer plainly if nothing in the question speaks against it. Else it stands under the question it belongs to. */
function gate(out: { change: Change[] } | { answer: Answer }, seen: Seen): typeof out {
  const { a, id, about, free, pick } = seen
  if (!a || free || id === 'log' || id === 'life') return out
  const { h } = a
  // A change is laid on the map first, and he says yes or no there: that is asking back already. But it speaks of towns,
  // days and rides only. "If I skip Kohima, is the state lost" wants to know something.
  if ('change' in out) {
    const asks = h.ideas.has('what') || h.ideas.has('if') || h.ideas.has('many')
    const beside = BESIDES.some((i) => h.ideas.has(i)) || (asks && (h.ideas.has('money') || h.ideas.has('price')))
    return beside ? { answer: notSure(a) } : out
  }
  const core = pared(a, id)
  // "Or not" at the end of a question, and "platform no", say nothing bad.
  const said = core.h.text
    .replace(
      /\b(?:ya|ki|ke|kinva|or)\s+(?:nahi\w*|nhi|nahin|naahi|not|no)\b|\b(?:yes or no|no problem|number no|why not)\b|\bto nahi\b|(?:या|कि|की|किंवा) (?:नहीं|नही|नाही)/g,
      ' ',
    )
    .replace(
      /\b(platform|pnr|seat|hotel|booking|train|phone|mobile|coach|ticket|contact|gate|room|flight|pf|helpline|whats?(?: (?:their|the|my))?) no\b/g,
      '$1 number',
    )
  // "How broke am I" is the very word for the money, and no trouble.
  const topics =
    id && id !== 'sure' && !AWARE.has(id) ? new Set([...TOPICS[id].key].flatMap(wordsOf).flatMap((w) => w.split(' '))) : undefined
  const words = topics
    ? said
        .split(' ')
        .filter((w) => !topics.has(w) || new RegExp(NO, '').test(w))
        .join(' ')
    : said
  const wrong = WRONG.test(words)
  // A plea for help shows the number, whatever else is said.
  const plea = h.ideas.has('help') || h.ideas.has('rescue') || h.ideas.has('emergency')
  seen.trouble = wrong || plea
  const card = { answer: wrong || plea ? whichTrouble(a, id) : notSure(a, id) }
  if (BACKS.test(out.answer.say)) {
    // "No" alone is not yet a trouble.
    const bad = plea || WRONG.test(words.replace(NO, ' ')) || (wrong && likely(a, id).some((n) => n.n >= 1.3))
    const both = bad ? undefined : pairOf(a)
    if (both) return { answer: both }
    if (!pick || !holds(core, pick)) return bad && !h.ideas.has('art') ? { answer: whichTrouble(a, id) } : out
    const x = pick.say()
    const g = labelled(a, seen, x, wrong || plea, leftOut(core, about ?? id, x).things)
    return g ? { answer: g } : wrong || plea ? card : out
  }
  // Two whole questions, and the answer to one of them is only half an answer.
  const both = BESIDE.test(h.text) ? pairOf(a) : undefined
  if (both) return { answer: both }
  const x = out.answer
  const { hard, odd, things } = leftOut(core, about ?? id, x)
  const open = (() => {
    if (id === 'page' && hard <= 1 && odd.length < 3) return false
    // To say that a thing is not on the phone is true, also when he asked for a little more.
    if (!wrong) return hard > (UNKNOWN.test(x.say) ? 1 : 0.5) || odd.length > 1 || (odd.length > 0 && id !== 'sure' && bare(core.h))
    const near = id && id !== 'sure' ? likely(a, id) : []
    const mine = near.find((n) => n.id === id)?.n ?? 0
    const rival = near.some((n) => n.id !== id && n.n > mine + 1 && !(LATENESS.has(n.id) && LATENESS.has(id as Id)))
    // "Can I still catch it" and "is it late" are answers to being late, and to no other trouble.
    const fits = aware(id) && ((id !== 'catch' && id !== 'late') || h.ideas.has('late') || h.ideas.has('miss'))
    return !fits || rival || hard + odd.length >= 1
  })()
  if (open) {
    const g = labelled(a, seen, x, wrong || plea, things)
    return g ? { answer: g } : card
  }
  let ans = x
  if (plea && !ans.acts.some((b) => b.act.do === 'call' && b.act.number === '112'))
    ans = { ...ans, acts: [...ans.acts.slice(0, 2), call('Help, 112', '112')] }
  // One word is left over. He may see that it was not understood.
  if (odd.length)
    ans = { ...ans, more: [...(ans.more ?? []).slice(0, 3), `I do not know the word "${odd[0]}". Ask again if it matters.`], sure: false }
  return { answer: ans }
}
const NO =
  /\b(?:not|no|never|nothing|none|can'?t|cannot|won'?t|don'?t|doesn'?t|didn'?t|isn'?t|nahi+n?|nhi|nai|naahi|nako)\b|नहीं|नही|नाही|नको/g
const UNKNOWN = /^I do not know|not on the phone/
const DAY_SAID =
  /\b(?:today|todays|tomorrow|tmrw?|tmr|tomo|yesterday|aaj|aj|kal|udya|parso\w*|parva|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}(?:st|nd|rd|th))\b|आज|कल(?= |$)|उद्या|परसों|परवा/
/** The patterns of a rule that was chosen by more than single words. */
const heardBy = (): Partial<Record<Id, RegExp[]>> => ({
  loss: [COSTS, LONGER, LEAVEOUT],
  permit: [REFUSED, LATE, WITHOUT, HAVE, HOW, UNTIL, WHICH, NEEDS],
  bandh: [OVER],
  toBook: [SPLIT],
  states: [LOST_ONES],
  noshow: [NOT_COME, NOBODY, VEHICLE],
})
const BESIDES: Idea[] = ['state', 'refund', 'permit', 'papers']
const NOW_WHAT = /\b(?:what now|now what|ab kya|aata kay|ata kay|kya kar[uo]\w*|kay kar[uo]\w*)\b|अब क्या|आता काय|क्या कर\S*|काय कर\S*/g
const LETTER = /[\p{L}\p{M}]/u
/** Three names for one trouble. */
const LATENESS = new Set<Id>(['late', 'catch', 'missed'])
const BACKS = /^I (?:am not sure what you mean|did not understand)/
type Has = (...x: Idea[]) => boolean
interface Topic {
  /** The ideas that point to it. */
  key: ReadonlySet<Idea>
  /** What may also be said with it, without making it another question. */
  also: ReadonlySet<Idea>
  /** It can say something about a town that he names. */
  place: boolean
}
/**
 * Every topic, the ideas that point to it, and after the bar what may stand beside them. "+" are the words of a ride, "@" a town.
 * A topic is worth an answer when its ideas weigh more than the rest of the sentence.
 */
const WEIGHED = {
  sure: 'can help',
  log: 'log',
  life: 'help',
  page: 'ill',
  noshow:
    'ride train bus flight late comes no | @ station here there stranger other leave when sleep phone call mine lurk night arrive desk open',
  loss: 'leave drop spend price money if rest sleep day days lost miss state plan left all ticket | @ ride train bus flight home way next after2 mine book',
  next: 'next do | where before plan todo eat leave comes',
  plan: 'plan | next do see start',
  leave: 'leave ride train bus flight | + @ confirm night before gone next comes catch start pack clock day still need',
  beAt: 'station | + @ sleep when leave arrive comes need catch',
  platform: 'platform from station | + @ phone night leave whereis near way catch board off stops',
  arrive: 'arrive | + @ sleep night desk leave long comes',
  off: 'off | + @ sleep unsafe before alarm comes stops arrive',
  stops: 'stops | + off next comes',
  long: 'long | + @ arrive left still need lurk',
  late: 'late | + @ long many whereis leave arrive comes live still',
  missed: 'miss gone | + @ blocked leave late next do',
  catch: 'catch | + @ late leave arrive eat start next still',
  others: 'ride train earlier after2 other | + @ miss when lurk tomorrow leave arrive stranger next late catch still before',
  count: 'train bus flight ride many | all left still me',
  which: 'train ride bus flight | + @ night phone next catch day',
  sleep: 'sleep night | @ desk late paid book way whereis price money near plan mine open next driver',
  desk: 'desk | @ when sleep leave arrive late before still',
  bedPhone: 'phone call | @ sleep mine open late arrive',
  people: 'phone call',
  pnr: 'pnr seat ref | + @ phone catch left need confirm waitlist book which',
  booked: 'ticket book waitlist confirm | + @ night before seat rac done still whereis see board late papers pnr',
  toBook: 'book ticket | + left still open next todo need done no',
  tatkal: 'tatkal | + @ night book open start',
  fare: 'price paid | + @ night money spend many flame local mine eat sleep',
  money: 'money left | rest before spend perday over cash all end still eat ride ticket sleep gone done',
  perday: 'perday | money spend left over eat sleep rules all still',
  spent:
    'spend paid log drop | done before rest money perday over all eat sleep ticket ride train bus flight permit week log price day end',
  where: 'where | @ arrive day next state start whereis end plan week',
  whenIn: 'day done | @ arrive comes see next start plan state',
  goOn: 'next | @ plan comes leave',
  day: 'day start days | @ clock end next',
  clock: 'clock | day',
  states: 'state | @ left done all next see still day end miss',
  home: 'home end days | leave arrive left day over still long comes way far all ride train start next',
  see: 'see sight | @ before near open do day next start',
  eat: 'eat | @ when before need near open see price ride train next comes board station',
  open: 'open | @ see sight start',
  permit: 'permit papers gate | @ need state price see start next left still done way',
  todo: 'todo | miss left still next do need done pack plan',
  pack: 'pack | need luggage',
  weather: 'weather | @ week arrive comes need night see pack',
  sun: 'sun sunset sunrise | @ see leave comes',
  offline: 'net | what no work do next',
  cash: 'cash | @ need money atm',
  net: 'net | @ phone see',
  chemist: 'chemist | @ hurt fever stomach near need open whereis ill',
  atm: 'atm | @ near need cash money open whereis',
  hospital: 'hospital | @ hurt fever stomach near need open whereis ill',
  police: 'police | @ near need whereis station',
  toilet: 'toilet | @ near need whereis station train',
  water: 'water | @ near need whereis eat station',
  numbers: 'emergency rescue police | @ help call phone need train hospital night',
  bedAt: 'address | @ sleep driver whereis way',
  bedRef: 'ref | @ sleep book pnr confirm',
  noroom: 'noroom full | @ sleep mine do see all',
  robbed: 'lost wallet | @ money cash gone nofind station all train do atm luggage',
  lostPhone: 'lost nofind | @ phone gone do train station',
  lostPapers: 'papers lost | @ gone nofind permit wallet do',
  lostTicket: 'lost nofind | + @ gone do',
  deadPhone: 'deadphone charging | phone do gone powerbank',
  blocked: 'blocked | @ do way ride bus late open',
  bandh: 'bandh | @ do ride bus train open',
  cancelled: 'cancelled | + @ cancel other next money do refund next',
  refund: 'refund cancel | + @ price money sleep cancelled late miss tatkal waitlist rules book',
  rules:
    'rules rail luggage alcohol smoke flame powerbank charging retiring complaint moveboard general fine chart rac papers | + @ catch need night waitlist board sleep seat tatkal open phone state eat no mean platform late price see money weather wallet confirm',
  news: 'live art | @ see next money eat open start end over sight state comes spend',
  words: 'say | @ mean price no water need thanks whereis',
  cannotBook: 'doit | + @ sleep eat book',
  driver: 'driver address | @ sleep ride whereis see',
  way: 'way | + @ arrive sleep home leave whereis',
  far: 'far | + @ comes local long arrive home next way sleep left still',
  wake: 'alarm | before off next leave need day',
  body: 'body rest tired | water sleep need',
}
type Id = keyof typeof WEIGHED
const RIDE_WORDS = 'ride train bus flight airport station ticket'
const TOPICS = {} as Record<Id, Topic>
for (const id of Object.keys(WEIGHED) as Id[]) {
  const [key = '', also = ''] = WEIGHED[id].replace('+', RIDE_WORDS).split('|')
  TOPICS[id] = { key: new Set(key.trim().split(' ')), also: new Set(also.trim().split(' ')), place: also.includes('@') }
}
/** ", tomorrow", "in Kochi": a question back keeps the day and the town he has already said. */
const then = (a: Ask) => (a.date && a.date !== a.t.today ? onDay(a.date, a.t.today) : '')
const there = (a: Ask) => (a.h.places[0] ? `in ${placeName(a.h.places[0])}` : '')
/** ", from Kurukshetra", "on Wed 13 Jan": a question back about a ride keeps the ride he has named. */
const thatRide = (a: Ask) => {
  const { from, to } = a.h.ends
  const r = ride.named(a) ? ride.rideFor(a) : undefined
  if (!r) return ''
  if (from) return ` from ${placeName(from)}`
  const p = to ?? a.h.places[0]
  return p ? ` to ${placeName(p)}` : a.date ? ` ${onDay(a.date, a.t.today)}` : ''
}
/** "My ticket for tomorrow", and not "my ticket tomorrow". */
const forDay = (one: string) => one.replace(/^ (?:on )?(?=today|tomorrow|yesterday|[A-Z][a-z]{2} \d)/, ' for ')
/** The plain question a topic stands for. It is what the button says, and the app must be able to answer it. */
function plain(a: Ask, id: Id): string {
  const [p] = a.h.places
  const mode = ride.nextRide(a)?.b.option.mode
  const his = ride.named(a) ? ride.rideFor(a)?.b.option.mode : mode
  const r = a.own || !his || !/train|bus|flight/.test(his) ? 'ride' : his
  const day = then(a)
  const one = thatRide(a)
  const law = LAWS.find(([i]) => a.h.ideas.has(i))?.[1]
  const say: Partial<Record<Id, string>> = {
    plan: `What is the plan for ${day.replace(/^on /, '') || 'today'}?`,
    leave: one ? `When does my ${r}${one} leave?` : `When does my next ${r} leave?`,
    beAt: 'When do I have to be at the station?',
    platform: `Where does my next ${r} leave from?`,
    arrive: p && one ? `When do I arrive in ${placeName(a.h.ends.to ?? p)}?` : 'When do I arrive?',
    off: 'Where do I get down?',
    stops: 'What is the next stop?',
    long: one ? `How long is the ride${one}?` : 'How long is the ride?',
    late: `Is my ${r} late?`,
    missed: `What if I miss my ${r}?`,
    catch: `Can I still catch my ${r}?`,
    others: `Is there ${a.h.ideas.has('earlier') ? 'an earlier' : a.h.ideas.has('after2') ? 'a later' : 'another'} ${r}${one}?`,
    count: 'How many rides are left in total?',
    which: one ? `Which ${r} do I take${one}?` : `Which ${r} do I take?`,
    // A night that is over needs no bed. After midnight "tonight" counts as the day before.
    sleep: `Where do I sleep ${there(a) || (a.date && a.date < a.t.today ? '' : day) || 'tonight'}?`,
    desk: 'When do I have to check out?',
    bedPhone: 'What is the phone number of my hotel?',
    bedAt: 'What is the address of my hotel?',
    bedRef: 'What is the booking number of my hotel?',
    people: 'Which number do I call in an emergency?',
    pnr: 'What is my PNR?',
    booked: `Is my ticket${forDay(one)} booked?`,
    toBook: 'What do I still have to book?',
    tatkal: `When does Tatkal open${one ? ` for my ${r}${one}` : ''}?`,
    fare: one ? `What does my ticket${forDay(one)} cost?` : 'What does my next ticket cost?',
    money: 'How much money is left?',
    perday: 'How much can I spend per day?',
    spent: `How much did I spend ${a.date ? day || 'today' : 'so far'}?`,
    where: day ? `Where am I ${day}?` : 'Where am I now?',
    whenIn: p ? `When am I ${there(a)}?` : 'Which day of the trip is it?',
    goOn: p ? `What comes after ${placeName(p)}?` : 'What comes next?',
    day: 'Which day of the trip is it?',
    clock: 'What time is it?',
    states: 'Which states are left?',
    home: 'When am I home?',
    see: `What can I see ${there(a) || day || 'here'}?`,
    eat: `What can I eat ${there(a) || day || 'here'}?`,
    open: 'Is it open today?',
    permit: p?.code ? `Do I need a permit for ${stateName(p.code)}?` : 'Which permits do I need?',
    todo: 'What do I still have to do?',
    pack: 'What should I pack?',
    weather: `What is the weather like ${there(a) || day || 'today'}?`,
    sun: `When does the sun ${a.h.ideas.has('sunrise') ? 'come up' : 'go down'} ${there(a) || day || 'today'}?`,
    cash: 'Do I need cash here?',
    offline: 'What works without a network?',
    net: `Is there a network ${there(a) || 'here'}?`,
    chemist: 'Where is the next chemist?',
    atm: 'Where is the next ATM?',
    hospital: 'Where is the next hospital?',
    police: 'Where is the next police station?',
    toilet: 'Where is the next toilet?',
    water: 'Where can I get drinking water?',
    numbers: 'Which number do I call in an emergency?',
    noroom: 'No hotel has a room. What now?',
    robbed: 'My wallet was stolen. What now?',
    lostPhone: 'My phone is lost. What now?',
    lostPapers: 'My ID card is lost. What now?',
    lostTicket: 'I lost my ticket. What now?',
    deadPhone: 'My phone is nearly empty. What now?',
    blocked: 'The road is blocked. What now?',
    bandh: 'There is a bandh. What now?',
    cancelled: `My ${r}${one} is cancelled. What now?`,
    refund: 'What do I get back if I cancel?',
    rules: law ?? 'Can I board with a waiting list ticket?',
    cannotBook: 'What do I still have to book?',
    driver: 'What do I show the driver?',
    way: 'How do I get to my hotel?',
    far: `How far is it to ${p ? placeName(p) : 'the next town'}?`,
    wake: 'When do I have to get up?',
    body: 'How am I doing?',
  }
  return say[id] ?? (id === 'next' ? 'What comes next?' : 'What can you do?')
}
interface Pick {
  id: Id
  say: () => Answer
  about?: Id | undefined
}
const is = (id: Id, say: () => Answer, about?: Id): Pick => ({ id, say, about: about ?? (id === 'sure' ? undefined : id) })
const ASKED: Idea[] = ['when', 'where', 'which', 'many', 'long', 'do', 'next', 'what']
const NEWS: Idea[] = ['cancelled', 'miss', 'blocked', 'lost']
/** Question words, days and manners. They say how he asks, and not what about. */
const LIGHT = new Set<Idea>(
  'noise store before when where from many which what if no past here there me today tonight now yesterday tomorrow kal hello thanks fine2 bye may can how how2 first last whereis stranger prowl lurk mine tame peril menace gloom who help day days all long do next'.split(
    ' ',
  ),
)
/** Of these, the ones that still point somewhere when nothing else does. */
const HINTS = new Set<Idea>('where night days long next do help'.split(' '))
/** One of these alone can mean many things. */
const WEAK = new Set<Idea>(
  'see open left over station call phone need still full way start end gone near water comes night done price paid book unsafe rest mean board log catch charging live'.split(
    ' ',
  ),
)
const weight = (a: Ask, i: Idea) => (LIGHT.has(i) ? 0 : WEAK.has(i) ? 1 : 2) * (a.h.faint.has(i) ? 0.5 : 1)
/**
 * Is it clear enough what he means? What speaks for this topic must weigh more than the words nobody knows,
 * and more than what speaks for another topic. A question that hangs on one weak word hangs on nothing.
 */
function clear(a: Ask, id: Id): boolean {
  if (id === 'sure' || id === 'log' || id === 'life' || id === 'page') return true
  const { key, also, place } = TOPICS[id]
  let yes = 0
  let other = 0
  for (const i of a.h.ideas) {
    if (key.has(i) || also.has(i)) yes += weight(a, i)
    else other += weight(a, i)
  }
  const named = a.h.places.filter((p) => p.name !== townsOf(a.t.pack).from).length
  if (named && place) yes++
  // Both ends of a ride: that is as good as the word "train".
  if (a.h.ends.from && a.h.ends.to && place) yes++
  if (named && !place) other += 2
  // He tells and does not ask: "the boat is rocking and the driver is drunk". Then half a guess is no answer.
  // A long sentence has more than one thing in it, and one word of it is a poor guide.
  const much = a.h.words > 9 ? 1.5 : 0
  const against = (other * 2 + a.h.odd.length + much) * (told(a.h) ? 2 : 1)
  if (against < 1) return true
  if (yes <= against) return false
  // "My hotel", and a word nobody knows: a thing and no question. Only "when" or "how much" makes one of it, or a second thing.
  // "The one of the 14th is cancelled" is news, and needs no question word.
  return !a.h.odd.length || yes > 2 || [...ASKED, ...NEWS].some((i) => a.h.ideas.has(i))
}
type Asked = NonNullable<ReturnType<typeof talk>['ask']>
/**
 * A sentence that tells and does not ask, with a word in it that nobody here knows: "the boat is sinking".
 * A timetable in reply would be a wrong guess at the worst moment.
 */
const ASKS: Idea[] = [
  'when',
  'where',
  'which',
  'what',
  'many',
  'how',
  'how2',
  'may',
  'if',
  'do',
  'next',
  'long',
  'far',
  'can',
  'need',
  'say',
  'log',
  'doit',
  'days',
  'cancelled',
  'late',
  'miss',
  'left',
]
const NAMES_MONTH =
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|जन|जान|फर|फेब|मार्च|अप्र|एप्र|मई|जून|जुल|अग|ऑग|सित|सप्ट|अक्|ऑक्|नव|नोव्ह|दिस|डिस/
const ASKING =
  /\?|^(?:h\S*w|who|why|is|are|am|do|does|did|has|have|had|will|would|can|could|should|any|was|were|show|tell|give|read|find|recommend|remind|check|open)\b|\b(?:kya|ka|ya nahi)$|\b(?:hai|ahe|aahe) (?:ya|kinva)\b|क्या|का$|है या |आहे किंवा |\b(?:ahe|aahe|ahet|aahet) ka\b|(?:आहे|आहेत) का /
const TELLING =
  /\b(?:i|i'm|im|we|he|she|they|it|is|are|was|has|someone|somebody|people|my|the|mera|meri|mere|mujhe|koi|kisi|ek|hai|hain|gaya|gayi|raha|rahi|rahe|maza|majha|mala|koni|aahe|ahe|ala|zala)\b|है|हैं|गया|गई|रहा|रही|आहे|झाल|मला|मुझे|कोई|कोणी/
/** A change has a verb of its own, also inside of a question: "can we skip Goa". */
const DOES =
  /\b(?:add|put|include|squeeze|fit|set|make it|skip|drop|remove|cut|cancel|leave out|take out|stay|extend|extra|more (?:days?|nights?)|(?:one|1|another) (?:more )?(?:day|night)|move|swap|switch|change|instead|rather|first|before|after|go|goto|take|hire|fly|end|stop|finish|undo|start|begin|postpone|shift|reverse|ruk\w*|rah\w*|rehn\w*|thamb\w*|chhod\w*|chod\w*|sod\w*|hata\w*|nikal\w*|jod\w*|daal\w*|dal\w*|tak\w*|badal\w*|badla\w*|pehle|baad|nantar|adhi|ja(?!ipur|a?t[ei]\b|isal|mmu|mnagar|mshed|balpur|landhar|gdalpur)\w*|aur|ek|don|do)\b|जोड़|जोड|डाल|टाक|हटा|निकाल|काढ|छोड़|सोड|रुक|रह|राह|थांब|बदल|पहले|बाद|आधी|नंतर|जा(?!णार)|एक|दो|दोन/
/** He wants it, and does not only speak of it. */
const WISH =
  /\b(?:kar ?(?:do|de|dena|dijiye|dijie)|put (?:me|us) on|take|hire|fly|drive|rather|prefer|instead|switch|let'?s|get (?:me|us)|want to go|i(?:'ll| will) go|go (?:to|by|there)|ja(?:u|un|na|ana|te|ate|ne|enge|unga|aunga|yenge|aych\S*|ych\S*) ?|chal(?:te|o|enge))\b|जाऊ|जाना है|जाएंगे|जायच|जाते|चलो|चलते/
const told = (h: Ask['h']) =>
  h.odd.length > 0 && h.words > 2 && !ASKS.some((x) => h.ideas.has(x)) && !ASKING.test(h.text) && TELLING.test(h.text)
/**
 * What the question is about, from what cannot wait to what can. The first line that fits.
 * Each line speaks of ideas and not of words, so it is the same in every language.
 * It does not answer yet: first it is weighed how much of the sentence speaks for it.
 */
function topic(a: Ask, has: Has, said: Asked): Pick | undefined {
  const { h, t } = a
  const rides = has('ride', 'train', 'bus', 'flight', 'airport')
  const paid = ride.kindOf(a) && !has('money', 'spend', 'paid', 'log') ? undefined : log(a, has, said)
  if (paid) return is('log', () => paid)
  // "Day 9" alone is the page of that day.
  if (h.day && a.date && h.words < 4 && h.places.length === 0) return is('sure', () => planOf(a, a.date as string), 'plan')

  // ---------- trouble ----------
  // "Scared that I sleep through my stop" is a question about the stop.
  if (has('unsafe') && !rides && !has('tame') && !has('catch', 'miss', 'late', 'off', 'alarm'))
    return is('life', () => trouble(a, 'feel-unsafe'))
  if (has('emergency') && has('rail', 'train', 'complaint') && /help ?line|हेल्प ?ला/.test(h.text) && !has('police', 'hospital', 'rescue'))
    return is('sure', () => rule(['helpline-139', 'rail-madad']), 'rules')
  if (
    has('emergency') ||
    (has('rescue') && !rides && !has('ticket', 'sleep', 'money', 'plan', 'permit', 'phone')) ||
    (has('police') && !has('near', 'where', 'station'))
  )
    return is('life', () => (has('rescue') && has('need', 'call', 'help') ? danger(a) : numbers(a, has)))
  // A doctor on the train: the railway sends one to the next station.
  if (has('hospital') && (rides || ride.aboard(a)?.option?.mode === 'train') && !has('near', 'lost'))
    return is('life', () => numbers(a, has))
  if (has('hospital') && !has('near', 'where') && has('need', 'call', 'help')) return is('life', () => danger(a))
  if (has('astray')) return is('life', () => wayBack(a))
  if (has('noroom') || (has('full') && has('sleep')))
    return is(has('full') && /\b(?:hotel|room)|होटल|हॉटेल|रूम/.test(h.text) ? 'sure' : 'noroom', () => noRoom(a), 'noroom')
  const ill = health(has)
  // "I am sleepy, when must I get up": that is no illness, and he wants to know something else.
  const only =
    ill !== 'exhausted' || !has('miss', 'catch', 'when', 'which', 'many', 'alarm', 'plan', 'todo', 'see', 'eat', 'way', 'station')
  // "Sleepy, when must I wake up for my station": that is where he gets out.
  if (ill === 'exhausted' && has('alarm') && has('station') && ride.aboard(a)) return is('sure', () => ride.off(a), 'off')
  if (ill && only && !has('near') && !(has('sleep') && has('phone', 'call'))) return is('page', () => trouble(a, ill))
  // "My card is at home, will a photo do": the rule, and not the page about lost papers.
  if (has('papers') && has('may', 'rules') && !has('flight') && /photo|copy|xerox|digital|scan|फोटो|झेरॉक्स/.test(h.text))
    return is('sure', () => rule(['valid-id']), 'rules')
  // "A cheap room in X", and the plan has no bed with a price there.
  if (CHEAP.test(h.text) && !rides && !has('cancel', 'refund') && (a.own || h.places.some((p) => !daysIn(t, p).length)))
    return is('sure', () => cheapBed(a), 'sleep')
  // "Is there a train from here to X": the one the plan has in a week, from another town, is no answer.
  const start = here(a)
  if (
    rides &&
    FROM_HERE.test(h.text) &&
    h.places.length === 1 &&
    start &&
    !start.riding &&
    !same(h.places[0] as Place, start) &&
    !has('miss', 'late', 'cancelled', 'cancel', 'refund', 'ticket', 'pnr', 'seat', 'far', 'price') &&
    !ride.startsIn(a, h.places[0] as Place, start)
  )
    return is('sure', () => fromHere(a, start.name, h.places[0] as Place), 'which')
  // Both ends are said, and the plan has no such ride.
  if (rides && h.ends.from && h.ends.to && !ride.rideFor(a) && !has('refund', 'cancel', 'miss', 'cancelled'))
    return is('sure', () => ride.noRide(a), 'which')
  // "Does any of my trains pass through Hampi"
  if (
    rides &&
    h.places.length &&
    /\b(?:pass(?:es|ing)? (?:through|by)|go(?:es)? through|via|hote hue|hokar|stops? (?:at|in))\b|होते हुए|होकर/.test(h.text) &&
    !ride.rideFor(a)
  )
    return is('sure', () => ride.noRide(a), 'which')
  if (has('lost') || (has('nofind', 'gone') && has('phone', 'money', 'cash', 'wallet', 'papers', 'permit', 'ticket') && !has('sleep'))) {
    if (has('ticket') && !has('train')) return is('sure', () => lostTicket(a), 'lostTicket')
    if (has('papers', 'permit')) return is('page', () => trouble(a, 'lost-papers'))
    if (has('phone')) return is('page', () => trouble(a, 'lost-phone'))
    if (has('wallet', 'money', 'cash', 'luggage')) return is('page', () => trouble(a, 'robbed-or-lost-wallet'))
    if (!has('day')) return is('robbed', () => trouble(a, 'robbed-or-lost-wallet'))
  }
  if (has('deadphone')) return is('deadPhone', () => trouble(a, 'dead-phone'))
  if ((has('blocked') || ROAD_SHUT.test(h.text)) && !has('miss') && !(has('leave', 'when') && !told(h)))
    return is(ROAD_SHUT.test(h.text) ? 'sure' : 'blocked', () => shut(a, 'road-blocked'), 'blocked')
  if (has('bandh')) return is(rides ? 'sure' : 'bandh', () => shut(a, 'bandh-curfew'), 'bandh')

  // ---------- rules and papers ----------
  // "Is the water safe", "who built this fort": nothing about it is saved, and a guess could hurt.
  if (has('safe', 'trivia')) return undefined
  if (has('live') && !rides) return is('news', noNews)
  if (has('say')) return is('words', () => noWords(a))
  if (has('doit') && (rides || has('sleep', 'eat', 'ticket'))) return is('cannotBook', () => cannotBook(has))
  // At the gate of such a state "my papers" are the permit.
  // "The pass for Mizoram", "they said no to my Nagaland form": the state says which paper that is.
  if (
    !has('permit') &&
    h.places.some((p) => p.code && PERMIT[p.code] !== undefined) &&
    (PASS.test(h.text) || (FORM.test(h.text) && (REFUSED.test(h.text) || LATE.test(h.text))))
  )
    return is('sure', () => permit(a, has), 'permit')
  // He had it, and it is not with him any more.
  if (has('permit') && GONE.test(h.text)) return is('page', () => trouble(a, 'lost-papers'))
  // A town that asks for no permit beside the word "permit": then the sentence is about more than that.
  const plainState = !h.places.length || h.places.some((p) => p.code && PERMIT[p.code] !== undefined) || NEEDS.test(h.text)
  if (has('permit') || (has('papers', 'need', 'gate') && h.places.some((p) => p.code && PERMIT[p.code] !== undefined)))
    // Few words are as plain as this one. With a ride in the same sentence it may still be about the ride.
    return is(
      has('permit') && ((!rides && !has('ticket') && plainState) || REFUSED.test(h.text) || LATE.test(h.text) || WITHOUT.test(h.text))
        ? 'sure'
        : 'permit',
      () => permit(a, has),
      'permit',
    )
  if (
    has('refund') ||
    (has('cancel') &&
      (has('ticket', 'money', 'rules', 'if', 'sleep', 'price') || rides) &&
      !has('cancelled') &&
      !(ride.kindOf(a) && h.words < 4))
  )
    return is(has('refund') && has('bus', 'flight') ? 'sure' : 'refund', () => refund(a, has), 'refund')
  // "90007 cancel", and not a word more, is what the board says.
  if (has('cancelled') || (has('cancel') && ride.kindOf(a) && h.words < 4)) return is('cancelled', () => cancelled(a, has))
  // Somebody sits in his seat: the railway has a number for that.
  if (
    has('complaint') &&
    (/seat|berth|सीट|बर्थ/.test(h.text) ||
      (ride.aboard(a)?.option?.mode === 'train' && /complain|shikayat|takrar|शिकायत|तक्रार|gand[aei]|गंद|घाण|ghaan|dirty/.test(h.text)))
  )
    return is('sure', () => rule(['rail-madad', 'helpline-139']), 'rules')
  if (has('luggage') && !has('lost', 'store', 'powerbank', 'near') && (has('flight', 'airport') || AIRLINE.test(h.text)))
    return is('sure', () => airLuggage(a), 'rules')
  const law = has('perday') ? undefined : lawOf(has, rides)
  // "Can I take an earlier train" asks for a train, and for no rule.
  if (has('earlier', 'after2') && rides && !has('ticket', 'refund')) return is('others', () => ride.others(a))
  // "The Goa train says waiting: Tatkal now, or wait for the chart?" His ticket first, and it names the hour of the chart.
  if (has('waitlist') && has('chart') && (rides || h.places.length || a.date)) return is('sure', () => ride.isBooked(a), 'booked')
  if (law) return is('rules', () => (law.length ? rule(law) : noRule(a, has)))

  // ---------- what the phone can work out ----------
  if (has('sunrise', 'sunset') || (has('sun') && has('when'))) return is('sun', () => sun(a, has))
  if (has('weather')) return is(!rides && WEATHER.test(h.text) ? 'sure' : 'weather', () => weather(a), 'weather')
  const near = nearKind(has)
  if (near) return is(near[0] as Id, () => nearest(a, near))

  // ---------- tickets ----------
  if (has('ref') && has('sleep')) return is('bedRef', () => sleep(a, has))
  if (rides && has('many') && has('all', 'left', 'still') && !has('money', 'spend', 'price', 'paid', 'ticket', 'seat'))
    return is('count', () => count(a))
  if (has('tatkal')) return is('tatkal', () => ride.tatkal(a))
  if (has('ref', 'pnr') && (has('desk') || /\b(?:desk|reception)\b|रिसेप्शन/.test(h.text)) && !rides)
    return is('sure', () => sleep(a, (...x) => x.includes('ref') || has(...x)), 'bedRef')
  if (has('pnr') || (has('seat') && !has('waitlist', 'confirm')) || (has('ref') && rides && !has('sleep')))
    return is('pnr', () => (has('left') || (has('seat') && has('catch')) ? seats(a) : ride.pnr(a)))
  if (has('book') && has('left', 'still', 'what', 'next', 'todo', 'many', 'which') && !has('sleep', 'night', 'tonight'))
    return is('toBook', () => toBook(a))
  if (
    has('waitlist') ||
    (has('confirm') && !(rides && has('when') && !has('ticket', 'seat', 'book'))) ||
    ((has('ticket') || (has('book') && (rides || !h.odd.length))) &&
      !has('sleep', 'night', 'tonight', 'when', 'price', 'paid', 'left', 'still', 'many') &&
      !(has('open') && has('book')))
  )
    return is('booked', () => ride.isBooked(a))
  // "What time is my flight, on the ticket": the hour, and not the paper.
  if (has('ticket') && rides && has('when') && !has('book', 'left', 'still', 'open', 'price', 'paid'))
    return is('leave', () => ride.leave(a))
  if (has('ticket') && has('price', 'paid', 'many')) return is('fare', () => ride.fare(a))
  if (has('ticket', 'book') && has('left', 'still', 'when', 'open') && !has('sleep', 'night', 'tonight'))
    return is('toBook', () => toBook(a))

  // ---------- money, before "left" and "day" mean something else ----------
  if (has('drop') && has('spend', 'log', 'paid', 'money')) return is('spent', wrongSum)
  if (has('days') && !h.places.length && !has('money', 'spend')) return is('home', () => home(a))
  // "Hotel ka paisa kitna" asks for a price. What is left of his own money is another question.
  const price = has('money') && has('sleep') && !has('left', 'spend', 'all', 'perday')
  if (
    (has('spend', 'money', 'perday') && !price) ||
    (has('cash') && has('left')) ||
    (has('price', 'many') && has('all') && !rides && !has('state', 'day', 'days')) ||
    (has('log') && has('past', 'eat', 'sleep')) ||
    (has('over') && !has('end')) ||
    (has('left') && has('many') && !rides && !has('state', 'day', 'when', 'far', 'long', 'plan'))
  )
    return is((has('spend') && !has('left', 'may')) || (has('log') && !has('money')) ? 'spent' : has('perday') ? 'perday' : 'money', () =>
      money(a, has),
    )

  // "When do we reach Raipur, I still have to check in": first when, and the bed can wait.
  if (has('arrive') && has('when') && h.places.length && !has('address', 'phone', 'late', 'earlier', 'after2', 'other'))
    return is('arrive', () => (rides ? ride.arrive(a) : whenIn(a)))

  // ---------- the bed ----------
  // "My stop is which one, I am scared that I sleep through it"
  if (has('off') && has('which', 'where', 'when') && ride.aboard(a)) return is('off', () => ride.off(a))
  if (has('address') && (has('sleep') || Boolean(bedOf(a)?.address))) return is('bedAt', () => sleep(a, has))
  if (has('desk') && !has('flight', 'airport', 'book') && !(has('arrive') && has('when') && h.places.length))
    return is('desk', () => desk(a))
  if (has('sleep') && has('late') && !has('where', 'which') && !has('phone')) return is('sleep', () => lateBed(a))
  if (has('sleep') && has('paid') && !has('many', 'price', 'what')) return is('sleep', () => paidBed(a))
  // "When do I go from the hotel tomorrow": the way to the train.
  if (has('leave') && has('when') && has('sleep') && !has('where', 'phone', 'price')) return is('beAt', () => ride.beAt(a))
  if (has('sleep') || (has('phone', 'call', 'book') && has('night', 'tonight')))
    return is(has('phone', 'call') ? 'bedPhone' : 'sleep', () =>
      // "And after this hotel?" is the night after this one.
      sleep(has('next') && has('sleep') && !a.date && !h.places.length ? { ...a, date: addDays(nightDate(t.now), 1) } : a, has),
    )
  // "The number" of a train is no telephone.
  if (has('platform') && !has('call')) return is('platform', () => ride.from(a))
  if (has('phone') && rides && !has('call')) return is('which', () => ride.which(a))
  if (has('phone', 'call')) return is('people', () => people(a))

  // ---------- the rides ----------
  if (has('earlier', 'after2', 'other') && (rides || h.places.length > 0 || has('no', 'there', 'stranger')) && !has('see', 'eat'))
    return is('others', () => ride.others(a))
  if (has('state') && !has('permit')) return is('states', () => states(a, has))
  if (has('home', 'end') && !has('call')) return is('home', () => home(a))
  // On board "the station" is the one where he gets out, and the alarm is for that.
  if (ride.aboard(a) ? has('alarm') || (has('station') && has('comes', 'when')) : false) return is('off', () => ride.off(a))
  if (has('alarm')) return is('wake', () => wake(a))
  if (
    has('station', 'airport') &&
    has('when', 'clock', 'arrive', 'leave', 'comes', 'now') &&
    !has('where', 'near') &&
    !h.places.length &&
    !ride.aboard(a)
  )
    return is('beAt', () => ride.beAt(a))
  if (has('platform', 'from') || (has('station') && has('which') && !h.places.length)) return is('platform', () => ride.from(a))
  if (has('stops')) return is('stops', () => ride.stops(a))
  if (has('off')) return is('off', () => ride.off(a))
  // "Is my train gone" before its hour: no, by the plan.
  if (has('miss') || (has('gone') && ride.aboard(a))) return is('missed', () => ride.missed(a))
  // "My bus has gone, I am still here" is no question about its hour.
  if (has('gone') && rides && !ASKING.test(h.text) && !has('when', 'where', 'which', 'what', 'if') && !ride.named(a))
    return is('missed', () => ride.missed(a))
  if (has('gone') && rides) return is('leave', () => ride.leave(a))
  if (has('catch') || (has('late') && has('me') && !rides)) return is('catch', () => ride.catchIt(a))
  if (has('late') || (has('whereis') && rides && !has('station', 'airport'))) return is('late', () => ride.isLate(a))
  if (has('price'))
    return is(has('sleep') && !rides && !has('spend', 'refund') ? 'sure' : 'fare', () =>
      rides || ride.kindOf(a) ? ride.fare(a) : priceless(a, has('mine', 'local', 'eat', 'sleep')),
    )
  if (has('open', 'see', 'may') && !rides && namesSight(a)) return is('sure', () => (has('open') ? isOpen(a) : see(a)), 'see')
  // "After lunch" is an hour, and no wish to eat.
  if (has('eat') && !(has('next') && has('do'))) return is('eat', () => (rides ? noKitchen() : eat(a)))
  if (has('open')) return is('open', () => isOpen(a))
  if (has('far', 'long', 'local') && has('station', 'airport') && !h.places.length && !ride.aboard(a)) return is('far', () => farStation(a))
  if (has('far')) return is('far', () => far(a))
  // "How long until Raipur" is a time, and no distance. Without such a ride in the plan, the map still knows how far it is.
  if (has('long'))
    return is(h.places.length && !rides ? 'far' : 'long', () => (h.places.length && !ride.rideFor(a, 'on board') ? far(a) : ride.long(a)))
  if (has('arrive') && has('where') && has('me', 'here') && !rides && !h.places.length && !a.date)
    return is('where', () => whereOn(a, t.today, false))
  if (has('arrive') && !has('way')) return is('arrive', () => (h.places.length && !rides ? whenIn(a) : ride.arrive(a)))
  if (has('way')) return is('way', () => wayTo(a, has))
  if (has('leave') || (rides && has('when', 'clock', 'next', 'comes', 'day'))) return is('leave', () => ride.leave(a))
  if (rides && has('no', 'first', 'last', 'there')) return is('others', () => ride.others(a))
  if (has('see')) return is('see', () => (h.places.length && has('when') ? whenIn(a) : see(a)))
  if (has('driver')) return is('driver', () => driver(a))
  if (has('station') && has('where', 'near')) return is('platform', () => ride.from(a))
  if (has('cash')) return is('cash', () => saved(a, 'cash'))
  if (has('net') && has('no') && has('what', 'which', 'do')) return is('offline', offline)
  if (has('net')) return is('net', () => saved(a, 'network'))

  // ---------- the day ----------
  if (has('pack'))
    return is('pack', () =>
      reply('What to carry is on your lists.', { from: phone('your lists'), acts: [open('What to carry', '/lists')] }),
    )
  if (has('todo')) return is('todo', () => todo(a))
  if (has('start') && !rides) return is('day', () => itIs(a))
  if (has('clock')) return is('clock', () => itIs(a))
  if (has('day') && !(has('where') && a.date)) return is('day', () => (h.places.length ? whenIn(a) : itIs(a)))
  // "Raipur se Panaji", and not a word more: the ride between them.
  if (h.ends.from && (h.ends.to || has('when') || h.words < 4) && !has('next', 'plan', 'before')) return is('leave', () => ride.leave(a))
  if (h.places.length && has('next')) return is('goOn', () => goOn(a))
  if (h.places.length && has('before') && has('where', 'which') && !has('see', 'eat', 'sleep', 'train', 'bus', 'flight', 'book'))
    return is('goOn', () => cameFrom(a))
  if (h.places.length && has('when')) return is('whenIn', () => whenIn(a))
  if (has('next') && has('where') && !h.places.length && !a.date) return is('next', () => next(a))
  // "Where did the 90002 take me"
  if (has('where', 'what', 'which') && ride.kindOf(a)) return is('which', () => ride.which(a))
  // "Where do I have to go today" is the ride of today.
  if (
    has('where') &&
    a.date === t.today &&
    !h.places.length &&
    /\b(?:ja+na|jaych\w*|go|going|travel)\b|जाना|जायच/.test(h.text) &&
    ride.soundOn(a, a.date).length
  )
    return is('which', () => ride.which(a))
  if (has('where')) return is('where', () => (h.places.length && !a.date ? whenIn(a) : whereOn(a, a.date ?? t.today, Boolean(a.date))))
  if (has('body', 'rest', 'tired', 'water')) return is('body', () => body(a))
  if (has('do') && !a.date) return is('next', () => next(a))
  if (has('which', 'what') && rides) return is('which', () => ride.which(a))
  if (has('next', 'do')) return is('next', () => (a.date && a.date !== t.today ? planOf(a, a.date) : next(a)))
  // "Is there something with Lucknow in the plan"
  if (has('plan') && h.places.length && !a.date) return is('whenIn', () => whenIn(a))
  if (has('plan')) return is('plan', () => planOf(a, a.date ?? t.today))
  if (h.odd.length > 1 && h.odd.length * 2 > h.words) return undefined
  if (rides) return is('leave', () => ride.leave(a))
  if (a.date && h.odd.length < 2) return is('plan', () => planOf(a, a.date as string))
  if (h.places.length && h.odd.length < 2) return is('whenIn', () => whenIn(a))
  if (has('when') && h.words < 3) return is('leave', () => ride.leave(a))
  const kind = social(a, has)
  return kind && is('sure', () => kind)
}

const list2 = (xs: (string | undefined | false | null)[]) => xs.filter((x): x is string => Boolean(x))
const sub = (a: Ask) => phone(a.own ? 'your journey' : 'your plan')
const today = (a: Ask) => a.date ?? a.t.today
const here = (a: Ask) => spotAt(a, a.t.now)
/** He sits in a ride of his own journey: then he is in no town of the plan, whatever the day says. */
const inside = (a: Ask) => (a.own ? ride.seat(a) : undefined)
/** The ride of his own journey that leaves on a day. Before it has left he is still where it starts. */
const leaving = (a: Ask, date: string) =>
  a.own ? ride.ridesOf(a).find((r) => ride.dayOf(r) === date && (date !== a.t.today || r.b.departs > a.t.now)) : undefined
const townOn = (a: Ask, src: TripDay, date: string) =>
  leaving(a, date)?.b.leg.from ?? (date === a.t.today ? here(a)?.name : undefined) ?? src.base
const codeNow = ({ t }: Ask): StateCode | undefined =>
  (t.phase === 'during' ? stateAt(t.line, t.now, t.done) : undefined) ?? (t.day?.type === 'trip' ? t.day.src.states.at(-1) : undefined)
/** The page of a day that he can open. */
const page = (src: TripDay | undefined, label = 'Open that day') => src && open(label, `/plan/${src.day}`)
const notIn = (a: Ask, p: Place): Answer => {
  const avoid = a.t.pack.advisories.find((x) => x.level === 'avoid' && x.state === p.code)
  const gone = p.whole && p.code && a.t.plan.lost.includes(p.code)
  return reply(`${p.name === p.code && p.code ? stateName(p.code) : p.name} is not in your plan${gone ? ' any more' : ''}.`, {
    more: [avoid && brief(avoid.text)],
    acts: [
      !avoid && a.t.phase !== 'after' && { label: `Put ${placeName(p)} in`, act: { do: 'change', change: [{ do: 'add', place: p.name }] } },
      online,
      open('Open the plan', '/plan'),
    ],
  })
}
const placeName = (p: Place) => (p.whole && p.code ? stateName(p.code) : p.name)
/** Everything after a broken ride hangs in the air. Said once, in front of the other lines. */
const shaky = ({ t }: Ask, date: string) => {
  const s = t.focus.stuck
  return s?.leg && date >= istDate(s.start)
    ? `${s.leg.from} to ${s.leg.to} is still open. First choose how you go on, then this is true.`
    : undefined
}

// ---------- help ----------
const health = (has: Has): string | undefined =>
  has('stomach')
    ? 'bad-stomach'
    : has('fever')
      ? 'fever'
      : has('altitude')
        ? 'altitude'
        : has('shiver')
          ? 'rain-cold'
          : has('tired')
            ? 'exhausted'
            : has('ill', 'hurt')
              ? 'ill'
              : undefined
const ring = (a: Ask) => {
  const code = codeNow(a)
  const [first] = numbersFor(code, /^ambulance/i).filter((e) => e.number !== '112')
  return { ambulance: first?.number ?? '108', local: first && first.scope !== 'national' ? first : undefined }
}
function danger(a: Ask): Answer {
  const { ambulance } = ring(a)
  const on = ride.aboard(a)
  return reply('Call 112 now. Say where you are first.', {
    more: [
      `Ambulance: ${ambulance}. If it does not connect, 112.`,
      on?.option?.mode === 'train' && 'On the train: call 139 and press 1, and tell the ticket examiner.',
      'Ask the people around you for help. Do not stay alone.',
    ],
    from: phone('the help pages'),
    acts: [
      call('Call 112', '112'),
      on?.option?.mode === 'train' ? call('Call 139, press 1', '139') : call(`Ambulance ${ambulance}`, ambulance),
      open('Open Help', '/help'),
    ],
  })
}
function numbers(a: Ask, has: Has): Answer {
  const code = codeNow(a)
  const { ambulance, local } = ring(a)
  const fire = /\bfire\b|\baag\b|आग/.test(a.h.text)
  return reply('112. It reaches police, fire and ambulance in all of India.', {
    more: [
      `Ambulance: ${ambulance}.${local && code ? ` That is the number in ${stateName(code)}.` : ''}`,
      `Police: 100, or 112.${fire ? ' Fire: 101.' : ''}`,
      'On a train or at a station: 139, then press 1.',
      'Lost, cheated or stuck: 1363, the tourist helpline.',
    ],
    from: phone('the help pages'),
    acts: [
      call('Call 112', '112'),
      has('police') ? call('Call 100, police', '100') : call(`Ambulance ${ambulance}`, ambulance),
      open('All numbers', '/help'),
    ],
  })
}
/** One page of the help, in four lines. What makes it an emergency always stands first. */
function trouble(a: Ask, id: string, also?: Button): Answer {
  const { ambulance } = ring(a)
  if (id === 'ill')
    return reply('Stop for today. Sit or lie down, and drink a little every few minutes.', {
      more: ['Hard to breathe, confused, or blood anywhere: call 112 at once.', 'Tell somebody near you, and send one message home.'],
      from: phone('the help pages'),
      acts: [also, open('Fever, stomach and more', '/help'), call(`Ambulance ${ambulance}`, ambulance)],
    })
  const x = troubleOf(id)
  const urgent = x.steps.filter((s) => /\bNOW\b|hospital now/.test(s))
  const steps = x.steps.filter((s) => !urgent.includes(s))
  const medical = urgent.length > 0
  const { from, sure } = trust(x, [], 'the help pages')
  const first = id === 'alone-and-low' ? '14416' : medical ? ambulance : (x.numbers?.find(isSaved) ?? '112')
  return reply(cap(`${steps[0]} ${steps[1] ?? ''}`.replace(/^Otherwise,? /, '')), {
    more: [urgent[0], ...steps.slice(2, 4), x.dont?.[0]],
    from,
    acts: [also, open(x.title, `/help/${id}`), call(`Call ${first}`, first), !also && first !== '112' && call('Call 112', '112')],
    sure,
  })
}
const wayBack = (a: Ask): Answer => {
  const src = srcOn(a.t, nightDate(a.t.now))
  const stay = src?.stay
  return reply('Stay where there are people and light. I can show you the way to your bed.', {
    more: [stay && `Your plan sleeps in ${stay.area}.`, src?.showDriver && `Show a driver: ${src.showDriver.local}`],
    acts: [stay && way({ name: stay.area, lat: stay.lat, lng: stay.lng }), call('Tourist helpline 1363', '1363'), call('Call 112', '112')],
  })
}
const lostTicket = (a: Ask): Answer => {
  const own = ride.pnr(a)
  const id = rules.find((r) => r.id === 'valid-id')
  return { ...own, more: [...(own.more ?? []), ...(id ? [id.rule] : [])].slice(0, 4) }
}
/** His people are on the page of his papers. No answer ever makes up a number. */
const people = (a: Ask): Answer =>
  reply('Your people and their numbers are on the page of your papers.', {
    from: phone('your papers'),
    acts: [open('Open my papers', '/papers'), a.own ? null : open('Emergency numbers', '/help')],
  })

// ---------- rules ----------
const AIRLINE =
  /\b(?:indigo|air ?india|akasa|spice ?jet|vistara|airlines?|cabin|check ?-?in bag\w*|plane|hand ?bag\w*)\b|इंडिगो|केबिन|विमान|हवाई/
/** The kilos of the railway are no answer for a flight. */
function airLuggage(a: Ask): Answer {
  const r = ride.ridesOf(a).find((x) => x.b.option.mode === 'flight' && x.b.date >= a.t.today)
  return reply('Your airline sets that limit, and it stands on your booking. None is saved here.', {
    more: ['Look for "cabin" and "check-in" on the ticket: they are two limits.', r && `Your flight: ${ride.line(a, r)}`],
    from: { kind: 'none' },
    acts: [r && open('Open the ticket', `/tickets/${r.b.leg.id}`), online],
    sure: false,
  })
}
/** The saved rules that answer this. An empty list: it is about a rule, and none is saved. */
function lawOf(has: Has, rides: boolean): string[] | undefined {
  const asks = has('rules', 'may', 'if', 'what', 'many', 'need', 'no') || rides
  const air = has('flight', 'airport')
  if (has('alcohol') && !has('water')) return []
  if (has('powerbank')) return [air ? 'power-bank-air' : 'night-charging']
  if (has('store') && has('luggage')) return []
  if (has('luggage') && !has('lost', 'near')) return ['luggage']
  if (has('flame', 'smoke') && !has('price')) return ['inflammable']
  if (has('charging')) return ['night-charging']
  if (has('retiring')) return ['retiring-room']
  if (has('complaint')) return ['rail-madad', 'helpline-139']
  if (has('rail') && has('phone', 'call')) return ['helpline-139', 'rail-madad']
  if (has('moveboard')) return ['boarding-change', 'missed-boarding']
  if (has('general')) return ['unreserved-app', 'unreserved-phone']
  if (has('fine')) return ['no-ticket-fine']
  if (has('papers') && has('sleep')) return []
  if (has('papers') && asks) return [air ? 'airport-id' : 'valid-id']
  if (has('rac') && asks) return ['rac-board']
  if (has('waitlist') && has('rules', 'may', 'board', 'if', 'mean')) return ['waitlist-board', 'rac-board']
  if (has('tatkal') && has('rules', 'mean', 'how2')) return ['tatkal-open', 'tatkal-aadhaar']
  if (has('chart')) return ['chart']
  if (has('rules')) return []
  return undefined
}
function rule(ids: string[]): Answer {
  const [x, y] = ids.flatMap((id) => rules.find((r) => r.id === id) ?? [])
  if (!x)
    return reply('I have no rule about that saved.', {
      from: { kind: 'none' },
      acts: [online, open('See the rules', '/rules')],
      sure: false,
    })
  const { from, sure, note } = ruleTrust(x)
  return reply(x.rule, {
    more: [brief(x.value ?? '', 260), y && `${y.rule} ${brief(y.value ?? '', 120)}`, note],
    from,
    acts: [open('See all rules', '/rules'), online],
    sure,
  })
}
/** What the plan itself says about it, for the state he asks about. Else it admits that nothing is saved. */
function noRule(a: Ask, has: Has): Answer {
  const { pack } = a.t
  if (has('alcohol')) {
    const codes = a.h.places.flatMap((p) => p.code ?? [])
    const code = codes[0] ?? (a.date ? srcOn(a.t, a.date)?.states.at(-1) : codeNow(a))
    const about = /alcohol|liquor|\bdry (?:day|state)|\bbeer\b|\bwine\b|prohibition/i
    const days = pages(a.t).filter((d) => code && d.src.states.includes(code))
    const said = [
      ...pack.advisories.filter((x) => x.state === code).map((x) => x.text),
      ...days.flatMap((d) => [...(d.src.risks ?? []), ...(d.src.eat ?? []).flatMap((e) => e.note ?? [])]),
      ...pack.calendar
        .filter((c) => days.some((d) => d.date === c.date) && (!c.states || c.states.includes(code ?? '')))
        .map((c) => `${c.what}. ${c.effect ?? ''}`),
    ].flatMap((s) => s.match(/[^.!?]+[.!?]?/g)?.filter((x) => about.test(x)) ?? [])
    const where = code ? stateName(code) : 'this state'
    if (said[0])
      return reply(said[0], { more: [...said.slice(1, 3), ...(code ? [`That is for ${where}.`] : [])], acts: [online], sure: false })
    return reply(`Nothing about alcohol in ${where} is saved here.`, {
      more: ['Each state has its own rule, and some forbid it. Ask your hotel before you buy or carry any.'],
      from: { kind: 'none' },
      acts: [online, open('See the rules', '/rules')],
      sure: false,
    })
  }
  return reply('I have no rule about that saved.', {
    more: ['Saved are: luggage, matches and gas, waiting list, Tatkal, refunds, ID cards, power banks.'],
    from: { kind: 'none' },
    acts: [online, open('See the rules', '/rules'), call('Ask the railway, 139', '139')],
    sure: false,
  })
}
function refund(a: Ask, has: Has): Answer {
  if (has('sleep'))
    return reply('I do not know what your hotel gives back. Ring them and ask.', {
      from: { kind: 'none' },
      acts: [...bedCall(a), online],
      sure: false,
    })
  const air = has('flight', 'airport')
  const it = ride.named(a) ? ride.rideFor(a) : ride.ofMode(a)
  const mode = air ? 'flight' : has('bus') ? 'bus' : has('train', 'tatkal', 'waitlist') || ride.kindOf(a) ? 'train' : it?.b.option.mode
  // A bus and a flight are no train, and the railway gives nothing back for them.
  if (mode && mode !== 'train') {
    // A flight that the airline has put on another day is not one he gives back, and there is no rule here for it.
    if (mode === 'flight' && MOVED.test(a.h.text))
      return reply('Ask the airline. I have no rule here about a flight that they moved.', {
        from: { kind: 'none' },
        acts: [it && open('Open the ticket', `/tickets/${it.b.leg.id}`), online],
        sure: false,
      })
    return otherRefund(mode === 'flight', has('cancelled'), it)
  }
  if (has('tatkal')) return rule(['tatkal-refund'])
  if (has('late')) return rule(['late-3h'])
  if (has('cancelled')) return rule(['train-cancelled'])
  // Missed by himself: nothing saved here says that money comes back, and the rule for two trains is no yes.
  if (has('miss')) {
    const x = rule(['missed-connection', 'late-3h'])
    return {
      ...x,
      say: 'I have no rule here that gives money back for a train you missed yourself. Two cases are different.',
      more: [x.say, ...(x.more ?? [])].slice(0, 4),
      acts: [call('Call 139', '139'), ...x.acts].slice(0, 3),
      sure: false,
    }
  }
  const r = ride.rideFor(a)
  const held = r && /booked|waitlisted/.test(r.b.status) ? r : undefined
  const x = held?.b.status === 'waitlisted' ? 'waitlist-board' : 'refund-confirmed'
  const out = rule([x, x === 'refund-confirmed' ? 'refund-stricter' : 'tatkal-waitlist'])
  return {
    ...out,
    say: x === 'refund-confirmed' ? 'The earlier you cancel, the more comes back.' : out.say,
    acts: [...(held ? [open('Open the ticket', `/tickets/${held.b.leg.id}`)] : []), ...out.acts].slice(0, 3),
  }
}
/** Asked or told: what to do is the same. The refund comes by itself, and something else goes. */
/** A ride that does not go. Named by its number, its towns or its day, it is that one and no other, and what comes before it stays. */
function cancelled(a: Ask, has: Has): Answer {
  const one = ride.rideFor(a, 'on board')
  const other = ride.ofMode(a)
  const r = one && other && one.b.option.mode !== other.b.option.mode ? other : one
  const said = ride.named(a) || (r !== undefined && r !== one)
  const back = rules.find((x) => x.id === 'train-cancelled')
  const asks = /^(is|has|was|kya|क्या)\b|\b(kya|ka)\s*\??$|क्या|का\s*\??$/.test(a.h.text)
  if (said && !r) {
    const no = ride.noRide(a)
    return asks ? no : { ...no, say: `${no.say} So nothing changes for you.` }
  }
  const train = r ? r.b.option.mode === 'train' : !has('flight', 'bus')
  const next = ride.nextRide(a)
  const before = said && r?.m && next?.m && next.m.n < r.m.n ? next : undefined
  const which = said && r ? `${plainName(r.b.option)}, ${r.b.leg.from} to ${ride.goal(r)}, ${onDay(ride.dayOf(r), a.t.today)}. ` : ''
  return reply(
    asks
      ? `I cannot see that without a network.${r ? ` In your plan is ${ride.line(a, r)}` : ''}`
      : train
        ? `${which}The whole fare comes back by itself. Now choose what else goes.`
        : `${which}${r?.b.option.mode === 'flight' || has('flight') ? 'Ring the airline, not the railway.' : 'Ring the bus company.'} Ask for another one or for the money.`,
    {
      more: [
        before && !asks && `The rides before it are not touched. Next is still: ${ride.line(a, before)}`,
        ...(r ? ride.waysFor(a, r) : []).filter((x) => /\d\d:\d\d/.test(x)).slice(0, 2),
        train && back && brief(back.value ?? ''),
      ],
      from: [sub(a), ...(train && back ? [ruleTrust(back).from] : [])],
      acts: asks
        ? [...ride.live(r?.b.option).slice(0, 2), train && open('If it is cancelled', '/help/train-cancelled')]
        : train
          ? [r && !a.own ? ride.choose(a, r) : undefined, open('What to do now', '/help/train-cancelled'), call('Call 139, press 2', '139')]
          : [
              r && !a.own ? ride.choose(a, r) : undefined,
              r?.b.option.mode === 'flight' || has('flight') ? open('What to do now', '/help/flight-cancelled') : undefined,
              r && open('Open the ticket', `/tickets/${r.b.leg.id}`),
              online,
            ],
      sure: !asks,
    },
  )
}
// ---------- permits ----------
const NEEDS =
  /\b(?:need\w*|require\w*|mandatory|chah?iye|chaiye|lagta|lagega|lagti|lagto|lagel|zaruri|jaruri|garaj|hava|havi)\b|चाहिए|चाहिये|लगता|लगेगा|लगती|लागतो|लागेल|लागतं|ज़रूरी|जरूरी|गरज|हवा|हवी/
const HAVE =
  /\b(?:go|gone|went) through\b|\bstatus\b|\bgranted\b|(?:मंजूर|मंज़ूर|स्टेटस)|\b(?:do|did|have) i (?:already |even )?(?:have|got|get|hold|apply|applied)\b|\bhave i\b|\bgot my\b|\bis my\b|\b(?:mila|mil gay\w*|bana|ban gay\w*|hai|h|ahe|aahe|aala|ala|milal\w*|kadhl\w*|aaya|aa gay\w*|ready|approved|saved|done)\b(?: \S+){0,2} ?\b(?:kya|ka|na)\b|\bmere pa+s\b|\bma[zj]h?ya ?kade\b|\b(?:where|kaha\w*|kuthe)\b.*\b(?:my|mera|maza|majha)\b|\bpermit (?:kaha|kahan|kuthe) (?:hai|h|ahe|aahe|rakh\w*|thev\w*)\b|\b(?:check|show|dikha\w*|dakhav\w*)\b|\b(?:mila|bana|aaya|aala|ala|hai|ready|ahe) (?:ki|ke|ya) (?:nahi|nhi|nahin|naahi)\b|(?:बना|मिला|आया|है|आहे|आला|मिळाला) (?:कि|की|या) (?:नहीं|नाही)|(?:आला|आली|आलं|मिळाला|मिळालं|मिळाले|झाला|तयार) का|मेरे पास|मिला क्या|मिल गया|बन गया|माझ्याकडे|मिळाल|आहे का|है क्या|है या/
const LATE =
  /\b(?:pending|delay\w*|(?:comes?|came|arrives?|is) (?:too )?late|ushira\w*|ushir|der se|not (?:yet |been )?(?:approved|come|arrived|issued|ready|received|cleared)|un ?approved|in process|under process|still waiting|no reply|stuck|atka\w*|adakl\w*)\b|\b(?:has ?n'?t|have ?n'?t|did ?n'?t|not|still|yet)\b.*\b(?:approv\w*|come|came|arriv\w*|issued|received)\b|\b(?:nahi|nahin|nhi|nai) (?:aa\w*|ay[ai]|mil\w*|ban\w*|hu[ai]|[zj]h?al\w*)\b|\b(?:aa?y[ai]|mil\w*|aal[aie]|al[aie]|ban\w*|hu[ai]|[zj]h?al\w*) (?:nahi|nahin|nhi|naahi|nai)\b|नहीं (?:आया|मिला|बना|हुआ)|(?:आला|आलं|मिळाला|मिळालं|मिळाले|झाला|झालं) नाही|पेंडिंग|अटक|अडक|उशीर|उशिर|देर से/
const REFUSED =
  /\b(?:said no|says? no|no to my|refus\w*|reject\w*|denied|deny|declin\w*|disapproved|turned (?:me )?(?:back|down|away)|nakar\w*|namanjur|na ?manzoor|radd|cancel\w*)\b|रिजेक्ट|नामंजूर|नामंज़ूर|नाकार|मना कर|रद्द|अस्वीकार/
const WITHOUT =
  /\b(?:without|w\/o|bina|binaa|bagair|shivay|vina)\b|\b(?:do ?n'?t|dont|do not) (?:have|get|hold)\b|\bno permit\b|\bpermit (?:\S+ )?(?:nahi|nhi|nahin|naahi)(?: (?:h|hai|ahe|aahe|he))?(?: |$)(?!aa|ay|mil|ban|hu|[zj]h?al|cha|lag)|बिना|बग़ैर|बगैर|शिवाय|विना|(?:परमिट|परवाना|परवानगी) (?:नहीं है|नाही(?:ये)?)/
const PASS =
  /\b(?:entry |line )?pass\b(?! (?:through|by|over|from|se|hi|me|mein|wala))|(?<!(?:के|मेरे|उसके|आस|इसके) )पास(?= (?:चाहिए|लगत|लागत|मंजूर|मंज़ूर|मिल|बन|उतर|आला|है क्या|आहे))|बिना पास/
const FORM = /\b(?:forms?|appl\w*|kagaz|kagad)\b|फॉर्म|फ़ॉर्म|अर्ज|आवेदन/
const GONE =
  /\b(?:lost|misplaced|left (?:\S+ ){0,2}permit|permit \S* ?(?:left|stolen|missing|torn|wet)|forgot(?:ten)? (?:\S+ ){0,2}permit|kho ga\w*|kho di\w*|harav\w*|bhool (?:ga\w*|aa\w*)|bhul (?:ga\w*|aa\w*)|visar\w*|chori)\b|खो ग|खो दि|हरव|भूल (?:ग|आ)|विसर|चोरी/
const UNTIL =
  /\b(?:valid\w*|expir\w*|until|till|kab tak|kitne din|how long|how many days|kiti divas|paryant|mudat)\b|कब तक|कितने दिन|किती दिवस|मुदत|वैध|पर्यंत/
const HOW =
  /\b(?:where|how|kaha|kahan|kidhar|kaise|kaisa|kuthe|kuthun|kasa|kas|kashi|apply|website|online|portal|banwa\w*|form)\b|कहाँ|कहां|कैसे|कुठे|कुठून|कसा|कसं|कशी|बनवा|काढाय/
const WHICH =
  /\b(?:which|all|how many|list|konse|kaunse|kaunsi|konsi|kaun|kin|kitne|kiti|kontya|konte|kuthe kuthe|kuthlya|kaha kaha|kahan kahan)\b.*\b(?:states?|rajy\w*|places?|permits?|jagah|thikan\w*)\b|\bpermits?\b.*\b(?:which|konse|kaunse|kin|kontya|kaha kaha)\b|किन|कौन|कोणत्या|कुठल्या|कितने राज्य|किती राज्य/

/**
 * Which of the permits, from when, and what he needs for it. Whether he HAS one is another question, and a "Yes" to the
 * first would be read as a yes to the second. So only "do I need one" is ever answered with yes or no.
 */
function permit(a: Ask, has: Has): Answer {
  const { t, h } = a
  const q = h.text
  const pages = open('Open my permits', '/permits')
  const papers = open('My papers', '/papers')
  const mine = t.pack.permits.filter((p) => p.needed && !t.plan.lost.includes(p.state))
  const entry = (p: Permit) => permitNow(t.pack, t.plan, p).entry
  const next = mine.filter((p) => (entry(p) ?? '') >= t.today).sort((x, y) => (entry(x) ?? '').localeCompare(entry(y) ?? ''))
  // "The Nagaland permit in Guwahati": of all the places he names, the one that asks for a permit.
  const codes = h.places.flatMap((p) => p.code ?? [])
  const code = codes.find((c) => PERMIT[c] !== undefined || mine.some((p) => p.state === c)) ?? codes[0]
  const needs = NEEDS.test(q)
  // "What papers do I show at the gate" asks what it takes, not where the paper lies.
  const what = has('papers') && has('what', 'which', 'need')
  const asks = needs ? undefined : REFUSED.test(q) ? 'refused' : LATE.test(q) ? 'late' : undefined
  const without = WITHOUT.test(q)
  const inside = mine.find((p) => srcOn(t, t.today)?.states.includes(p.state))
  const p = code ? t.pack.permits.find((x) => x.state === code) : (next[0] ?? inside ?? mine[0])

  if (!code && WHICH.test(q) && !asks && !without) return allPermits(a, mine)
  if (code && !p) {
    const name = stateName(code)
    const there = t.plan.states.includes(code)
    const site = PERMIT[code] ? web('Official page', PERMIT[code]) : null
    const from = phone('the list of states on this phone')
    const note = there ? 'Your plan goes there, and nothing is prepared for it.' : 'It is not in your plan, so nothing is prepared for it.'
    if (PERMIT[code] === undefined) return reply(`No, ${name} asks for none, as far as I know.`, { from, acts: [online, pages] })
    if (asks || without)
      return reply(
        without
          ? `Do not go in without it. ${name} asks visitors for an Inner Line Permit.`
          : `I have nothing saved about a late or refused permit for ${name}.`,
        {
          more: [note],
          from,
          acts: [open('Trouble with a permit', '/help/permit-problem'), site, online],
          sure: without,
        },
      )
    if (!needs && HAVE.test(q))
      return reply(`I cannot see your permit for ${name}.`, {
        more: [note],
        from: { kind: 'none' },
        acts: [papers, site, pages],
        sure: false,
      })
    return reply(`${needs ? 'Yes, ' : ''}${name} asks visitors for an Inner Line Permit.`, {
      more: [HOW.test(q) && counter(name), note],
      from,
      acts: [site, open('Trouble with a permit', '/help/permit-problem'), online],
    })
  }
  if (!p) return reply('No permit is needed on this journey, as far as I know.', { acts: [pages, online] })
  const name = stateName(p.state)
  const { from, sure, note } = trust(p, t.pack.sources, 'your plan')
  if (!p.needed)
    return reply(`No, you do not need one for ${name}.`, {
      more: [brief(p.validity ?? p.gotchas?.[0] ?? ''), note],
      from,
      acts: [pages],
      sure,
    })
  const site = p.portal ? web('Official page', p.portal) : null
  const now = permitNow(t.pack, t.plan, p)
  // He has left that state out. The steps for its permit are for nobody now. A ride that only crosses it still needs one.
  if (!now.entry && !t.plan.states.includes(p.state) && !t.line.some((m) => m.leg?.states.includes(p.state)))
    return reply(`No. ${name} is not in your plan now, so you need no permit for it.`, {
      more: ['If you put it back in, you need one before you enter.'],
      from: phone('your plan'),
      acts: [pages],
      sure: true,
    })
  const span = now.entry ? `from ${prettyDate(now.entry)}${now.leave ? ` to ${prettyDate(now.leave)}` : ''}` : undefined
  const by =
    p.applyBy &&
    (!/^\d{4}-\d\d-\d\d$/.test(p.applyBy)
      ? brief(p.applyBy)
      : p.applyBy < t.today
        ? `The day to apply was ${prettyDate(p.applyBy)}. If you have not, do it now.`
        : `Apply by ${prettyDate(p.applyBy)}.`)
  const moved =
    now.moved && !now.stillGood && p.entryOn && now.entry ? 'Your plan has moved. Look if the dates on the permit still fit.' : undefined
  const docs = p.documents?.length ? brief(`You need: ${list(p.documents.map((d) => d.replace(/\.$/, '')))}.`, 200) : undefined

  if (asks || without) {
    const way = p.ifRefusedOrLate ? brief(p.ifRefusedOrLate, 320) : undefined
    // What was saved names the days of the first plan. On another day it is only half true.
    const old =
      way && p.entryOn && now.entry && now.entry !== p.entryOn
        ? `This was written for ${prettyDate(p.entryOn)}. Your plan comes there on ${prettyDate(now.entry)}.`
        : way && datesIn(way, p.entryOn ?? t.today).some((d) => d < t.today)
          ? 'A day named there is over. Ring that office or go there now.'
          : undefined
    return reply(
      without
        ? `Do not go in without it. ${name} asks for a permit, and you can be sent back.`
        : asks === 'refused'
          ? `Do not go into ${name} without a permit.${way ? ' Here is what I saved for a refusal.' : ''}`
          : `Do not go into ${name} before it is there.${way ? ' Here is what I saved for a late one.' : ''}`,
      {
        more: [
          way ?? 'I have no steps saved for that. Ask the office that gives the permit.',
          old,
          span && `You need it ${span}.`,
          p.processing && brief(p.processing, 120),
          note,
        ],
        from,
        acts: [
          Boolean(now.entry && now.entry > t.today) && {
            label: `Leave ${name} out`,
            act: { do: 'change', change: [{ do: 'remove', place: name }] },
          },
          open('Trouble with a permit', '/help/permit-problem'),
          pages,
          site,
        ],
        sure: Boolean(way) && !old && sure,
      },
    )
  }
  if (!needs && !what && HAVE.test(q)) {
    const some = code ? [p] : next.length ? next : [p]
    const ticked = (x: Permit) => a.checks?.has(`permit.${x.state}`)
    const all = some.every(ticked)
    const one = some.length === 1
    return reply(
      all
        ? `You ticked ${one ? `the permit for ${name}` : 'all of them'} as done. The paper itself I cannot see.`
        : `I cannot see your ${one ? `permit for ${name}` : 'permits'}.`,
      {
        more: [
          ...(one
            ? [a.checks && !all ? 'It is not ticked on your list.' : undefined]
            : some.map(
                (x) =>
                  `${stateName(x.state)}: ${ticked(x) ? 'ticked as done' : 'not ticked'}${entry(x) ? `, needed from ${prettyDate(entry(x) as string)}` : ''}.`,
              )),
          a.papers?.has('Permits') ? 'Something is saved under "Permits" in your papers. Look which state it is for.' : undefined,
          one && span ? `You need it ${span}.` : undefined,
          all ? moved : by,
        ],
        from: a.checks || a.papers ? phone('your lists') : { kind: 'none' },
        acts: [papers, pages, site],
        sure: false,
      },
    )
  }
  if (DEADLINE.test(q))
    return reply(by ? `For ${name}: ${by}` : `The last day to apply for ${name} is not on the phone. Do it as early as you can.`, {
      more: [span && `You need it ${span}.`, p.processing && brief(p.processing, 120), note],
      from,
      acts: [site, pages, papers],
      sure: Boolean(by) && sure,
    })
  if (!needs && UNTIL.test(q))
    return reply(span ? `By the plan you need it ${span}. That is for ${name}.` : `Your plan does not go to ${name} now.`, {
      more: [
        p.validity && brief(p.validity, 160),
        p.coversDays ? `It is good for ${p.coversDays} days from the entry day you write.` : undefined,
        moved,
        note,
      ],
      from,
      acts: [pages, site, papers],
      sure,
    })
  if (!needs && !what && HOW.test(q))
    return reply(
      p.portal
        ? `You apply for the ${name} permit on the official page.`
        : `How to get the ${name} permit stands on the page of your permits.`,
      {
        more: [
          docs,
          by,
          p.entryPointsOnArrival && `On arrival: ${brief(p.entryPointsOnArrival, 160)}`,
          p.processing && brief(p.processing, 120),
        ],
        from,
        acts: [site, pages, papers],
        sure,
      },
    )
  const late = t.pack.days.length && now.entry && now.entry < t.today
  const fee = p.feeInr != null && (typeof p.feeInr === 'number' ? inr(p.feeInr) : p.feeInr)
  if (!needs && has('price') && fee)
    return reply(`It costs ${fee}, for ${name}.`, { more: [docs, by, note], from, acts: [pages, site, papers], sure })
  return reply(`${needs ? 'Yes, ' : ''}${name} asks for a permit${span ? `, ${span}` : ''}.`, {
    more: list2([
      docs,
      moved,
      has('when') || !docs ? by : !late && by,
      fee && has('many', 'price') ? `It costs ${fee}.` : undefined,
      p.processing && brief(p.processing, 120),
      note,
    ]),
    from,
    acts: [pages, site, papers],
    sure,
  })
}
/** When a permit has to be asked for, and not how long it is good. */
const DEADLINE =
  /\b(?:last date|dead ?line|by when|apply by|before when)\b|\b(?:kab tak|kadhi paryant|kadhiparyant|till when|until when)\b.*\b(?:ban\w*|appl\w*|kar\w*|le\w*|nikal\w*|kadh\w*)\b|आखिरी तारीख|शेवटची तारीख|कब तक.*(?:बन|कर|ले|निकाल)|(?:कधीपर्यंत|कधी पर्यंत).*(?:काढ|कर|घ्या)/
/** What the page for trouble with a permit says about one state. */
const counter = (name: string) => troubleOf('permit-problem').steps.find((x) => x.startsWith(`${name}:`))
/** All of them, also a state that asks for one and for which nobody has prepared anything. */
function allPermits(a: Ask, mine: Permit[]): Answer {
  const { t } = a
  const bare = (Object.keys(PERMIT) as StateCode[]).filter((c) => t.plan.states.includes(c) && !t.pack.permits.some((p) => p.state === c))
  const when = (c: StateCode) => pages(t).find((d) => d.src.states.includes(c))?.date
  const all = [
    ...mine.map((p) => ({
      code: p.state,
      date: permitNow(t.pack, t.plan, p).entry ?? when(p.state),
      note: a.checks?.has(`permit.${p.state}`) ? ', ticked as done' : '',
    })),
    ...bare.map((code) => ({ code, date: when(code), note: ', nothing is prepared' })),
  ].sort((x, y) => (x.date ?? '9').localeCompare(y.date ?? '9'))
  const pagesBtn = open('Open my permits', '/permits')
  if (!all.length) return reply('No permit is needed on this journey, as far as I know.', { acts: [pagesBtn, online] })
  return reply(
    `${all.length === 1 ? 'One state asks' : `${all.length} states ask`} for a permit: ${list(all.map((x) => stateName(x.code)))}.`,
    {
      more: all
        .slice(0, 4)
        .map(
          (x) =>
            `${stateName(x.code)}: ${x.date ? `${x.date < t.today ? 'was ' : ''}from ${prettyDate(x.date)}` : 'not in the plan now'}${x.note}.`,
        ),
      acts: [pagesBtn, open('My papers', '/papers'), online],
    },
  )
}

// ---------- it broke, and what it costs ----------
const COSTS =
  /\b(?:costs? me|cost (?:of|if)|(?:do|will|would|shall|could|can) i (?:lose|miss)|lose if|damage|do i still|will i still|still get|sav(?:e|es|ing)|bach\w*|vach(?:el|til|til)\w*|bekar\w*|what happens to|is (?:that|it) possible|chh?od\w* (?:diya|du|dun|doon|dete|di) to|gaya na|loss if|loss (?:of|from)|what happens if|what if|nuksan\w*|nuksaan\w*|gamav\w*|bigd\w*|affect\w*|kya (?:jayega|jaega|hoga|jata)|kay (?:hoil|hoeel|hoel|jail|jaail)|kitna (?:bhari|mehnga) padega)\b|नुकसान|नुक़सान|बेकार|बचेग|बचेंग|वाचेल|वाचतील|छोड़ (?:दूँ|दूं|दिया|दी) (?:और|तो)|क्या होगा|क्या जाएगा|क्या छूट|काय होईल|काय जाईल|काय सुट|गमाव|बिगड़/
const LONGER =
  /\b(?:stay\w*|extend|(?:one|1|two|2|a|an) (?:more|extra|another) (?:day|night)s?|another (?:day|night)|extra (?:day|night)s?|days? (?:longer|more|extra)|ek din|ek divas|do din|don divas|ruk\w*|thamb\w*)\b|रुक|थांब|एक दिन|एक दिवस|दो दिन|दोन दिवस/
const LEAVEOUT =
  /\b(?:without|nikal (?:du|dun|doon|diya|de)|gaal\w*|leave (?:\S+ ){0,3}out|leaving (?:\S+ ){0,3}out|skip\w*|drop\w*|remove|cut out|give up|chh?od\w*|sodl\w*|sodun|sodla|vagal\w*|(?:do ?n'?t|dont|not) go(?:ing)? to|nahi (?:gaya|gayi|jau\w*|jata|gelo|gele)|na jau\w*|hata\w*)\b|छोड़|छोड|सोडल|सोडून|वगळ|हटा|गाळ|निकाल (?:दूँ|दूं|दिया)|नहीं (?:गया|गई|जाऊँ|जाऊं)|नाही गेलो/
const LET_GO =
  /\b(?:chh?od ?(?:do|de|dena|dijiye|dete|dena hai)|chh?odo|hata ?(?:do|de)|nikal ?do|sod(?:un)? ?(?:de|dya|taka|deu)|vagal(?:a|un taka)|skip|drop|leave out|remove|cut)\b|छोड़ (?:दो|दें|दे)|छोड़ो|हटा (?:दो|दें)|सोडून? (?:दे|द्या|टाक)|सोड(?:ा)?(?: |$)|वगळा/
const BOTH = /\b(?:both|dono|donon|donhi|donhee)\b|दोनों|दोन्ही/
const MONEY_SAID = /\b(?:money|rupees|rs|paisa|paise|sav\w*)\b|पैसे|पैसा|रुपये|वाच|बच/
const SPLIT =
  /\bbooked\b.*\b(?:not|isn'?t|unbooked|left|missing|remaining|pending)\b|\bnot booked\b.*\bbooked\b|\b(?:kya kya|kaunsa|konsa|kya|kay kay|kay|konte|kiti|kitni|kitne)\b.*\bbook\w*\b.*\b(?:nahi|nhi|nahin|naahi|baki|baaki|bacha\w*)\b|\bkitn[aie]\b.*\b(?:pakk[aie]|confirm\w*|book\w*)\b.*\bkitn[aie]\b.*\b(?:len[aie]|baki|baaki|bach\w*|karn[aie])\b|कितन.*(?:पक्क|बुक|कन्फर्म).*कितन|किती.*(?:बुक|कन्फर्म|पक्क).*किती|क्या.*बुक.*(?:नहीं|बाकी|बचा)|काय.*बुक.*(?:नाही|बाकी|राहि)/
const LOST_ONES =
  /\b(?:lose|lost|losing|missed|missing|dropped|skipped|gone|chh?ut\w*|chh?oot\w*|sutl\w*|gamav\w*|kho (?:diy\w*|gay\w*))\b|छूट|छुट|सुटल|गमाव|खो/
const OVER =
  /\b(?:over|ended|ends|finished|khatam|khatm|khtm|lifted|called off|open again|reopened|khul ga\w*|khulla|khulli|ugh[a]?dl\w*|sampl\w*|suru [zj]h?al\w*|clear now|cleared)\b|खत्म|ख़त्म|संपल|खुल ग|उघडल|सुरू झाल/
const MOVED = /\b(?:moved|shifted|re-?scheduled?|postponed|preponed|changed|pudhe dhakal\w*)\b|बदल|पुढे ढकल/
const VEHICLE = /\b(?:jeep|sumo|cab|taxi|auto|driver|shuttle|gaa?di|van)\b|जीप|टैक्सी|टॅक्सी|गाड़ी|गाडी|ड्राइवर/
const NOT_COME =
  /\b(?:did ?n'?t|did not|never|not|has ?n'?t|have ?n'?t|is ?n'?t|wont|won'?t)(?: \S+){0,2} (?:come|came|coming|show\w*|turn\w* up|arriv\w*)\b|\bno sign of\b|\bno ?show\b|\b(?:nahi|nahin|nhi|nai) (?:aa\w*|ay[aie]+|al[aie]|aal[aie])\b|\b(?:aa?yi|aa?ya|aa?ye|aa?yee|aal[aie]|al[aie]|aalich|aalach|aa rah[aie]|yet) (?:hi |ch )?(?:nahi\w*|nahin|nhi|nai|naahi)\b|नहीं (?:आई|आयी|आया|आए|आ रह)|(?:आई|आयी|आया|आ रही|आ रहा) (?:ही )?नहीं|(?:आली|आला|आलीच|आलाच|येत) ?(?:नाही|नाहीये)/
const NOBODY =
  /\b(?:nobody|no ?one|not a (?:soul|single person)|no driver|no staff)\b(?: \S+){0,2} (?:here|come\w*|came|around|there|show\w*|at)\b|\bnobody comes\b|\bkoi (?:bhi )?(?:nahi|nhi|nahin)\b|\b(?:koni|kon|kuni)(?:ch)? (?:nahi|naahi)\w*|कोई (?:भी )?नहीं|कोणी(?:च|ही)? ?(?:नाही|नाहीये)/
const PICKUP = /\b(?:pick(?:ing|ed)?(?: \S+)? up|pickup|pick me|lene|ghyayla|ghyala|nyayla)\b|लेने|घ्यायला|न्यायला/

/** Of several towns the one that stands behind "drop" is the one that goes. */
const outPlace = (a: Ask): Place | undefined => {
  const { places, text } = a.h
  const tail = text.match(/\b(?:drop(?:ping)?|skip(?:ping)?|leav(?:e|ing)(?: out)?|remov(?:e|ing)|without)\s+(.*)$/i)?.[1]
  return (tail && places.find((p) => nameKey(tail).startsWith(nameKey(placeName(p))))) || places[0]
}
/** The towns of the plan that go when he leaves this out. A day that only brushes past a place does not hang on it. */
const stopsIn = (a: Ask, p: Place): string[] => [
  ...new Set(
    daysIn(a.t, p)
      .filter(
        (d) =>
          d.date >= a.t.today &&
          (p.whole ? d.src.states.at(-1) === p.code : same(p, { name: d.src.base, lat: d.src.stay?.lat, lng: d.src.stay?.lng })),
      )
      .map((d) => d.src.base),
  ),
]
const ROAD_SHUT =
  /\b(?:road|rasta|raasta|highway|ghat|nh ?-? ?\d+)\b(?: \S+){0,4} (?:closed|blocked|shut|bandh?|block|jam)\b|(?:रास्ता|रस्ता|रोड|सड़क|घाट) (?:\S+ )?(?:बंद|जाम|ब्लॉक)/
/** With one of these words in it, a strange name beside it changes nothing. */
const WEATHER = /\b(?:weather|forecast|temperature|mausam|havaman|hawaman)\b|मौसम|हवामान|तापमान/
const STRIKE = /\b(?:strike|hartal|hadtal|curfew|bharat bandh?|riots?)\b|हड़ताल|हरताल|कर्फ्यू|संप(?= |$)|भारत बंद/
/** A question if there is one, or if it is over. "There is a strike, what now" has one already. */
function strikeAsked(said: string, rides: boolean): boolean {
  const q = said.trim().replace(/[?.! ]+$/, '')
  if (/\bwhat (?:now|do|should|can)\b|\bkya kar\w*|\bkay kar\w*|क्या कर|काय कर/.test(q)) return false
  const asks = /^(?:is|has|are|did|will|any|kya)\b|^क्या |\b(?:kya|ka)$|(?: क्या| का)$|\b(?:is|are|will) there\b/.test(q)
  // "Bandh" alone is also "closed". It is a strike only where nothing else is named that could be closed.
  const bare =
    /^(?:(?:is|there|a|any|will|be|kya|aaj|kal|parso|parva|udya|today|tomorrow|city|sheher|the|hai|h|ahe|aahe|ka|bandh?|over|khatam|khula|sampla|hoga|asel|असेल|क्या|आज|कल|परसों|उद्या|परवा|है|आहे|होगा|का|बंद) ?)+$/.test(
      q,
    ) && /\bbandh?\b|बंद/.test(q)
  if (!asks || !(STRIKE.test(q) || bare)) return false
  return !rides || /\b(?:is|are|will) there\b|^any\b/.test(q)
}
/** Trouble that has to be heard before a wish is: "what do I lose if I stay" is no wish to stay. */
function woes(a: Ask, has: Has): { change: Change[] } | { answer: Answer; about?: Id } | undefined {
  const { h } = a
  const q = h.text
  const rides = has('ride', 'train', 'bus', 'flight') || VEHICLE.test(q)
  const permits = has('permit')
  // "Is the strike over?", "is there a strike tomorrow?" Nobody on this phone knows.
  if (strikeAsked(q, rides))
    return {
      about: 'bandh',
      answer: reply('I cannot know that here. Ask at the desk of the hotel, or a driver.', {
        more: ['Trains and flights often run all the same. 139 knows the trains.'],
        from: { kind: 'none' },
        acts: [online, call('Call 139', '139'), open('Bandh or curfew', '/help/bandh-curfew')],
        sure: false,
      }),
    }
  // "The strike is over" is no strike.
  if (
    has('bandh', 'blocked', 'open') &&
    /\b(?:bandh|strike|hartal|hadtal|curfew|road|rasta|raasta)\b|बंद|हड़ताल|संप|रास्ता|रस्ता/.test(q) &&
    OVER.test(q) &&
    !/\b(?:when|kab|kadhi|until|till|not)\b|कब|कधी/.test(q.split(OVER)[0] ?? '')
  ) {
    for (const x of ['bandh', 'blocked', 'end', 'open', 'over']) (h.ideas as Set<Idea>).delete(x)
    if (!has('when', 'where', 'which', 'what', 'late', 'if', 'see', 'many'))
      return {
        about: 'leave',
        answer: { ...ride.leave(a), more: ['Good. Then your plan goes on.', ...(ride.leave(a).more ?? [])].slice(0, 4) },
      }
    return undefined
  }
  const out = LEAVEOUT.test(q)
  const longer = LONGER.test(q)
  const p = outPlace(a)
  if (!permits && !has('ticket', 'refund', 'miss', 'sleep', 'waitlist', 'confirm') && COSTS.test(q) && (out || longer) && !(out && !p))
    return { about: 'loss', answer: loss(a, longer && !out) }
  if (!permits && has('sleep') && !has('waitlist', 'ticket', 'confirm') && longer && COSTS.test(q) && !/hotel|room|होटल|हॉटेल/.test(q))
    return { about: 'loss', answer: loss(a, true) }
  // "Mizoram chhod do" is as plain a wish as the same with the name of a town.
  if (
    p &&
    h.places.length === 1 &&
    LET_GO.test(q) &&
    !/\b(?:what|kya|kay|if|agar|can|should|when|kab)\b|क्या|काय|अगर|जर|कब/.test(q) &&
    !permits &&
    !rides
  ) {
    const towns = stopsIn(a, p)
    // Without this a town that is not in the plan would be put in.
    if (!towns.length) {
      const x = notIn(a, p)
      return { answer: { ...x, acts: x.acts.filter((b) => b.act.do !== 'change') } }
    }
    if (!p.whole) return undefined
    const place = towns.length === 1 ? towns[0] : undefined
    if (place) return { change: [{ do: 'remove', place }] }
    return {
      answer: towns.length
        ? reply(`Which one do you want to leave out? In ${placeName(p)} your plan has ${list(towns)}.`, {
            acts: towns.slice(0, 3).map((x) => ({ label: `Leave out ${x}`, act: { do: 'change', change: [{ do: 'remove', place: x }] } })),
            sure: false,
          })
        : notIn(a, p),
    }
  }
  if (SPLIT.test(q) && !permits && !has('refund') && !p) return { about: 'toBook', answer: bothLists(a) }
  if (has('state') && !permits && !p && LOST_ONES.test(q) && !has('left', 'if')) return { about: 'states', answer: lostStates(a) }
  if (permits || has('network', 'refund', 'money', 'water', 'papers', 'luggage', 'confirm', 'weather')) return undefined
  // "Bandh hai, no jeep goes": the same word is "closed", but a closed shop stops no jeep.
  if (
    /\b(?:bandh|band|strike|hartal)\b|बंद|हड़ताल|संप/.test(q) &&
    (rides || VEHICLE.test(q)) &&
    /\b(?:nahi|nhi|no|not|nahin|naahi)\b|नहीं|नाही/.test(q) &&
    !has('blocked', 'money', 'phone')
  )
    return { about: 'bandh', answer: shut(a, 'bandh-curfew') }
  const none = NOBODY.test(q)
  const absent = NOT_COME.test(q)
  if (/\b(?:hotel|lodge|hostel|guest ?house)\b|होटल|हॉटेल/.test(q) && /\b(?:locked|lock|tala|taala|kulup)\b|ताला|कुलूप/.test(q))
    return { about: 'noshow', answer: lockedOut(a) }
  // "The conductor says it goes no further."
  if (
    rides &&
    /\b(?:bola|bole|says?|said|mhan\w*)\b|बोल|म्हण/.test(q) &&
    /\b(?:nahi ja\w*|aage nahi|not go\w*|no further|(?:jaa?nar|jaat?) nahi)\b|नहीं जा|आगे नहीं|जाणार नाही/.test(q)
  )
    return { about: 'noshow', answer: ride.noShow(a) }
  if (!none && !absent) return undefined
  if (PICKUP.test(q)) return { about: 'noshow', answer: noPickup(a) }
  if (none && /\b(?:hotel|reception|desk|lodge|hostel|homestay|guest ?house|darvaja|darwaza|gate|door)\b|होटल|हॉटेल|रिसेप्शन|दरवाज/.test(q))
    return { about: 'noshow', answer: lockedOut(a) }
  if (has('sleep')) return { about: 'noroom', answer: noRoom(a) }
  if ((absent && rides) || (none && (rides || has('station') || h.words < 6))) return { about: 'noshow', answer: ride.noShow(a) }
  return undefined
}
/** The page for the night, and the rooms around him: the map knows more of them than this phone. */
function noRoom(a: Ask): Answer {
  const town = here(a)?.name ?? srcOn(a.t, nightDate(a.t.now))?.base
  const bed = bedOf(a)
  const rooms = town ? way({ name: `hotels near ${town}` }, `Rooms near ${town}`) : undefined
  const hour = istTime(a.t.now)
  // By day there are other rooms, and nobody has to sit in a station.
  if (hour >= '06:00' && hour < '18:00')
    return reply('Take another room near here. Ring two or three, and ask the price and if a room is free now.', {
      more: [
        bed?.name &&
          `Is it ${bed.name} that says no, and you have booked? Show the booking${bed.ref ? `, ${bed.ref}` : ''}, and call the site you booked on while you stand there.`,
        'See the room before you pay.',
        'Still none by the evening? Then ask me again.',
      ],
      from: phone('everyday knowledge'),
      acts: [rooms, open('No room at night', '/help/no-room-midnight'), online],
      sure: false,
    })
  const x = trouble(a, 'no-room-midnight', rooms)
  return bed?.name
    ? {
        ...x,
        more: [
          `A bed is saved for tonight: ${bed.name}${bed.ref ? `, ${bed.ref}` : ''}. Is that the one that says no? Then look for another.`,
          ...(x.more ?? []),
        ].slice(0, 4),
      }
    : x
}
/** "The gate of the hotel is closed and nobody wakes up." */
const SHUT_OUT =
  /(?=.*(?:\b(?:hotel|lodge|hostel|guest ?house|homestay|reception)\b|होटल|हॉटेल|लॉज|रिसेप्शन))(?=.*(?:\b(?:gate|door|darwa[zj]a|darva[zj]a|entrance|reception|shutter)\b|गेट|दरवाज|शटर|रिसेप्शन))(?=.*(?:\b(?:band|bandh|closed|locked|shut|nobody|no ?one|not open\w*|nahi (?:khol|khul|ugha)\w*|ughdat nahi)\b|\b(?:koi|koni) .*\b(?:nahi|nahin|nhi|naahi)\b|बंद|(?:कोई|कोणी) .*(?:नहीं|नाही)|नहीं खोल|नहीं खुल|उघडत नाही))/
/** Somebody is at his door. That is the other way round. */
const AT_MY_DOOR =
  /\b(?:knock\w*|bang\w*|khat ?khat\w*|thok\w*|peet\w*|break\w*|tod\w*|inside|andar|ghus\w*|aat|follow\w*|peech\w*|drunk|sharab\w*|scared|afraid|dar|bhiti)\b|खटखट|ठोक|पीट|तोड़|तोड|अंदर|घुस|आत|पीछा|शराब|दारू|डर|भीती/
/** He stands before the door of his hotel. The first thing is its own number. */
function lockedOut(a: Ask): Answer {
  const bed = bedOf(a)
  const x = noRoom(a)
  const unsafe = call('Call 112', '112')
  return reply(
    bed?.phone ? `Ring ${bed.name}. The number is saved.` : 'I have no number of the hotel. Look on your booking, and ring them.',
    {
      more: [
        bed?.ref && `Your booking: ${bed.ref}.`,
        'Press the bell and knock at the window of the desk. Somebody often sleeps behind it.',
        'Nobody opens? Go where there are people and light, like the waiting room of the station. Do not stay in the street.',
        'You do not feel safe there: call 112.',
      ],
      from: sub(a),
      acts: [...bedCall(a).slice(0, 1), ...x.acts.slice(0, 1), unsafe],
      sure: false,
    },
  )
}
function noPickup(a: Ask): Answer {
  const src = srcOn(a.t, nightDate(a.t.now))
  const bed = bedOf(a)
  const stay = src?.stay
  return reply(
    bed?.phone
      ? `Ring ${bed.name} and ask. Wait inside, where there are people and light.`
      : 'Wait inside, where there are people and light. I know of nobody who was to pick you up.',
    {
      more: [
        stay && `Your bed tonight is in ${stay.area}.`,
        src?.showDriver && `Show a driver: ${src.showDriver.local}`,
        'Take a prepaid cab or one you booked, and no stranger.',
      ],
      from: sub(a),
      acts: [
        ...bedCall(a),
        stay && way({ name: bed?.name || stay.area, lat: stay.lat, lng: stay.lng }),
        call('Tourist helpline 1363', '1363'),
      ],
      sure: false,
    },
  )
}
/** The page for it, and what else still goes today. */
function shut(a: Ask, id: 'road-blocked' | 'bandh-curfew'): Answer {
  const { more, act } = ride.wayOut(a)
  const x = trouble(a, id, act)
  return { ...x, more: [...more.filter((s): s is string => Boolean(s)), ...(x.more ?? [])].slice(0, 4) }
}
/** What one more day, or a place less, does to the rest. The change is worked out to the end, and nothing of it is written. */
function loss(a: Ask, stay: boolean): Answer {
  const { t, h } = a
  const p = outPlace(a)
  const all = BOTH.test(h.text) && !stay ? h.places : p ? [p] : []
  const towns = [...new Set(all.flatMap((x) => stopsIn(a, x)))]
  if (p && !towns.length) return notIn(a, p)
  const by = /\b(?:two|2|(?:do|don) (?:din|divas|raat|ratri))\b|दो (?:दिन|रात)|दोन/.test(h.text) ? 2 : 1
  const change: Change[] = stay
    ? [{ do: 'stay', by, ...(towns.length ? { place: towns.at(-1) as string } : {}) }]
    : towns.map((place) => ({ do: 'remove' as const, place }))
  const look: Button = { label: 'Look at it on the map', act: { do: 'change', change } }
  const unknown = reply('I cannot work that out here. The map shows it, and nothing is saved before you say so.', {
    acts: [look, open('Open the plan', '/plan')],
    sure: false,
  })
  if (a.own || t.phase !== 'during') return unknown
  try {
    const c = chainOf(t)
    const { knots, booked } = knotsOf(c, t.pack, t.bookings, t.beds)
    const th = threadOfTrip(t, c, knots)
    const run = (released: ReadonlySet<string>) => previewTrip(t, c, th, change, booked, released, t.tickets, '')
    let x = run(new Set())
    const torn = x.laid.broken.map((b) => b.knot)
    if (torn.length) x = run(new Set(torn.map((k) => k.id)))
    if (x.laid.cannot || !x.sewn) return { ...unknown, say: x.laid.cannot ?? unknown.say }
    const plan = buildPlan(x.sewn.pack, x.sewn.ops)
    const gone = t.plan.states.filter((s) => !plan.states.includes(s))
    const end = x.moves.end
    const what = stay
      ? `${by === 1 ? 'One more day' : 'Two more days'}${p ? ` in ${placeName(p)}` : ''}`
      : `Without ${list(all.map(placeName))}`
    return reply(
      gone.length
        ? `${what}${stay ? (by === 1 ? ' costs you' : ' cost you') : ' you lose'} ${gone.length === 1 ? 'one state' : `${gone.length} states`}: ${list(gone.map(stateName))}.`
        : `${what}${stay ? (by === 1 ? ' costs' : ' cost') : ''}${stay ? ' you no state.' : ' you lose no state.'}`,
      {
        more: [
          torn.length
            ? `${torn.length === 1 ? 'One booking does' : `${torn.length} bookings do`} not fit any more: ${list(torn.slice(0, 3).map((k) => k.say))}.`
            : 'No booking is touched.',
          end.was !== end.now ? `You are home on ${prettyDate(end.now)}, not on ${prettyDate(end.was)}.` : undefined,
          MONEY_SAID.test(h.text) ? 'How much money that is, I do not know.' : undefined,
          ...x.told.slice(0, 2),
        ],
        from: sub(a),
        acts: [look, open('Open the plan', '/plan')],
      },
    )
  } catch {
    return unknown
  }
}
function bothLists(a: Ask): Answer {
  const { t } = a
  const ahead = t.bookings.filter((b) => b.date >= t.today && (!b.departs || b.departs > t.now || b.date > t.today))
  const say = (b: (typeof ahead)[number]) => `${b.leg.to}, ${prettyDate(b.date)}`
  const some = (bs: typeof ahead) => bs.slice(0, 3).map(say).join('; ') + (bs.length > 3 ? `; and ${bs.length - 3} more` : '')
  const yes = ahead.filter((b) => b.status === 'booked' && !b.wrongDay)
  const wait = ahead.filter((b) => b.status === 'waitlisted' && !b.wrongDay)
  const no = ride
    .openSeats(a)
    .map((r) => r.b)
    .filter((b) => !yes.includes(b) && !wait.includes(b))
  const beds = pages(t).filter((d) => {
    const bed = t.beds.get(d.src.day)
    return d.date >= t.today && bed?.name && (!bed.date || bed.date === d.date)
  })
  return reply(`${yes.length} ${yes.length === 1 ? 'ride is' : 'rides are'} booked, ${no.length} ${no.length === 1 ? 'is' : 'are'} not.`, {
    more: [
      yes.length ? `Booked: to ${some(yes)}.` : undefined,
      wait.length ? `On the waiting list: to ${some(wait)}.` : undefined,
      no.length ? `No ticket yet: to ${some(no)}.` : undefined,
      beds.length
        ? `Beds saved: ${beds
            .slice(0, 3)
            .map((d) => `${d.src.base}, ${prettyDate(d.date)}`)
            .join('; ')}.`
        : 'No bed is saved.',
    ],
    acts: [open('See all tickets', '/tickets'), no[0] && open('Open the next one to book', `/tickets/${no[0].leg.id}`)],
  })
}
function lostStates(a: Ask): Answer {
  const { plan } = a.t
  const acts = [open('See the map', '/map'), open('Open the plan', '/plan')]
  const gone = plan.lost
  const short = plan.short.filter((s) => !gone.includes(s))
  const more = [
    short.length ? `Too short there to count: ${list(short.map(stateName))}.` : undefined,
    `${plan.states.length} states are still in the plan or done.`,
  ]
  return reply(
    gone.length
      ? `${gone.length === 1 ? 'One state is' : `${gone.length} states are`} out of the plan: ${list(gone.map(stateName))}.`
      : short.length
        ? `You only pass through ${list(short.map(stateName))}, so ${short.length === 1 ? 'it does' : 'they do'} not count.`
        : 'None. Your plan still goes to every one of them.',
    {
      more: gone.length ? more : more.slice(1),
      acts,
    },
  )
}
/** A bus company and an airline have their own rules. What the railway does is no answer here. */
function otherRefund(air: boolean, cancelled: boolean, r: ReturnType<typeof ride.rideFor>): Answer {
  const page = r && open('Open the ticket', `/tickets/${r.b.leg.id}`)
  if (!air)
    return reply('The bus company decides that, not the railway. Ask where you bought the ticket.', {
      more: ['Did the bus not go? Ask for the whole fare. Keep the ticket, and write down the hour.', 'I have no rule about buses saved.'],
      from: { kind: 'none' },
      acts: [page, online],
      sure: false,
    })
  const x = rule(cancelled ? ['cancel-compensation', 'delay-care'] : ['free-cancel-48h', 'no-show-taxes'])
  return {
    ...x,
    say: cancelled
      ? 'The airline owes you the money or another flight. Ask the airline, not the railway.'
      : `The airline decides that, not the railway. ${x.say}`,
    more: cancelled ? [x.say, ...(x.more ?? [])].slice(0, 4) : (x.more ?? []),
    acts: [page, ...x.acts].filter((b): b is Button => Boolean(b)).slice(0, 3),
  }
}
// ---------- one sight, by its name ----------
/** Words of the sentence that mean nothing here: they may be the name of something. */
const nameWords = (a: Ask) => {
  const towns = a.h.places.flatMap((p) => `${nameKey(p.name)} ${nameKey(placeName(p))}`.split(' '))
  return nameKey(a.h.text)
    .split(' ')
    .filter((w) => w.length > 2 && !/\d/.test(w) && !ordinary(w) && !towns.includes(w) && !COMMON.test(w))
}
/** "Fort" and "temple" are in the name of half of all sights, and tell nothing about which one he means. */
const COMMON =
  /^(?:instead|possible|time|timings?|visit|sights?|places?|things?|dekh\w*|sak\w*|shak\w*|bagh\w*|khul\w*|ughad\w*|forts?|temples?|lake|museum|memorial|park|palace|falls|waterfall|beach|mandir|masjid|church|kila|qila|killa|point|garden|caves?|view|junction|station|market|bazaa?r|old|new|road|city)$/
let sights: Sight[] | undefined
/** Every sight around the gate of a state. Worked out once. */
const allSights = () => {
  sights ??= CODES.flatMap((c) => sightsNear(gateOf(c), 30))
  return sights
}
/** All that is left of his words is the name of one sight: then there is nothing to ask back. */
const namesSight = (a: Ask) => sightIn(a) !== undefined
const sightIn = (a: Ask): string | undefined => {
  const text = ` ${nameKey(a.h.text)} `
  const words = nameWords(a)
  const all = [
    ...allSights().map((s) => s.name),
    ...a.t.pack.days.flatMap((d) => d.timeline.flatMap((x) => (x.kind === 'see' && x.place ? [x.place] : []))),
  ]
  return all.find((name) => {
    const key = nameKey(name)
    const own = key.split(' ').filter((w) => w.length > 3 && !COMMON.test(w) && !ordinary(w))
    return (
      (key.includes(' ') && text.includes(` ${key} `) && !COMMON.test(key.split(' ')[0] ?? '')) ||
      (own.length > 0 && own.every((w) => words.includes(w)))
    )
  })
}
/** He asks for one sight by its name. Another one is no answer, and "there" has to be where he is on that day. */
function theSight(a: Ask): Answer | undefined {
  const { t, h } = a
  const sight = sightIn(a)
  const words = sight ? nameKey(sight).split(' ') : nameWords(a)
  if (!words.length) return undefined
  const score = (name: string) => {
    const has = nameKey(name).split(' ')
    return words.filter((w) => has.includes(w)).length
  }
  const date = today(a)
  const items = pages(t).flatMap((d) => d.src.timeline.filter((x) => x.kind === 'see').map((x) => ({ x, d })))
  const inPlan = items
    .map((i) => ({ ...i, n: score(i.x.place ?? '') }))
    .filter((i) => i.n > 0)
    .sort((x, y) => y.n - x.n || Number(y.d.date === date) - Number(x.d.date === date))[0]
  const other = allSights()
    .map((s) => ({ s, n: score(s.name) }))
    .filter((s) => s.n > 0)
    .sort((x, y) => y.n - x.n)[0]
  const strict = h.ideas.has('open') || h.ideas.has('may')
  if (!inPlan && !other)
    return strict && words.some((w) => w.length > 3) && !h.places.length
      ? reply('I do not know that place, so I cannot say.', {
          from: { kind: 'none' },
          acts: [online, open('Open the plan', '/plan')],
          sure: false,
        })
      : undefined
  const use = inPlan && inPlan.n >= (other?.n ?? 0) ? inPlan : undefined
  const name = use ? (use.x.place as string) : (other?.s.name as string)
  const town = use ? use.d.src.base : (other?.s.town as string)
  const spot = use ? { lat: use.x.lat, lng: use.x.lng } : hits(town)[0]?.town
  const acts = [way({ name: use ? name : `${name}, ${town}`, lat: use?.x.lat, lng: use?.x.lng }), online]
  const closed = use?.x.shut?.map((d) => d.slice(0, 3)).includes(dowOf(date))
  const day = onDay(date, t.today)
  if (closed)
    return reply(`No. ${name} is closed on ${list((use?.x.shut ?? []).map((d) => d.slice(0, 3)))}, and that is ${prettyDate(date)}.`, {
      acts,
    })
  const at = date === t.today ? here(a) : undefined
  const src = srcOn(t, date)
  const before = pages(t)
    .filter((d) => d.date < date)
    .at(-1)?.src
  const near = [at, ...(src ? [src, before] : [])].some((d) => {
    if (!d || !spot) return false
    const s = 'base' in d ? { name: d.base, lat: d.stay?.lat, lng: d.stay?.lng } : d
    return same({ name: town, lat: spot.lat, lng: spot.lng }, s)
  })
  const then =
    near || h.dated
      ? undefined
      : pages(t).find(
          (d) =>
            d.date >= date &&
            same({ name: town, lat: spot?.lat, lng: spot?.lng }, { name: d.src.base, lat: d.src.stay?.lat, lng: d.src.stay?.lng }),
        )
  // No day in the question: then he means the day he is there.
  if (then)
    return reply(`${name} is in ${town}. Your plan is there on ${prettyDate(then.date)}.`, {
      more: [use ? undefined : 'It is not in your plan.', 'Its opening hours I do not know.'],
      acts: [open('Open that day', `/plan/${then.src.day}`), acts[0], online],
      sure: false,
    })
  if (!near)
    return reply(`Not ${day}. ${name} is in ${town}, and you are in ${src?.base ?? 'another town'} then.`, {
      more: [use ? `In your plan it stands on ${prettyDate(use.d.date)}.` : 'It is not in your plan.'],
      acts: [open('Open the plan', '/plan'), online],
    })
  if (use && use.d.date === date && !h.ideas.has('open'))
    return reply(`Yes, ${name} is in your plan ${day}.`, {
      more: [
        brief(use.x.text),
        use.x.shut?.length ? `It is closed only on ${list(use.x.shut.map((d) => d.slice(0, 3)))}.` : 'I do not know its hours.',
      ],
      acts,
    })
  if (use) return undefined
  return reply(`${name} is in ${town}, where you are ${day}. Its opening hours I do not know.`, {
    more: [other?.s.why, 'It is not in your plan. Ask before you go.'],
    from: phone('the saved list of sights'),
    acts,
    sure: false,
  })
}

// ---------- sun, weather, streets ----------
/** Where he is at that hour, or the town he names. */
function placeOn(a: Ask, date: string, hour: string): Place | undefined {
  const [p] = a.h.places
  if (p?.lat != null) return p
  if (p) {
    const src = daysIn(a.t, p)[0]?.src
    return src?.stay ? { name: src.base, lat: src.stay.lat, lng: src.stay.lng } : undefined
  }
  if (a.here && date === a.t.today) return { name: townNear(a.here, 60)?.name ?? 'where you are', ...a.here }
  const s = spotAt(a, nightOf(date) + (Number(hour) - 20) * 3600_000)
  return s?.lat != null ? s : undefined
}
function sun(a: Ask, has: Has): Answer {
  const date = today(a)
  const up = has('sunrise') || !has('sunset')
  // Asked in the evening when the sun comes up, he means tomorrow.
  const day = up && !a.h.dated && istTime(a.t.now) > '12:00' ? addDays(date, 1) : date
  const p = placeOn(a, day, up ? '6' : '18')
  if (p?.lat == null || p.lng == null)
    return reply('I do not know where you are then, so I cannot work out the sun.', {
      more: ['Ask with the name of a town.'],
      from: { kind: 'none' },
      acts: [online],
      sure: false,
    })
  const s = sunTimes(day, p.lat, p.lng)
  const both = up && has('sunset')
  const say = `The sun ${up && !both ? `comes up at ${istTime(s.rise)}` : both ? `comes up at ${istTime(s.rise)} and goes down at ${istTime(s.set)}` : `goes down at ${istTime(s.set)}`} ${onDay(day, a.t.today)} in ${p.name}.`
  return reply(say, {
    more: [
      both ? undefined : up ? `It goes down at ${istTime(s.set)}.` : `It comes up at ${istTime(s.rise)}.`,
      'Hills and houses hide it for longer.',
    ],
    from: phone('the path of the sun, worked out on this phone'),
    acts: [way(p, 'Show the place')],
  })
}
/** What a hotel does is for the hotel to say. Its number is one tap away. */
const lateBed = (a: Ask): Answer => {
  const bed = sleep(a, () => false)
  return reply('Ring your hotel now, and say at what time you come.', {
    more: [bed.say, 'Ask that the night desk stays open for you.'],
    acts: bed.acts,
    sure: false,
  })
}
/** He checks out of the bed he sleeps in tonight, also if he says "tomorrow". */
function desk(a: Ask): Answer {
  const now = { ...a, date: undefined }
  return reply('The check-in and check-out hours of your hotel are not on the phone.', {
    more: [sleep(now, () => false).say, 'Ring and ask, or look at your booking.'],
    acts: [...bedCall(now), ...sleep(now, () => false).acts],
    from: { kind: 'none' },
    sure: false,
  })
}

const paidBed = (a: Ask): Answer => {
  const bed = sleep(a, () => false)
  return reply('Whether your bed is paid is not on the phone.', {
    more: [bed.say, 'Look at what you wrote down, and ask the hotel before you pay again.'],
    acts: [open('Open my money', '/money'), ...bed.acts],
    from: { kind: 'none' },
    sure: false,
  })
}
function weather(a: Ask): Answer {
  const [p] = a.h.places
  const src = p ? (daysIn(a.t, p).find((d) => d.date >= a.t.today) ?? daysIn(a.t, p)[0])?.src : srcOn(a.t, today(a))
  const date = src ? (pages(a.t).find((d) => d.src === src)?.date ?? today(a)) : today(a)
  const w = src?.weather
  const warm = w?.minC != null && w.maxC != null ? `${w.minC} to ${w.maxC} °C` : ''
  if (!w || (!warm && !w.text))
    return reply(`No weather is saved ${p ? `for ${placeName(p)}` : onDay(date, a.t.today)}.`, {
      more: ['The weather itself is never on the phone. It needs a network.'],
      from: { kind: 'none' },
      acts: [online],
      sure: false,
    })
  const { from } = trust(w, a.t.pack.sources, 'your plan')
  return reply(
    `${[warm, w.text && brief(w.text)].filter(Boolean).join('. ')}${/[.]$/.test(w.text ?? '') ? '' : '.'} That is for ${src?.base} ${onDay(date, a.t.today)}.`,
    {
      more: ['It was written before the trip. It is what is usual there, and no forecast.'],
      from,
      acts: [online, page(src)],
      sure: false,
    },
  )
}
const KINDS: [Idea, string, string, string][] = [
  ['chemist', 'p', 'chemist', 'pharmacy'],
  ['atm', 'a', 'ATM', 'ATM'],
  ['hospital', 'h', 'hospital', 'hospital'],
  ['police', 'c', 'police station', 'police station'],
  ['toilet', 't', 'toilet', 'public toilet'],
  ['water', 'w', 'drinking water', 'drinking water'],
]
/** "Water" alone may be the glasses of today. With "where" or "near" it is the tap. */
const nearKind = (has: Has) =>
  KINDS.find(
    ([idea]) =>
      has(idea) &&
      (has('near', 'where') ||
        (idea !== 'water' && idea !== 'police') ||
        (idea === 'water' && !has('many', 'body', 'eat', 'rules', 'open'))),
  )
function nearest(a: Ask, [, kind, word, search]: (typeof KINDS)[number]): Answer {
  const spot = here(a)
  const stay = srcOn(a.t, nightDate(a.t.now))?.stay
  const at = a.here
    ? { ...a.here, name: 'here' }
    : spot && !spot.riding && spot.lat != null && spot.lng != null
      ? { name: spot.name, lat: spot.lat, lng: spot.lng }
      : undefined
  const from =
    a.here || !at || stay?.lat == null || stay.lng == null || !same(at, stay) ? at : { name: stay.area, lat: stay.lat, lng: stay.lng }
  const maps = way({ name: search }, 'Search on the map')
  const sick = word === 'hospital' ? call(`Ambulance ${ring(a).ambulance}`, ring(a).ambulance) : undefined
  if (!from || (spot?.riding && !a.here))
    return reply(`I do not know where you are on the way, so I cannot name the next ${word}.`, {
      from: { kind: 'none' },
      acts: [sick, maps, online],
      sure: false,
    })
  const hit = nearby(a.t.pack, from, kind).hit ?? (kind === 'a' ? nearby(a.t.pack, from, 'k').hit : undefined)
  const around = from.name === 'here' ? 'you' : from.name
  const near = a.here ? search : `${search} near ${from.name}`
  // Most towns have no streets on the phone. Then "there is none" would be wrong: nobody has looked.
  if (!nearby(a.t.pack, from, kind).town)
    return reply(
      `No ${word} is on the saved streets around ${around}, because this phone has no streets there. The map app finds the next one.`,
      {
        more: [kind === 'a' && 'Ask at the station or in the main market.', kind === 'w' && basicsOf('water-safe')?.say],
        from: kind === 'w' ? (basic('water-safe') as Answer).from : { kind: 'none' },
        acts: [sick, way({ name: near }, 'Search on the map'), online],
        sure: false,
      },
    )
  if (!hit)
    return reply(`No ${word} is on the saved streets around ${around}.`, {
      from: phone('the saved street map'),
      acts: [sick, maps, online],
      sure: false,
    })
  const name = hit.m.name || (word === 'drinking water' ? 'Drinking water' : `A ${word}`)
  return reply(`${name}, about ${farSay(hit.metres)} from ${from.name}.`, {
    more: ['That is in a straight line. On foot it is further.', 'I do not know its opening hours.'],
    from: phone('the saved street map'),
    acts: [way({ name: hit.m.name || search, lat: hit.at[0], lng: hit.at[1] }), sick, maps],
  })
}

// ---------- the bed ----------
const tonightOf = (a: Ask) => (a.date && a.date !== a.t.today ? a.date : nightDate(a.t.now))
/** What is saved about his bed. Older records have only a name, a number and a date. */
type Bed = NonNullable<ReturnType<AskTrip['beds']['get']>> & { phone?: string; address?: string; ref?: string; price?: number | null }
const bedOf = (a: Ask, date = tonightOf(a)): Bed | undefined => {
  const src = srcOn(a.t, date)
  return src && a.t.beds.get(src.day)
}
const bedCall = (a: Ask, date = tonightOf(a)): Button[] => {
  const src = srcOn(a.t, date)
  const bed = src && a.t.beds.get(src.day)
  return bed?.phone ? [call(`Call ${bed.name}`, bed.phone)] : []
}
function sleep(a: Ask, has: Has): Answer {
  const { t } = a
  const [p] = a.h.places
  const there = p
    ? daysIn(t, p).filter((d) =>
        p.whole ? d.src.states.at(-1) === p.code : same(p, { name: d.src.base, lat: d.src.stay?.lat, lng: d.src.stay?.lng }),
      )
    : []
  if (p && !there.length) {
    const seen = daysIn(t, p)
    return seen.length
      ? reply(`You do not sleep in ${placeName(p)}. You only come through ${onDay(seen[0]?.date ?? t.today, t.today)}.`, {
          acts: [page(seen[0]?.src)],
        })
      : notIn(a, p)
  }
  const date = there.length ? ((there.find((d) => d.date >= nightDate(t.now)) ?? there.at(-1))?.date ?? t.today) : tonightOf(a)
  const src = srcOn(t, date)
  const tonight = date === nightDate(t.now)
  const night: Night | null | undefined = a.own
    ? undefined
    : nightAt(t.pack, t.plan, t.line, tonight ? t.now : nightOf(date), t.done, t.now)
  // On the day of a ride he sleeps where it goes, if it is there before the night.
  const day = a.own ? src && { ...src, base: src.sleep ?? src.base } : night?.kind === 'bed' ? night.day : undefined
  const bed: Bed | undefined = day && t.beds.get(day.day)
  const booked = bed && goodFor(bed, date, t.pack.days.find((d) => d.day === day?.day)?.date ?? date) ? bed : undefined
  const when = tonight ? 'tonight' : onDay(date, t.today)
  const ring = bed?.phone ? call(`Call ${bed.name}`, bed.phone) : undefined
  const show =
    day?.stay && day.stay.lat != null
      ? way({ name: bed?.name || day.stay.area, lat: day.stay.lat, lng: day.stay.lng })
      : bed
        ? way({ name: `${bed.name}, ${day?.base}` })
        : undefined
  const room = open(bed ? 'Open that day' : 'Write down my hotel', day ? `/plan/${day.day}` : '/plan')
  // At three in the night he sits in the bus. A bed he has saved all the same is his to know better.
  const deep = istToMs(addDays(date, 1), '03:00')
  const rolls = a.own && !booked ? ride.ridesOf(a).find((r) => ride.timed(r) && r.b.departs <= deep && r.b.arrives > deep) : undefined
  if (rolls)
    return reply(`On the way to ${ride.goal(rolls)}, ${when}.`, {
      more: [ride.line(a, rolls), ride.there(a, rolls)?.line, 'No hotel is needed for that night.'],
      from: phone(rolls.b.ticket ? 'your ticket' : 'your journey'),
      acts: [open('Open the ticket', `/tickets/${rolls.b.leg.id}`)],
    })
  if (a.own && !bed && day && ride.ridesOf(a).some((r) => r.b.option.rough?.home && r.b.leg.to === day.base))
    return reply(`At home in ${day.base}, by your plan.`, {
      more: [
        ...ride
          .ridesOf(a)
          .filter((r) => r.b.option.rough?.home && r.b.date === date)
          .map((r) => ride.line(a, r)),
      ],
      from: sub(a),
      acts: [open('See today', '/go')],
    })
  const loose =
    bed && !booked && bed.date ? `Careful: ${bed.name} is saved for ${prettyDate(bed.date)}, not for this night. Ring them.` : undefined
  const warn = tonight ? undefined : shaky(a, date)
  if (!a.own && tonight && lostTrack(t.focus, t.now) && t.focus.stuck) return ride.broken(a, t.focus.stuck)

  // What stands on the paper of the hotel. What he has not saved is not made up from the plan.
  const paper = has('ref') ? 'ref' : has('address') ? 'address' : has('price', 'many', 'money') && bed?.price ? 'price' : undefined
  if (paper && (night?.kind !== 'ride' || a.own)) {
    const from = phone('your saved hotel')
    const its = { ref: bed?.ref, address: bed?.address, price: bed?.price ? inr(Number(bed.price)) : undefined }[paper]
    const word = { ref: 'booking number', address: 'address', price: 'price' }[paper]
    if (bed && its)
      return reply(
        paper === 'ref'
          ? `The booking number is ${its}. ${bed.name}, ${when}.`
          : paper === 'address'
            ? `${bed.name}: ${its}.`
            : `${its}, as you saved it for ${bed.name}.`,
        {
          more: [
            loose,
            paper !== 'address' && bed.address && `Address: ${bed.address}.`,
            paper === 'address' && `Your bed ${when}.`,
            bed.phone && `Phone: ${bed.phone}.`,
          ],
          from,
          acts: [paper === 'ref' && { label: 'Copy the number', act: { do: 'copy', text: its } }, show, ring, room],
        },
      )
    return reply(`No ${word} is saved for ${bed ? `${bed.name}, your bed` : 'your bed'} ${when}.`, {
      more: [
        paper === 'address' && day?.stay && `The plan says ${day.stay.area}.`,
        paper === 'ref' && 'Look in the message or the mail of your booking.',
      ],
      from,
      acts: [paper === 'address' && day?.showDriver ? open('Show the driver', `/plan/${day.day}`) : undefined, ring, show, room],
      sure: false,
    })
  }
  if (has('phone', 'call') && (night?.kind !== 'ride' || a.own))
    return bed?.phone
      ? reply(`${bed.name}: ${bed.phone}.`, {
          more: [`Your bed ${when}.`, loose],
          from: phone('your saved hotel'),
          acts: [ring, show, room],
        })
      : reply(`No phone number is saved for your bed ${when}.`, {
          more: [bed ? `The hotel is ${bed.name}.` : day?.stay ? `The plan says ${day.stay.area}.` : undefined],
          from: phone('your saved hotels'),
          acts: [room, show, online],
          sure: false,
        })
  if (night?.kind === 'ride') {
    const { m } = night
    const g = tonight ? screen(a).sleep : undefined
    return reply(
      g
        ? `${g.big}. ${g.small}`
        : `On the way: ${m.option ? plainName(m.option) : 'a ride'} to ${goalOf(m)}${!ride.hourOf(a, m) ? '. Its hours are not known.' : `, from ${clock(m.start, t.now)} to ${clock(m.end, t.now)}.`}`,
      {
        more: [has('book', 'phone') && 'No hotel is needed for that night.', warn],
        acts: [m.leg && open('Open the ticket', `/tickets/${m.leg.id}`), page(src)],
        sure: !warn && ride.hourOf(a, m),
      },
    )
  }
  if (night?.kind === 'home')
    return reply(night.leaving ? `In your own bed. The trip starts on ${prettyDate(t.pack.startDate)}.` : 'At home, in your own bed.', {
      acts: [open('Open the plan', '/plan')],
    })
  if (!day && !(night?.kind === 'bed'))
    return reply(pageOn(t, date) ? `I do not know where you sleep ${when}.` : `${cap(onDay(date, t.today))} is not in your plan.`, {
      more: [warn],
      acts: [open('Open the plan', '/plan'), online],
      sure: false,
    })
  const town =
    night?.kind === 'bed' ? (night.day && same(night.spot, night.day.stay) ? night.day.base : night.spot.name) : (day?.base ?? '')
  const stay = day?.stay
  const { note, sure, from } =
    stay && !booked
      ? trust(stay, t.pack.sources, 'your plan')
      : { note: undefined, sure: true, from: booked ? phone('your saved hotel') : sub(a) }
  const price = stay?.priceInr
    ? stay.priceInr[0] === stay.priceInr[1]
      ? `About ${inr(stay.priceInr[0])}.`
      : `About ${inr(stay.priceInr[0])} to ${inr(stay.priceInr[1])}.`
    : undefined
  const past = isPast(date, nightDate(t.now))
  const say = has('book')
    ? booked
      ? `Yes, ${booked.name} in ${town} is saved for ${when}.`
      : `No hotel is saved for ${when}. ${stay ? `The plan says ${stay.area}, ${town}.` : `You are in ${town}.`}`
    : booked
      ? `${booked.name}, in ${town}, ${when}.`
      : stay
        ? `${stay.area}, in ${town}, ${when}.${past ? '' : ' No hotel is saved yet.'}`
        : `In ${town}, ${when}.${past ? '' : ' No hotel is saved yet.'}`
  return reply(say, {
    more: [
      loose,
      warn,
      has('price', 'many', 'money') || !booked ? price : undefined,
      booked && stay && `${stay.area}.`,
      tonight && night?.kind === 'bed' && night.unsure ? 'That changes if you still travel today.' : undefined,
      !past && note,
    ],
    from,
    acts: [ring, show, room],
    sure: sure && !warn && (Boolean(booked) || Boolean(stay) || a.own),
  })
}

// ---------- money ----------
const TAG_OF: [Idea, string, string][] = [
  ['eat', 'Food', 'food'],
  ['sleep', 'Bed', 'beds'],
  ['permit', 'Permit', 'permits'],
  ['ticket', 'Travel', 'travel'],
  ['train', 'Travel', 'travel'],
  ['flight', 'Travel', 'travel'],
  ['ride', 'Local', 'local rides'],
]
function money(a: Ask, has: Has): Answer {
  const { t } = a
  const v = readMoney(t.money, t.pack.budget.totalInr, t.plan.days.length, t.dayNo, t.now)
  const acts = [open('Open my money', '/money')]
  const from = phone('what you wrote down')
  const set = t.pack.budget.totalInr > 0
  const noted = t.money.length ? undefined : 'Nothing is written down yet.'
  const balance = set
    ? `${v.left >= 0 ? `${inr(v.left)} is left of ${inr(t.pack.budget.totalInr)}` : `You are ${inr(-v.left)} over the ${inr(t.pack.budget.totalInr)}`}.`
    : 'No budget is set, so I cannot say what is left.'
  const pace =
    set && t.phase === 'during' ? (v.ahead >= 0 ? `${inr(v.ahead)} under plan so far.` : `${inr(-v.ahead)} over plan so far.`) : undefined
  const sum = (rows: AskTrip['money']) => rows.reduce((n, r) => n + r.amount, 0)
  // "How much is flying away each day": what goes, and not what may go.
  const flies =
    /\b(?:ud+ rah\w*|ud+ rha|ja rah\w*|ja rha|lag rah\w*|nikal rah\w*|burning|going out|averag\w*)\b|उड़ रह|उड रह|जा रह|लग रह|जात आहे|औसत|सरासरी/.test(
      a.h.text,
    )
  const spends = (has('spend') || (has('all') && !/budget|बजट|बजेट/.test(a.h.text)) || (has('perday') && flies)) && !has('left', 'may')
  if (has('over') && !a.date && !TAG_OF.some(([i]) => has(i))) {
    if (!set) return reply(balance, { more: [`Spent so far: ${inr(v.spent)}.`], from, acts, sure: false })
    return reply(
      v.left < 0 || v.ahead < 0
        ? `Yes. ${v.left < 0 ? balance : `You are ${inr(-v.ahead)} over plan so far.`}`
        : `No. You are ${inr(v.ahead)} under plan so far.`,
      { more: [v.left >= 0 && balance, v.left > 0 && `${inr(v.perDayLeft)} a day from here.`, noted], from, acts },
    )
  }
  if (has('perday') && !(spends && a.date)) {
    if (spends || !set) {
      const days = Math.min(Math.max(t.dayNo, 1), t.plan.days.length)
      return reply(`${inr(v.spent / days)} a day so far.`, {
        more: [`${inr(v.spent)} in ${days} ${days === 1 ? 'day' : 'days'}.`, balance, noted],
        from,
        acts,
      })
    }
    return reply(`${inr(v.perDayLeft)} a day from here.`, { more: [balance, `${inr(v.today)} spent today.`, pace, noted], from, acts })
  }
  if (!spends && !TAG_OF.some(([i]) => has(i) && i === 'eat'))
    return reply(balance, {
      more: [
        set && v.left > 0 && t.phase !== 'after' && `${inr(v.perDayLeft)} a day from here.`,
        `Spent so far: ${inr(v.spent)}.`,
        pace,
        noted,
      ],
      from,
      acts,
      sure: set,
    })
  const tag = TAG_OF.find(([i]) => has(i))
  const rows = tag ? t.money.filter((r) => r.tag === tag[1]) : t.money
  const on = tag ? ` on ${tag[2]}` : ''
  const week = has('week')
  const range = week
    ? rows.filter((r) => istDate(r.at) > addDays(t.today, -7) && istDate(r.at) <= t.today)
    : a.date
      ? rows.filter((r) => istDate(r.at) === a.date)
      : rows
  const when = week ? ' in the last 7 days' : a.date ? ` ${onDay(a.date, t.today)}` : ' so far'
  const top =
    tag || a.date || week
      ? range.slice(-3).map((r) => `${inr(r.amount)}${r.note ? `, ${r.note}` : `, ${r.tag.toLowerCase()}`}.`)
      : v.byTag.slice(0, 3).map(([k, n]) => `${k}: ${inr(n)}.`)
  return reply(`You spent ${inr(sum(range))}${on}${when}.`, { more: [...top, set ? balance : undefined, noted], from, acts })
}
const NOTE: [RegExp, Tag][] = [
  [
    /\b(chai|tea|coffee|samosa|food|khan[ae]|khaan[ae]|lunch|dinner|breakfast|nasht[ae]|naashta|thali|snacks?|water|pani|biryani|dosa|jevan\w*|chaha|vada ?pav|juice|fruit)\b|चाय|खाना|खाने|चहा|जेवण|नाश्ता|नाश्ते/i,
    'Food',
  ],
  [/\b(hotel|room|bed|hostel|lodge|dorm|stay)\b|होटल|रूम|हॉटेल/i, 'Bed'],
  [
    /\b(auto|rickshaw|riksh?a|cab|taxi|uber|ola|metro|scooter|local|petrol|diesel|parking)\b|ऑटो|रिक्शा|रिक्षा|टैक्सी|टॅक्सी|पेट्रोल|डीज़ल|डिझेल/i,
    'Local',
  ],
  [/\b(train|bus|flight|ticket|fare)\b|ट्रेन|बस|टिकट|तिकीट/i, 'Travel'],
]
/** "Log 120 for food", "120 chai": a sum and a thing, and nothing he wants to know. It opens the money sheet, filled in. */
function log(a: Ask, has: Has, said: Asked): Answer | undefined {
  const [sum, next] = a.h.sums
  const second = a.h.spelt ? undefined : next
  const amount = said.kind === 'log' && !a.h.spelt ? (said.amount ?? sum) : sum
  // "120 for the auto and 60 for chai": each sum has its own thing beside it. One after the other.
  const parts = a.h.text.split(/,|;|\band\b|\baur\b|\bani\b|और|आणि/)
  const text = (second && parts.find((x) => amount && x.includes(String(amount)) && NOTE.some(([re]) => re.test(x)))) || a.h.text
  const tag = NOTE.find(([re]) => re.test(text))?.[1]
  const asks =
    has('when', 'where', 'many', 'which', 'what', 'far', 'rules', 'late', 'platform', 'can', 'if', 'long', 'seat', 'pnr') ||
    /\?\s*$/.test(a.h.text)
  const told =
    said.kind === 'log' ||
    (!asks && (has('log') || (has('spend') && Boolean(tag)) || (Boolean(tag) && a.h.words <= 5 && !a.h.day && !a.h.dated)))
  if (!told || !amount) return undefined
  const word = text.match(NOTE.find(([re]) => re.test(text))?.[0] ?? /$^/)?.[0] ?? ''
  const of = tag ?? said.tag ?? 'Other'
  const cash = /\bcash\b|nakad|रोख|नकद/.test(a.h.text) ? true : /\bupi\b|gpay|card|phonepe|paytm/.test(a.h.text) ? false : undefined
  // He has just saved it, and the same words come again.
  const kept = a.t.money.findLast((m) => m.amount === amount && m.tag === of && a.t.now - m.at >= 0 && a.t.now - m.at < 10 * 60_000)
  if (kept) return moneyKept({ amount, tag: of, note: word }, istTime(kept.at))
  return reply(`${inr(amount)} for ${word || of.toLowerCase()}. Shall I write it down?`, {
    more: [Boolean(second && second !== amount) && 'One after the other. Tell me the next one after that.'],
    from: phone('what you said'),
    acts: [
      { label: `Write down ${inr(amount)}`, act: { do: 'money', amount, tag: of, note: word, ...(cash === undefined ? {} : { cash }) } },
      open('Open my money', '/money'),
    ],
  })
}

/** After "Save" this stands in place of the question. It offers nothing a second time. */
export const moneyKept = ({ amount, tag, note }: { amount: number; tag: string; note?: string }, at?: string): Answer =>
  reply(`${inr(amount)} for ${note || tag.toLowerCase()} is kept${at ? `, at ${at}` : ''}.`, {
    more: [at && 'Was it a second one? Write that on the page of your money.'],
    from: phone('your money'),
    acts: [open('Open my money', '/money')],
  })
/** A sum is changed where it stands, and not by a sentence. */
const wrongSum = (): Answer =>
  reply('I cannot take a sum out from here. Open your money, tap the line, and change it there.', {
    from: phone('your money'),
    acts: [open('Open my money', '/money')],
  })
function count(a: Ask): Answer {
  const mode = a.h.ideas.has('train') ? 'train' : a.h.ideas.has('bus') ? 'bus' : a.h.ideas.has('flight') ? 'flight' : ''
  const all = ride.ridesOf(a).filter((r) => !mode || r.b.option.mode === mode)
  const ahead = all.filter((r) => (r.m?.start ?? r.b.departs) > a.t.now)
  const word = (n: number) => `${n} ${mode || 'ride'}${n === 1 ? '' : mode === 'bus' ? 'es' : 's'}`
  return reply(`${word(all.length)} in your plan, and ${ahead.length} of them ${ahead.length === 1 ? 'is' : 'are'} still ahead.`, {
    acts: [open('See all tickets', '/tickets'), open('Open the plan', '/plan')],
  })
}

// ---------- tickets to buy, seats left ----------
function toBook(a: Ask): Answer {
  const all = ride.openSeats(a)
  const acts = [all[0] && open('Open its page', `/tickets/${all[0].b.leg.id}`), open('See all tickets', '/tickets')]
  if (a.own || !all.length)
    return reply(
      all.length
        ? `${all.length} ${all.length === 1 ? 'ride has' : 'rides have'} no ticket yet.`
        : 'Nothing to book. Every seat ahead is booked, or bought on the spot.',
      {
        more: all.slice(0, 4).map((r) => ride.line(a, r)),
        acts,
      },
    )
  const { book } = screen(a)
  const warn = a.t.focus.stuck && shaky(a, istDate(a.t.focus.stuck.start))
  return reply(`${book.big}. ${book.small}`, {
    more: [
      ...all
        .filter((r) => !book.big.includes(r.b.option.number ?? '\0'))
        .slice(0, 3)
        .map((r) => ride.line(a, r)),
      warn,
    ],
    acts,
  })
}
const seats = (a: Ask): Answer => {
  const r = ride.rideFor(a)
  return reply('I cannot see free seats without a network.', {
    more: [r && `In your plan: ${ride.line(a, r)}`, r && ride.ticketSay(r)],
    acts: [web('Look on IRCTC', IRCTC), call('Call 139', '139'), online],
    sure: false,
  })
}

// ---------- where and when ----------
function states(a: Ask, has: Has): Answer {
  const { t } = a
  const been = new Set<StateCode>()
  for (const d of pages(t)) {
    if (d.date > t.today) continue
    // As on the map: today's states one by one, as he reaches them.
    for (const c of d.src.states)
      if (d.date < t.today || t.line.some((m) => m.day.day === d.src.day && m.item.state === c && m.start <= t.now && !m.cannot))
        been.add(c)
  }
  // Where he was too short it does not count. The map and the record say the same number.
  const done = new Set(t.plan.states.filter((c) => been.has(c)))
  const thin = [...been].filter((c) => !done.has(c))
  const left = t.plan.states.filter((c) => !done.has(c))
  const names = (cs: StateCode[]) =>
    cs.length ? list(cs.slice(0, 12).map(stateName)) + (cs.length > 12 ? ` and ${cs.length - 12} more` : '') : ''
  const thinSay = thin.length ? `You were also in ${names(thin)}, but too short for it to count.` : undefined
  const acts = [open('See the map', '/map'), open('Open the plan', '/plan')]
  const [p] = a.h.places
  if (p) return whenIn(a)
  if ((has('which', 'next') || has('where')) && !has('done', 'left', 'many', 'past')) {
    const code = codeNow(a)
    const next = left.find((c) => c !== code)
    return reply(
      has('next') && next ? `${stateName(next)} comes next.` : code ? `You are in ${stateName(code)}.` : 'The trip has not begun.',
      { more: [`${done.size} done, ${left.length} to go.`], acts },
    )
  }
  return has('done', 'past') && !has('left')
    ? reply(`${done.size} of ${t.plan.states.length} states so far.`, {
        more: [names([...done]) && `${names([...done])}.`, `${left.length} to go.`, thinSay],
        acts,
      })
    : reply(`${left.length} of ${t.plan.states.length} states are still ahead.`, {
        more: [left.length ? `${names(left)}.` : undefined, `${done.size} done.`],
        acts,
      })
}
function home(a: Ask): Answer {
  const { t } = a
  if (t.phase === 'after') return reply('You are home. The trip is over.', { acts: [open('Open my journal', '/journal')] })
  const left = daysBetween(t.today, t.plan.finish)
  const days = left > 0 && `That is in ${left} ${left === 1 ? 'day' : 'days'}.`
  const last = t.line
    .filter((m) => m.leg)
    .sort((x, y) => x.n - y.n)
    .at(-1)
  const back = a.own ? ride.ridesOf(a).findLast((r) => r.b.option.rough?.home) : undefined
  const there = back && ride.there(a, back)
  if (back && there)
    return reply(`${cap(there.say)}, in ${ride.goal(back)}.`, {
      more: [there.line, ride.line(a, back)],
      from: phone(there.at ? 'your ticket' : 'the map'),
      acts: [open('Open the ticket', `/tickets/${back.b.leg.id}`), open('Open the plan', '/plan')],
      sure: Boolean(there.at),
    })
  if (a.own || !last?.leg)
    return reply(`Your plan ends on ${prettyDate(t.plan.finish)}.`, {
      more: [days, 'I do not know the hour. Nobody has looked up that ride.'],
      from: sub(a),
      acts: [open('Open the plan', '/plan')],
    })
  const warn = shaky(a, t.plan.finish)
  const at = last.end
  const guess = !ride.hourOf(a, last)
  return reply(`On ${prettyDate(istDate(at))}${guess ? '' : `, at about ${istTime(at)}`}. That ride ends in ${goalOf(last)}.`, {
    more: [
      days,
      warn,
      guess
        ? 'At what hour, I do not know. Nobody has looked up that ride.'
        : last.option && `The last ride: ${plainName(last.option)}, ${clock(last.start, t.now)}.`,
    ],
    acts: [open('Open that ticket', `/tickets/${last.leg.id}`), open('Open the plan', '/plan')],
    sure: !warn && !guess,
  })
}
/** When he is in a town or a state: from the hour he gets there to the hour he goes on. */
function whenIn(a: Ask): Answer {
  const { t } = a
  const p = (a.h.ends.to ?? a.h.places.at(-1)) as Place
  const name = placeName(p)
  const on = inside(a) ?? leaving(a, t.today)
  if (on && (same(p, on.b.option.to) || same(p, { name: on.b.leg.to }))) return ride.arrive(a)
  const all = daysIn(t, p)
  const from = townsOf(t.pack).from
  if (!all.length) return p.name === from || (t.pack.legs[0] && same(p, t.pack.legs[0].primary.from)) ? home(a) : notIn(a, p)
  const open2 = all.filter((d) => d.date >= t.today)
  const run = open2.length ? open2 : all
  const first = run[0] as (typeof run)[number]
  // Days in one row are one visit. A second visit is another line.
  const end = run.reduce((e, d) => (daysBetween(e, d.date) === 1 ? d.date : e), first.date)
  const again = run.find((d) => d.date > addDays(end, 1))
  const came = a.own
    ? undefined
    : t.line.find(
        (m) =>
          m.leg &&
          !m.cannot &&
          m.option &&
          (p.whole ? m.leg.states.at(-1) === p.code : same(p, landing(m.leg, m.option))) &&
          istDate(m.end) >= addDays(first.date, -1) &&
          istDate(m.end) <= addDays(end, 1),
      )
  const warn = shaky(a, first.date)
  const is = first.date <= t.today && end >= t.today
  const soon = is && came && ride.hourOf(a, came) && came.end > t.now
  const start = came && istDate(came.end) > first.date ? istDate(came.end) : first.date
  const span = start >= end ? prettyDate(start) : `${prettyDate(start)} to ${prettyDate(end)}`
  return reply(
    open2.length
      ? is
        ? soon
          ? `At ${clock(came.end, t.now)}, and then until ${prettyDate(end)}.`
          : `Now. ${span} in ${name}.`
        : `${span}. That is in ${daysBetween(t.today, start)} ${daysBetween(t.today, start) === 1 ? 'day' : 'days'}.`
      : `You were in ${name} on ${span}.`,
    {
      more: [
        came &&
          open2.length > 0 &&
          (!ride.hourOf(a, came)
            ? `At what hour you arrive in ${name}, I do not know. Nobody has looked up the ride from ${came.leg?.from}.`
            : `You arrive in ${goalOf(came)} at ${clock(came.end, t.now)}.`),
        again && `And again on ${prettyDate(again.date)}.`,
        warn,
      ],
      from: sub(a),
      acts: [page(first.src), came?.leg && open('Open the ticket', `/tickets/${came.leg.id}`)],
      sure: !warn,
    },
  )
}
/** What comes after a town: the first night that is somewhere else. */
function goOn(a: Ask): Answer {
  const { t } = a
  const p = (a.h.ends.to ?? a.h.places.at(-1)) as Place
  const been = daysIn(t, p)
  const first = (been.find((d) => d.date >= t.today) ?? been.at(-1))?.date
  if (!first) return notIn(a, p)
  // The day he leaves a town is a day in both. He sleeps in only one of them.
  const sleeps = (d: (typeof been)[number]) => (p.whole ? d.src.states.at(-1) === p.code : same(p, { name: d.src.base, ...d.src.stay }))
  const then = pages(t).find((d) => d.date > first && !sleeps(d))
  if (!then) return home(a)
  const warn = shaky(a, then.date)
  return reply(`${then.src.base}, ${onDay(then.date, t.today)}.`, {
    more: [`${then.src.title}.`, warn],
    acts: [page(then.src)],
    sure: !warn,
  })
}
/** What comes before a town: where he wakes up on the day he gets there. */
function cameFrom(a: Ask): Answer {
  const { t } = a
  const p = a.h.places.at(-1) as Place
  const been = daysIn(t, p)
  const day = been.find((d) => d.date >= t.today) ?? been[0]
  if (!day) return notIn(a, p)
  const was = pages(t).findLast((d) => d.date < day.date)
  const warn = shaky(a, day.date)
  if (!was) return reply(`Nothing. ${placeName(p)} is the first place of the trip, ${onDay(day.date, t.today)}.`, { acts: [page(day.src)] })
  return reply(`${was.src.base}. From there you go on to ${placeName(p)} ${onDay(day.date, t.today)}.`, {
    more: [warn],
    acts: [page(day.src)],
    sure: !warn,
  })
}
/** When to get up: the first thing of the next morning that has an hour. He sets the alarm himself. */
function wake(a: Ask): Answer {
  const { t } = a
  const first = t.line.find(
    (m) =>
      !m.cannot && m.start > t.now && (!a.date || istDate(m.start) === a.date) && istTime(m.start) < '12:00' && istTime(m.start) > '03:00',
  )
  if (!first || a.own || t.focus.stuck) return next(a)
  return reply(`The first thing ${onDay(istDate(first.start), t.today)} is at ${istTime(first.start)}: ${brief(first.item.text, 90)}`, {
    more: [first.leg && 'Be there early. Its ticket says how early.', 'Set the alarm in the clock of your phone. I cannot ring.'],
    acts: [first.leg ? open('Open the ticket', `/tickets/${first.leg.id}`) : page(first.day), open('See today', '/go')],
  })
}
/** Where he is on a day: in the morning, and where he goes from there. */
function whereOn(a: Ask, date: string, asked: boolean): Answer {
  const { t } = a
  const d = pageOn(t, date)
  const src = d?.type === 'trip' ? d.src : undefined
  const now = date === t.today
  if (!asked || (now && !a.h.ideas.has('tonight'))) {
    if (t.phase === 'after') return reply('At home, by the plan. The trip is over.', { acts: [open('Open my journal', '/journal')] })
    if (!a.own && lostTrack(t.focus, t.now) && t.focus.stuck) return ride.broken(a, t.focus.stuck)
    const on = inside(a)
    if (on)
      return reply(`On the way to ${ride.goal(on)}, by ${on.b.ticket ? 'your ticket' : 'the plan'}.`, {
        more: [
          ride.there(a, on)?.line,
          a.here && `The phone says: near ${townNear(a.here, 60)?.name ?? 'no town I know'}.`,
          ride.ticketSay(on),
        ],
        from: sub(a),
        acts: [open('Open the ticket', `/tickets/${on.b.leg.id}`), open('See today', '/go')],
      })
    const off = leaving(a, t.today)
    const s = off ? { name: off.b.leg.from, riding: undefined } : here(a)
    const near = a.here && townNear(a.here, 60)
    const code = codeNow(a)
    if (s?.riding)
      return reply(
        `On the way to ${s.name}, by the plan.${!ride.hourOf(a, s.riding) ? '' : ` You get there at ${clock(s.riding.end, t.now)}.`}`,
        {
          more: [near && `The phone says: near ${near.name}.`],
          acts: [open('See it on the map', '/map'), s.riding.leg && open('Open the ticket', `/tickets/${s.riding.leg.id}`)],
        },
      )
    if (t.phase === 'before')
      return reply(`At home. The trip starts ${onDay(t.pack.startDate, t.today)}.`, { acts: [open('Open the plan', '/plan')] })
    return reply(
      near
        ? `Near ${near.name}.`
        : s
          ? `In ${s.name}${code && !off ? `, ${stateName(code)}` : ''}, by the plan.`
          : 'I do not know. The plan has nothing for this hour.',
      {
        more: [near && s && `The plan has you in ${s.name}.`, `Day ${Math.min(t.dayNo, t.plan.days.length)} of ${t.plan.days.length}.`],
        acts: [open('See it on the map', '/map')],
        sure: Boolean(near || s),
      },
    )
  }
  if (!d)
    return reply(
      date < t.pack.startDate
        ? `At home. The trip starts on ${prettyDate(t.pack.startDate)}.`
        : `At home. The trip ends on ${prettyDate(t.plan.finish)}.`,
      { acts: [open('Open the plan', '/plan')] },
    )
  if (!src) return reply(`${cap(onDay(date, t.today))} is a free day. Nothing is planned.`, { acts: [open('Open the plan', '/plan')] })
  const warn = shaky(a, date)
  const rides = ride.soundOn(a, date)
  const morning = spotAt(a, nightOf(date) - 13 * 3600_000)
  const night = a.own ? undefined : spotAt(a, nightOf(date) + 7 * 3600_000)
  const from = morning?.riding ? undefined : morning?.name
  const to = a.own ? (rides.at(-1) ? ride.goal(rides.at(-1) as ride.Ride) : undefined) : night?.riding ? undefined : night?.name
  const day = cap(onDay(date, t.today))
  const on = now ? inside(a) : undefined
  const say = a.own
    ? on
      ? `${day} you are on the way to ${ride.goal(on)}.`
      : `${day} you are in ${townOn(a, src, date)}.`
    : morning?.riding
      ? `${day} you wake up on the way to ${morning.name}${to && to !== morning.name ? `, and at night you are in ${to}` : ''}.`
      : to && to !== from
        ? `${day} you wake up in ${from ?? src.base} and sleep in ${to}.`
        : night?.riding
          ? `${day} you are in ${from ?? src.base}, and at night on the way to ${night.name}.`
          : `${day} you are in ${from ?? src.base}.`
  return reply(say, {
    more: [
      `Day ${dayNumber(t.plan, date)} of ${t.plan.days.length}${src.states.length ? `, ${list(src.states.map(stateName))}` : ''}.`,
      ...rides.slice(0, 2).map((r) => ride.line(a, r)),
      warn,
    ],
    from: sub(a),
    acts: [page(src)],
    sure: !warn,
  })
}
function itIs(a: Ask): Answer {
  const { t, h } = a
  const n = a.date ? dayNo(t, a.date) : t.dayNo
  const total = t.plan.days.length
  const date = a.date ?? t.today
  const where =
    n < 1
      ? `The trip starts ${onDay(t.pack.startDate, t.today)}.`
      : n > total || t.phase === 'after'
        ? 'The trip is over.'
        : `It is day ${n} of ${total}.`
  if (h.ideas.has('left')) return home(a)
  if (h.ideas.has('start'))
    return reply(n < 1 ? where : `It began on ${prettyDate(t.pack.startDate)}. ${where}`, { acts: [open('Open the plan', '/plan')] })
  return reply(h.ideas.has('clock') ? `It is ${istTime(t.now)}, ${prettyDate(date)}.` : `${prettyDate(date)}. ${where}`, {
    more: [h.ideas.has('clock') ? where : undefined],
    from: phone('the clock of this phone'),
    acts: [page(srcOn(t, date))],
  })
}

// ---------- the day ----------
const stepSay = (x: { start: number; item: TimelineItem }) => `${istTime(x.start)} ${brief(x.item.text, 90)}`
function planOf(a: Ask, date: string): Answer {
  const { t } = a
  const d = pageOn(t, date)
  if (d?.type !== 'trip') return whereOn(a, date, true)
  const day = cap(onDay(date, t.today))
  const rides = ride.soundOn(a, date)
  const on = date === t.today ? inside(a) : undefined
  if (a.own)
    return reply(on ? `${day} you are on the way to ${ride.goal(on)}.` : `${day} you are in ${townOn(a, d.src, date)}.`, {
      more: [
        on && ride.there(a, on)?.line,
        ...rides.map((r) => ride.line(a, r)),
        d.src.timeline.length ? `To see: ${list(d.src.timeline.slice(0, 3).map((x) => x.text))}.` : undefined,
      ],
      from: sub(a),
      acts: [page(d.src)],
    })
  const { stuck } = t.focus
  const steps = t.line.filter(
    (m) => istDate(m.start) === date && !m.cannot && (!stuck || m.n < stuck.n) && (date !== t.today || m.start > t.now || m.end > t.now),
  )
  const main = [...steps.filter((m) => m.leg || m.item.kind === 'see'), ...steps.filter((m) => !m.leg && m.item.kind !== 'see')]
    .slice(0, 4)
    .sort((x, y) => x.start - y.start)
  const warn = shaky(a, date)
  return reply(`${day}: ${d.src.title}.`, {
    more: [warn, ...main.map(stepSay)],
    acts: [page(d.src), rides[0] && open('Open the ticket', `/tickets/${rides[0].b.leg.id}`)],
    sure: !warn,
  })
}
/** What comes next: the same step the first screen shows, and the next ride. */
function next(a: Ask): Answer {
  const { t } = a
  const go = open('See today', '/go')
  if (t.phase === 'after') return reply('Nothing more. The trip is over.', { acts: [open('Open my journal', '/journal')] })
  if (a.own) {
    const on = inside(a)
    if (on)
      return reply(`You are on the way to ${ride.goal(on)}.`, {
        more: [ride.there(a, on)?.line, ride.ticketSay(on)],
        from: sub(a),
        acts: [open('Open the ticket', `/tickets/${on.b.leg.id}`), open('Open the plan', '/plan')],
      })
    const r = ride.nextRide(a)
    const now = srcOn(t, t.today)
    return reply(
      t.phase === 'before'
        ? `The trip starts ${onDay(t.pack.startDate, t.today)}.`
        : now
          ? `Today you are in ${townOn(a, now, t.today)}.`
          : 'Nothing is planned for today.',
      {
        more: [r && `Next ride: ${ride.line(a, r)}`, r && !ride.timed(r) && 'Nobody has looked up which one.'],
        from: sub(a),
        acts: [r && open('Open its page', `/tickets/${r.b.leg.id}`), open('Open the plan', '/plan')],
      },
    )
  }
  const { stuck, next: step } = t.focus
  const on = ride.aboard(a)
  if (stuck?.leg && (!step || step.n > stuck.n || lostTrack(t.focus, t.now)) && !on) return ride.broken(a, stuck)
  const g = screen(a)
  const ahead = `${g.ride.big}. ${g.ride.small}`
  const then = step && !step.leg ? `At ${clock(step.start, t.now)}: ${brief(step.item.text)}` : undefined
  const say = on ? ride.off(a).say : then ? then : ahead
  return reply(t.phase === 'before' ? `The trip starts ${onDay(t.pack.startDate, t.today)}. ${then ?? ahead}` : say, {
    more: [say === ahead ? undefined : ahead, `Tonight: ${g.sleep.big}.`, g.todo && `On your list: ${g.todo.big}.`],
    acts: [go, g.leg?.leg && open('Open the next ticket', `/tickets/${g.leg.leg.id}`)],
  })
}
function todo(a: Ask): Answer {
  const { t } = a
  const all = dueList(t.pack, t.plan, t.now, { checks: a.checks ?? new Set(), tickets: t.tickets, beds: new Set(t.beds.keys()) }).filter(
    (d) => !d.past,
  )
  const date = a.date
  const mine = date && date !== t.today ? all.filter((d) => d.due !== null && istDate(d.due) === date) : all
  const line = (d: Due) => `${d.title.replace(/\.$/, '')}. ${dueSay(d, t.now)}`
  const src = srcOn(t, date ?? t.today)
  const pack = (src?.beforeLeaving ?? []).slice(0, 2).map((x) => `Before you leave: ${x.replace(/\.$/, '')}.`)
  const acts = [open('Open my list', '/go'), open('What to carry', '/lists')]
  const ticks = a.checks || !mine.length ? undefined : 'If you have ticked one of them off, it is done.'
  const day = date && date !== t.today ? ` ${onDay(date, t.today)}` : ''
  if (!mine.length) return reply(`Nothing on your list${day}.`, { more: pack, acts })
  return reply(line(mine[0] as Due), {
    more: [...mine.slice(1, 3).map(line), mine.length > 3 && `${mine.length - 3} more on your list.`, ticks, ...pack],
    acts,
    sure: !ticks,
  })
}
/** The days a question about eating or seeing speaks of: the town it names, the day it names, or today. */
const aboutDays = (a: Ask): TripDay[] => {
  const [p] = a.h.places
  if (p) return daysIn(a.t, p).map((d) => d.src)
  const src = srcOn(a.t, today(a))
  return src ? [src] : []
}
const townHere = (a: Ask) => {
  const [p] = a.h.places
  const s = p ?? here(a)
  return s && ((s.lat != null ? townNear(s, 30) : undefined) ?? hits(s.name)[0]?.town)
}
const MEALS = [
  /breakfast|brkfst|nasht?a|nasta|नाश्ता|न्याहारी|nyahari/i,
  /lunch|dopahar|duparch|दोपहर|दुपार/i,
  /dinner|supper|raat ka|ratriche|रात का|रात्री/i,
]
/** A day can eat in two towns. First what stands in the town he means, or the one he is in or rides to; what is behind him is left out. */
function eatsFor(a: Ask, days: TripDay[]) {
  const all = days.flatMap((d) => d.eat ?? [])
  const [p] = a.h.places
  if (p?.whole || (!p && a.date)) return all
  const town = p?.name ?? here(a)?.name
  if (!town) return all
  const goal = hits(town)[0]?.town?.name ?? town
  const rank = (where = '') => {
    const named = hits(where).flatMap((h) => h.town?.name ?? [])
    return named.includes(goal) || where.toLowerCase().includes(goal.toLowerCase()) ? 0 : named.length ? 2 : 1
  }
  const near = all.filter((e) => rank(e.where) < 2)
  return (near.length || p ? near : all).sort((x, y) => rank(x.where) - rank(y.where))
}
function eat(a: Ask): Answer {
  const [p] = a.h.places
  const days = aboutDays(a)
  const all = eatsFor(a, days)
  const code = p?.code ?? (a.date ? days[0]?.states.at(-1) : (codeNow(a) ?? days[0]?.states.at(-1)))
  const maps = way({ name: p ? `food in ${placeName(p)}` : 'restaurant' }, 'Search on the map')
  const when = a.h.ideas.has('when') && !p
  const which = MEALS.find((re) => re.test(a.h.text))
  const meal = a.t.line.find(
    (m) =>
      !m.leg &&
      m.item.kind === 'eat' &&
      (m.end > a.t.now || a.h.dated) &&
      (istDate(m.start) === today(a) || (when && !a.date && m.start - a.t.now < 24 * 3600_000)) &&
      !p &&
      (!when || !which || which.test(m.item.text)),
  )
  if (when && !meal)
    return reply('Your plan has no hour for that.', {
      more: ['Ask at the hotel for its own hours.'],
      acts: [...bedCall(a), open('Open the plan', '/plan')],
    })
  if (meal && when)
    return reply(`${stepSay(meal)}, by your plan.`, { more: ['Ask at the hotel for its own hours.'], acts: [page(meal.day)] })
  const [first, ...rest] = all
  if (first) {
    const { from, sure, note } = trust(first, a.t.pack.sources, 'your plan')
    return reply(`${first.dish}${first.where ? `, at ${first.where}` : ''}.`.replace(/\.\.$/, '.'), {
      more: [first.note && brief(first.note), ...rest.slice(0, 2).map((e) => `${e.dish}${e.where ? `, at ${e.where}` : ''}.`), note],
      from,
      acts: [
        first.where ? way({ name: hits(first.where).some((h) => h.town) ? first.where : `${first.where}, ${days[0]?.base ?? ''}` }) : maps,
        page(days[0]),
      ],
      sure,
    })
  }
  const dish = code && dishOf(code)
  if (!dish) return reply('Nothing to eat is saved for that place.', { from: { kind: 'none' }, acts: [maps, online], sure: false })
  return reply(`Try ${dish[0]}. ${dish[1]}`, {
    more: [meal && `In your plan: ${stepSay(meal)}`, 'I know no kitchen for it. Ask at your hotel where the people of the town eat.'],
    from: phone(`what is known of ${stateName(code)}`),
    acts: [maps, online],
    sure: !p || Boolean(code),
  })
}
const noKitchen = (): Answer =>
  reply('I do not know what they sell on the way.', {
    more: ['Take water and something to eat with you.'],
    from: { kind: 'none' },
    acts: [online, open('What to carry', '/lists')],
    sure: false,
  })
function see(a: Ask): Answer {
  const one = theSight(a)
  if (one) return one
  const [p] = a.h.places
  const days = aboutDays(a)
  const soon = a.t.line.filter((m) => m.item.kind === 'see' && !m.cannot && days.includes(m.day) && (p || a.date ? true : m.end > a.t.now))
  const planned = a.own
    ? days.flatMap((d) => d.timeline.filter((x) => x.kind === 'see')).map((x) => x.text)
    : soon
        .filter((m) => !p || p.whole || m.item.lat == null || same(p, m.item))
        .map((m) => `${brief(m.item.text, 110).replace(/([^.!?])$/, '$1.')}${p ? '' : ` At ${istTime(m.start)}.`}`)
  const town = townHere(a)
  const near = town ? sightsNear(town, 4).filter((s) => !planned.some((x) => nameKey(x).includes(nameKey(s.name)))) : []
  const extra = near.map((s) => `${s.name}${s.town === town?.name ? '' : `, ${s.town}`}. ${s.why}`)
  const all = [...planned, ...extra]
  const from = planned.length ? sub(a) : phone('the saved list of sights')
  const first = soon.find((m) => m.item.lat != null)?.item
  const { note, sure } =
    first && planned.length && !a.own && !first.choice ? trust(first, a.t.pack.sources, '') : { note: undefined, sure: true }
  if (!all.length)
    return reply(`Nothing to see is saved ${p ? `for ${placeName(p)}` : 'for now'}.`, {
      from: { kind: 'none' },
      acts: [online, open('See the map', '/map')],
      sure: false,
    })
  return reply(all[0] as string, {
    more: [...all.slice(1, 4), note],
    from: planned.length && extra.length ? [from, phone('the saved list of sights')] : from,
    acts: [
      first
        ? way({ name: first.place ?? first.text, lat: first.lat, lng: first.lng })
        : near[0] && way({ name: `${near[0].name}, ${near[0].town}` }),
      page(days[0]),
      online,
    ],
    sure,
  })
}
/** Is it open: only what the plan wrote down about the days it is shut. */
/** The kinds of places people ask for without a name. A museum is no answer about a fort. */
const SORTS = [
  /\b(?:forts?|kila|qila|killa|quila|gad)\b|क़िला|किला|किल्ला/i,
  /\b(?:museums?|sangrahalay\w*)\b|संग्रहालय|म्यूज़ियम|म्यूजियम/i,
  /\b(?:temples?|mandir|devalay|devasthan)\b|मंदिर|देऊळ|देवळ/i,
  /\b(?:mosque|masjid|dargah)\b|मस्जिद|मशीद|दरगाह/i,
  /\b(?:church|cathedral|basilica|girja\w*)\b|चर्च|गिरजा/i,
  /\b(?:gurudwara|gurdwara|sahib)\b|गुरुद्वारा|गुरुद्वारे/i,
  /\b(?:monastery|gompa|math|stupa)\b|मठ|स्तूप/i,
  /\b(?:palace|mahal|rajwada)\b|महल|राजवाडा/i,
  /\b(?:lake|jheel|talav|talao|talab)\b|झील|तालाब|तलाव/i,
  /\b(?:zoo|parks?|gardens?|bagh|udyan|sanctuary)\b|चिड़ियाघर|पार्क|बाग|उद्यान/i,
  /\b(?:caves?|gufa)\b|गुफा|लेणी|लेण्या/i,
  /\b(?:markets?|bazaa?r)\b|बाज़ार|बाजार/i,
  /\b(?:beach|samudra kinara)\b|बीच(?= |$)|समुद्रकिना/i,
]
function isOpen(a: Ask): Answer {
  const date = today(a)
  const days = a.h.places.length ? aboutDays(a) : [srcOn(a.t, date)].filter((x): x is TripDay => Boolean(x))
  const words = nameKey(a.h.text)
    .split(' ')
    .filter((w) => w.length > 3)
  const planned = days.flatMap((d) => d.timeline.filter((x) => x.kind === 'see'))
  const sort = SORTS.filter((x) => x.test(a.h.text))
  // What he calls it has to be in its name. Only where no name says it, the line in the plan may.
  const called = planned.filter((x) => sort.some((r) => r.test(x.place ?? x.text)))
  const items = !sort.length ? planned : called.length ? called : planned.filter((x) => sort.some((r) => r.test(x.text)))
  const fits = (x: TimelineItem) =>
    (nameWords(a).length ? nameWords(a) : words).filter((w) =>
      nameKey(`${x.text} ${x.place ?? ''}`)
        .split(' ')
        .includes(w),
    ).length
  const other = theSight(a)
  if (other) return other
  const names = [...new Set(items.map((x) => x.place ?? ''))].filter(Boolean)
  if (sort.length && names.length > 1 && !nameWords(a).length)
    return reply('Which one do you mean?', {
      from: { kind: 'none' },
      acts: [
        ...names
          .slice(0, 2)
          .map((n) => open(n, `/ask?q=${encodeURIComponent(`Is ${n} open ${date === a.t.today ? 'today' : onDay(date, a.t.today)}?`)}`)),
        online,
      ],
      sure: false,
    })
  const best = items.filter((x) => fits(x) > 0).sort((x, y) => fits(y) - fits(x))[0] ?? (nameWords(a).length ? undefined : items[0])
  if (!best)
    return reply('I do not know its opening hours.', {
      // He has named something else. What the plan has on that day is no answer to it.
      more: [
        planned.length && !nameWords(a).length && !a.h.places.length && !a.h.odd.length
          ? `In your plan that day: ${list([...new Set(planned.map((x) => (a.own ? undefined : x.place) ?? brief(x.text, 60)))].slice(0, 3))}.`
          : undefined,
      ],
      from: { kind: 'none' },
      acts: [online],
      sure: false,
    })
  const shut = best.shut?.map((d) => d.slice(0, 3)) ?? []
  const name = best.place ?? brief(best.text, 60)
  const { from } = trust(best, a.t.pack.sources, 'your plan')
  const acts = [way({ name, lat: best.lat, lng: best.lng }), online]
  if (shut.includes(dowOf(date))) return reply(`No. ${name} is closed on ${list(shut)}, and that is ${prettyDate(date)}.`, { from, acts })
  return reply(
    shut.length
      ? `Yes, by the plan. ${name} is closed only on ${list(shut)}.`
      : `I do not know its hours. ${name} is in your plan${a.h.dated ? ` ${onDay(date, a.t.today)}` : ''}, and nothing says that it is closed.`,
    { more: [brief(best.text), 'A holiday can change that. Ask before you go far.'], from, acts, sure: shut.length > 0 },
  )
}
function saved(a: Ask, what: 'cash' | 'network'): Answer {
  const [src] = aboutDays(a)
  const text = src?.[what]
  if (!text)
    return reply(what === 'cash' ? 'Nothing about cash is saved for that day.' : 'Nothing about the network is saved for that day.', {
      more: [
        what === 'cash'
          ? 'Carry enough for a bed, a meal and a bus.'
          : 'This app works without a network. Tickets and plan are on the phone.',
      ],
      from: { kind: 'none' },
      acts: [what === 'cash' ? way({ name: 'ATM' }, 'Search for an ATM') : open('No signal', '/help/no-signal'), online],
      sure: false,
    })
  return reply(brief(text, 220), {
    more: [`That is for ${src.base}.`],
    acts: [page(src), what === 'cash' ? open('Open my money', '/money') : open('No signal', '/help/no-signal')],
  })
}
/** The way by road is a guess from the map, and is said to be one. A ride of the plan knows its own length. */
function far(a: Ask): Answer {
  const [p, q] = a.h.places
  const to = a.h.ends.to ?? q ?? p
  // On the way there, "how far" is how long it still takes. The place where a ride ends is not where he is.
  const on = ride.aboard(a)
  const way2 = on?.leg && to && !a.h.ends.from && ride.rideFor(a, 'on board')
  if (way2 && way2.m === on) return ride.long(a)
  const from = q ? (to === p ? q : p) : a.here ? { name: townNear(a.here, 60)?.name ?? 'here', ...a.here } : here(a)
  const ends = [from, to].map((x) => x && ((x.lat != null ? townNear(x, 30) : undefined) ?? hits(x.name)[0]?.town))
  const [x, y] = ends
  const r = to && ride.ridesOf(a).find((r) => same(to, landing(r.b.leg, r.b.option)) && from && same(from, r.b.option.from))
  if (!to) {
    const l = a.h.ideas.has('home') ? home(a) : ride.long(a)
    const km = l.more?.find((x) => /^\d+ km\.$/.test(x))
    // The plan knows the length of a whole ride, never where the train is on it.
    return /\bk\.?m\b|kilom|किलोम|किमी|कि\.मी/.test(a.h.text)
      ? {
          ...l,
          say: `${km ? `The whole ride is ${km}` : 'The kilometres are not on the phone.'} ${l.say}`,
          more: l.more?.filter((x) => x !== km),
          sure: false,
        }
      : l
  }
  if (r?.b.option.km && ride.timed(r))
    return reply(`${r.b.option.km} km by the ride in your plan, ${duration(r.b.arrives - r.b.departs)}.`, {
      more: [ride.line(a, r)],
      acts: [open('Open the ticket', `/tickets/${r.b.leg.id}`)],
    })
  if (!x || !y)
    return reply(`I do not know how far it is to ${placeName(to)}.`, {
      from: { kind: 'none' },
      acts: [way({ name: to.name, lat: to.lat, lng: to.lng }), online],
      sure: false,
    })
  const h = hop(x, y)
  return reply(h.way === 'near' ? `${y.name} is right here.` : `About ${h.km} km from ${x.name} to ${y.name}. ${hopWords(h)}`, {
    more: ['It is worked out from the map, not from a timetable.'],
    from: phone('the map on this phone'),
    acts: [way({ name: y.name, lat: y.lat, lng: y.lng }), online],
    sure: false,
  })
}
const farStation = (a: Ask): Answer =>
  reply(`How far the ${ride.stand(a)} is from here is not on the phone. The map shows it.`, {
    more: [
      ride.beAt(a).say,
      a.h.ideas.has('local') || a.h.ideas.has('price')
        ? 'What a rickshaw takes is not here either. Look in a taxi app first, then agree on the full price before you sit down.'
        : undefined,
    ],
    acts: [...ride.from(a).acts.filter((x) => x.act.do === 'way'), online],
    from: phone('your plan'),
    sure: false,
  })
const FROM_HERE = /\bfrom here\b|\b(?:yaha+n?|yahin|idhar) se\b|\bith(?:un|oon)\b|इथून|येथून|यहाँ से|यहां से|यहीं से|इधर से/
/** What goes from where he stands to another town. Nobody has looked that up, but the map knows how far it is. */
function fromHere(a: Ask, from: string, p: Place): Answer {
  const mode = a.h.ideas.has('bus') ? 'bus' : a.h.ideas.has('flight') ? 'flight' : a.h.ideas.has('train') ? 'train' : 'ride'
  const to = placeName(p)
  const km = p.whole ? undefined : far({ ...a, h: { ...a.h, ends: { to: p } } }).say
  const r = ride.rideFor(a)
  return reply(
    `Which ${mode === 'bus' ? 'buses go' : mode === 'ride' ? 'rides go' : `${mode}s go`} from ${from} to ${to} is not on the phone.`,
    {
      more: [
        mode === 'bus' ? 'Ask at the enquiry counter of the bus stand.' : mode === 'train' ? 'Ask at the station, or call 139.' : undefined,
        km?.startsWith('About') && km,
        r && `Your plan goes there too: ${ride.line(a, r)}`,
      ],
      from: { kind: 'none' },
      acts: [
        online,
        mode === 'train'
          ? web('Look on IRCTC', IRCTC)
          : mode === 'bus' && way({ name: `bus stand ${from}` }, 'Show the way to the bus stand'),
        mode === 'train' && call('Call 139', '139'),
      ],
      sure: false,
    },
  )
}
function wayTo(a: Ask, has: Has): Answer {
  const [p] = a.h.places
  if (a.h.ends.from) return ride.leave(a)
  if (has('home')) return home(a)
  const r = p && ride.rideFor(a)
  // "How do I get to X", and the plan only comes near it: a ride to another town is no answer.
  const road = p && far(a).say
  const inPlan = p && (p.whole || namesOf(a.t.pack).some((x) => x.key === nameKey(p.name)))
  if (p && r && inPlan && (r.m ? r.m.start : r.b.departs) > a.t.now) return ride.leave(a, r)
  if (has('station', 'train', 'bus', 'flight', 'airport')) return ride.from(a)
  if (p)
    return reply(`I can show you the way to ${placeName(p)} on the map.`, {
      more: [
        !inPlan && 'It is not in your plan.',
        !p.whole && road?.startsWith('About') && road,
        !inPlan && Number(road?.match(/\d+/)?.[0]) < 90 && 'Ask at the bus stand if a bus goes there, or take a cab for the day.',
      ],
      acts: [way({ name: placeName(p), lat: p.lat, lng: p.lng }), online],
    })
  return reply('Where to? I can show you the way to your bed or to your next ride.', {
    acts: [...sleep(a, () => false).acts.filter((x) => x.act.do === 'way'), ...ride.from(a).acts.filter((x) => x.act.do === 'way')],
    sure: false,
  })
}
function driver(a: Ask): Answer {
  const src = srcOn(a.t, tonightOf(a))
  const card = src?.showDriver
  if (!card) return sleep(a, () => false)
  return reply(card.local, {
    more: [card.roman, `Show this to the driver. It is where you sleep: ${src.stay?.area ?? src.base}.`],
    acts: [
      { label: 'Copy it', act: { do: 'copy', text: card.local } },
      src.stay && way({ name: src.stay.area, lat: src.stay.lat, lng: src.stay.lng }),
      page(src),
    ],
  })
}
const body = (a: Ask): Answer =>
  reply(a.t.body.pace === 'unknown' ? 'I do not know how you are. You have not told me how you slept.' : a.t.body.say, {
    more: a.t.body.why.slice(0, 3),
    from: phone('what you wrote down about yourself'),
    acts: [open('How I am', '/body'), open('I need a day of rest', '/fix?why=rest')],
    sure: a.t.body.pace !== 'unknown',
  })

/** It opens the door and never goes through it: nothing is bought by a sentence. */
const cannotBook = (has: Has): Answer => {
  const bed = has('sleep')
  return reply(bed ? 'I cannot book a bed for you.' : 'I cannot book or change a ride for you.', {
    more: [bed ? 'Ring the hotel, or ask at the door.' : 'Ask your hotel to call one, or buy the ticket yourself.'],
    from: phone('this phone'),
    acts: [online, bed ? undefined : web('Open IRCTC', IRCTC), open('See all tickets', '/tickets')],
  })
}
// ---------- the rest ----------
const noWords = (_: Ask): Answer =>
  reply('I cannot translate without a network.', { from: { kind: 'none' }, acts: [online, open('See today', '/go')], sure: false })
const noNews = (): Answer => reply('News and results are not on the phone.', { from: { kind: 'none' }, acts: [online], sure: false })
const offline = (): Answer =>
  reply('Your plan, your tickets, your money and the help pages work without a network.', {
    more: ['Only live trains, news and questions to the internet need one.'],
    from: phone('the app on this phone'),
    acts: [open('See today', '/go'), open('Open the help pages', '/help')],
  })
const CHEAP =
  /(?=.*(?:\b(?:cheap\w*|sast[aei]|swast[a]?|budget)\b|सस्त|स्वस्त))(?=.*(?:\b(?:rooms?|hotels?|kamr[ae]|lodges?|hostels?|stay|bed|dorm|kholi)\b|कमर|होटल|हॉटेल|लॉज|खोली|रूम))/
/** No price of a room is on the phone, but how to find a cheap one is no secret. */
function cheapBed(a: Ask): Answer {
  const [p] = a.h.places
  const town = (p && placeName(p)) ?? here(a)?.name
  return reply(`I know no room prices${town ? ` in ${town}` : ''}. The map app shows the cheap ones, with their prices.`, {
    more: [
      'Ask at two or three doors, and see the room before you pay.',
      'Ask for the full price, with tax, and if they take your ID.',
      !p && bedOf(a)?.name ? `A bed is saved for tonight: ${bedOf(a)?.name}.` : undefined,
    ],
    from: { kind: 'none' },
    acts: [way({ name: `cheap hotels${town ? ` in ${town}` : ''}` }, `Cheap rooms${town ? ` in ${town}` : ''}`), online],
    sure: false,
  })
}
const priceless = (a: Ask, other = false): Answer =>
  a.h.ideas.has('sleep')
    ? cheapBed(a)
    : !other && (a.h.places.length || a.h.ideas.has('ticket'))
      ? ride.fare(a)
      : reply('I do not know that price.', {
          more: ['Ask two people before you pay.'],
          from: { kind: 'none' },
          acts: [online, open('Open my money', '/money')],
          sure: false,
        })
function social(a: Ask, has: Has): Answer | undefined {
  const g = () => (a.t.phase === 'after' ? 'The trip is over.' : a.own ? undefined : `${screen(a).ride.big}.`)
  const acts = [open('See today', '/go')]
  const me = phone('this phone')
  if (has('who'))
    return reply('I am Musafir, the travel companion on this phone. I am a program, not a person.', {
      more: ['I answer from your plan, your tickets and the saved rules. That works without a network.'],
      from: me,
      acts,
    })
  if (has('can', 'help'))
    return reply('Ask me about your trains, your bed, your money, your permits or the next hours.', {
      more: ['"When do I leave?"', '"Where do I sleep tomorrow?"', '"How much is left?"', '"My phone is gone"'],
      from: me,
      acts: [...acts, open('Help in trouble', '/help')],
    })
  if (has('how')) return reply('I am fine. How are you?', { more: [g()], from: me, acts: [open('How I am', '/body'), ...acts] })
  if (has('thanks')) return reply('You are welcome. Travel well.', { from: me, acts })
  if (has('bye')) return reply('Travel well. I am here when you need me.', { from: me, acts })
  if (has('hello')) return reply('Hello. What do you need?', { more: [g()], from: me, acts })
  if (has('fine2') && a.h.words < 4) return reply('Good.', { more: [g()], from: me, acts })
  return undefined
}
// ---------- he is asked back ----------
const question = (a: Ask, id: Id): Button => {
  const q = plain(a, id)
  return open(q, `/ask?q=${encodeURIComponent(q)}`)
}
/** What a person most likely wants to know at this hour. */
function moment(a: Ask): Id[] {
  const { t } = a
  if (t.phase === 'after') return ['spent', 'states', 'day']
  if (t.phase === 'before') return ['leave', 'todo', 'toBook']
  if (a.own) return inside(a) ? ['arrive', 'next', 'sleep'] : ['next', 'sleep', 'toBook']
  if (ride.aboard(a)) return ['off', 'arrive', 'sleep']
  if (t.focus.stuck) return ['next', 'others', 'sleep']
  const r = ride.nextRide(a)
  if (r?.m && r.m.start - t.now < 8 * 3600_000) return ['leave', 'platform', 'sleep']
  return istTime(t.now) >= '17:00' ? ['sleep', 'leave', 'next'] : ['next', 'sleep', 'leave']
}
/**
 * The one place where candidates with scores meet: what the word lists find, and what a second listener thinks (`guesses`, in the
 * same measure: 2 is one clear word). The buttons of a question back and the labels both come from here. No answer does.
 * The strongest topic stands first. A word with two slips in it counts here, and only here.
 */
function likely(a: Ask, first?: Id): { id: Id; n: number }[] {
  const ideas = new Map<Idea, number>()
  for (const i of a.h.ideas) ideas.set(i, weight(a, i) || (HINTS.has(i) ? 0.4 : 0))
  for (const w of a.h.odd) for (const i of maybe(w)) ideas.set(i, Math.max(ideas.get(i) ?? 0, LIGHT.has(i) ? 0.2 : 0.8))
  const sum = (on: ReadonlySet<Idea>) => [...on].reduce((n, i) => n + (ideas.get(i) ?? 0), 0)
  return (
    (Object.keys(TOPICS) as Id[])
      .filter((id) => !/^(?:sure|log|life|page|loss|noshow|words|news|people|cannotBook)$/.test(id))
      // "Train" alone is the next train. Another one, or which one, has to be asked for.
      .filter(
        (id) =>
          id === first ||
          (id !== 'others' && id !== 'which') ||
          ['no', 'first', 'last', 'there', 'which', 'phone'].some((i) => ideas.has(i)),
      )
      .map((id) => ({ id, key: sum(TOPICS[id].key), n: sum(TOPICS[id].key) + sum(TOPICS[id].also) * 0.3 + (id === first ? 0.5 : 0) }))
      .map((x) => {
        const more = a.guesses?.find((g) => g.id === x.id)?.n ?? 0
        return { id: x.id, key: x.key + more, n: x.n + more }
      })
      .filter((x) => x.key > 0 && x.n >= 0.4)
      .sort((x, y) => y.n - x.n)
  )
}
/** Never a guess. It says so, and the two or three questions he most likely meant are one tap away. */
function notSure(a: Ask, first?: Id): Answer {
  // A town the plan does not have. That much is certain, whatever else he means.
  const far = a.h.places.find((p) => !p.whole && !daysIn(a.t, p).length && !ride.touches(a, p))
  if (far && a.h.places.length === 1 && a.h.words < 10 && !a.h.ideas.has('tame')) {
    if (['ride', 'train', 'bus', 'flight'].some((x) => a.h.ideas.has(x as Idea))) return ride.noRide(a)
    if (/\b(?:ja+na|ja+ne|jaych\w*|jay?cha|go|going|visit|plan)\b|जाना|जाने|जायच|प्लान/.test(a.h.text)) return notIn(a, far)
  }
  const near = likely(a, first)
  const some = near.slice(0, 3).map((x) => question(a, x.id))
  const rest = moment(a).map((id) => question(a, id))
  // Two questions as buttons, and the third place is for looking online. What is left over is still said in words.
  const offer = [...some, ...rest].filter((b, i, all) => all.findIndex((x) => x.label === b.label) === i).slice(0, 3)
  const also = (n: number) => offer.slice(n).map((b) => `Or ask: "${b.label}"`)
  const from: From = { kind: 'none' }
  // A joke or a song is no cry for help.
  // A person, a pain or a fear in a sentence nobody understood: then the number costs one line, and may be all that counts.
  const uneasy = (['stranger', 'prowl', 'hurt', 'peril', 'menace', 'gloom', 'unsafe', 'help'] as const).some((x) => a.h.ideas.has(x))
  if ((told(a.h) || uneasy) && !a.h.ideas.has('art') && !a.h.ideas.has('trivia') && !a.h.ideas.has('tame'))
    return reply(
      `${(near[0]?.n ?? 0) < 2 ? 'I did not understand that.' : 'I am not sure what you mean.'} If you are hurt or in danger, call 112.`,
      {
        more: ['You can ask me, for example, one of these.', ...also(1)],
        from,
        acts: [call('Call 112', '112'), ...offer.slice(0, 1), online],
        sure: false,
      },
    )
  // No topic, and only the shadow of a word: this is not about the trip, or about something that no phone should guess at.
  if (first === 'news' || (!first && ((near[0]?.n ?? 0) < 2 || (['safe', 'trivia', 'art'] as const).some((x) => a.h.ideas.has(x)))))
    return reply('I did not understand that.', {
      more: ['You can ask me, for example, one of these.'],
      from,
      acts: [online, ...some, ...rest],
      sure: false,
    })
  return reply('I am not sure what you mean. Is it one of these?', {
    more: also(2),
    from,
    acts: [...offer.slice(0, 2), online],
    sure: false,
  })
}
/** The rule he most likely asks about, as a plain question. */
const LAWS: [Idea, string][] = [
  ['alcohol', 'Can I drink alcohol here?'],
  ['luggage', 'How much luggage can I take?'],
  ['papers', 'Which ID do I need on the train?'],
  ['smoke', 'Can I smoke on the train?'],
  ['charging', 'Can I charge my phone at night?'],
  ['fine', 'What is the fine without a ticket?'],
  ['general', 'How do I get an unreserved ticket?'],
]
