import { addDays, daysBetween, dowOf, duration, istDate, istTime, prettyDate } from '../core/clock'
import { dayNumber } from '../core/days'
import { dueSay } from '../core/glance'
import { goodFor } from '../core/held'
import { inr, readMoney } from '../core/money'
import { goalOf, landing, lostTrack, type Night, nightAt, nightDate, permitNow, plainName, stateAt } from '../core/planner'
import { type Due, dueList } from '../core/todo'
import type { Permit, StateCode, TimelineItem, TripDay } from '../core/types'
import { dishOf, hop, hopWords, PERMIT, sightsNear } from '../journey/atlas'
import { hits } from '../journey/names'
import type { Change } from '../journey/route'
import { type Tag, talk } from '../journey/talk'
import { hear, type Idea, maybe, nameKey, ordinary, type Place, plainly } from './hear'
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
}
/**
 * Answers from what is saved on this phone, and from nothing else. A change of the plan comes back as a change, and the map shows it.
 * What nobody has looked up, or what only the railway knows at this minute, is said in one sentence, with the way to find out.
 */
export function answer(q: string, t: AskTrip, more: More = {}): { change: Change[] } | { answer: Answer } {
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
  const a: Ask = { t, h, own, here: more.here, checks: more.checks, date }
  // "Is 10001 late": a number that is a train, in the plan or not, speaks of a train. With money beside it, it is a sum.
  const kind = ['money', 'spend', 'price', 'paid', 'log', 'perday', 'trivia'].some((i) => h.ideas.has(i)) ? undefined : ride.kindOf(a)
  if (kind) (h.ideas as Set<Idea>).add(kind)
  const has = (...x: Idea[]) => x.some((i) => h.ideas.has(i))

  // Life first. "I am vomiting blood" is no wish for one more day in this town.
  if (has('grave')) return { answer: danger(a) }
  if (has('low')) return { answer: trouble(a, 'alone-and-low') }
  if (has('threat')) return { answer: trouble(a, 'feel-unsafe') }
  // He tells how late it is. That is news for the plan, and no question.
  if (h.late && !has('refund', 'cancel')) return { answer: ride.toldLate(a, h.late) }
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
    return { answer: trouble(a, page, { label: 'Stay here one more day', act: { do: 'change', change: said.change } }) }
  }
  // "No, leave it." With a permit or a life in the same sentence, "no" is not the whole of it.
  const only = h.odd.length < 2 && !h.places.length && [...h.ideas].every((i) => i === 'no' || i === 'still' || weight(a, i) === 0)
  if (!said.ask && !ghost && only)
    return { answer: reply('Good. Then nothing changes.', { more: ['The plan stays as it is.'], acts: [open('See today', '/go')] }) }
  const pick = topic(a, has, said.ask ?? { kind: 'other' })
  // A wrong answer said with confidence is worse than a question back.
  return { answer: pick && clear(a, pick.id) ? pick.say() : notSure(a, pick?.id) }
}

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
    sleep: `Where do I sleep ${there(a) || day || 'tonight'}?`,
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
}
const is = (id: Id, say: () => Answer): Pick => ({ id, say })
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
  if (id === 'sure') return true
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
  if (paid) return is('sure', () => paid)
  // "Day 9" alone is the page of that day.
  if (h.day && a.date && h.words < 4 && h.places.length === 0) return is('sure', () => planOf(a, a.date as string))

  // ---------- trouble ----------
  // "Scared that I sleep through my stop" is a question about the stop.
  if (has('unsafe') && !rides && !has('tame') && !has('catch', 'miss', 'late', 'off', 'alarm'))
    return is('sure', () => trouble(a, 'feel-unsafe'))
  if (has('emergency') && has('rail', 'train', 'complaint') && /help ?line|हेल्प ?ला/.test(h.text) && !has('police', 'hospital', 'rescue'))
    return is('sure', () => rule(['helpline-139', 'rail-madad']))
  if (
    has('emergency') ||
    (has('rescue') && !rides && !has('ticket', 'sleep', 'money', 'plan', 'permit', 'phone')) ||
    (has('police') && !has('near', 'where', 'station'))
  )
    return is('sure', () => (has('rescue') && has('need', 'call', 'help') ? danger(a) : numbers(a, has)))
  // A doctor on the train: the railway sends one to the next station.
  if (has('hospital') && (rides || ride.aboard(a)?.option?.mode === 'train') && !has('near', 'lost'))
    return is('sure', () => numbers(a, has))
  if (has('hospital') && !has('near', 'where') && has('need', 'call', 'help')) return is('sure', () => danger(a))
  if (has('astray')) return is('sure', () => wayBack(a))
  if (has('noroom') || (has('full') && has('sleep'))) return is('noroom', () => trouble(a, 'no-room-midnight'))
  const ill = health(has)
  // "I am sleepy, when must I get up": that is no illness, and he wants to know something else.
  const only =
    ill !== 'exhausted' || !has('miss', 'catch', 'when', 'which', 'many', 'alarm', 'plan', 'todo', 'see', 'eat', 'way', 'station')
  // "Sleepy, when must I wake up for my station": that is where he gets out.
  if (ill === 'exhausted' && has('alarm') && has('station') && ride.aboard(a)) return is('sure', () => ride.off(a))
  if (ill && only && !has('near') && !(has('sleep') && has('phone', 'call'))) return is('sure', () => trouble(a, ill))
  // "My card is at home, will a photo do": the rule, and not the page about lost papers.
  if (has('papers') && has('may', 'rules') && !has('flight') && /photo|copy|xerox|digital|scan|फोटो|झेरॉक्स/.test(h.text))
    return is('sure', () => rule(['valid-id']))
  // Both ends are said, and the plan has no such ride.
  if (rides && h.ends.from && h.ends.to && !ride.rideFor(a) && !has('refund', 'cancel', 'miss', 'cancelled'))
    return is('sure', () => ride.noRide(a))
  // "Does any of my trains pass through Hampi"
  if (
    rides &&
    h.places.length &&
    /\b(?:pass(?:es|ing)? (?:through|by)|go(?:es)? through|via|hote hue|hokar|stops? (?:at|in))\b|होते हुए|होकर/.test(h.text) &&
    !ride.rideFor(a)
  )
    return is('sure', () => ride.noRide(a))
  if (has('lost') || (has('nofind', 'gone') && has('phone', 'money', 'cash', 'wallet', 'papers', 'permit', 'ticket') && !has('sleep'))) {
    if (has('ticket') && !has('train')) return is('sure', () => lostTicket(a))
    if (has('papers', 'permit')) return is('sure', () => trouble(a, 'lost-papers'))
    if (has('phone')) return is('sure', () => trouble(a, 'lost-phone'))
    if (has('wallet', 'money', 'cash', 'luggage')) return is('sure', () => trouble(a, 'robbed-or-lost-wallet'))
    if (!has('day')) return is('robbed', () => trouble(a, 'robbed-or-lost-wallet'))
  }
  if (has('deadphone')) return is('deadPhone', () => trouble(a, 'dead-phone'))
  if (has('blocked') && !has('miss') && !(has('leave', 'when') && !told(h))) return is('blocked', () => trouble(a, 'road-blocked'))
  if (has('bandh')) return is('bandh', () => trouble(a, 'bandh-curfew'))

  // ---------- rules and papers ----------
  // "Is the water safe", "who built this fort": nothing about it is saved, and a guess could hurt.
  if (has('safe', 'trivia')) return undefined
  if (has('live') && !rides) return is('news', noNews)
  if (has('say')) return is('words', () => noWords(a))
  if (has('doit') && (rides || has('sleep', 'eat', 'ticket'))) return is('cannotBook', () => cannotBook(has))
  // At the gate of such a state "my papers" are the permit.
  if (has('permit') || (has('papers', 'need', 'gate') && h.places.some((p) => p.code && PERMIT[p.code] !== undefined)))
    return is('permit', () => permit(a, has))
  if (
    has('refund') ||
    (has('cancel') &&
      (has('ticket', 'money', 'rules', 'if', 'sleep', 'price') || rides) &&
      !has('cancelled') &&
      !(ride.kindOf(a) && h.words < 4))
  )
    return is('refund', () => refund(a, has))
  // "90007 cancel", and not a word more, is what the board says.
  if (has('cancelled') || (has('cancel') && ride.kindOf(a) && h.words < 4)) return is('cancelled', () => cancelled(a))
  // Somebody sits in his seat: the railway has a number for that.
  if (
    has('complaint') &&
    (/seat|berth|सीट|बर्थ/.test(h.text) ||
      (ride.aboard(a)?.option?.mode === 'train' && /complain|shikayat|takrar|शिकायत|तक्रार|gand[aei]|गंद|घाण|ghaan|dirty/.test(h.text)))
  )
    return is('sure', () => rule(['rail-madad', 'helpline-139']))
  const law = has('perday') ? undefined : lawOf(has, rides)
  // "Can I take an earlier train" asks for a train, and for no rule.
  if (has('earlier', 'after2') && rides && !has('ticket', 'refund')) return is('others', () => ride.others(a))
  // "The Goa train says waiting: Tatkal now, or wait for the chart?" His ticket first, and it names the hour of the chart.
  if (has('waitlist') && has('chart') && (rides || h.places.length || a.date)) return is('sure', () => ride.isBooked(a))
  if (law) return is('rules', () => (law.length ? rule(law) : noRule(a, has)))

  // ---------- what the phone can work out ----------
  if (has('sunrise', 'sunset') || (has('sun') && has('when'))) return is('sun', () => sun(a, has))
  if (has('weather')) return is('weather', () => weather(a))
  const near = nearKind(has)
  if (near) return is(near[0] as Id, () => nearest(a, near))

  // ---------- tickets ----------
  if (has('ref') && has('sleep')) return is('bedRef', () => sleep(a, has))
  if (rides && has('many') && has('all', 'left', 'still') && !has('money', 'spend', 'price', 'paid', 'ticket', 'seat'))
    return is('count', () => count(a))
  if (has('tatkal')) return is('tatkal', () => ride.tatkal(a))
  if (has('ref', 'pnr') && (has('desk') || /\b(?:desk|reception)\b|रिसेप्शन/.test(h.text)) && !rides)
    return is('sure', () => sleep(a, (...x) => x.includes('ref') || has(...x)))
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
  if (has('gone') && rides) return is('leave', () => ride.leave(a))
  if (has('catch') || (has('late') && has('me') && !rides)) return is('catch', () => ride.catchIt(a))
  if (has('late') || (has('whereis') && rides && !has('station', 'airport'))) return is('late', () => ride.isLate(a))
  if (has('price'))
    return is(has('sleep') && !rides && !has('spend', 'refund') ? 'sure' : 'fare', () =>
      rides || ride.kindOf(a) ? ride.fare(a) : priceless(a, has('mine', 'local', 'eat', 'sleep')),
    )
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
    if (said[0]) return reply(said[0], { more: said.slice(1, 3), acts: [online], sure: false })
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
  if (has('tatkal')) return rule(['tatkal-refund'])
  if (has('late')) return rule(['late-3h'])
  if (has('cancelled')) return rule(['train-cancelled'])
  if (has('flight', 'airport')) return rule(['free-cancel-48h', 'no-show-taxes'])
  if (has('miss')) return rule(['missed-connection', 'late-3h'])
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
function cancelled(a: Ask): Answer {
  const r = ride.rideFor(a, 'on board')
  const said = ride.named(a)
  const back = rules.find((x) => x.id === 'train-cancelled')
  const asks = /^(is|has|was|kya|क्या)\b|\b(kya|ka)\s*\??$|क्या|का\s*\??$/.test(a.h.text)
  if (said && !r) {
    const no = ride.noRide(a)
    return asks ? no : { ...no, say: `${no.say} So nothing changes for you.` }
  }
  const train = !r || r.b.option.mode === 'train'
  const next = ride.nextRide(a)
  const before = said && r?.m && next?.m && next.m.n < r.m.n ? next : undefined
  const which = said && r ? `${plainName(r.b.option)}, ${r.b.leg.from} to ${ride.goal(r)}, ${onDay(ride.dayOf(r), a.t.today)}. ` : ''
  return reply(
    asks
      ? `I cannot see that without a network.${r ? ` In your plan is ${ride.line(a, r)}` : ''}`
      : train
        ? `${which}The whole fare comes back by itself. Now choose what else goes.`
        : `${which}Ask them for the money or for the next one. Then choose what else goes.`,
    {
      more: [
        before && !asks && `The rides before it are not touched. Next is still: ${ride.line(a, before)}`,
        ...(r ? ride.waysFor(a, r) : []).filter((x) => /\d\d:\d\d/.test(x)).slice(0, 2),
        train && back && brief(back.value ?? ''),
      ],
      from: [sub(a), ...(train && back ? [ruleTrust(back).from] : [])],
      acts: asks
        ? [...ride.live(r?.b.option).slice(0, 2), open('If it is cancelled', '/help/train-cancelled')]
        : [r && !a.own ? ride.choose(a, r) : undefined, open('What to do now', '/help/train-cancelled'), call('Call 139, press 2', '139')],
      sure: !asks,
    },
  )
}
/** Which of the permits, from when, and what he needs for it. */
function permit(a: Ask, has: Has): Answer {
  const { t } = a
  const all = t.pack.permits.filter((p) => p.needed && !t.plan.lost.includes(p.state))
  const inn = (p: Permit) => permitNow(t.pack, t.plan, p)
  const pages = open('Open my permits', '/permits')
  const p0 = a.h.places.find((p) => p.code)
  const code = p0?.code
  if (code) {
    const p = t.pack.permits.find((x) => x.state === code)
    const name = stateName(code)
    if (!p)
      return PERMIT[code] === undefined
        ? reply(`No, ${name} asks for none, as far as I know.`, { from: phone('the list of states on this phone'), acts: [online, pages] })
        : reply(`Yes, ${name} asks visitors for an Inner Line Permit.`, {
            more: ['It is not in your plan, so nothing is prepared for it.'],
            from: phone('the list of states on this phone'),
            acts: [PERMIT[code] ? web('Official page', PERMIT[code]) : null, online],
          })
    const { from, sure, note } = trust(p, t.pack.sources, 'your plan')
    if (!p.needed)
      return reply(`No, you do not need one for ${name}.`, {
        more: [brief(p.validity ?? p.gotchas?.[0] ?? ''), note],
        from,
        acts: [pages],
        sure,
      })
    return one(a, p, has)
  }
  if (!all.length) return reply('No permit is needed on this journey, as far as I know.', { acts: [pages, online] })
  const next = all.filter((p) => (inn(p).entry ?? '') >= t.today).sort((x, y) => (inn(x).entry ?? '').localeCompare(inn(y).entry ?? ''))
  const inside = all.find((p) => srcOn(t, t.today)?.states.includes(p.state))
  if (has('need') || all.length === 1) return one(a, next[0] ?? inside ?? (all[0] as Permit), has)
  return reply(
    next.length
      ? `The next one is for ${stateName((next[0] as Permit).state)}, from ${prettyDate(inn(next[0] as Permit).entry ?? t.today)}.`
      : 'No more permits ahead. You have been through all of those states.',
    {
      more: all.map(
        (p) => `${stateName(p.state)}: ${inn(p).entry ? `from ${prettyDate(inn(p).entry as string)}` : 'not in the plan now'}.`,
      ),
      acts: [pages, open('My papers', '/papers')],
    },
  )
}
function one(a: Ask, p: Permit, has: Has): Answer {
  const { t } = a
  const now = permitNow(t.pack, t.plan, p)
  const { from, sure, note } = trust(p, t.pack.sources, 'your plan')
  const docs = p.documents?.length ? `You need: ${list(p.documents.map((d) => d.replace(/\.$/, '')))}.` : undefined
  const by =
    p.applyBy &&
    (!/^\d{4}-\d\d-\d\d$/.test(p.applyBy)
      ? brief(p.applyBy)
      : p.applyBy < t.today
        ? `The day to apply was ${prettyDate(p.applyBy)}. If you have not, do it now.`
        : `Apply by ${prettyDate(p.applyBy)}.`)
  const late = t.pack.days.length && now.entry && now.entry < t.today
  return reply(
    `Yes, ${stateName(p.state)} asks for a permit${now.entry ? `, from ${prettyDate(now.entry)}` : ''}${now.leave && now.entry ? ` to ${prettyDate(now.leave)}` : ''}.`,
    {
      more: list2([
        docs && brief(docs, 200),
        now.moved && !now.stillGood && p.entryOn && now.entry
          ? `Your plan has moved. Look if the dates on the permit still fit.`
          : undefined,
        has('when') || !docs ? by : !late && by,
        p.feeInr != null && has('many', 'price') ? `It costs ${typeof p.feeInr === 'number' ? inr(p.feeInr) : p.feeInr}.` : undefined,
        p.processing && brief(p.processing, 120),
        note,
      ]),
      from,
      acts: [open('Open my permits', '/permits'), p.portal ? web('Official page', p.portal) : null, open('My papers', '/papers')],
      sure,
    },
  )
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
  if (!hit)
    return reply(`No ${word} is on the saved streets around ${from.name === 'here' ? 'you' : from.name}.`, {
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
  const night: Night | null | undefined = a.own ? undefined : nightAt(t.pack, t.plan, t.line, tonight ? t.now : nightOf(date), t.done)
  const day = a.own ? src : night?.kind === 'bed' ? night.day : undefined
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
    /\b(chai|tea|coffee|samosa|food|khana|lunch|dinner|breakfast|nashta|thali|snacks?|water|pani|biryani|dosa|jevan|vada ?pav|juice|fruit)\b|चाय|खाना|चहा|जेवण|नाश्ता/i,
    'Food',
  ],
  [/\b(hotel|room|bed|hostel|lodge|dorm|stay)\b|होटल|रूम|हॉटेल/i, 'Bed'],
  [/\b(auto|rickshaw|riksha|cab|taxi|uber|ola|metro|scooter|local)\b|ऑटो|रिक्शा|टैक्सी/i, 'Local'],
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
  return reply(`${inr(amount)} for ${word || of.toLowerCase()}. Shall I write it down?`, {
    more: [Boolean(second && second !== amount) && 'One after the other. Tell me the next one after that.'],
    from: phone('what you said'),
    acts: [
      { label: `Write down ${inr(amount)}`, act: { do: 'money', amount, tag: of, note: word, ...(cash === undefined ? {} : { cash }) } },
      open('Open my money', '/money'),
    ],
  })
}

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
  const done = new Set<StateCode>()
  for (const d of pages(t)) {
    if (d.date > t.today) continue
    // As on the map: today's states one by one, as he reaches them.
    for (const c of d.src.states)
      if (d.date < t.today || t.line.some((m) => m.day.day === d.src.day && m.item.state === c && m.start <= t.now && !m.cannot))
        done.add(c)
  }
  const left = t.plan.states.filter((c) => !done.has(c))
  const names = (cs: StateCode[]) =>
    cs.length ? list(cs.slice(0, 12).map(stateName)) + (cs.length > 12 ? ` and ${cs.length - 12} more` : '') : ''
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
        more: [names([...done]) && `${names([...done])}.`, `${left.length} to go.`],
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
    const s = here(a)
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
          ? `In ${s.name}${code ? `, ${stateName(code)}` : ''}, by the plan.`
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
  const say = a.own
    ? `${day} you are in ${src.base}.`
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
  if (a.own)
    return reply(`${day} you are in ${d.src.base}.`, {
      more: [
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
    const r = ride.nextRide(a)
    const now = srcOn(t, t.today)
    return reply(
      t.phase === 'before'
        ? `The trip starts ${onDay(t.pack.startDate, t.today)}.`
        : now
          ? `Today you are in ${now.base}.`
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
function eat(a: Ask): Answer {
  const [p] = a.h.places
  const days = aboutDays(a)
  const all = days.flatMap((d) => d.eat ?? [])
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
      acts: [first.where ? way({ name: `${first.where}, ${days[0]?.base ?? ''}` }) : maps, page(days[0])],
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
function isOpen(a: Ask): Answer {
  const date = today(a)
  const days = a.h.places.length ? aboutDays(a) : [srcOn(a.t, date)].filter((x): x is TripDay => Boolean(x))
  const words = nameKey(a.h.text)
    .split(' ')
    .filter((w) => w.length > 3)
  const items = days.flatMap((d) => d.timeline.filter((x) => x.kind === 'see'))
  const fits = (x: TimelineItem) =>
    words.filter((w) =>
      nameKey(`${x.text} ${x.place ?? ''}`)
        .split(' ')
        .includes(w),
    ).length
  const best = items.filter((x) => fits(x) > 0).sort((x, y) => fits(y) - fits(x))[0] ?? (a.h.odd.length ? undefined : items[0])
  if (!best)
    return reply('I do not know its opening hours.', {
      more: [items.length ? `In your plan that day: ${list(items.slice(0, 3).map((x) => x.place ?? brief(x.text, 60)))}.` : undefined],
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
  reply('How far the station is from here is not on the phone. The map shows it.', {
    more: [ride.beAt(a).say],
    acts: [...ride.from(a).acts.filter((x) => x.act.do === 'way'), online],
    from: phone('your plan'),
    sure: false,
  })
function wayTo(a: Ask, has: Has): Answer {
  const [p] = a.h.places
  if (a.h.ends.from) return ride.leave(a)
  if (has('home')) return home(a)
  const r = p && ride.rideFor(a)
  if (p && r && (r.m ? r.m.start : r.b.departs) > a.t.now) return ride.leave(a, r)
  if (has('station', 'train', 'bus', 'flight', 'airport')) return ride.from(a)
  if (p)
    return reply(`I can show you the way to ${placeName(p)} on the map.`, {
      more: [!daysIn(a.t, p).length && 'It is not in your plan.'],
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
const priceless = (a: Ask, other = false): Answer =>
  !other && (a.h.places.length || a.h.ideas.has('ticket'))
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
  if (a.own) return ['next', 'sleep', 'toBook']
  if (ride.aboard(a)) return ['off', 'arrive', 'sleep']
  if (t.focus.stuck) return ['next', 'others', 'sleep']
  const r = ride.nextRide(a)
  if (r?.m && r.m.start - t.now < 8 * 3600_000) return ['leave', 'platform', 'sleep']
  return istTime(t.now) >= '17:00' ? ['sleep', 'leave', 'next'] : ['next', 'sleep', 'leave']
}
/** The topics that his words point to, the strongest first. A word with two slips in it counts here, and only here. */
function likely(a: Ask, first?: Id): { id: Id; n: number }[] {
  const ideas = new Map<Idea, number>()
  for (const i of a.h.ideas) ideas.set(i, weight(a, i) || (HINTS.has(i) ? 0.4 : 0))
  for (const w of a.h.odd) for (const i of maybe(w)) ideas.set(i, Math.max(ideas.get(i) ?? 0, LIGHT.has(i) ? 0.2 : 0.8))
  const sum = (on: ReadonlySet<Idea>) => [...on].reduce((n, i) => n + (ideas.get(i) ?? 0), 0)
  return (
    (Object.keys(TOPICS) as Id[])
      .filter((id) => !/^(?:sure|words|news|people|cannotBook)$/.test(id))
      // "Train" alone is the next train. Another one, or which one, has to be asked for.
      .filter(
        (id) =>
          id === first ||
          (id !== 'others' && id !== 'which') ||
          ['no', 'first', 'last', 'there', 'which', 'phone'].some((i) => ideas.has(i)),
      )
      .map((id) => ({ id, key: sum(TOPICS[id].key), n: sum(TOPICS[id].key) + sum(TOPICS[id].also) * 0.3 + (id === first ? 0.5 : 0) }))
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
  const from: From = { kind: 'none' }
  // A joke or a song is no cry for help.
  // A person, a pain or a fear in a sentence nobody understood: then the number costs one line, and may be all that counts.
  const uneasy = (['stranger', 'prowl', 'hurt', 'peril', 'menace', 'gloom', 'unsafe', 'help'] as const).some((x) => a.h.ideas.has(x))
  if ((told(a.h) || uneasy) && !a.h.ideas.has('art') && !a.h.ideas.has('trivia') && !a.h.ideas.has('tame'))
    return reply(
      `${(near[0]?.n ?? 0) < 2 ? 'I did not understand that.' : 'I am not sure what you mean.'} If you are hurt or in danger, call 112.`,
      {
        more: ['You can ask me, for example, one of these.'],
        from,
        acts: [call('Call 112', '112'), ...some, ...rest],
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
  return reply('I am not sure what you mean. Is it one of these?', { from, acts: [...some, ...rest], sure: false })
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
