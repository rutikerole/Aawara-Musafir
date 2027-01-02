import { STATES } from '../atlas/states'
import { addDays } from '../core/clock'
import { ownPlace, townOf } from './atlas'
import { type Hit, hits, isName } from './names'
import type { Change } from './route'
import { type By, budgetIn, datesIn, rideIn, ridesIn, soonIn, tidy, VALUE, WORDS } from './when'

/** What he wants to know. `log` is no question, but something he has just paid. */
export type AskKind =
  | 'next'
  | 'sleep'
  | 'pnr'
  | 'spent'
  | 'left'
  | 'when'
  | 'where'
  | 'help'
  | 'eat'
  | 'see'
  | 'permit'
  | 'todo'
  | 'far'
  | 'home'
  | 'log'
  /** A new budget, with the sum. */
  | 'budget'
  | 'live'
  | 'say'
  | 'other'
export type Tag = 'Food' | 'Bed' | 'Travel' | 'Local' | 'Other'
export interface Ask {
  kind: AskKind
  place?: string
  amount?: number
  tag?: Tag
}
export interface Said {
  change: Change[]
  ask?: Ask
}
export interface Context {
  today: string
  /** The towns of the plan, in order. */
  towns: string[]
  /** Where he set off. */
  from?: string | undefined
  here?: string | undefined
}

const L = '(?<![\\p{L}\\p{M}])'
const R = '(?![\\p{L}\\p{M}])'
const word = (re: string) => new RegExp(`${L}(?:${re})${R}`, 'iu')
/** The beginning of a word is enough: Indian verbs end in many ways. */
const stem = (re: string) => new RegExp(`${L}(?:${re})`, 'iu')

const UNDO = word(
  'undo|revert|jo (?:abhi )+badl\\S*|jo (?:abhi )?(?:change|badal\\S*|badla) .*|(?:change|badlav) .{0,20}wapas|(?:what|the change) i just (?:did|changed|made)|last change|put (?:it|that|things) back|go back to (?:the )?(?:old|earlier|previous)(?: plan| one)?|back (?:to )?how it was|as it was(?: before)?|wrong one|take (?:that|it) back|(?:cancel|forget|scrap) (?:that|the|my|this) (?:last )?(?:change|edit)|pehle jais[ae]|pehle wal[ai] plan|galti (?:ho gay?i|se)|badlaa?v wapas|पहले जैसा|पहले वाला|पिछला बदलाव|बदलाव वापस|गलती (?:हो गई|से)|आधीसारख\\S*|पूर्वीसारख\\S*|पहिल्यासारख\\S*|बदल मागे|आधीचा(?: प्लॅन| बदल)?|चुकून|chukun|adhisarkha',
)
const AS_IS = word(
  "(?:don'?t|do not|dont|no need to) (?:change|touch|alter) (?:anything|a thing|the plan|my plan)|(?:plan|everything|sab|sab kuch) (?:is |hai )?(?:fine|perfect|good|ok|okay|theek|thik)(?: hai| as it is)?|leave (?:it|the plan) as (?:it is|is)|nothing (?:else )?to (?:change|alter|fix)|(?:all )?good with the (?:plan|route)|(?:route|plan|sab) (?:ek ?dum |bilkul |bahut )?(?:sahi|badhiya|mast|perfect|theek|thik)(?: hai)?|kuch (?:bhi )?mat (?:chhed|ched|kar|hila)\\S*|kuch (?:mat|nahi) badal\\S*|kuch bhi mat badal\\S*|कुछ (?:भी )?मत बदल\\S*|काही(?:ही)? बदलू नका\\S*|काही बदल नको|प्लान ठीक है",
)
const NOT = `(?:don'?t|do not|dont|never|not|no need to|mat|na|nako|nakos|naka|nahi|nahin|मत|ना|न|नको|नकोस|नका|नहीं|नाही)`
const ILL = stem(
  'sick|ill(?!u)|fever|thr(?:ow\\w*|ew) up|puk(?:e|ing)|nause|dizzy|cramps|ulti|chakkar|bar[ae] (?:vatat|nahi)|बर[ंे] (?:वाटत|नाही)|चक्कर|not (?:f\\w{2,6}|keeping) (?:too |very |so )?(?:well|good)|unwell|vomit|loose motion|stomach (?:is |ache|pain|upset)|food poison|headache|injur|sprain|tabiyat|tabiyet|tabyet|bim[aā]r|beemar|bukhar|pet kharab|pet dard|aajari|ajari|taap ala|बुखार|तबीयत|तबियत|बीमार|उल्टी|पेट|तब्येत|आजारी|ताप',
)
const TIRED = stem(
  'tired|exhaust|worn out|(?:legs|feet|body) (?:are|is|r) (?:dead|killing)|drained|knackered|no energy|to rest|(?:need|want) (?:to |some |a )?rest|rest (?:day|here)|thak|thk gay|aaram|araam|dam(?:lo|loy|le)|थक|आराम|दमल|थकल|विश्रांती',
)

const N = '(\\d{1,2})'
/** After tidy() every number is a digit and every day is "days" or its own word. */
const DAY = '(?:days?|nights?|din|divas|raat|दिन|दिनों|दिवस\\S*|रात|रात्र\\S*)'
const MORE = [
  `${N}\\s*(?:more|extra|additional|aur|aakhi|aankhi|और|ज़्यादा|ज्यादा|जास्त|अजून|अधिक)\\s*${DAY}`,
  `${N}\\s*${DAY}\\s*(?:more|extra|longer|aur|zyada|jyada|jast|और|ज़्यादा|ज्यादा|जास्त|अजून|अधिक|वाढव\\S*|बढ़ा\\S*|badha\\S*|vadhav\\S*)`,
  `(?:aur|ajun|aankhi|और|अजून|आणखी|another|extra|an extra)\\s*${N}?\\s*${DAY}`,
  `(?:extend|increase|stretch|lengthen|prolong)\\w*\\s[^.;!?]*?\\bby\\s+(?:about )?${N}\\s*${DAY}`,
  `(?:add|extend\\w*(?: by| for)?|increase\\w*(?: by)?|stretch\\w*(?: by)?)\\s*(?:it |the stay |my stay |stay )?(?:by |for )?${N}\\s*${DAY}`,
].map((x) => new RegExp(`${L}${x}`, 'iu'))
const LESS = [
  `${N}\\s*${DAY}\\s*(?:less|fewer|shorter|early|earlier|kam|kami|कम|कमी|घटा\\S*)`,
  `${N}\\s*(?:less|fewer|कम|कमी|kam)\\s*${DAY}`,
  `(?:cut|reduce|shorten|drop|lose|minus|remove|take)\\s*(?:it |the stay )?(?:by |off )?${N}\\s*${DAY}`,
].map((x) => new RegExp(`${L}${x}`, 'iu'))
const WHOLE = word(
  '(?:whole|entire|full|complete|total) (?:trip|journey|plan|tour|thing)|(?:the|my|this) (?:trip|journey|tour|plan)|poor[ai] (?:trip|safar|plan|tour)|p[uo]orn[ae]? (?:trip|pravas)|trip|safar|पूर[ाी] (?:सफर|सफ़र|ट्रिप|यात्रा|प्लान)|सफर|सफ़र|यात्रा|ट्रिप|संपूर्ण (?:प्रवास|ट्रिप)|पूर्ण (?:प्रवास|ट्रिप)|प्रवास',
)
const REMOVE =
  "remove|cancel(?!l?ation)|drop|skip|delete|scrap|scratch|leave out|cut(?: out)?|take out|take off|get rid of|not going to|won'?t be going|wont be going|(?:not|don'?t) .{0,24}any ?more|take (?:it|that|them|this) off|gaal|गाळ|कैंसि|don'?t want (?:to go to |to see )?|no longer (?:want|going)|forget(?: about)?|miss out|hata|hatao|nikaal do|nikal do|nikaal dena|chhod|chod d|chod do|rehne do|radd|kadh|kadhun|vagal|हटा|निकाल|छोड़|रहने दो|रद्द|कैंसल|कॅन्सल|वगळ|काढ|सोड"
const ADD =
  "add|include|squeeze|fit (?:it |that )?in|slip (?:it |that )?in|insert|put in|throw in|also|too|as well|stop (?:at|in|by)|detour|want to (?:see|visit|go to)|wanna (?:see|go)|take me to|let'?s (?:also )?(?:go to|visit|do)|jod|daal|dal d|dalo|shamil|tack on|slot in|throw in|bhi|pan|taka|joda|ghala|dekhna|jaana hai|jana hai|jaycha|baghaych|जोड़|जोड|डाल|शामिल|भी|टाका|टाक|घाला|घाल|पण|देखना|जाना|बघायच|जायच|ऐड|अॅड|ॲड"
const SWAP_MID = '\\b(?:for|with|by|to)\\b'
const INSTEAD = word(
  'instead(?: of)?|rather than|in place of|replace\\w*|swap\\w*|switch\\w*|exchange\\w*|change|ki jagah|ke jagah|ke badle|ki bajay\\w*|chya aivaji|aivaji|aivji|badli|की जगह|के बदले|की बजाय|के बजाय|च्या ऐवजी|ऐवजी|च्याऐवजी|बदली|\\S*ऐवजी',
)
const TRADE = word(
  'interchange\\w*|adla ?badl[iau]|trade places|swap (?:the )?order|(?:switch|chang|swap)\\w* places|ek ?mek\\S*|aapas (?:me|mein) badal\\S*|आपस में बदल\\S*|एकमेकां\\S*|(?:swap|switch|exchange|flip) (?:round |around )?(?=\\S+ (?:and|with|&) )|other way (?:a?round)|अदला ?बदल[ीा]?|अदलाबदली|आलटून पालटून',
)
const FIRST = word('first|sabse pehle|sab se pehle|pehle|pahle|aadhi|adhi|पहले|सबसे पहले|आधी|सर्वात आधी|पहिल्यांदा')
const LAST = word(
  'last|(?:at|for|in|to|till|until) the (?:very )?end|at last|end (?:me|mein|la)|aakhir\\w*(?: mein| me)?|akhir\\w*(?: mein| me)?|sabse (?:last|baad)|shevti|shevtila|आखिर में|आख़िर में|अंत में|सबसे बाद|शेवटी|शेवटला|सर्वात शेवटी',
)
const GO = stem(
  "get(?:ting)? moving|checking out|mov(?:e|ing) (?:right )?now|leave(?! (?:it|\\S+ (?:in|alone|as)))|leaving|get (?:me|us) out|had enough|move on|moving on|go(?: on)?(?: to the)? next|let'?s go|lets go|get going|head (?:out|off)|set off|check ?out|done (?:here|with this)|nikal|nikl|nigh|chal(?:o|te|en)|aage (?:badh|chal|jaa)|jaa?te hai|nighu|jau ya|निकल|निकाल(?=\\s*(?:चल|जा))|आगे (?:बढ़|चल)|चल(?:ो|ते|ें)|निघ|पुढे जा|जाऊया|चला",
)
const NEXT_PLACE = word(
  'next (?:place|stop|town|city|destination|one|leg)|agl[iae] (?:jagah|stop|shehar|sheher)|aage|pudh(?:chya|e|il)(?: thikani)?|अगली जगह|अगले (?:शहर|स्टॉप)|आगे|पुढच्या ठिकाणी|पुढे|पुढच्या',
)
const HOME = word(
  '(?:be |get |reach |go |come |back )?home|(?:be|get|reach|come) back|return(?:ing)?|ghar(?:i|ी)?|gharo|wapas|vapas|parat|घर|घरी|वापस|परत|pohoch\\S*|pahunch\\S*|pohch\\S*|पहुंच\\S*|पहुँच\\S*|पोहोच\\S*|पोचा\\S*|reach|finish|over|done|end|khatam|sampav\\S*|खत्म|संपव\\S*|संपल\\S*',
)
const BY_WHEN = /(?:\b(?:by|before|till|until|latest|on|max)\s*(?:the\s*)?$)/iu
const UNTIL = /^\s*(?:tak|tk|la|paryant|parynt|तक|पर्यंत|पर्यन्त|ला|se pehle|से पहले|च्या आत)/iu
const HERE = word(
  "here|this place|this town|yah[ai]n?(?: pe| par| hi)?|yahin?|idhar|ithe|ithech|यहीं|यहां|यहाँ|इधर|इथे|इथेच|same place|where i am|tonight's place",
)

