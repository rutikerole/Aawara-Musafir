import type { Hit } from './names'
import { datesIn, soonIn, spansIn } from './when'

/**
 * What each place and each day is there for. "Pune to Goa, skip Bangalore, back by 15 jan": one is where he starts, one where he goes,
 * one he does not want, and the day is the last one. Only for what somebody typed or said himself. A printed page is read by its lines.
 */

const WS = '\\s'
const AND = /^\s*(?:,|and|&|aur|or|ya|nor|और|या|व|आणि|ani|kinva|किंवा|\+|\/)\s*$/iu
const FIRM = /^\s*(?:,?\s*(?:and|&|aur|or|ya|nor|और|या|व|आणि|ani|kinva|किंवा)|\+|\/)\s*$/iu
const BUT = /(?:^|[^\p{L}\p{M}])(?:but|par|pr|lekin|magar|pan|पर|लेकिन|मगर|पण)\s*$/iu

const NOT_BEFORE =
  /(?:\b(?:skip(?:ping)?|avoid(?:ing)?|not|without|except(?: for)?|excluding|leav(?:e|ing) out|minus|drop|cancel|remove|no|don'?t (?:want|include|add|like|take me)(?: to)?|do not (?:want|include|add)(?: to)?|never|bina|other than|apart from|instead of|(?:anything|anywhere|everything|all) but)|(?<![\p{L}\p{M}])(?:बिना|सिवाय))\s*(?:to\s+)?(?:the\s+|go(?:ing)?\s+to\s+|visit(?:ing)?\s+|see(?:ing)?\s+|in\s+)?$/iu
const NOT_AFTER =
  /^\s*(?:\?\s*)?(?:city\s*)?(?:ko|la|ला|को|me|mein|में|jana|jaana|जाना|jayche|जायचं|pan|पण|to|तो|wala|wali|वाला)?\s*(?:bilkul|idea|plan|बिल्कुल|अजिबात|ajibat)?\s*(?:nahi+n?|nai|nahiye|mat|nako|nakko|nko|chhod|chhor|chod|chhodke|chhodkar|chodke|sodun|sodoon|skip|hata|hatao|ke bina|ke alawa|ke siva|cancel|excluded|no(?=\s*(?:[.,;!]|$))|नहीं|नही|मत|नको|नकोय|छोड़|छोड|सोडून|सोडुन|वगळून|वगळता|वगळ|के बिना|के अलावा|के सिवा|नाही|ki jagah|ke badle|ki bajay|ki bajaye|ke bajaye?|की जगह|की बजाय|के बजाय|के बदले|च्या ऐवजी|ऐवजी|chya aivaji|aivaji|(?:we|i) (?:do not|don'?t) (?:want|need|like))(?![\p{L}\p{M}])/iu
/** "Don't skip Goa", "Goa skip mat karna", "Goa hatana mat". Two times no is yes. */
const NOT_NOT =
  /\b(?:don'?t|do not|never|mat|nahi|nako)\s+(?:skip|avoid|leave out|drop|cancel|remove|miss|chhod|hata)|\bnot that (?:i|we) (?:don'?t|do not)\b/i
const KEEP_AFTER =
  /^\s*(?:ko\s*|को\s*)?(?:(?:miss|skip|cancel|hata\w*|chh?od\w*|chukv\w*|वगळू|चुकवू|हटाना|छोड़ना|टाळू)\s*(?:mat|nahi|na|nako|nakos|नका|नकोस|नको|मत)|(?:bhool\w* (?:ke |kar )?bhi\s*|भूलकर भी\s*|kabhi\s*)?(?:mat|मत|nahi|नहीं)\s*(?:hata|chh?od|miss|skip|हटा|छोड़|भूल))/iu

const START_WORD =
  '(?:start(?:s|ed|ing)?|begin(?:ning)?|shuru|nikal\\w*|nikl\\w*|leav\\w*|leave|depart\\w*|शुरू|शुरु|निकल\\p{M}*|निघ\\p{M}*|सुरू|सुरु)'
const FROM_STRONG =
  /(?:\b(?:start(?:s|ing)?(?: and end(?:s|ing)?)?(?: (?:point|city|town))?(?: (?:from|at|in|is))?|depart(?:ure|ing)?(?: from)?|leav(?:e|ing)(?: from)?|begin(?:ning)?(?: (?:from|at|in))?|coming from|(?:my |our )?home(?: is| town is|town is)(?: in)?|round trip from|(?:lands?|landing|arriv(?:e|es|ing)) (?:in|at))|से शुरू|से शुरु)\s*(?:point|city|town)?\s*[:\-–]?\s*$/iu
const FROM_BEFORE = /\b(?:from|out of)\s*[:\-–]?\s*$/i
/** Where he lives or is. He probably sets off there, unless he says something better. */
const LIVES = /\b(?:(?:i|we)(?: am| are|'?m|'?re)?(?: now| currently)? (?:live |stay |living |staying )?in|they live in|based in)\s*$/i
const LIVES_AFTER = /^\s*(?:me|mein|main|में|madhe|मध्ये|त)?\s*(?:reht|raht|rahat|padht|rehne|रहत|रहता|रहते|पढ़त|राहतो|राहते|राहत)/iu
const SETS_OFF_AFTER = /^\s*(?:is|will be) (?:where|the start|my start|our start)|^\s*\(?\s*(?:start|starting point)\b/i
const SE = /^\s*(?:city\s+|shahar\s+|शहर\s+)?(?:se|say|hun|hoon|hoon|varun|pasun|pasoon|से|पासून|हून|वरून|तून)(?![\p{L}\p{M}])/iu
const SE_BACK = /^\s*\S+\s*(?:pehle|pahle|पहले|aage|आगे|wapas|vapas|waapas|return|back|parat|laut|वापस|परत|लौट)/iu
/** "Kolkata - Darjeeling - Gangtok" */
const DASH = /^\s+[-–]\s+$/
const TO = /^\s*(?:to|te|ते)(?: the)?\s*$/i
const ARROW = /^\s*(?:->|→|–>)\s*$/

const BACK =
  /\b(?:back|return(?:ing|s)?|wapas|vapas|waapas|wapis|vapis|wapsi|vapsi|parat|laut\w*|round ?trip|both ways|aana jaana|jaana aana|aate (?:time|waqt|hue|samay)|yetana|home (?:by|on|before|again)|home (?:sun|mon|tues|wednes|thurs|fri|satur)day|own bed|be home|get home|reach home|start and end|starting and ending)\b|वापस|वापिस|वापसी|परत|लौट|येताना|आते (?:समय|वक्त|हुए)/iu
const BACK_NO = /\b(?:one.?way|no return|not coming back|wapas nahi)\b/i
const BACK_BEFORE =
  /(?:\b(?:back|return(?:ing|s)?|wapas|vapas|waapas|wapis|parat)\b|वापस|परत)\s*(?:home\s*)?(?:to|in|at|home|ghar)?\s*$|\b(?:be|get|reach|go|come) home (?:in|to|at)\s*$/iu
const BACK_AFTER =
  /^\s*(?:ko|la|ला|hi|ही|me|mein|pe|par|तक|tak)?\s*(?:hi|ही)?\s*(?:wapas|vapas|waapas|return|back|parat|laut|वापस|परत|लौट)/iu
const ENDS_AFTER = /^\s*(?:pe|par|me|mein|में|पर)?\s*(?:hi|ही)?\s*(?:khatam|finish|end|ends|khatm|खत्म|संपव)/iu
const HERE =
  /\b(?:yahan|yaha|yahaan|yahin|yahi|wahan|waha|wahin|wahi)\s*se\b|\b(?:from|start(?:ing)?(?: from)?|begin) (?:here|there)\b|यहां से|यहाँ से|यहीं से|वहीं से|वहां से|वहाँ से|इथून/iu

const FIRST_AFTER = /^\s*(?:first|pehle|pahle|sabse pehle|aadhi|पहले|आधी)(?![\p{L}\p{M}])/iu
const FIRST_BEFORE = /(?<!\bse\s)(?<!से\s)(?<![\p{L}\p{M}])(?:pehle|pahle|sabse pehle|first|aadhi|पहले|आधी)\s*$/iu
const LAST_BEFORE = /(?:\b(?:aakhir|akhir|aakhri) (?:mein|me|main)|\blast(?:ly)?|\bfinally|\bshevti|आखिर में|आख़िर में|शेवटी)\s*,?\s*$/iu
const LAST_AFTER = /^\s*(?:last\b|at the (?:end|last)|(?:aakhir|akhir|aakhri) (?:mein|me|main)|shevti|आखिर में|आख़िर में|शेवटी)/iu
const BEFORE_IT = /^\s*(?:jaane|jane|pahunchne|pohochnya|जाने|पहुंचने)?\s*(?:se pehle|से पहले|chya aadhi|च्या आधी)/iu
const BEFORE_THAT =
  /\b(?:before (?:that|this|it|the (?:trek|hike|climb|wedding|safari))|us ?se pehle|uske pehle|iske pehle|tya ?aadhi|tyapurvi)\b|उससे पहले|इससे पहले|त्याआधी|त्यापूर्वी/iu
const VIA_AFTER = /^\s*(?:on the way|raste|रास्ते में|वाटेत|vatet|hote|hoke|hokar|hot[ei]|होते|होकर|मार्गे|marge|via)(?![\p{L}\p{M}])/iu
const VIA_BEFORE = /\bvia\s*$/i

export interface Roles {
  from: Hit | null
  stops: Hit[]
  not: Hit[]
  back: boolean
  either: Hit[]
}

const key = (h: Hit) => h.town?.name ?? `state ${h.state}`

export function roles(t: string, found: Hit[]): Roles {
  const before = (h: Hit) => t.slice(Math.max(0, h.from - 44), h.from)
  const after = (h: Hit) => t.slice(h.to, h.to + 44)
  const between = (a: Hit, b: Hit) => t.slice(a.to, b.from)

  // What he does not want, with its neighbours in the same breath.
  const no = new Set<Hit>()
  /** "Don't miss Hampi". That says he wants it, and nothing about when. */
  const must = new Set<Hit>()
  found.forEach((h, i) => {
    const b = before(h)
    const a = after(h)
    if (KEEP_AFTER.test(a) || (NOT_BEFORE.test(b) && NOT_NOT.test(b))) {
      must.add(h)
      return
    }
    if (NOT_BEFORE.test(b) && !NOT_NOT.test(b)) {
      no.add(h)
      // "Skip Jaipur, Udaipur and Kota". After a bare comma it goes on only when the list is closed by an "and" and has no days.
      for (let k = i + 1; k < found.length; k++) {
        const x = found[k] as Hit
        const gap = between(found[k - 1] as Hit, x)
        const closed = found.slice(k).some((y, n, l) => FIRM.test(between((l[n - 1] ?? found[k - 1]) as Hit, y)))
        const days = spansIn(t.slice(x.to, x.to + 16))[0]
        if (!(FIRM.test(gap) || (AND.test(gap) && closed)) || (days && days.from < 8)) break
        no.add(x)
      }
    } else if (NOT_AFTER.test(a)) {
      no.add(h)
      for (let k = i - 1; k >= 0; k--) {
        const gap = between(found[k] as Hit, found[k + 1] as Hit)
        const loose = /^\s*,?\s*$/.test(gap) && BUT.test(t.slice(0, (listStart(found, k, t) as Hit).from))
        if (!FIRM.test(gap) && !loose) break
        no.add(found[k] as Hit)
      }
    }
  })
  const unwanted = new Set([...no].map(key))
  const twice = new Set([...must].map(key))
  const open = found.filter(
    (h) =>
      !no.has(h) &&
      !(unwanted.has(key(h)) && !twice.has(key(h))) &&
      !(must.has(h) && found.some((x) => x !== h && key(x) === key(h) && !no.has(x))),
  )
  const comesBack = BACK.test(t) && !BACK_NO.test(t)

  // Where he sets off. What says it best wins; the first of equals.
  let from: Hit | null = null
  let sure = 0
  open.forEach((h, i) => {
    const b = before(h)
    const a = after(h)
    const se = (SE.test(a) && !SE_BACK.test(a)) || h.leaves
    const goes = new RegExp(`^${WS}*\\S*${WS}*${START_WORD}`, 'iu').test(a)
    const next = open[i + 1]
    let n = 0
    if ((FROM_STRONG.test(b) && !/\bnot leav/i.test(b)) || SETS_OFF_AFTER.test(a)) n = 4
    else if (se && (goes || new RegExp(`${START_WORD}\\s*$`, 'iu').test(b))) n = 4
    else if (FROM_BEFORE.test(b)) n = 3
    else if (se) n = 2.5
    else if (LIVES.test(b) || LIVES_AFTER.test(a)) n = 2.2
    else if (i === 0 && open.length > 2 && !t.includes('\n') && open.slice(1).every((x, k) => DASH.test(between(open[k] as Hit, x)))) n = 1
    else if (
      i === 0 &&
      next &&
      (TO.test(between(h, next)) || ((open.length === 2 || comesBack) && ARROW.test(between(h, next)))) &&
      !/\bday\s*[-:]?\s*\d/i.test(t)
    )
      n = 1
    if (n > sure) {
      from = h
      sure = n
    }
  })
  if (sure < 3) {
    const here = t.match(HERE)
    if (here) from = open.findLast((h) => h.to <= (here.index as number)) ?? from
  }

  // Home again: "back to Pune", "Pune wapas", or the same name at both ends.
  let back = comesBack
  const homes = open.filter(
    (h) => (BACK_BEFORE.test(before(h)) && !/\b(?:come|came) back from\s*$/i.test(before(h))) || BACK_AFTER.test(after(h)),
  )
  const home = homes.at(-1)
  let list = open
  if (home && home !== from) {
    if (!from) from = home
    // Home is somewhere else than where he set off: then it is the last stop.
    else if (key(home) !== key(from)) back = false
  }
  if (from) {
    const it = key(from)
    const last = open.at(-1) as Hit
    if (last !== from && key(last) === it && open.length > 2) back = !BACK_NO.test(t)
    const mine = open.filter((h) => key(h) === it)
    if (mine.length > 1 && mine.some((h) => ENDS_AFTER.test(after(h)))) back = true
    list = open.filter((h) => key(h) !== it)
  } else if (open.length > 2 && key(open[0] as Hit) === key(open.at(-1) as Hit)) {
    from = open[0] as Hit
    back = true
    // "Nagpur - Tadoba - Nagpur" is a way. "Delhi, Agra, Jaipur, Delhi" is a list, and he looks at Delhi too.
    const row = /^\s*,\s*$/.test(between(open[0] as Hit, open[1] as Hit))
    list = open.filter((h, i) => key(h) !== key(open[0] as Hit) || (row && i === 0))
  }

  // The order he means, where it is not the order of the words.
  const move = (h: Hit, to: number) => {
    // Named twice: what he said about the order counts.
    list = list.filter((x) => key(x) !== key(h))
    list.splice(to, 0, h)
  }
  // "No, other way round, Kurseong before Kalimpong"
  open.forEach((h, i) => {
    const next = open[i + 1]
    if (!next || !/^\s*before\s*$/i.test(between(h, next))) return
    const [a, b] = [list.findIndex((x) => key(x) === key(h)), list.findIndex((x) => key(x) === key(next))]
    if (a > b && b >= 0) move(list[a] as Hit, b)
  })
  const that = t.match(BEFORE_THAT)
  if (that && !list.some((h) => /^\s*(?:has to |must |should |needs to )?(?:comes? |be )?before (?:it|that|this)\b/i.test(after(h)))) {
    const at = that.index as number
    const [early, late] = [list.filter((h) => h.to <= at), list.filter((h) => h.from > at)]
    const said = new Set(late.map(key))
    if (late.length) list = [...late, ...early.filter((h) => !said.has(key(h)))]
  }
  for (const h of [...list]) {
    const i = list.indexOf(h)
    if (i < 0) continue
    if (LAST_BEFORE.test(before(h)) || LAST_AFTER.test(after(h))) {
      move(h, list.length)
      continue
    }
    if (VIA_AFTER.test(after(h)) || VIA_BEFORE.test(before(h))) {
      if (i > 0 && i === list.length - 1) move(h, i - 1)
    } else if (BEFORE_IT.test(after(h)) && i < list.length - 1) move(h, list.length - 1)
    else if (
      i > 0 &&
      (FIRST_AFTER.test(after(h)) || (FIRST_BEFORE.test(before(h)) && !/\bse\s+(?:pehle|pahle)\s*$|से पहले\s*$/iu.test(before(h))))
    )
      move(h, 0)
    const prev = list[i - 1]
    if (prev && /^\s*after\s*$/i.test(between(prev, h))) move(h, i - 1)
    // "Udaipur, but after Jodhpur"
    else if (prev && i === list.length - 1 && (h.later || /^\s*(?:ke baad|के बाद|nantar|नंतर)/iu.test(after(h)))) move(h, i - 1)
    // "Fatehpur Sikri has to come before it"
    else if (prev && /^\s*(?:has to |must |should |needs to )?(?:comes? |be )?before (?:it|that|this)\b/i.test(after(h))) move(h, i - 1)
  }

  // "Nainital ya Mussoorie": the choice is his.
  const either: Hit[] = []
  if (list.length === 2) {
    const [a, b] = list as [Hit, Hit]
    if (a.to <= b.from && /^\s*(?:or|ya|ya phir|या|या फिर|किंवा|kinva)\s*$/iu.test(between(a, b))) {
      either.push(a, b)
      list = []
    }
  }
  return { from, stops: list, not: [...no].filter((h) => !twice.has(key(h))), back, either }
}
/** The first of the names that stand in a row before this one. */
function listStart(found: Hit[], k: number, t: string): Hit | undefined {
  let i = k
  while (i > 0 && AND.test(t.slice((found[i - 1] as Hit).to, (found[i] as Hit).from) || ',')) i--
  while (i > 0 && /^\s+$/.test(t.slice((found[i - 1] as Hit).to, (found[i] as Hit).from))) i--
  return found[i]
}

const END_BEFORE =
  /(?:\b(?:by|before|till|until|til|upto|up to|latest)|\b(?:back|return(?:ing)?|home)(?: on)?)\s*(?:the\s*|(?:sun|mon|tues|wednes|thurs|fri|satur)day\s*)?$/i
const END_AFTER =
  /^\s*(?:(?:raat|subah|shaam|sham|morning|evening|night|रात|सुबह|शाम|सकाळ|संध्याकाळ|ko|को)\s*)*(?:tak|tk|तक|पर्यंत|पर्यन्त|paryant|se pehle|से पहले|च्या आत|च्या आधी)/iu
/** "Home in Lucknow by 10 January" */
const HOME_BY = /\b(?:home|back|return\w*)\b[^.;!?]{0,24}\b(?:by|on|before)\s*(?:the\s*)?$/i
/** "Feb 4 ko ghar wapsi", "10 तारखेला घरी परत" */
const HOME_AFTER =
  /^\s*(?:ko|को|la|ला)?\s*(?:(?!nikal|निकल|निघ|start|leav)[^\s,.;।]+\s+){0,2}(?:wapas|vapas|wapsi|vapsi|return|back|laut\w*|parat|वापस|वापसी|परत|लौट)/iu
const RANGE = /^\s*(?:to|-|–|se|ते|te|till|until|से|through|and)\s*$/iu
const EVENT =
  /\b(?:exams?|parade|wedding|marriage|sha?a?di|birthday|anniversary|darshan|meeting|match|concert|festival|result|interview|lagna|function|paper|test|boards|safari|school|college opens|office)\b|लग्न|शादी|सालगिरह|दर्शन|परीक्षा|वाढदिवस|जन्मदिन/iu
const LEAVES = /\b(?:leav\w*|start\w*|depart\w*|nikal\w*|nikl\w*|flying|flight|from)\b|निकल|निघ|शुरू/iu
const REACH = /\b(?:reach|pahunch\w*|pohoch\w*)\b|पहुंच|पोहोच/iu

/** The first day and the last one. The day of a wedding is neither, unless he has to be there. */
export const SAME_DAY =
  /\bsame (?:day|evening|night)\b|\busi (?:din|raat|shaam|sham)\b|उसी (?:दिन|रात|शाम)|त्याच (?:दिवशी|रात्री|संध्याकाळी)|\btyach (?:divshi|ratri|sandhyakali)\b/iu
export function dayRoles(t: string, today: string, back = false): { start: string | null; end: string | null } {
  const exact = datesIn(t, today)
  // "Sunday 24th" is one day, and the number says which.
  const loose = soonIn(t, today).filter(
    (s) => !exact.some((d) => d.from >= s.to - 1 && d.from - s.to < 8 && /^[\s,]*(?:the\s*)?$/.test(t.slice(s.to, d.from))),
  )
  const all = [...exact, ...loose].sort((a, b) => a.from - b.from)
  let start: string | null = null
  let end: string | null = null
  all.forEach((d, i) => {
    const prev = all[i - 1]
    const b = t.slice(prev ? prev.to : Math.max(0, d.from - 30), d.from)
    const a = t.slice(d.to, all[i + 1]?.from ?? d.to + 30).slice(0, 30)
    if (END_BEFORE.test(b) || HOME_BY.test(b) || END_AFTER.test(a) || (start && HOME_AFTER.test(a))) end = d.date
    else if (prev && RANGE.test(b) && start && d.date >= start) end = d.date
    else {
      // The words of the same sentence, on both sides.
      const near = `${t
        .slice(Math.max(0, d.from - 34), d.from)
        .split(/[.;!?\n।]/)
        .at(-1)} ${t.slice(d.to, d.to + 30).split(/[.;!?\n।]/)[0]}`
      if (EVENT.test(near) && !LEAVES.test(near)) {
        if (REACH.test(t)) end ??= d.date
      } else start ??= d.date
    }
  })
  if (start && back && SAME_DAY.test(t)) end = start
  if (start && end && end < start) end = null
  return { start, end }
}