const STRONG_ASK = word(
  "what|what'?s|whats|when|where|where'?s|which|how|who|whom|why|kab|kaha|kahan|kidhar|kitn[aei]|kitni|kaun|kaise|kadhi|kuthe|kiti|kas[ae]|kon|कब|कहां|कहाँ|किधर|कितन[ाेी]|कौन|कैसे|कधी|कुठे|कुठला|कुठली|किती|कसं|कसे|कोण|कोणत\\S*|काय",
)
const WEAK_ASK = word('is|are|do|does|did|will|any|kya|क्या|का|ka|kay|काय|hai kya|है क्या|आहे का|milega|मिलेगा|मिलेगी')

const PAID = word(
  'paid|pay|spent|spend|cost(?: me)?|gave|bought|charged|took|kat gay\\S*|kate|gaye|udd?(?: gaye)?|उड़(?: गए)?|liye|liya|book (?:kiya|ki|kar li\\S*|keli|kele)|khari?da|khareeda|बुक (?:किया|की|केल\\S*)|खरीद\\S*|diya|diye|de diye|kharch(?:a|e)?|lage|lag gaye|laga|lagle|dile|ghetle|zale|jhale|ka aaya|लिया|लिए|दिए|दिया|दे दिए|खर्च(?:ा)?|लगे|लगा|लागले|दिले|घेतले|घेतला|झाले|गेले|का आया',
)
const RUPEES = /(?:₹|\brs\.?|\binr)\s*(\d[\d,]*)|(\d[\d,]*)\s*(?:₹|\/-|rs\b|rupees?\b|rupay\w*|rupaye|rupiye|bucks\b|रुपय\S*|रुपए|रुपये|रू|रु)/iu
const TAGS: [Tag, RegExp][] = [
  ['Bed', stem('hotel|hostel|room|bed|lodge|dorm|guest ?house|stay|night|kamr[ae]|होटल|हॉटेल|कमर|रूम|लॉज|खोली|मुक्काम|हॉस्टेल')],
  ['Local', stem('auto|rick|taxi|cab|uber|ola|metro|scooty|scooter|bike rent|e-?rick|ऑटो|रिक्शा|रिक्षा|टैक्सी|टॅक्सी|कैब|मेट्रो|स्कूटी')],
  ['Travel', stem('train|bus|flight|ticket|fare|ferry|ट्रेन|बस|टिकट|तिकीट|तिकिट|फ्लाइट|किराया|विमान|रेल्वे')],
  [
    'Food',
    stem(
      'नाश्त|न्याहारी|food|lunch|dinner|breakfast|chai|tea|coffee|samosa|snack|meal|thali|dosa|idli|biryani|pani|water|juice|eat|khan[ae]|khaya|nashta|jevan|vada|misal|poha|paratha|sweet|खान|चाय|नाश्ता|थाली|पानी|जेवण|चहा|डोसा|बिरयानी|समोसा|कॉफी|मिसळ|वडापाव|पाणी|लंच|डिनर',
    ),
  ],
]
const tagOf = (t: string): Tag => TAGS.find(([, re]) => re.test(t))?.[0] ?? 'Other'

/** The first rule that fits. What can hurt him comes first. */
const ASKS: [AskKind, RegExp][] = [
  [
    'help',
    stem(
      'stolen|stole|robbed|(?:took|grabbed|snatched|picked) my|pickpocket|unconscious|behosh|collaps|faint|बेहोश|बेशुद्ध|theft|chori|chor(?=\\s|$)|lost my|(?:my )?(?:phone|wallet|bag|passport|money|purse) (?:is |got |was |has been )?(?:lost|gone|missing|stolen)|hospital|doctor|ambulance|police|emergency|accident|chemist|pharmacy|medical|medicine|unsafe|scared|following me|harass|bleed|help me|snake|dog bit|kho gay|gum ho|haspatal|aspatal|davakhana|dawakhana|dava|dawai|पुलिस|पोलीस|पोलिस|अस्पताल|हॉस्पिटल|डॉक्टर|दवाई|दवाखाना|चोरी|एम्बुलेंस|रुग्णवाहिका|औषध|मेडिकल|हरवल|खो गय|मदद|मदत|चोर',
    ),
  ],
  [
    'say',
    stem(
      'how (?:do|would|can|to) (?:i |you |we )?(?:say|ask|tell)|how to say|word for|translate|translation|mean(?:s|ing)? in|what does .* mean|in (?:kannada|tamil|malayalam|telugu|hindi|marathi|konkani|bengali|gujarati|punjabi)(?=\\W|$)|(?:kannada|tamil|malayalam|telugu) (?:me|mein|madhe)|kaise (?:bol|kah|keh)|kas[ae] (?:mhan|bol)|कैसे (?:बोल|कह)|कसं (?:म्हण|बोल)|का मतलब|(?:कन्नड़|कन्नड|तमिल|तमिळ|मलयालम|मल्याळम) (?:में|मध्ये)|अनुवाद|भाषांतर',
    ),
  ],
  [
    'permit',
    stem(
      '(?:any |entry |special )(?:\\w+ of )?pass|pass (?:required|needed|lagta|chahiye)|permit|ilp|inner line|permission|parmit|anumati|परमिट|अनुमति|परवाना|परवानगी',
    ),
  ],
  [
    'todo',
    stem(
      "(?:still|left|yet|need|have|remaining) (?:\\w+ )?to (?:book|do|buy|pack|arrange)|not (?:yet )?booked|unbooked|pending|to-?do|what(?:'s| is)? (?:is )?left to|what .*(?:book|booking).*(?:left|pending|remain)|checklist|kya (?:kya )?(?:book|karna|baki|baaki|pack)|(?:kaun|kon|kaunsi|konsi|kaunsa|kya) .{0,24}(?:book|booking) .{0,12}(?:baki|baaki)|(?:book|booking) (?:karna|karni|baki|baaki|karaycha|karaychi)|kay kay (?:book|karaych)|क्या(?: क्या)? (?:बुक|करना|बाकी|पैक)|बुक (?:करना|करनी|करायच)|बुकिंग (?:बाकी|राहिल)|काय(?: काय)? (?:बुक|करायच|राहिल|बाकी)|राहिल|(?<!(?:पैसे|पैसा|बजट|रुपये|रुपए) )बाकी (?:है|आहे)",
    ),
  ],
  [
    'left',
    stem(
      'money (?:is |do i have )?left|(?:how much|what) (?:\\w+ ){0,4}(?:left|remain)|left (?:in|to spend|of my budget)|can i (?:still )?(?:spend|afford|splurge)|remaining in|(?:money|budget|cash) remain|within budget|over ?budget|remaining (?:budget|money)|budget (?:me|mein|left|remaining|status|baki)|kitn[ae] (?:paise? |paisa )?(?:bach|baki|baaki)|(?:bach|baki|baaki)\\S* (?:kitn|hai)|kiti (?:paise )?(?:urle|shillak|baki)|कितन[ाे] (?:पैसे |पैसा )?(?:बच|बाकी)|किती (?:पैसे )?(?:उरल|शिल्लक|बाकी)|बजट में|बजेटमध्ये|(?:पैसे|पैसा) (?:बच|बाकी|उरल|शिल्लक)|उरलेत|शिल्लक',
    ),
  ],
  [
    'spent',
    stem(
      '(?:have|did) i (?:already )?(?:spent|spend|paid|pay)|total spen|spent so far|my (?:expenses|spending)|expenses|how much (?:money )?(?:did|have) i|ab tak kitna|kitn[ae] (?:paise? |paisa )?(?:kharch|kharcha|laga|lage|gaya|gaye|ud)|kharcha? (?:kitna|dikha|bata)|kiti (?:kharch|paise gele)|अब तक कितना|कितना (?:खर्च|पैसा (?:लग|गया|उड़))|(?:पैसे|पैसा) उड़|उड़ा दि|खर्च (?:कितना|किती|दिखा|दाखव|बता)|किती (?:खर्च|पैसे (?:गेले|खर्च))|हिसाब|हिशोब|hisaab|hisab',
    ),
  ],
  [
    'pnr',
    stem(
      "pnr|(?:booking|ticket) (?:ref|num|no\\b|code|id)|(?:show|open|see|find|where(?:'s| is| are)?|pull up|get|need) (?:me )?(?:my |the )?(?:\\w+ )?(?:ticket|booking|reservation|berth|seat|coach)|my (?:ticket|berth|seat|coach|booking)|seat n|berth n|coach n|ticket (?:dikha|dakhav|kaha|kuthe|khol|nikal)|(?:mera|meri|maza|majha|majhi|mazi) (?:ticket|seat|berth|booking|coach)|पीएनआर|(?:टिकट|टिकिट|तिकीट|तिकिट) (?:दिखा|दाखव|कहां|कहाँ|कुठे|खोल|उघड)|मेर[ाी] (?:टिकट|सीट|बर्थ)|(?:माझं|माझे|माझी) (?:तिकीट|सीट|बर्थ|तिकिट)|कोच(?=\\s)|बर्थ",
    ),
  ],
  [
    'live',
    stem(
      'weather|rain|temperature|cold|hot(?= (?:there|in|is|will|today))|forecast|storm|fog|barish|baarish|mausam|thand|garmi|paus|havaman|(?:running |is it )?(?:late|delayed|on time)|time pe|delay|live status|running status|platform|seat\\w* (?:avail|left|mil|free|khali)|availab|confirm (?:hogi|hoga|hui|zali|होगी|होगा|हुई|झाली)|waiting list|(?:is|are) .{0,24}(?:open|closed|running)|open (?:today|now)|price of|how much (?:is|does|are|for) (?:a |the )?(?:ticket|bus|train|flight|taxi|room|hotel|auto|cab)|ticket price|fare|strike|bandh|news|seat mil|बारिश|मौसम|ठंड|पाऊस|हवामान|थंडी|लेट|उशिरा|उशीर|देर से|सीट|जागा (?:मिळ|आहे|शिल्ल)|प्लेटफॉर्म|फलाट|किराया|खुला|बंद|उघड|हड़ताल|संप(?=\\W|$)|कोहरा|धुक',
    ),
  ],
  [
    'sleep',
    stem(
      "sleep\\w*|stay(?:ing)? (?:tonight|in|at|there)|where (?:do|am|will|should|can) i (?:stay|staying|crash|spend the night)|(?:my |tonight'?s )?(?:hotel|hostel|bed|room|accommodation)|tonight'?s stay|check ?in|kah?a?n? (?:rukna|rukne|ruku|sona|soun?|thehr)|(?:rukna|sona|thehrna) (?:kah|kidh)|kuthe (?:zop|rahay|thamb|mukkam)|कहां (?:रुक|सो|ठहर)|कहाँ (?:रुक|सो|ठहर)|(?:रुकना|सोना|ठहरना) (?:कह|किध)|कुठे (?:झोप|राह|थांब|मुक्काम)|(?:raat|रात|रात्री) (?:ka |का |cha |चा )?(?:thikana|ठिकाना|ठिकाण)|ठिकाना|होटल|हॉटेल|कमरा|मुक्काम|झोप",
    ),
  ],
  [
    'eat',
    stem(
      'eat|food|hungry|restaurant|breakfast|lunch|dinner|dish|(?:good )?(?:chai|coffee|thali)|veg\\b|khan[ae] (?:kah|mil|ke)|khau|khaya jaye|kha(?:na|ne|un|yla|ye|le)|bhook|bhuk|jevay|jevan|nashta|खान|भूख|नाश्ता|खाऊ|जेव|खाय|भूक|पदार्थ|स्वाद',
    ),
  ],
  [
    'home',
    stem(
      "(?:when|what (?:day|time|date)) .*(?:home|back)|(?:home|back)(?: \\w+)? when|(?:days|long) (?:left |more )?(?:till|until|to|before) (?:i(?:'m| am| get| reach)? )?(?:home|back)|last day|when does (?:this|the|my) (?:trip|journey) end|ghar (?:kab|kis din|kitne)|kab (?:tak )?ghar|घर किस दिन|घरी कोणत्या|ghari kadhi|kadhi ghari|घर कब|कब (?:तक )?घर|घरी कधी|कधी घरी|(?:trip|safar) kab khatam|सफर कब खत्म|ट्रिप कधी संप|प्रवास कधी संप",
    ),
  ],
  [
    'far',
    stem(
      'how far|distance|how many (?:km|kilomet)|kilomet|how long (?:is|does|will) (?:the |it )?(?:ride|drive|journey|trip|take|bus|train)|kitn[aei] (?:door|dur|km)|kitni (?:door|der)|kiti (?:lamb|dur|km|antar|vel lag)|कितन[ाीे] (?:दूर|किलोमीटर|किमी)|किती (?:लांब|दूर|अंतर|किमी|किलोमीटर)|दूरी|अंतर',
    ),
  ],
  [
    'next',
    stem(
      "what'?s next|whats next|what (?:is|comes) next|what now|now what|what (?:should|do|shall) i do (?:now|next)|next (?:train|bus|flight|ride|stop|step|thing|leg)|(?:where|what) (?:do|are|will) (?:we|i) (?:go|going|do|doing) (?:after|next|from)|after this|when (?:is|does|do) (?:my|the|our) (?:next )?(?:train|bus|flight|ride)|what time (?:is|does|do) |when (?:do|should) i leave|plan (?:for )?(?:today|tomorrow)|today'?s plan|what'?s the plan|agl[iae]|(?:is|us)ke baad (?:kya|kah)|(?:इस|उस)के बाद (?:क्या|कह)|यानंतर|ह्यानंतर|aage kya|ab kya|kal ka plan|aaj ka plan|aata kay|ata kay|pudh\\S* kay|pudhchi|आगे क्या|अब क्या|अगल[ीाे]|आज का (?:प्लान|प्लैन)|कल का|आता काय|पुढे काय|पुढच[ीाे]|पुढील|आजचा प्लॅन|उद्याचा",
    ),
  ],
  [
    'when',
    stem('when|what (?:time|day|date)|which (?:day|date)|kab|kis din|kadhi|kitne baje|कब|किस दिन|कितने बजे|कधी|किती वाजता|कोणत्या दिवशी'),
  ],
  [
    'where',
    stem(
      "where am i|what (?:is|'s) (?:this|the name of this) |name of this (?:town|place|station)|(?:कोणत्या|किस) (?:गाव|गांव|गाँव|शहर|जगह)\\S*|which (?:state|city|town|place|day|district) (?:am i|is this|are we|is it)|what (?:state|place|town|city|day) (?:is this|am i|are we)|(?:kaunsa|konsa|kaun ?sa) (?:state|shehar|din|jagah)|(?:main?|hum|mai) (?:abhi )?kaha|kaha (?:hu|hoon|hai hum)|mi kuthe|kuthe aahe mi|(?:मैं|हम) (?:अभी )?कह|कहां (?:हूं|हूँ|हैं)|कहाँ (?:हूं|हूँ|हैं)|मी (?:आता |सध्या )?कुठे|कुठे आहे मी|कौन ?सा (?:राज्य|शहर|दिन)|कोणत(?:ं|्या) (?:राज्य|शहर)",
    ),
  ],
  [
    'see',
    stem(
      'see|visit|spots?|sights?|sightsee|things to do|what to do|worth|places? (?:to|near)|famous|attraction|dekh\\S*|ghum\\S*|ghoom\\S*|bagh\\S*|firay\\S*|देख\\S*|घूम\\S*|बघ\\S*|पाह\\S*|फिर\\S*|मशहूर|प्रसिद्ध',
    ),
  ],
]

/** One thing after the other, as he says it. Commas and little words part them, but never a list of two names. */
interface Part {
  t: string
  from: number
  to: number
}
const CUT = new RegExp(
  `[.;!?।\\n]+|,|${L}(?:and then|and also|and|then|but|aur phir|phir|aur|ani|aani|par|lekin|pan|magar|और फिर|फिर|और|आणि|पण|लेकिन|पर|मग|व|so|because|kyunki|क्योंकि|कारण|bas|बस(?!\\s+(?:से|ने|लो|में|पकड़))|just)${R}`,
  'giu',
)

export function talk(text: string, c: Context): Said {
  const raw = text
    .slice(0, 600)
    .replace(/[’‘]/g, "'")
    .replace(
      /\b(?:so |um+ |uh+ |basically |actually )*(?:what|all) i(?:'d| would)? (?:want|mean|need|like|am saying) is(?: like| that| to)?\b/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim()
  const t = more(tidy(raw))
  // "Pahunch gaya": there the word is no town.
  const all1 = hits(t)
  const found = all1.flatMap((h) =>
    /^gaya$/i.test(h.said) && /(?:^|\s)(?:pa?hu?n?ch|poho?nch|nikal|chh?oo?t|ho|aa|reh)\s+$/i.test(t.slice(0, h.from))
      ? []
      : inState(h, c.towns),
  )
  const known = new Set(c.towns)
  const name = (h?: Hit) => h?.town?.name
  const paid = t.match(RUPEES)
  const sum = paid ? Number((paid[1] ?? paid[2] ?? '').replace(/,/g, '')) : bare(t)

  if ((UNDO.test(t) || UNDO.test(raw)) && !new RegExp(`^${STRONG_ASK.source}`, 'iu').test(raw)) return { change: [{ do: 'undo' }] }
  if (AS_IS.test(t)) return { change: [] }
  if (CHASED.test(t)) return { change: [], ask: { kind: 'help' } }
  if (HOME_NOW.test(t) && !STRONG_ASK.test(t)) return { change: [{ do: 'end', date: c.today }] }
  const asks = t.replace(NO_ASK, ' ')
  const strong = STRONG_ASK.test(asks) || ASKING.test(asks)
  // "Chai samosa 60 rs": a sum and a thing, and nothing he wants to know.
  if (sum && !strong && (PAID.test(t) || (paid && !/budget|under|within|बजट|बजेट/iu.test(t))))
    return { change: [], ask: { kind: 'log', amount: sum, tag: tagOf(t) } }

  if (!strong && !found.some((h) => name(h) !== c.from && name(h) !== c.here)) {
    const all = shifts(t)
    const first = /\beverything\b/i.test(t) ? 0 : starts(t)
    if (first) return { change: [{ do: 'start', by: first }] }
    if (all) return { change: [{ do: 'shift', by: all }] }
    // "I cannot leave today" is the opposite of leaving.
    if (STUCK.test(t) && !ridesIn(t).length) return { change: [{ do: 'stay', by: 1 }] }
  }
  const budget = !strong && BUDGET.test(t) ? budgetIn(t) : null
  if (budget) return { change: [], ask: { kind: 'budget', amount: budget } }
  if (!strong && !found.some((h) => known.has(name(h) ?? ''))) {
    const sooner = homeBy(t)
    if (sooner) return { change: [{ do: 'end', by: sooner }] }
  }
  if (!strong) {
    const out = removeAll(t, all1, c)
    if (out) return { change: out }
    const last = homeward(t, found, c, known)
    if (last) return { change: [last] }
    const end = endIn(t, found, c, known)
    if (end) return { change: [{ do: 'home', place: end }] }
    const put = unknown(t, found, c, known)
    if (put) return { change: [put] }
  }
  const news = ARRIVED.test(t) && t.split(/\s+/).length < 6
  const change = strong || news ? [] : changes(t, found, c, known)
  if (change && (change.length || !WEAK_ASK.test(t))) {
    if (change.length) return { change }
    if (NEVER_MIND.test(t) && (found.some((h) => known.has(name(h) ?? '')) || stem(REMOVE).test(t))) return { change: [] }
  } else if (!change) return { change: [] }
  const place = name(found.find((h) => name(h) !== c.from || !known.size) ?? found[0])
  const kind = ASKS.find(([, re]) => re.test(t))?.[0] ?? 'other'
  const told = place && kind !== 'home' ? { place } : {}
  // "When will I be in Pune" is a question about the way home.
  if (kind === 'when' && place && place === c.from) return { change: [], ask: { kind: 'home' } }
  if (kind === 'next' && place) return { change: [], ask: { kind: 'when', place } }
  return { change: [], ask: { kind, ...told } }
}
/** In a list of what goes, a state stands for every town he has there. One he has no town in is named as it is, and the plan says so. */
const townsOf = (h: Hit, towns: string[]) => {
  if (h.town || !h.state) return []
  const all = [...new Set(towns.filter((x) => townOf(x)?.code === h.state && !townOf(x)?.ut))]
  return all.length ? all : [STATES[h.state].name]
}
/** What may stand beside a name in a list, and says nothing more. */
const LINK = /\b(?:the|both|dono|donon|ko|bhi|too|also|as well|please|pls|state|states|city|town)\b|दोनों|दोन्ही|को|भी|ला|पण|[\s.,!]/giu
/** "Leave out Goa and Kerala", "Goa aur Kerala chhod do", "skip A, B and C": one wish for all of them. Null if it is no such list. */
function removeAll(t: string, all: Hit[], c: Context): Change[] | null {
  if (all.length < 2) return null
  const has = (x: string) => new RegExp(`${L}(?:${REMOVE})`, 'iu').test(x)
  if (
    !has(t) ||
    new RegExp(`${L}${NOT}${R}|${L}(?:instead|but|par|lekin|keep|नहीं|ऐवजी|लेकिन|पर)${R}`, 'iu').test(
      t.replace(/don'?t want[^,.]*?to (?:go to|see|visit)/iu, ''),
    )
  )
    return null
  // Between the names stands nothing but "and", or he says something about each of them.
  for (const [i, h] of all.entries()) {
    const next = all[i + 1]
    if (
      next &&
      t
        .slice(h.to, next.from)
        .replace(LINK, '')
        .replace(/^(?:and|aur|ani|aani|or|&|\+|और|आणि|व)$/iu, '')
    )
      return null
  }
  const [lead, tail] = [t.slice(0, all[0]?.from), t.slice(all.at(-1)?.to)]
  if (ridesIn(t).length || (!has(lead) && !has(tail)) || new RegExp(`${N}\\s*${DAY}`, 'iu').test(t)) return null
  // "Skip Goa and go on": what comes behind the names is another wish.
  if (/^\s*(?:and|then|aur|phir|और|फिर|आणि)\s/iu.test(tail)) return null
  return [...new Set(all.flatMap((h) => h.town?.name ?? townsOf(h, c.towns)))].map((place) => ({ do: 'remove', place }))
}

/** "Home by flight from Jaipur", "ghar train se jaunga", "go home directly from Hampi": the last ride, and not the next one. */
function homeward(t: string, found: Hit[], c: Context, known: Set<string>): Change | null {
  const HOMES = `(?:home|ghar(?:i)?|घर|घरी)`
  if (!new RegExp(`${L}${HOMES}${R}`, 'iu').test(t) || datesIn(t, c.today).length || new RegExp(`${N}\\s*${DAY}`, 'iu').test(t)) return null
  // "From home", "ghar se": there he sets off. "I am home", "home is ...": news.
  if (/\b(?:from|at|is|am|near)\s+home\b|\bhome\s+is\b|ghar(?:i)? se(?=\s)|घर से|घरून|gharun|ghar ?pe|घर पर/iu.test(t) || has1(t, REMOVE))
    return null
  const towns = found.filter((h) => h.town && h.town.name !== c.from)
  if (towns.length > 1) return null
  const [h] = towns
  const from = h?.town?.name
  const leaves =
    h &&
    (h.leaves ||
      /\b(?:from|after)\s+(?:the\s+)?$/iu.test(t.slice(0, h.from)) ||
      /^\s*(?:se|hun|hoon|varun|pasun|ke baad|nantar|से|हून|वरून|पासून|के बाद|नंतर)(?![\p{L}\p{M}])/iu.test(t.slice(h.to)))
  if (h && (!leaves || !known.has(from ?? ''))) return null
  const by = rideIn(t)
  const straight = /\b(?:direct(?:ly)?|straight|seedh[aei]|sidh[aei]|thet)\b|सीध[ाेी]|थेट|डायरेक्ट/iu.test(t)
  if (!by && !(from && (straight || /\b(?:go|going|return|head|jana|jaana|jaunga|jaungi|jau|jaychay?)\b|जा/iu.test(t)))) return null
  return { do: 'homeward', ...(from ? { from } : {}), ...(by ? { by } : {}) }
}
/** A state is as good as the one town he has in it. With two of them he has to say which, and that is asked elsewhere. */
function inState(h: Hit, towns: string[]): Hit[] {
  if (h.town) return [h]
  const all = new Set(towns.flatMap((x) => townOf(x) ?? []).filter((x) => !x.ut && x.code === h.state))
  const [town] = all
  return town && all.size === 1 ? [{ ...h, town }] : []
}
const LEAVE =
  'leav(?:e|ing)(?! (?:it|\\S+ (?:in|alone|as)))|set off|check ?out|move on|(?:go|travel)(?= (?:today|tomorrow|now|anywhere|on))'
const STUCK = new RegExp(
  `${L}(?:can't|cant|cannot|can not|couldn't|won't|will not|don't|dont|do not|not|unable to)\\s+(?:\\p{L}+\\s+){0,2}(?:${LEAVE})|${L}(?:mat|nahi|nahin|nako|मत|नहीं|नाही|नको)\\s+(?:nika?l|nigh|निकल|निघ)|${L}(?:nika?l|nigh|निकल|निघ)[\\p{L}\\p{M}]*\\s+(?:mat|nahi|nahin|nako|naka|मत|नहीं|नाही|नको|नका)${R}`,
  'iu',
)
/** "Start 2 days later", "2 din baad shuru": days to move the first day by. Zero: nothing of that kind. */
function starts(t: string): number {
  const begin = `(?:start(?:ing|s)?|begin(?:ning|s)?|postpone|delay|shuru|suru|शुरू|शुरु|सुरू)`
  const later = '(?:later|late|after|baad|nantar|ushira|बाद|नंतर|उशिरा)'
  const sooner = '(?:earlier|sooner|early|pehle|pahle|aadhi|adhi|lavkar|पहले|आधी|लवकर)'
  if (!new RegExp(`${L}${begin}`, 'iu').test(t)) return 0
  const n = t.match(new RegExp(`${L}${N}\\s*(?:more\\s*)?${DAY}\\s*(${later}|${sooner})${R}`, 'iu'))
  if (n) return new RegExp(sooner, 'iu').test(n[2] as string) ? -Number(n[1]) : Number(n[1])
  const by = t.match(new RegExp(`${L}(?:postpone|delay)\\b.*?${N}\\s*(?:more\\s*)?${DAY}`, 'iu'))
  if (by) return Number(by[1])
  const bare = t.match(
    new RegExp(
      `^(?:(?:i|we|want to|let's|please|can|will|the|trip|journey)\\s+)*${begin}\\s+(?:(?:the|my|trip|journey|it)\\s+)*(later|sooner|earlier)\\W*$`,
      'iu',
    ),
  )
  return bare ? (bare[1]?.toLowerCase() === 'later' ? 1 : -1) : 0
}
/**
 * "Move everything two days later", "sab kuch 2 din aage badha do", "सगळं दोन दिवस पुढे ढकला": days by which all that comes moves.
 * "Aage" is later here, and not "on to the next town".
 */
function shifts(t: string): number {
  const n = t.match(new RegExp(`${L}${N}\\s*(?:more\\s*)?${DAY}`, 'iu'))
  // "Start", "shuru": he speaks of the first day, and that has its own rule.
  if (!n || new RegExp(`${L}(?:start|begin|shuru|suru|शुरू|शुरु|सुरू)`, 'iu').test(t)) return 0
  const all =
    '(?:everything|all|whole|entire|rest|dates?|plan|trip|journey|sab|saara|sara|poora|pura|sagla|sagle|sagala|sarv|tarikhe?n?|सब|सारा|सारी|सारे|पूरा|पूरी|सगळ\\S*|सर्व|संपूर्ण|प्लान|प्लॅन|यात्रा|सफर|ट्रिप|तारीख\\S*)'
  const later = '(?:later|back|ahead|postpone|delay|aage|baad|pudhe|pudhae|nantar|ushira|आगे|बाद|पुढे|नंतर|उशिरा|टाल\\S*)'
  const sooner = '(?:earlier|sooner|bring|pehle|pahle|jaldi|aadhi|adhi|lavkar|alikade|पहले|जल्दी|आधी|लवकर|अलीकडे)'
  const move =
    '(?:move|moving|shift|push|postpone|delay|bring|put|make|badha\\S*|khiska\\S*|khisak\\S*|sarka\\S*|dhaka?l\\S*|dhakel\\S*|taal\\S*|tal do|kar(?:o| do| de| dena|a)?|बढ़ा\\S*|बढा\\S*|खिसका\\S*|सरका\\S*|सरकव\\S*|ढकल\\S*|धकेल\\S*|टाल\\S*|कर(?:ो|ा| दो| दे| देना)?|ने|न्या|घ्या|घे)'
  const has = (re: string) => new RegExp(`${L}${re}${R}`, 'iu').test(t)
  const push = has(
    '(?:aage (?:badha|khis|dhak|kar)\\S*|pudhe (?:dhak|sark|kar|ne|ghe)\\S*|आगे (?:बढ|खिस|धके|कर)\\S*|पुढे (?:ढक|सरक|कर|ने|न्य|घ)\\S*|postpone|टाल\\S*|taal\\S*)',
  )
  if (!has(move) || !(has(all) || push)) return 0
  return has(sooner) ? -Number(n[1]) : has(later) ? Number(n[1]) : 0
}
const BUDGET = /\bbudget\b|बजट|बजेट/iu
/** "Home one day sooner", "ghar ek din jaldi jana hai". */
function homeBy(t: string): number {
  if (!new RegExp(`${L}(?:(?:go |get |be |reach )?home|ghar(?:i)?|घर|घरी)${R}`, 'iu').test(t)) return 0
  const n = t.match(
    new RegExp(
      `${N}\\s*(?:more\\s*)?${DAY}\\s*(?:(?:aur|और)\\s*)?(sooner|earlier|early|before|jaldi|pehle|pahle|aadhi|lavkar|जल्दी|पहले|आधी|लवकर|later|late|baad|nantar|der se|बाद|नंतर|देर से)${R}`,
      'iu',
    ),
  )
  return n ? (/^(?:later|late|baad|nantar|der|बाद|नंतर|देर)/iu.test(n[2] as string) ? 1 : -1) * Number(n[1]) : 0
}
/**
 * Another end than the town he set off from: "home is not Pune, I go to Mumbai", "end in Mumbai, not Pune", "घर पुणे नहीं, मुंबई जाना है".
 * Where he speaks of the start, or of a day, it is something else.
 */
function endIn(t: string, found: Hit[], c: Context, known: Set<string>): string | undefined {
  const name = (h: Hit) => h.town?.name
  const towns = found.filter((h) => h.town)
  const old = towns.find((h) => name(h) === c.from)
  const others = [...new Set(towns.flatMap((h) => (name(h) !== c.from ? [name(h) as string] : [])))]
  const to = others.length === 1 ? towns.find((h) => name(h) === others[0]) : undefined
  if (!to || towns.length > 2 || new RegExp(`${N}\\s*${DAY}|${L}(?:start|begin|shuru|suru|शुरू|शुरु|सुरू)`, 'iu').test(t)) return undefined
  const town = name(to)
  const [pre, post] = [t.slice(0, to.from), t.slice(to.to)]
  if (to.leaves || /\bfrom\s*$/iu.test(pre) || /^\s*(?:se|से)(?=\s|$)/iu.test(post)) return undefined
  const END =
    '(?:end(?:s|ing)?|finish(?:es|ing)?|home|last|return(?:ing)?|ghar(?:i)?|shevti?|shevat|aakhir\\S*|akhir\\S*|khatam|wapas|vapas|laut\\S*|parat|घर|घरी|शेवट\\S*|आखिर\\S*|आख़िर\\S*|अंत|खत्म|ख़त्म|वापस|लौट\\S*|परत)'
  const ends = new RegExp(`${L}${END}${R}`, 'iu').test(t)
  if (old && (ends || /\b(?:go(?:ing)?|back)\b|जा|jaa?n|jaych/iu.test(t))) {
    const [before, after] = [t.slice(0, old.from), t.slice(old.to)]
    const not =
      new RegExp(`${L}(?:not|instead of|rather than)\\s+(?:in |to |at )?$`, 'iu').test(before) ||
      new RegExp(
        `^\\s*(?:ko |la |को |ला |me |mein |में |मध्ये )?(?:nahi|nahin|nako|not|ki jagah|ke badle|नहीं|नही|नाही|नको|की जगह|के बदले|ऐवजी)${R}`,
        'iu',
      ).test(after) ||
      /ऐवजी|aivaji/iu.test(old.said)
    if (not && ends) return town
    return undefined
  }
  if (old || known.has(town ?? '')) return undefined
  if (/\b(?:end|finish|wrap up)(?:s|es|ing)?\b(?: (?:it|this|the|my|whole|trip|journey|plan))* (?:in|at)\s*$/iu.test(pre)) return town
  if (/(?:^|\s)(?:go |going |come |get )?home (?:is |to |in )+$/iu.test(pre)) return town
  return /(?:^|\s)(?:mera |mujhe |mala |मेरा |मुझे |मला |माझं )?(?:ghar|ghari|घर|घरी)\s*$/iu.test(pre) &&
    /^\s*(?:(?:ko|la|को|ला|me|mein|में|hai|है|आहे|aahe)\s*)*(?:ja|jay|hai|है|जा|आहे|aahe|[.!]*$)/iu.test(post)
    ? town
    : undefined
}
/** "एलोरा पहुंच गया", "reached Ellora", "वेरूळला पोहोचलो": news, and no wish. */
export const ARRIVED =
  /\b(?:reached|arrived|got (?:to|in|down)|(?:main?|hum|ham)?\s*pa?hu?n?ch (?:ga[iy]\w*|chuk\w*)|poh?o?n?ch\w*l(?:o|e|oy|ey|i|a))\b|पहु[ँंन]?च (?:गय\S*|गई|गए|चुक\S*)|पो(?:हो|हों)?[चं]च?ल\S*/iu
/** Things one can add or go to that are no town. */
const THING = new Set(
  'for to from in on at of by about and but or if so was were did does are not no yes ok okay will can could should would have has had what when where which who why how die the my our your his her some any all karo kar karna karke karein karen karu kara dena dijiye lo le mummy papa mom dad maa baba bhai didi dost wife husband baby rest day days night nights ticket tickets hotel room bed money note photo photos picture reel cash amount budget museum temple beach market bazaar hospital doctor clinic station airport toilet bank shop mall food lunch dinner breakfast home back there here it them that this one two more extra another stop stops place places town city village gaon gaav jagah shehar something somewhere anything ghar wapas kahin kahan yahan wahan idhar udhar abhi aaj kal parso jaldi aage ticket paisa paise dawai dawa reminder entry page list task item bag train bus flight cab taxi car bike time hours hour week month plan trip journey road ride mujhe mala hume sabse fir phir bhi also please now today tomorrow next last first then after before with without leave stay aana jana jaana chahiye ladki friend friends family waterfall fort lake trek trekking shopping swimming state states new nayi naya nava navin'.split(
    ' ',
  ),
)
/**
 * A place nobody has told me about: "Manali ke baad Sethan gaon bhi jana hai". It goes in under his own name, beside the town he names with it.
 * Only when he says clearly that it is to be added, or calls it a village: a wrong guess here would send him somewhere.
 */
function unknown(t: string, found: Hit[], c: Context, known: Set<string>): Change | null {
  if (found.some((h) => h.town && !known.has(h.town.name) && h.town.name !== c.from) || has1(t, REMOVE)) return null
  const W = '([\\p{L}][\\p{L}\\p{M}\\u2019\\x27-]{2,24})'
  const VILLAGE = '(?:gaon|gaav|gav|village|hamlet|गांव|गाँव|गाव)'
  const PUT = '(?:add|jodo|jod|include|daal|daalo|dalo|dal|ghusa\\S*|जोड़\\S*|जोड\\S*|डाल\\S*|टाक\\S*)'
  const tries = [
    `${L}${W} ${VILLAGE}${R}`,
    `${L}village (?:of |called |named )?${W}`,
    `${L}(?:add|include|put in) (?:a (?:day|night) in )?${W}`,
    `${L}${W} (?:ko |को |ला )?(?:bhi |pan |भी |पण )?${PUT}${R}`,
  ]
  const at = found.filter((h) => h.town && known.has(h.town.name))
  for (const re of tries)
    for (const m of t.matchAll(new RegExp(re, 'giu'))) {
      const word = m[1] as string
      const from = m.index + m[0].indexOf(word)
      if (found.some((h) => h.from < from + word.length && h.to > from) || isName(word.split(' ')[0] as string)) continue
      if (
        word
          .toLowerCase()
          .split(' ')
          .some((w) => THING.has(w)) ||
        /^\d/.test(word)
      )
        continue
      const near = at[0]?.town?.name ?? c.here
      // "Kheer Ganga": both words of a name have a big letter.
      const two = /^\p{Lu}/u.test(word) && (t.slice(from + word.length).match(/^ (\p{Lu}[\p{L}\p{M}]{2,20})/u)?.[1] ?? '')
      if (!near || !townOf(near)) return null
      const n = t.match(new RegExp(`${N}\\s*${DAY}`, 'iu'))
      const before = at[0] && /\bbefore\b|pehle|pahle|aadhi|पहले|आधी/iu.test(t)
      return {
        do: 'add',
        place: ownPlace(two && !isName(two) ? `${word} ${two}` : word, near),
        ...(n ? { days: Number(n[1]) } : /\ban? (?:day|night)\b/i.test(t) ? { days: 1 } : {}),
        ...(before ? { before: near } : { after: near }),
      }
    }
  return null
}
const has1 = (t: string, re: string) => new RegExp(`${L}(?:${re})`, 'iu').test(t)
/** Somebody is after him. Whatever they ride on is no wish of his. */
const CHASED =
  /\b(?:chas(?:ing|ed)|follow(?:ing|ed|s)|stalk(?:ing|ed)|threaten(?:ing|ed|s)?|attack(?:ing|ed|s)?|harass(?:ing|ed|es)?|robb(?:ed|ing)|snatch(?:ed|ing))\b(?!\s+the (?:route|plan))[^.!?]*\b(?:me|my)\b|\b(?:mera|mere|meri) (?:peecha|picha|peeche|piche)\b|मेरा पीछा|मेरे पीछे|माझा पाठलाग|माझ्या मागे/iu
/** "Take me home", "bas ab ghar jaana hai": the journey ends as soon as it can. */
const HOME_NOW =
  /^(?:[^,.;!?]*[,.;!?]\s*)?(?:(?:ok|please|pls|just|bas|ab|i|so)\s+)*(?:(?:want to|wanna|have to|need to|must|should|let'?s|lets|gotta|take me|get me|bring me|send me)\s+)+(?:go |get |head |come |fly )?(?:back )?home(?:\s+(?:now|today|asap|please|pls|right away|immediately|soon|as soon as possible|early))*\s*[.!]*$|(?:^|\s)(?:mujhe |mala )?(?:bas )?(?:ab |abhi |aata |ata )(?:mujhe )?gh?ar(?:i)? (?:ja\S*|wapas|parat|jaych\S*)[^,.;]{0,16}$|(?:^|\s)(?:अब|अभी|आता|बस) (?:मुझे |मला )?(?:घर|घरी) (?:जा|वापस|परत)[^,.;]{0,16}$/iu
/** It begins or ends like a question: "is my train late", "seat milegi kya". "Will you add a day" is a wish. */
/** "What if we swap them", "three days there, what for?" are wishes with a question mark. */
const NO_ASK =
  /\bwhat if\b|\bno matter what\b|\bwhatever\b|\bwhy not\b|\bhow about\b|\bwhat about\b|(?:काय|kay) (?:करणार|करायच\S*|karnar|karaych\S*)|(?:kya|क्या) (?:karenge|karunga|करेंगे|करूंगा|करना)|kab se\b|कब से|kadhi ?pasun|कधीपासून|kyu+n?\b|kyon\b|क्यों|कशाला|kashala/giu
const ASKING =
  /^(?:(?:hey|hi|hello|ok|okay|musafir|bhai|yaar|arre)[\s,]+)*(?:can i (?:still |even )?(?:catch|make it|reach)|is|are|does|did|am|has|have i|should i|do (?:i|we|you)|will (?!you|u\b))\b|(?:mil|hog|hoti|hota|hai|chal|khul|jaat|jat|मिल|होग|होत|है|चल|खुल|जात|आहे)\S*\s+(?:kya|ka|क्या|का)\s*[?!.]*$/iu
const SLIPS: [RegExp, string][] = [
  [/\b(?:aftr|aftre|afetr|afer|aftter)\b/gi, 'after'],
  [/\b(?:befor|bfore|befre|beofre|b4)\b/gi, 'before'],
  [/\b(?:insted|instead off|insteadof|intead)\b/gi, 'instead'],
  [/\b(?:chnage|chagne|cahnge|chang)\b/gi, 'change'],
  [/([\u0900-\u097f]{3,})(?=पर्यंत)/gu, '$1 '],
  [/\b(?:cancle|cancell|cansel|kancel)\b/gi, 'cancel'],
  [/\b(?:remov|remve|romove)\b/gi, 'remove'],
]
/** "One more day", "ek din aur", "अजून एक दिवस" all become "1 more days". An "aur" between two places stays an "and". */
function more(t: string): string {
  for (const [re, to] of SLIPS) t = t.replace(re, to)
  // "दोनच", "ek hi din", "दोनों दिन": the number is what counts.
  t = t.replace(new RegExp(`${L}(${WORDS}|\\d{1,2})(?:च|\\s+(?:hi|ही|sirf|only))(?=\\s|$)`, 'giu'), (_, w: string) =>
    String(VALUE.get(w.toLowerCase()) ?? w),
  )
  t = t.replace(new RegExp(`${L}(?:dono|donon|दोनों|दोन्ही|both(?: the| of the| those)?)\\s+${DAY}`, 'giu'), '2 days')
  t = t.replace(new RegExp(`${L}(${WORDS})\\s+(?=${DAY})`, 'giu'), (_, w: string) => `${VALUE.get(w.toLowerCase()) ?? w} `)
  const n = `(${WORDS}|\\d{1,2}|an?)`
  const val = (w?: string) => (!w || /^an?$/i.test(w) ? 1 : (VALUE.get(w.toLowerCase()) ?? w))
  const extra = 'more|extra|additional|another|aur|aankhi|aakhi|ajun|zyada|jyada|jast|और|ज़्यादा|ज्यादा|जास्त|अजून|आणखी|अधिक'
  t = t.replace(new RegExp(`\\b(by|for|only|just)\\s+an?\\s+${DAY}`, 'giu'), '$1 1 days')
  t = t.replace(new RegExp(`${L}${n}\\s+(?:${extra})\\s+${DAY}`, 'giu'), (_, w: string) => `${val(w)} more days`)
  t = t.replace(
    new RegExp(`((?:${DAY}|\\d)\\s+)?${L}(?:${extra})\\s+(?:${n}\\s+)?${DAY}`, 'giu'),
    (all, day: string | undefined, w?: string) => (day || (!w && /^(?:aur|और)/iu.test(all)) ? all : `${val(w)} more days`),
  )
  t = t.replace(new RegExp(`${L}${n}\\s*${DAY}\\s+(?:${extra})${R}`, 'giu'), (all, w: string, i: number, whole: string) =>
    /^\s*(?:\S+\s*){0,1}$/u.test(whole.slice(i + all.length)) ||
    !hits(
      whole
        .slice(i + all.length)
        .split(/\s+/)
        .slice(0, 3)
        .join(' '),
    ).length
      ? `${val(w)} more days`
      : all,
  )
  // "A day longer in Kochi", and "2 din aur Kochi me": nothing else is said there, so the "aur" belongs to the days.
  t = t.replace(new RegExp(`\\b${n}\\s+${DAY}\\s+longer\\b`, 'giu'), (_, w: string) => `${val(w)} more days`)
  t = t.replace(
    new RegExp(
      `^((?:\\S+\\s+){0,2})${n}\\s*${DAY}\\s+(?:aur|और)\\s+(\\S+\\s+(?:me|mein|mai|main|में|मे)[\\s.!]*(?:ruk\\S*|reh\\S*|रुक\\S*|रह\\S*)?[^,;]{0,12})$`,
      'iu',
    ),
    (_, lead: string, w: string, rest: string) => `${lead}${val(w)} more days ${rest}`,
  )
  t = t.replace(
    new RegExp(`\\b(?:shave|knock|take|chop|trim)\\s+(?:off\\s+)?(?:an?|1|(\\d))\\s+${DAY}(?:\\s+off)?`, 'giu'),
    (_, w?: string) => `${w ?? 1} less days`,
  )
  t = t.replace(new RegExp(`\\b(add|give|spend|need|want)\\s+(?:me\\s+)?(?:an?|1)\\s+${DAY}`, 'giu'), '$1 1 more days')
  t = t.replace(new RegExp(`${L}${n}\\s*${DAY}\\s+(?:less|fewer|kam|kami|कम|कमी)${R}`, 'giu'), (_, w: string) => `${val(w)} less days`)
  return t.replace(new RegExp(`${L}${n}\\s+(?:less|fewer|kam|कम|कमी)\\s+${DAY}`, 'giu'), (_, w: string) => `${val(w)} less days`)
}
/** "Auto wale ne 150 liye": a bare number beside a word for paying. */
function bare(t: string): number | null {
  const m = t.match(
    /(?<![\d:/.-])(\d{2,6})(?![\d:/.-]|\s*(?:days?|din|divas|km|दिन|दिवस|am|pm|baje|बजे|वाजता|st|nd|rd|th|tarikh|तारीख|jan|feb|mar))/iu,
  )
  return m && PAID.test(t) ? Number(m[1]) : null
}
/** He says that something shall stay as it is. */
const NEVER_MIND = new RegExp(`${L}${NOT}${R}|${L}(?:keep|rakh|रख|ठेव)`, 'iu')

/** "It", "there", "usko", "ते": the place he spoke of last. */
const IT = word(
  'it|there|that one|that place|them|usko|usse|uske|wo|vo|woh|vahan|wahan|wahaan|waha|vaha|udhar|tyala|tikde|tithe|उसको|उसे|उसके|उस|वो|वह|वहां|वहाँ|वहीं|उधर|ते|तो|त्याला|त्याच्या|तिथे|तिकडे|तिथला|वहां का',
)
/** Why he wants it, not what he wants: "bus me ulti hoti hai", "these trains are killing my back". */
const GRUMBLE = word(
  'cancell?ed|cancel ho\\S*|killing|hate\\S*|slow|late|missed|full|sold out|ulti|sick|boring|bored|tired of|uncomfortable|crowded|expensive|costly|no seats?|not running|nahi (?:mil|chal|hai)\\S*|chhoot|choot|chut|mehengi|mehenga|waiting|kantala|वेळ लाग\\S*|उशीर|उल्टी|उलटी|कंटाळा|रद्द झाल\\S*|कैंसिल हो\\S*|छूट|चुकल\\S*|महाग|महंग\\S*|नहीं (?:मिल|चल)\\S*|मिळ(?:त|ाल\\S*) नाही|भीड़|गर्दी|थक',
)
/** The number before this is the one he does not want. */
const TOO_MUCH = word(
  'too (?:much|long|many|little|short|less)|not enough|(?:is|are) (?:a lot|nothing)|kyu+n?|kyon|bahut (?:zyada|jyada|kam|hai|ho)\\S*|zyada (?:hai|ho)\\S*|jyada (?:hai|ho)\\S*|kam (?:hai|pad)\\S*|kuch nahi ho\\S*|(?:kya|kay) kar\\S*|क्यों|कशाला|बहुत (?:ज़्यादा|ज्यादा|कम|हैं|है)|ज्यादा (?:हैं|है)|कम (?:हैं|है|पड़\\S*)|कुछ नहीं हो\\S*|(?:क्या|काय) कर\\S*|खूप|जास्त (?:आहे|होत)\\S*|कमी पड\\S*|पुरे नाही',
)
const GIVE = stem(
  'give|spend|put|use|add|move|de d|dedo|de do|laga|lagao|daal|दे दो|दे दीजि|लगा|डाल|द्या|दे(?=\\s|$)|लाव|टाक|वापर|dya|lava|taka',
)
const SPARE = stem(
  'that day|those days?|the days?|its days?|their days?|the free|spare|saved|freed|left over|wo din|vo din|us(?:ke|ka) din|jo .*bach|bacha|bache|वो दिन|वह दिन|उस(?:के|का) .*दिन|बचा|बचे|तो दिवस|ते दिवस|त्याचे .*दिवस|उरलेल|राहिलेल|to divas|te divas',
)

/** Null when he forbids a change: then nothing happens, and nothing is asked either. */
function changes(t: string, found: Hit[], c: Context, known: Set<string>): Change[] | null {
  const name = (h: Hit) => h.town?.name as string
  const why = ILL.test(t) ? ('ill' as const) : TIRED.test(t) ? ('rest' as const) : undefined
  const out: Change[] = []
  let forbidden = false

  // ---------- two places in one thought ----------
  const two = swapOf(t, found, known)
  if (two) return [two]

  // ---------- the parts ----------
  const parts: Part[] = []
  let at = 0
  for (const m of [...t.matchAll(CUT), null]) {
    const to = m ? m.index : t.length
    if (to > at && t.slice(at, to).trim()) parts.push({ t: t.slice(at, to), from: at, to })
    at = m ? m.index + m[0].length : t.length
  }
  /** The place he spoke of last, and how many days he has said to be too many or free. */
  let last: Hit | undefined
  let freed = 0
  let wrong = false
  let off = 0
  for (const p of parts) {
    const mine = found.filter((h) => h.from >= p.from && h.to <= p.to)
    const prev = out.at(-1)
    const lead = (h: Hit) => p.t.slice(0, h.from - p.from)
    const tail = (h: Hit) => p.t.slice(h.to - p.from)
    const days = p.t.match(new RegExp(`${N}\\s*${DAY}`, 'iu'))
    // ", before Kochi", "after it", "Madurai ke baad ek din wahan": where the place goes that he has just named, and for how long.
    if (prev?.do === 'add' && !new RegExp(`${L}(?:${REMOVE})`, 'iu').test(p.t)) {
      const by = mine.find((h) => known.has(name(h)))
      const others = mine.filter((h) => !known.has(name(h)) && name(h) !== prev.place)
      if (!others.length && (!by || (!prev.after && !prev.before)) && (by || days || IT.test(p.t))) {
        const side = by
          ? sideOf(lead(by), tail(by), by)
          : /\bbefore (?:it|that)\b|us(?:se|ke) pehle|उस(?:से|के) पहले|त्याच्या आधी/iu.test(p.t)
            ? 'before'
            : /\bafter (?:it|that)\b|us(?:ke) baad|उसके बाद|त्यानंतर/iu.test(p.t)
              ? 'after'
              : null
        const ref = by ? name(by) : last && known.has(name(last)) ? name(last) : undefined
        if (side && ref) prev[side] = ref
        const more = p.t.match(new RegExp(`${N}\\s*(?:more )?${DAY}`, 'iu'))
        if (more && prev.days === undefined && (side || !by || IT.test(p.t))) prev.days = Number(more[1])
        if ((side && ref) || (more && !by)) continue
      }
    }
    const own = mine.length > 0
    // "Shave a day off it", "usko nikaal do": the place is the one before.
    const it: Hit[] = !own && last && (IT.test(p.t) || wrong) ? [{ ...last, from: p.from, to: p.from }] : mine
    if (off && WHOLE.test(p.t)) {
      out.push({ do: 'end', by: /short|kam|कम|कमी/iu.test(p.t) ? -off : off })
      off = 0
      continue
    }
    const free = p.t.match(new RegExp(`${N}\\s*(?:more )?${DAY}\\s*(?:off|leave|holiday|chutt?i|chhutt?i|छुट्टी|सुट्टी|रजा)`, 'iu'))
    if (free) {
      off = Number(free[1])
      continue
    }
    // "3 days in Kochi is too much, 1 is plenty": the first number is the wrong one.
    if (days && TOO_MUCH.test(p.t) && !LESS.some((re) => re.test(p.t))) {
      wrong = true
      last = mine.at(-1) ?? last
      const next = p.t.slice((days.index ?? 0) + days[0].length).match(new RegExp(`${L}${N}(?:\\s*${DAY})?`, 'iu'))
      if (!next) continue
      if (last) out.push({ do: 'days', place: name(last), days: Number(next[1]) })
      wrong = false
      continue
    }
    if (wrong && last) {
      const n = p.t.match(new RegExp(`${L}${N}(?!\\d)`, 'iu'))
      if (n) {
        out.push({ do: 'days', place: name(last), days: Number(n[1]) })
        wrong = false
        continue
      }
    }
    // "Give that day to Kochi", "jo ek din bacha wo Mysore ko de do"
    if (
      own &&
      mine[0] &&
      known.has(name(mine[0])) &&
      out.length &&
      GIVE.test(p.t) &&
      (SPARE.test(p.t) || (days && freed && IT.test(p.t)))
    ) {
      out.push({ do: 'stay', by: days ? Number(days[1]) : Math.max(1, freed), place: name(mine[0]) })
      last = mine[0]
      continue
    }
    if (out.length && !own && SPARE.test(p.t) && days) {
      freed = Number(days[1])
      continue
    }
    const knows = new Set([...known, ...out.flatMap((x) => (x.do === 'add' ? [x.place] : x.do === 'swap' ? [x.with] : []))])
    const got = one(p.t, it, p, c, knows, t)
    const added = got === 'no' ? undefined : got.find((x) => x.do === 'add')
    if (added?.do === 'add' && !added.after && !added.before && last && known.has(name(last))) {
      const side = /\bafter (?:it|that)\b|\bus(?:ke|k) baad|उसके बाद|त्यानंतर|tyanantar/iu.test(p.t)
        ? 'after'
        : /\bbefore (?:it|that)\b/iu.test(p.t)
          ? 'before'
          : null
      if (side) added[side] = name(last)
    }
    if (own) last = (added?.do === 'add' && mine.find((h) => name(h) === added.place)) || mine.at(-1)
    if (got === 'no') {
      forbidden = true
      continue
    }
    for (const x of got) {
      out.push(x)
      if (x.do === 'remove') freed++
    }
  }
  // A number of days in a part of its own belongs to what was said before it: "add Ooty, 2 days".
  for (const [i, p] of parts.entries()) {
    const m =
      i &&
      p.t
        .trim()
        .match(new RegExp(`^(?:for |ke liye )?${N}\\s*${DAY}(?:\\s*(?:for|ke|के|ka|का|ke liye|के लिए|साठी|please|pls|ok|only|bas))*$`, 'iu'))
    const x = out.at(-1)
    if (m && x?.do === 'add' && x.days === undefined) x.days = Number(m[1])
  }
  // Two ways to travel in one breath: the one he grumbles about is not the one he wants.
  const rides = out.filter((x) => x.do === 'ride')
  if (rides.length > 1 || GRUMBLE.test(t))
    for (const x of rides) {
      const p = parts.find((q) => ridesIn(q.t).some((r) => r.by === x.by && !r.no) && !GRUMBLE.test(q.t))
      if (!p) out.splice(out.indexOf(x), 1)
    }
  const ride = out.find((x) => x.do === 'ride')
  // "The train to Mysuru got cancelled, put me on a bus": the bus goes to Mysuru.
  if (ride && ride.do === 'ride' && !ride.place && !ride.from && out.length === 1 && GRUMBLE.test(t)) {
    const to = found.find((h) => known.has(name(h)) && name(h) !== c.here)
    if (to) ride.place = name(to)
  }
  if (why) for (const x of out) if (x.do === 'stay' && x.by > 0 && (!x.place || x.place === c.here)) x.why = why
  // "Go there by car" speaks of the place he has just added.
  for (const [i, x] of out.entries()) {
    const before = out[i - 1]
    if (
      x.do === 'ride' &&
      !x.place &&
      !x.from &&
      before &&
      'place' in before &&
      before.place &&
      before.do !== 'remove' &&
      /\bthere\b|wahan|vahan|वहां|वहाँ|तिथे|tithe/iu.test(t)
    )
      x.place = before.do === 'swap' ? before.with : before.place
  }
  if (!out.length && forbidden) return null
  if (
    !out.length &&
    why &&
    !found.length &&
    !/(?:hospital|doctor|ambulance|emergency|unconscious|behosh|दवा|dawa|medic|एम्बुलेंस|डॉक्टर|अस्पताल|दवाखान)/iu.test(t)
  )
    return [{ do: 'stay', by: 1, why }]
  return merge(out)
}
const merge = (l: Change[]) => {
  const seen = new Set<string>()
  return l.filter((x) => {
    const k = JSON.stringify(x)
    return seen.has(k) ? false : seen.add(k)
  })
}
/** What stands beside a place says if something comes before or after it. */
function sideOf(pre: string, post: string, h: Hit): 'before' | 'after' | null {
  if (
    /\b(?:after|baad|once|when)\s*(?:the\s*)?$/iu.test(pre) ||
    /^\S*\s*(?:ke baad|के बाद|nantar|नंतर|च्या नंतर|chya nantar)/iu.test(post) ||
    h.later
  )
    return 'after'
  if (
    /\b(?:before|pehle)\s*(?:(?:we|i|you)\s+)?(?:(?:go|get|reach|come|head|move|leave)\s+)?(?:(?:on )?(?:to|for)\s+)?$/iu.test(pre) ||
    /^\S*\s*(?:se pehle|ke pehle|से पहले|के पहले|च्या आधी|च्या अगोदर|chya adhi|chya aadhi|आधी|अगोदर)/iu.test(post)
  )
    return 'before'
  if (/\b(?:between|beech|from|on the way from)\s*$/iu.test(pre)) return 'after'
  if (/\bon the way to\s*$/iu.test(pre)) return 'before'
  return null
}

/** "Kochi ki jagah Munnar", "not Kochi, Varkala instead", "swap Mysuru and Kochi". */
function swapOf(t: string, found: Hit[], known: Set<string>): Change | null {
  for (const [i, a] of found.entries()) {
    const b = found[i + 1]
    const got = b && pairOf(t, a, b, known)
    if (got) return got
  }
  return null
}
function pairOf(t: string, a: Hit, b: Hit, known: Set<string>): Change | null {
  const [x, y] = [a.town?.name as string, b.town?.name as string]
  if (x === y) return null
  const mid = t.slice(a.to, b.from)
  const both = known.has(x) && known.has(y)
  if (both && (TRADE.test(t) || (INSTEAD.test(t) && /^\s*(?:and|with|&|aur|और|आणि|ani|se|से)\s*$/iu.test(mid))))
    return { do: 'trade', a: x, b: y }
  const swap = (from: string, to: string): Change | null => (known.has(from) ? { do: 'swap', place: from, with: to } : null)
  // "Instead of Mysuru take me to Coorg"
  if (/(?:instead of|rather than|in place of|replace|swap|switch|exchange|change|badal)\s+(?:the\s+)?$/iu.test(t.slice(0, a.from))) {
    if (/\b(?:instead of|rather than|in place of)\s+$/iu.test(t.slice(0, a.from)) || new RegExp(SWAP_MID, 'iu').test(mid)) return swap(x, y)
  }
  // "Coorg instead of Mysuru"
  if (/\b(?:instead of|rather than|in place of)\s*$/iu.test(mid)) return swap(y, x)
  if (
    /^\S*\s*(?:ki jagah|ke jagah|ke badle|ki bajay\w*|chya aivaji|chya jagi|aivaji|aivji|की जगह|के बदले|की बजाय|के बजाय|च्या ऐवजी|च्याऐवजी|ऐवजी|च्या जागी)/iu.test(
      mid,
    ) ||
    /ऐवजी|aivaji/iu.test(a.said)
  )
    return swap(x, y)
  // "Not Kochi, let's do Varkala instead", "मदुराई नको, रामेश्वरम घ्या"
  if (/\b(?:better|nicer|more fun|cooler) than\s*$/iu.test(mid) && !known.has(x)) return swap(y, x)
  const no =
    new RegExp(`(?:${L}(?:not|no|skip|drop|forget|cancel|remove|leave|nahi)\\s+)$`, 'iu').test(t.slice(0, a.from)) ||
    /^\s*(?:nahi|nahin|nako|mat|cancel|hatao|hata do|chhodo|नहीं|नको|मत|छोड़\S*|हटा\S*|रद्द)/iu.test(mid)
  if (no && !known.has(y) && known.has(x) && !/\b(?:after|before)\b/iu.test(mid)) {
    const rest = t.slice(b.to)
    if (INSTEAD.test(t) || /^[^.]*(?:,|\b(?:do|go|let'?s|lets)\b)/iu.test(mid) || /घ्या|घे|ghya|चल|chal|जा|jaa|ja\b|kar|कर/iu.test(rest))
      return swap(x, y)
  }
  return null
}

/** "From Hampi to Kochi", "Hampi se Kochi", "हम्पी से कोच्चि": the ride is the one to Kochi, and not the one to the town he names first. */
function endsOf(p: string, at: Part, mine: Hit[], c: Context, known: Set<string>): { from?: string; place?: string } {
  const name = (h: Hit) => h.town?.name as string
  const pre = (h: Hit) => p.slice(0, Math.max(0, h.from - at.from))
  const post = (h: Hit) => p.slice(h.to - at.from)
  const [a, b] = mine
  if (!a) return {}
  const leaves = (h: Hit) =>
    h.leaves ||
    /\b(?:from|out of|leaving)\s+(?:the\s+)?$/iu.test(pre(h)) ||
    /^\s*(?:(?:se|hun|hoon|varun|pasun)(?!\s+(?:pehle|pahle))|से(?!\s+पहले)|हून|वरून|पासून)(?![\p{L}\p{M}])/iu.test(post(h))
  const arrives = (h: Hit) => /\bto\s+$/iu.test(pre(h)) || /^\s*(?:tak|ko|la|तक|को|ला)(?![\p{L}\p{M}])/iu.test(post(h))
  let from = mine.find(leaves)
  if (!from && b && name(a) !== name(b)) {
    const mid = p.slice(a.to - at.from, b.from - at.from)
    // "Hampi to Kochi", or the two beside each other, as they stand in the plan.
    if (/^\s*(?:to|till|→|-+>?|–|ते)\s*$/iu.test(mid) || (!mid.trim() && c.towns[c.towns.indexOf(name(a)) + 1] === name(b))) from = a
  }
  if (!from) return {}
  const rest = mine.filter((h) => name(h) !== name(from) && (known.has(name(h)) || name(h) === c.from))
  const to = rest.find(arrives) ?? rest.find((h) => h.from > from.from) ?? rest[0]
  return { from: name(from), ...(to ? { place: name(to) } : {}) }
}

/** What one part of the sentence asks for. 'no': he says that this must not happen. */
function one(p: string, mine: Hit[], at: Part, c: Context, known: Set<string>, all: string): Change[] | 'no' {
  const name = (h?: Hit) => h?.town?.name as string
  const a = mine[0]
  const b = mine[1]
  const inPlan = mine.filter((h) => known.has(name(h)))
  const removes = new RegExp(`${L}(?:${REMOVE})`, 'iu')
  const has = (re: RegExp) => re.test(p)

  // ---------- "don't skip Kochi", "Madurai mat hatana" ----------
  if (a && has(removes) && !/don'?t want/iu.test(p)) {
    if (new RegExp(`${L}${NOT}\\s+(?:you\\s+)?(?:dare\\s+)?(?:\\S+\\s+)?(?:${REMOVE})|(?:${REMOVE})\\S*\\s+(?:${NOT})${R}`, 'iu').test(p))
      return 'no'
  }

  // "Leave Madurai in the plan", "don't touch Kochi"
  if (
    a &&
    /\b(?:leave|keep) \S+ (?:in|alone|as it is|as is)\b|\bstays? (?:on|as|put|where)\b|\bstays? in\b(?=\s*(?:$|[,.!]|(?:the |my )?(?:plan|route|list)))|\b(?:has|must|needs?) to stay\b|(?:rahega|rahegi|rahu de|रहेगा|राहू दे|राहील)|\b(?:don'?t|do not|dont|never) (?:touch|change|move|lose|miss)\b/iu.test(
      p,
    )
  )
    return 'no'

  // ---------- the last day ----------
  const dates = [...datesIn(p, c.today), ...soonIn(p, c.today)]
  // "Ghar 12 ko pahunchna hai"
  const num = !dates.length && has(HOME) && p.match(/(?<![\d.:])(\d{1,2})(?=\s*(?:ko|tak|la|को|तक|ला|पर्यंत)(?![\p{L}\p{M}]))/iu)
  if (num) dates.push(...datesIn(`${p.slice(0, num.index)}${num[1]} tarikh${p.slice((num.index as number) + num[0].length)}`, c.today))
  const date = dates.find((d) => BY_WHEN.test(p.slice(0, d.from)) || UNTIL.test(p.slice(d.to)))
  if (date && (has(HOME) || (a && name(a) === c.from)) && !(a && name(a) !== c.from)) return [{ do: 'end', date: date.date }]
  const more = firstOf(MORE, p)
  const less = firstOf(LESS, p)
  if (!a && has(WHOLE) && (more ?? less ?? shape(p))) {
    const n = more ?? less ?? shape(p) ?? 0
    const short = less !== null || /short|chhot|छोट|लहान|kam|कम|कमी|early/iu.test(p)
    return [{ do: 'end', by: short ? -n : n }]
  }

  // ---------- order ----------
  const mid = a && b ? p.slice(a.to - at.from, b.from - at.from) : ''
  if (a && b && known.has(name(b)) && known.has(name(a)) && name(a) !== name(b)) {
    const end = p.slice(b.to - at.from)
    if (/\bbefore\b|\bahead of\b/iu.test(mid)) return [{ do: 'move', place: name(a), before: name(b) }]
    if (/\bafter\b/iu.test(mid)) return [{ do: 'move', place: name(a), after: name(b) }]
    const one = sideOf('', mid, a)
    if (one) return [{ do: 'move', place: name(b), [one]: name(a) }]
    const two = sideOf('', end, b)
    if (two) return [{ do: 'move', place: name(a), [two]: name(b) }]
  }

  // ---------- one ride, by both of its ends ----------
  const way = ridesIn(p).find((r) => !r.no)
  const ends = way ? endsOf(p, at, mine, c, known) : {}
  const rode = way && { do: 'ride' as const, by: way.by as By, ...ends }
  // "From Nashik to Kochi by bus": Nashik is where he says he comes from, and no new place.
  if (rode?.from && rode.place && !known.has(rode.from) && !has(removes)) return [rode]

  // ---------- a new place ----------
  const fresh = mine.filter((h) => !known.has(name(h)) && name(h) !== c.from)
  const news = fresh[0]
  const days = p.match(new RegExp(`${N}\\s*${DAY}`, 'iu'))
  if (news && !new RegExp(`${L}${NOT}\\s+(?:add|include|go)|नको|nako`, 'iu').test(p)) {
    const place = name(news)
    const x: Extract<Change, { do: 'add' }> = { do: 'add', place }
    if (days) x.days = Number(days[1])
    const by = inPlan[0]
    if (by) {
      const side = sideOf(p.slice(0, by.from - at.from), p.slice(by.to - at.from), by)
      if (side) x[side] = name(by)
      else if (ends.from && known.has(ends.from)) x.after = ends.from
    }
    const day = dates.length === 1 && !x.after && !x.before ? dates[0]?.date : undefined
    if (day && day > c.today) x.on = day
    const ride = ridesIn(p).find((r) => !r.no)
    if (has(new RegExp(`${L}(?:${ADD})`, 'iu')) || days || by || !mine.some((h) => known.has(name(h))))
      return ride ? [x, { do: 'ride', by: ride.by, place }] : [x]
  }

  // ---------- days ----------
  const place = inPlan[0] && name(inPlan[0]) !== undefined ? { place: name(inPlan[0]) } : {}
  const here = !inPlan.length || (has(HERE) && !inPlan.length)
  // "3 nahi 2 din"
  const fix =
    p.match(
      new RegExp(`${N}\\s*${DAY}?\\s*(?:nahi|nahin|nako|not|नहीं|नको|नाही)\\s*,?\\s*(?:sirf |only |फक्त |just )?${N}\\s*${DAY}`, 'iu'),
    ) ?? p.match(new RegExp(`${N}\\s*${DAY}\\s*(?:instead of|not)\\s*${N}`, 'iu'))
  if (fix && inPlan[0])
    return [
      { do: 'days', place: name(inPlan[0]), days: Number(/instead of|\bnot\b/iu.test(fix[0]) && !/nahi/iu.test(fix[0]) ? fix[1] : fix[2]) },
    ]
  // "Reduce Kochi to 2 days"
  const to = p.match(new RegExp(`\\b(?:to|just|only)\\s+${N}\\s*${DAY}`, 'iu'))
  if (to && inPlan[0] && !/more/iu.test(to[0])) return [{ do: 'days', place: name(inPlan[0]), days: Number(to[1]) }]
  if (less !== null) return [{ do: 'stay', by: -less, ...place }]
  if (more !== null) return [{ do: 'stay', by: more, ...place }]
  if (days && inPlan[0] && !has(removes) && !/\bago\b/iu.test(p)) return [{ do: 'days', place: name(inPlan[0]), days: Number(days[1]) }]
  if (days && here && (has(HERE) || /\b(?:stay|stop|rest|ruk|thamb)|रुक|थांब|ठहर/iu.test(p))) return [{ do: 'stay', by: Number(days[1]) }]

  // ---------- another way to travel ----------
  const wants =
    inPlan.length ||
    has(NEXT_PLACE) ||
    /\b(?:take|by|on an?|get|book|make|want|prefer|rather|go|going|put|se|ne|jaunga|jayenge|jaana|jana|jaycha|jau|lo|le|kar|lets|let's)\b|से|ने|जा|कर|लो|चल|घे|नी(?=\s)|ने(?=\s)/iu.test(
      p,
    )
  if (rode && wants && !has(removes) && !/\b(?:pnr|ticket|booking|status)\b|टिकट|तिकीट|तिकिट/iu.test(p))
    return [rode.place || rode.from ? rode : { ...rode, ...place }]

  // ---------- out ----------
  if (
    inPlan.length &&
    !(way && GRUMBLE.test(p)) &&
    !/(?:train|trian|bus|flight|ट्रेन|बस|फ्लाइट|विमान)\S*\s.*(?:cancel|रद्द|कैंसिल)/iu.test(p) &&
    (has(removes) ||
      /\bcan go\b(?! to)|\bis out\b/iu.test(p) ||
      new RegExp(`${L}(?:nako|नको|nahi jana|nahi jaana|नहीं जाना|नाही जायच\\S*|not (?:interested|going)|no)${R}`, 'iu').test(p))
  )
    return inPlan.map((h) => ({ do: 'remove' as const, place: name(h) }))

  // ---------- first, last ----------
  if (inPlan[0] && inPlan.length === 1) {
    const place = name(inPlan[0])
    if (/\b(?:finish|end|close|wrap up)\w*\b.*\b(?:with|in|at)\s*$/iu.test(p.slice(0, Math.max(0, (inPlan[0] as Hit).from - at.from))))
      return [{ do: 'move', place, to: 'end' }]
    if (/\b(?:start|begin|open)\w*\b.*\b(?:with|in|at)\s*$/iu.test(p.slice(0, Math.max(0, (inPlan[0] as Hit).from - at.from))))
      return [{ do: 'move', place, to: 'first' }]
    if (has(LAST)) return [{ do: 'move', place, to: 'end' }]
    if (has(FIRST)) return [{ do: 'move', place, to: 'first' }]
  }

  // ---------- on, now ----------
  if (!inPlan.length || has(NEXT_PLACE) || (inPlan.length === 1 && name(inPlan[0]) === c.here)) {
    const morning =
      soonIn(p, c.today).find((d) => d.date === addDays(c.today, 1)) ?? soonIn(all, c.today).find((d) => d.date === addDays(c.today, 1))
    if (
      has(GO) &&
      (has(NEXT_PLACE) ||
        morning ||
        /\b(?:now|today|abhi|aaj|right away|tonight)\b|out of here|आज|अभी|आत्ता|आता/iu.test(p) ||
        /\b(?:here|this place|this town)\b|यहां से|यहाँ से|yah?an? se|ithun|इथून/iu.test(p))
    )
      return [morning ? { do: 'leave', when: 'tomorrow' } : { do: 'leave' }]
  }
  return []
}
const firstOf = (list: RegExp[], p: string): number | null => {
  for (const re of list) {
    const m = p.match(re)
    if (m) return Number(m[1] ?? 1)
  }
  return null
}
const shape = (p: string): number | null => {
  const m = p.match(new RegExp(`${N}\\s*${DAY}`, 'iu'))
  return m && /long|short|lamb|chhot|लंब|छोट|लहान|मोठ|extend|badha|बढ़|वाढ|kam|कम|कमी/iu.test(p) ? Number(m[1]) : null
}
