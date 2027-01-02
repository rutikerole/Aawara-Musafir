import { steps } from '../journey/letters'
import { isName } from '../journey/names'
import { fold, OWN_NAMES } from '../journey/own'

/**
 * Reads Indian scripts aloud in simple Latin letters, and knows a few hundred words from signs, notices and menus.
 * It is not a translator: it knows only these words. What is not in the list stays without a meaning.
 */

/* ---------- the letters ---------- */
// Nine scripts are built on one plan: the same sound stands at the same place of its block. One table reads them all.
const VOWELS = 'a a i i u u ri l e e e ai o o o au'.split(' ')
const CONS = 'k kh g gh n ch chh j jh n t th d dh n t th d dh n n p f b bh m y r r l l zh v sh sh s h'.split(' ')
const SIGNS = 'a i i u u ri ri e e e ai o o o au'.split(' ')
const EXTRA = 'k kh g z r rh f y'.split(' ')
type Script = 'hi' | 'bn' | 'pa' | 'gu' | 'or' | 'ta' | 'te' | 'kn' | 'ml'
const BLOCKS: Script[] = ['hi', 'bn', 'pa', 'gu', 'or', 'ta', 'te', 'kn', 'ml']
const MEETEI = 'k s l m p n ch t kh ng th w y h u i ph a g jh r b j d gh dh bh k l m p n t ng i'.split(' ')
const MEETEI_SIGNS = 'o i a e ou u ei ng'.split(' ')
const OL = 'o t g ng l a k j m w i s h ny r u ch d n y e p d n r o t b w h'.split(' ')

interface Unit {
  c: string
  v: string
  /** The vowel is only thought, not written. Hindi drops it at the end and often in the middle. */
  mute?: boolean
  n: string
  /** The last letter of the group, by its place in the block. */
  k?: number
}
/** One written syllable after the other. */
function units(word: string, script: Script): Unit[] {
  const out: Unit[] = []
  const soft = script === 'bn' ? 'o' : 'a'
  // Assamese has two letters of its own, and reads the others softer.
  const assam = /[ৰৱ]/.test(word)
  let open = false
  let twice = false
  let was = -1
  for (let i = 0; i < word.length; i++) {
    const code = word.charCodeAt(i)
    const at = code & 0x7f
    const last = out.at(-1)
    if (code === 0x09f0 || code === 0x09f1 || code === 0x0b71) {
      const c = code === 0x09f0 ? 'r' : 'w'
      if (open && last) Object.assign(last, { c: last.c + c, v: soft, mute: true })
      else out.push({ c, v: soft, mute: true, n: '' })
      open = false
      continue
    }
    if (at >= 0x15 && at <= 0x39) {
      let c = CONS[at - 0x15] as string
      if (script === 'bn') c = at === 0x2f ? (open ? 'y' : 'j') : assam && (at === 0x1a || at === 0x1b) ? 's' : c
      if (script === 'or' && at === 0x2f) c = 'j'
      if (script === 'ml' && at === 0x24) c = 'th'
      if (script === 'ml' && at === 0x1f && was >= 0 && (!open || was === 0x23) && word[i + 2] !== 'ട') c = 'd'
      if (script === 'ta') c = at === 0x1a && was < 0 && /[ெே]/.test(word[i + 1] ?? '') ? 'ch' : tamil(at, open, was, word[i + 1] === '்')
      if (open && last) {
        // ज्ञ is "gya", and a v behind another letter sounds like w.
        if (last.c.endsWith('j') && at === 0x1e) last.c = `${last.c.slice(0, -1)}gy`
        else if (last.c.endsWith('sh') && c === 't' && script !== 'hi') last.c = `${last.c.slice(0, -2)}st`
        else if (script === 'ta' && was === 0x19 && at === 0x15) last.c = `${last.c}g`
        else if (script === 'ta' && was === 0x31 && at === 0x31) last.c = `${last.c.slice(0, -1)}tr`
        else if (script === 'ml' && was === 0x31 && at === 0x31) last.c = `${last.c.slice(0, -1)}tt`
        else if (script === 'ml' && was === 0x28 && at === 0x31) last.c += 't'
        else if (c === 'chh' && last.c.endsWith('ch')) last.c += 'h'
        else if (c.length > 1 && last.c.endsWith(c)) last.c += ''
        else last.c += c === 'v' ? 'w' : c
        last.v = soft
        last.mute = true
        last.k = at
      } else out.push({ c: (twice ? (c[0] as string) : '') + c, v: soft, mute: true, n: '', k: at })
      open = false
      twice = false
      was = at
      continue
    }
    if (at === 0x4d && last) {
      last.v = ''
      last.mute = false
      open = true
      continue
    }
    if (at >= 0x05 && at <= 0x14) out.push({ c: '', v: at === 0x05 ? soft : (VOWELS[at - 5] as string), n: '' })
    else if (at >= 0x3e && at <= 0x4c && last) {
      last.v = at === 0x45 ? 'a' : (SIGNS[at - 0x3e] as string)
      last.mute = false
    } else if (at === 0x3c && last) {
      // The dot below makes another letter of it.
      const dot: Record<string, string> = { k: 'k', kh: 'kh', g: 'g', j: script === 'bn' ? 'y' : 'z', d: 'r', dh: 'rh', f: 'f', s: 'sh' }
      const c = Object.keys(dot).find((k) => last.c === k) ?? ''
      if (c) last.c = dot[c] as string
    } else if ((at === 0x02 || at === 0x01 || at === 0x70) && last) last.n = at === 0x02 && script === 'bn' ? 'ng' : 'n'
    else if (at === 0x71) twice = true
    else if (at === 0x4e && script === 'bn') out.push({ c: 't', v: '', n: '' })
    else if (at >= 0x58 && at <= 0x5f)
      out.push({ c: script === 'or' && at === 0x5f ? 'y' : (EXTRA[at - 0x58] as string), v: soft, mute: true, n: '' })
    else if (code >= 0x0d7a && code <= 0x0d7f) out.push({ c: 'nnrllk'[code - 0x0d7a] as string, v: '', n: '' })
    open = false
  }
  return out
}
/** Tamil writes one letter for k and g, for t and d: the neighbours decide. */
function tamil(at: number, open: boolean, was: number, bare: boolean): string {
  const first = was < 0
  const nasal = open && [0x19, 0x1e, 0x23, 0x28, 0x29, 0x2e].includes(was)
  const pair = (open && was === at) || bare
  if (at === 0x15) return first || pair ? 'k' : 'g'
  if (at === 0x1a) return nasal ? 'j' : pair ? 'ch' : 's'
  if (at === 0x1f) return pair ? 't' : 'd'
  if (at === 0x24) return first ? 'th' : pair ? 't' : 'd'
  if (at === 0x2a) return nasal ? 'b' : 'p'
  if (at === 0x31) return nasal ? 'dr' : 'r'
  return CONS[at - 0x15] as string
}
/** What is thought and not said: "steshana" is "steshan", "pletafarma" is "pletfarm". */
function drop(u: Unit[], script: Script) {
  const last = u.at(-1)
  if (!last || !['hi', 'pa', 'gu', 'bn'].includes(script)) return
  // "mitra", "kendra", "bondho": two letters that cannot end a word keep it.
  const keeps =
    script === 'bn'
      ? /[^aeiou]{2}$/.test(last.c.replace(/([kgcjtdpbs])h/g, '$1')) && last.k !== 0x1f && last.k !== 0x21
      : /[^aeiourl][yrwvnm]$/.test(last.c)
  if (u.length > 1 && last.mute && !last.n && !keeps) last.v = ''
  for (let i = u.length - 2; i > 0; i--) {
    const [a, b, c] = [u[i - 1], u[i], u[i + 1]] as [Unit, Unit, Unit]
    const one = (x: Unit) => /^(?:[kgcjtdpbsr]h|[a-z])$/.test(x.c)
    if (b.mute && !b.n && a.v && !a.n && c.v && one(b) && one(c)) b.v = ''
  }
}

const LIPS = /^[pbmf]/
function one(word: string): string {
  const code = word.charCodeAt(0)
  if (code >= 0x1c50 && code <= 0x1c7f) return [...word].map((c) => OL[c.charCodeAt(0) - 0x1c5a] ?? (c === 'ᱸ' ? 'n' : '')).join('')
  if (code >= 0xabc0) {
    let s = ''
    const all = [...word]
    all.forEach((c, i) => {
      const n = c.charCodeAt(0)
      const next = all[i + 1]?.charCodeAt(0) ?? 0
      if (n >= 0xabe3) s += MEETEI_SIGNS[n - 0xabe3] ?? ''
      else {
        const sign = next >= 0xabe3 && next <= 0xabed
        if (n === 0xabd1 && sign) return
        s += MEETEI[n - 0xabc0] ?? ''
        // A full letter brings its own a, unless a sign follows. The last r, g or b of a word stands alone.
        if (n < 0xabdb && ![0xabce, 0xabcf, 0xabd1].includes(n) && !sign && (next || !'rgbjd'.includes(s.at(-1) as string))) s += 'a'
      }
    })
    return s
  }
  const script = BLOCKS[(code - 0x0900) >> 7] as Script
  const u = units(word, script)
  drop(u, script)
  let s = ''
  u.forEach((x, i) => {
    const next = u[i + 1]
    const south = ['te', 'kn', 'ml', 'or'].includes(script)
    const nose = x.n === 'n' && (next ? LIPS.test(next.c) : south) ? 'm' : x.n
    s += x.c + x.v + nose
  })
  return known(s === 'men' ? 'mein' : s.replace('stt', 'st'))
}
/** "Agratla" has the same bones as Agartala, so that is what it is. Towns are said as everybody writes them. */
let bones: Map<string, string> | undefined
const bone = (s: string) =>
  s
    .replace(/[aeiouy]/g, '')
    .replace(/w/g, 'v')
    .replace(/h/g, '')
    .replace(/(.)\1/g, '$1')
function known(s: string): string {
  // गुरुवार is Thursday and not the town Guruvayur. A word of the list is never bent into a town.
  if (s.length < 5 || open().has(bySound(s))) return s
  bones ??= new Map(OWN_NAMES.map(([n]) => [bone(n.toLowerCase()), n.toLowerCase()]))
  const b = bone(s)
  // With three letters or fewer too many words look alike: "khatra" is danger, and Katra is a town.
  const t = b.length > 3 ? bones.get(b) : undefined
  return t && !t.includes(' ') && t[0] === s[0] && steps(s, t, 3) <= 3 ? t : s
}

const INDIC = /[\u0900-\u0d7f\u1c50-\u1c7f\uabc0-\uabff]/
export const isIndic = (s: string) => INDIC.test(s)
/** "स्टेशन" is "steshan". Latin letters and numbers stay as they are. */
export const spoken = (text: string): string =>
  text
    .normalize('NFC')
    .replace(/[\u200b-\u200d]/g, '')
    .replace(/[।॥꫰꫱꯫᱾᱿]/g, '.')
    .replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯꯰-꯹᱐-᱙]/g, (c) => {
      const n = c.charCodeAt(0)
      return String(n >= 0xabf0 ? n - 0xabf0 : n >= 0x1c50 && n < 0x1c5a ? n - 0x1c50 : (n & 0x7f) - 0x66)
    })
    .replace(
      /[\u0900-\u097f]+|[\u0980-\u09ff]+|[\u0a00-\u0a7f]+|[\u0a80-\u0aff]+|[\u0b00-\u0b7f]+|[\u0b80-\u0bff]+|[\u0c00-\u0c7f]+|[\u0c80-\u0cff]+|[\u0d00-\u0d7f]+|[\u1c5a-\u1c7f]+|[\uabc0-\uabef]+/g,
      one,
    )

/* ---------- the words ---------- */
/**
 * One line for one meaning. What stands on signs, notices and doors, in the scripts of the country.
 * Behind the ~ are the words as `spoken` reads them, from all scripts: "shauchalay" stands for शौचालय. That takes half the room.
 * They count only for words in those scripts. Very short ones stay in their own letters, they could be mistaken.
 */
const SAID = `
toilet=shauchalay|shauchalaya|sulabh~shauchalay|prasadhan|swachhatagrih|shauchagar|pakhana|shauchalaya|kazhipparai|kazhivarai|marugudodlu|marugudoddi|shachalayam|shuchimuri
exit=nikas~nikas|bahar jane ka rasta|baher janyacha marg|bahir|bahar javano rasto|veliyerum vazhi|horage hoguva dari|purathekkulla vazhi
exit, or departure=~prasthan|nishkramana|nirgamana
outside=~bahar|baher|bahara|veliye|bayata|horage|purath
entry=pravesh~pravesh|pravesh dwar|probesh poth|dakhla|nuzhaivu|nuzhaivayil|praveshanam
no entry=pravesh nishedh~pravesh nishedh|pravesh varjit|pravesh mana hai|pravesh band|pravesh nahi|probesh nishiddho|dakhla manha hai|pravesh bandh|anumadi illai|ulle vara anumadi illai|pravesham ledu|praveshavilla|praveshanamilla
entry fee=~pravesh shulk|probesh mulyo|pravesh fi|nuzhaivu kattanam|pravesha rusumu
closed=band hai|बंद~band hai|band ahe|bondho|bandh|bandh chhe|mudappattulladu|musiveyabadindi|musi undi|muchide|muchalagide|atachirikkunnu
open=khula hai~khula|khula hai|ughde|khola|khullha|khullun|khullun chhe|thirandirukkiradu|terichi undi|teredide|thurannirikkunnu
running, open=~chalu|chalu hai|chalu ahe|chalu chhe
a place where you can leave your bags for a few hours=cloak room|cloakroom|clock room|left luggage|left luggage office|amanati saman ghar~amanati saman ghar|amanti saman ghar
a room with beds at the station=retiring room|retiring rooms|dormitory
a free room to sit and wait=waiting hall|waiting room|general waiting hall
a room to wait, for a better class or for money=upper class waiting room|ac waiting room|executive lounge|ac lounge
the bridge over the tracks=foot over bridge|fob
the way under the tracks=subway|foot under bridge
tickets for trains today, without a seat=unreserved ticket counter|uts counter|general ticket counter|current ticket counter
tickets with a seat=reservation office|reservation counter|pnr counter|prs|computerised reservation office|computerized reservation office
a place to ask=enquiry|enquiry counter|may i help you|enquiry office|help desk
railway police=government railway police|grp|rpf|railway protection force
send parcels=parcel office
the person who runs the station=station master|station manager|station superintendent
tea and snacks=refreshment room|refreshment stall|food plaza|tea stall
water to drink=drinking water
pay and use toilet=pay and use toilet|pay & use toilet
first help if you are ill=first aid|medical aid|first aid post
platform=~pletfarm|pletform|falat|plyatformo|paletfaram|platafarma|nadaimedai|platfaram|platfarm|plattfom
ticket window=tikat ghar~tikat khirki|tikat ghar|tikit khidki|tikit ghar|tikit kauntar|tikit ghor|tikit bari|tiketa kauntara|dikket kavundar|tiket kauntar|tikkatt kandar
ticket=~tikat|tikit|tiketa|dikket|payanachittu|tiket
waiting room=~pratikshalay|pratiksha kaksh|udik ghar|pratikshalaya|kattiruppor arai|vechi undu gadi|nirikshana kothadi|kathiripp muri
ladies=mahila~mahila|mahilaen|striyan|aurtan|isatrian|strio|pengal|magalir|strilu|mahilalu|mahileyaru|hengasaru|sthrikal|vanithakal
men=purush~purush|purash|marad|purusho|angal|purushulu|purusharu|gandasaru|purushanmar
danger=khatra|ભય~khatra|dhoka|bipod|bipojjonok|jokham|bipada|apayam|apattu|pramadam|apaya|apakadam
be careful=savdhan~savdhan|echarikkai|jagratta|hecharika|echarike|jagratha|munnariyipp|sukshikkuka
drinking water=~pine ka pani|peyjal|pey jal|pinyache pani|paniy jol|khabar jol|pin vala pani|pivanun pani|paniya jala|piiba pani|kudinir|taguniru|traguniru|manchiniru|kudiyuva niru|kudivellam
water=pani|पानी|जल|నీరు|నీళ్ళు|ನೀರು|ᱫᱟᱜ~thannir|vellam|ising
bus stand=bus adda|bus sthanak~bas staind|bas adda|bas sthanak|bas styand|bachho asthan|bas steshan|basa standa|perundu nilaiyam|bastand|bas stand|bas nildana
bus stop=~bas stop|bas thamba|bass satap|perundu niruttam|bas stap|bas nilugade
railway station=~relve steshan|relooye steshon|relve sateshan|rela stesana|rayil nilaiyam|railwe steshan|railu nildana|railwe nildana|reyilve steshan
hospital=aspatal~aspatal|chikitsalay|rugnalay|haspatal|chikitsaloy|hasaptal|hospital|daktarakhana|maruttuvamanai|asupatri|aspatre|ashupathri
police=~pulis|polis|arokshi|kavaldurai|polisu
police station=thana~thana|pulis thana|polis thane|polis steshan|kaval nilaiyam
chemist, medicines=medical store|medical shop|medicals|pharmacy|chemist~aushdhalay|medikal|medikal stor|dava ki dukan|oshudher dokan|maidikal sator|davani dukan|aushadha dokana|marundagam|marundu kadai|mandula dukanam|aushadhi angadi
hotel, or only a place to eat=ఓటల్~hotal|hotel
lodge, simple rooms=लॉज|লজ|ਲਾਜ|ଲଜ୍|லாட்ஜ்|ಲಾಡ್ಜ್|ലോഡ്ജ്~vidudi|ladji|vasati griha
pilgrim house, simple rooms=yatri niwas|bhakta niwas~dharamshala|yatri nivas|bhakt nivas
guest house, rest house=~atithi grih|vishram grih|otithishala|gest haus
rooms available=~kamre uplabdh|kamra khali hai|kholya uplabdh|rum malshe|araigal kidaikkum|gadulu addeku|murikal labhyaman|ghor bhara
holiday=सुट्टी|રજા|ರಜೆ~chhutti|avkash|vidumurai|selavu|avadhi
strike=hartal|hadtal|संप|సమ్మె~hartal|hortal|dhormoghot|dharmaghata|haratala|velainiruttam|velai niruttam|mushkara|panimudakk|harthal
road closed=rasta band~rasta band|marg band|sarak band|rasta bondho|poth bondho|rasto bandh|salai mudappattulladu|roddu musiveyabadindi|raste muchide|raste band
diversion, take the other road=~marg parivartan|parivartit marg|dayvarjan|paryayi marg|bikolpo rasta|dayvarjhan|matruppadai|dari mallimpu|marga badalavane
work is going on=~kam chalu ahe|kary pragti par hai|kaj cholochhe|kam chalu chhe|pani nadaiperugiradu|kamagari pragatiyallide
no smoking=~dhumrapan nishedh|dhumrapan mana hai|dhumpan nishedh|dhumapana nishedha|pugai pidikkadir|poga tragaradu|pukavali padilla
no photos=~foto khinchana mana hai|foto lena mana hai|chhayachitra kadhanyas manai|chhobi tola nishedh|pugaippadam edukka thadai|fotolu tiyaradu|chhayachitra nishedha
take off your shoes=~jute utaren|jute bahar utaren|kripya jute utaren|chappal baher kadha|juta khulun|butlu vidavandi|padarakshe illi bidi
place for shoes=joda ghar~juta ghar|jora ghar
free meal of a gurdwara, for everybody=langar~langar
enquiry=poochtach~puchhatachh|chaukshi|onusondhan|pucchhagicchh|puchhaprachh|anusandhana|visaranai|vicharana|vicharane|anweshanam
reservation=~arakshan|songrokshon|sanrakshana|munbadivu|rijarweshan|risarveshan
without a reserved seat=~anarakshit
left=बाएँ|বামে~bayen|davikde|khabbe|dabi baju|idadu|edama|edakke|itath
right=दाएँ|ডানে|ਸੱਜੇ|కుడి~dayen|ujvikde|jamni baju|valadu|balakke|valath
fare=~kiraya|bhara|bhade|kiraia|bhadun|kattanam|chharji|nirakk
free of charge=मुफ्त~nishulk|mofat|vinamuly|binamulye|mufat|mafat|magana|ilavasam|uchitam|uchita|sajanyam
fee=शुल्क
time=वेळ~samay|saman|samaya|neram
timetable=~samay sarni|samay sarini|velapatrak|somoysuchi|saman sarni|samaypatrak|samaya sarani|kala attavanai|nera pattika|samaya pattika|velapatti|samayakramam
arrival=రాక~agman|varugai
late=দেরি|ತಡ~deri se|vilamb|vilamb se|ushira|thamadam|alasyam
cancelled=रद्द|ரத்து|రద్దు|ರದ್ದು~batil|batila|raddakki
notice=জাননী~suchna|vigyapti|arivippu|prakatana|suchane|prakatane|ariyipp
please note=~dhyan den|kripya dhyan den|laksh dya|kavanikkavum|gamaninchandi|gamanisi|shraddhikkuka|dhian dio|dhyan apo
no parking=~no parking|gari khari karna mana hai|vahne ubhi karu naye|gari rakha nishedh|vaganangalai niruttadir|vahana nilugade nishedha
temple=mandir|देऊळ~mandir|mandar|koyil|kovil|devalayam|alayam|devasthana|devalaya|kshethram
seeing the god in the temple=darshan~darshan|tharisanam|darshanam
blessed food from the temple=prasad|prasadam~prasad|pirasadam
market=bazar|bazaar~bajar|bojar|bajara|sandai|market|marukatte|chantha
post office=~dakghar|tapal karyalay|anjalagam|thapal nilaiyam|anche kacheri
bank=बँक|ബാങ്ക്~baink|byangk|byanka|vangi|byanku|byank
office=ഓഫീസ്~karyalay|daftar|kacheri|karjyalaya|aluvalagam
shop=dukan|കട~dukan|dokan|dokana|kadai|angadi
welcome=swagat|suswagatam~swagat|swagat hai|apka swagat hai|suswagtam|sbagtom|ji aian nun|swagata|varavergirom|nalwaravu|suswagata
hello=namaste|namaskar|vanakkam|johar|chibai|juley~namaste|namaskar|sati sri akal|vanakkam|johar
thank you=dhanyavad|khublei~dhanyavad|dhannavad|abhar|dhanyabad|nandri|dhanyavadamulu|dhanyavadagalu|nandi
do not throw rubbish here=~kachra na fenken|kura na dalen|kachra taku naye|kuppai podadir|chetta veyaradu|kasa hakabedi
beware of the dog=~kutton se savdhan|kutte se savdhan|kukur hoite sabdhan|naygal jakkiradai|kukka undi jagratta|nayigalive echarike|pattiyund sukshikkuka
beware of pickpockets=~jebkatron se savdhan|pakitmarampasun savadh raha|poketmar hoite sabdhan
stop=ਰੁਕੋ|રોકો|நில்|ನಿಲ್ಲಿ~ruken|thamba|agandi|nilkkuka
go slow=~dhire chalen|halu chalva|dhire cholun|hauli challo|dhime chalo|meduvaga chellavum|nemmadiga vellandi|nidhanavagi chalisi
landslide=~bhuskhalan|darad|bhumidhos|nilacharivu|kondachariyalu|bhukusita|mannidichil
deep water=~gahra pani|khol pani|gobhir jol|alavada niru
no bathing=~nahana mana hai|pohanyas manai ahe|snan kora nishedh|kulikka thadai
place to eat=dhaba|khanaval|bhojanalay~bhojnalay|uphar grih|jalpan grih|dhaba|bhojanalaya|unavagam|bhojanashala|upahara griha|bhakshanashala
vegetarian only=shuddh shakahari~shuddh shakahari
vegetarian=shakahari~shakahari|niramish|saivam|shakaharam|sasyahari|sasyaharam
with meat or fish=mansahari|আমিষ~mansahari|masahari|amisha|asaivam|mansaharam
shop for alcohol=theka~sharab ki dukan|theka sharab|madupanak kadai|madyashala
river=नदी|நதி|ஆறு
bridge=पुल|সেতু~palam|vantena|setuve
waterfall=~jharna|jalaprapat|dhabadhba|dhodh|aruvi|nirwizhchi|jalapatam|jalapata|vellachattam
fort=किला|કિલ્લો|కోట|ಕೋಟೆ|കോട്ട~kilha|durga|kottai
museum=~sangrahalay|jadughor|ajaib ghar|sangrahalaya|arungatsiyagam|vastusangrahalaya
today=आज|ਅੱਜ|આજે|ଆଜି|నేడు|ಇಂದು|ഇന്ന്~indru
Monday=~somvar|thingal|thinkal
Tuesday=~mangalvar|chevway|chovwa
Wednesday=~budhvar|pudan|budhan
Thursday=~guruvar|brihospotibar|virvar|viyazhan|vyazham
Friday=வெள்ளி|വെള്ളി~shukravar|shukkarvar
Saturday=சனி|ശനി~shanivar
Sunday=~ravivar|aitvar|nayiru|adivaram|bhanuvara|nayar`
/** Dishes as menus spell them. A word in another script is read aloud first and looked for in the same list, or behind the ~. */
const FOOD = `
rice=chawal|bhat|bhaat|annam|choru|sadam|ভাত|ಅನ್ನ|ਚੌਲ~chor
tea=chai|chaha|chaya|চা|চাহ|ਚਾਹ|ચા|ଚା|டீ|టీ|ಟೀ|ചായ~thenir
black tea without milk=lal cha|kattan chaya|sulaimani
salty tea with butter=gurgur chai|po cha
pink salty tea=noon chai|nun chai
green tea with saffron and almonds=kahwa|kehwa
coffee=kaapi|filter kaapi~kafi
milk=doodh|dudh|দুধ|பால்|പാൽ~palu|halu
curd, yoghurt=dahi|doi|thayir|perugu|mosaru|দই~thair
thin salted buttermilk=chaas|chhachh|mattha|taak|majjiga|majjige|sambharam|மோர்
yoghurt drink, sweet or salted=lassi
flat bread=roti|chapati|chapathi|phulka|rotli~sappatti
thick flat bread of millet=bhakri|jolada rotti|rotlo|bajra roti
bread from a clay oven=naan|tandoori roti
soft bread, often filled=kulcha|amritsari kulcha
flat bread fried in butter or oil=paratha|parantha
flaky fried bread of white flour=parotta|porotta|lachha paratha
flat bread filled with potato=aloo paratha|aloo parantha
flat bread filled with cauliflower=gobi paratha|gobhi paratha
flat bread filled with fresh cheese=paneer paratha
small puffed bread, fried=puri|poori|luchi
puffed bread with potato curry=puri bhaji|poori bhaji|puri sabzi|poori sabzi
dumplings, steamed or fried=momo|momos
noodle soup=thukpa|thenthuk
soft steamed bread=tingmo
fried bread filled with meat=shapale|shabaley|shaphaley
hard cheese of yak or cow milk=churpi|chhurpi
fermented dried leaves, as a soup=gundruk
ring of fried rice dough, a little sweet=sel roti
pork with radish and dry chilli=phagshapa
fermented soya beans, strong smell=kinema|axone|akhuni|bekang
beer made of millet=chhang|tongba
rice cooked with pork=jadoh
pork with black sesame=dohneiiong|doh neiiong
pork salad with onion=dohkhlieh|doh khlieh
fermented soya beans with pork=tungrymbai
soft rice with leaves and meat=galho
beer made of rice=zutho|apong|zu|handia|hadia
the hottest chilli there is, take very little=raja mircha|bhut jolokia|king chilli|umorok
mashed vegetables with fermented fish=eromba|iromba
raw vegetable salad, hot=singju
light vegetable stew=chamthong|kangshoi
black rice=chakhao|chak hao
sweet black rice pudding=chakhao kheer|chak hao kheer
fermented fish=ngari
vegetable stew, often with pork=bai
smoked pork=vawksa rep
soft rice with meat=sawhchiar
dried fermented fish=berma
pork with bamboo shoot=chakhwi
spicy pork salad=wahan mosdeng
millet porridge=zan
sour fish curry=masor tenga|tenga
mashed vegetables with mustard oil=pitika|aloo pitika|chokha|bharta
rice cakes=pitha~pithe
green leaves, cooked=saag|xaak|শাক
flat rice with curd=doi chira|dahi chura|chura dahi
mutton in thick gravy=kosha mangsho
fish=mach|machh|machhli|machli|macchi|meen|মাছ|ମାଛ|చేప|മീൻ~chepalu|minu|mase
fish in thin gravy=macher jhol|machher jhol
fish curry=meen curry|meen kuzhambu|fish kuzhambu|chepala pulusu
hilsa, a fish with many small bones=ilish|hilsa
hilsa in mustard=shorshe ilish|sorshe ilish
prawns=chingri|jhinga|kolambi|chemmeen|royyalu|sigadi~iral
potato with poppy seeds=aloo posto
bitter mixed vegetables=shukto
puffed rice with spices=jhal muri|jhalmuri|bhel|bhel puri
puffed rice=muri|mudhi|murmura
crisp balls with spicy water=phuchka|pani puri|golgappa|gol gappa|gupchup
sweet curd=mishti doi
sweets=mishti|mithai
soft cheese balls in syrup=rasgulla|rosogolla|rasagola~rosgolla
sweet made of fresh cheese=sandesh|shondesh
baked sweet of fresh cheese=chhena poda|chhenapoda
rice kept in water, a little sour=pakhala|pakhala bhata|bore basi
lentils cooked with vegetables=dalma
puffed rice with mutton=mudhi mansa
crisp layered sweet=khaja
lentil cakes in curd with potato curry=dahi bara aloodum|dahi bara aloo dum
baked dough balls with mashed vegetables=litti chokha|litti
flour of roasted gram, often as a drink=sattu
hard sweet biscuit=thekua
fried cake of rice and lentils=dhuska
strong liquor from flowers=mahua
rice and lentils cooked soft, easy on the stomach=khichdi|khichuri|khichri
sago with potato and peanuts=sabudana khichdi
thin pancake of rice or gram flour=chila|chilla|cheela
chutney of red ants=chaprah
flat rice, lightly cooked=poha|pohe|kanda poha|avalakki|aval
grilled meat=kebab|kabab|seekh kebab
very soft meat patties=galouti kebab|galawati kebab
slow-cooked meat stew=nihari
sweet made of white pumpkin=petha
fried bread filled with lentils or onion=kachori|kachauri|pyaz kachori
milk foam, only in winter=malaiyo|nimish
chickpeas with big fried bread=chole bhature|chhole bhature
chickpeas in gravy=chole|chhole|chana masala
red beans in gravy=rajma
red beans with rice=rajma chawal
mustard leaves=sarson ka saag|sarson da saag
flat bread of corn=makki ki roti|makki di roti
black lentils with butter=dal makhani|dal makhni
chicken in mild tomato and butter gravy=butter chicken|murgh makhani
chicken from a clay oven=tandoori chicken
curd gravy with gram flour=kadhi|kadhi pakoda|kadhi pakora
lentils with dough balls and sweet crumbs=dal baati churma|dal bati churma|dal baati|dal bati
gram flour dumplings in gravy=gatte ki sabzi|gatta curry
desert beans and berries=ker sangri
very hot mutton=laal maas|lal maas
round sweet like a honeycomb=ghevar
chilli fried in batter=mirchi bada|mirchi vada|mirchi bajji
steamed bread with a filling=siddu
fried potatoes of the hills=aloo ke gutke
brown milk sweet with sugar balls=bal mithai
soft steamed cake of gram flour=dhokla|khaman
flat bread with fenugreek, keeps for days=thepla
crisp strips of gram flour=fafda
mixed winter vegetables=undhiyu
thin rolls of gram flour and curd=khandvi
bun with spicy potato=dabeli
bun with a fried potato ball=vada pav|wada pav|vadapav
thick sweet curd=shrikhand
thin crisp noodles of gram flour=sev
hot bean curry with bread=misal pav|misal
mashed vegetables with buttered buns=pav bhaji
sweet filled flat bread=puran poli|holige|obbattu|bobbatlu
gram flour porridge with millet bread=pithla bhakri|zunka bhakar
spiced flat bread of many flours=thalipeeth
sweet dumpling with coconut=modak
pink drink of coconut and kokum=sol kadhi|solkadhi
hot red meat soup=tambda rassa
mild white meat soup=pandhra rassa
small filled aubergines=bharli vangi
sprouted beans in gravy=usal
crisp spiral of rice flour=chakli|murukku
curry with roasted coconut=xacuti
hot sour curry=vindaloo
pork and liver stew=sorpotel
layered coconut cake=bebinca
strong liquor of cashew or coconut=feni
light cashew liquor=urrak
hot rice with lentils and vegetables=bisi bele bath|bisibele bath
ball of finger millet, swallowed with gravy=ragi mudde
savoury porridge of semolina=upma|uppittu|uppuma|khara bath
sweet semolina=kesari bath|sheera|kesari
thin soft rice pancake=neer dosa
flat bread of rice=akki rotti|akki roti
chicken curry with crisp rice bread=kori rotti
pork curry of Coorg=pandi curry
yellow rice with lemon and peanuts=chitranna
rice with tamarind=puliyogare|pulihora|puliyodarai
rich sweet of gram flour and ghee=mysore pak
soft steamed rice cakes=idli|idly~itli|iddali
thin crisp pancake of rice and lentils=dosa|dosai|దోశ|ദോശ~thosai|dose
crisp pancake filled with potato=masala dosa|masala dosai|masal dosa~masala thosai|masale dose
fried lentil ring=vada|medu vada|vadai|வடை|ವಡೆ|വട
thick soft pancake with onion=uttapam|oothappam
soft rice with lentils and pepper=pongal|ven pongal
steamed rice noodles=idiyappam|nool puttu
chopped flaky bread, fried with egg or meat=kothu parotta|kottu parotta
sour lentil soup with vegetables=sambar|sambhar
thin peppery soup=rasam|saaru|chaaru
dry vegetables with coconut=poriyal|thoran
sour gravy=kuzhambu|pulusu
rice with curd, mild=thayir sadam|mosaranna|perugannam
full meal with rice and small dishes=saapadu|oota|oonu|bhojanam|ಊಟ|ഊണ്~mils
food, a meal=khana|jevan|bhojan|khabar
small round rice cakes=paniyaram|paddu|appe
fried balls of potato or flour=bonda
vegetables fried in batter=bajji|bhajji|bhajiya|pakora|pakoda|bhaja
green lentil pancake=pesarattu
sour leaves=gongura
hot mango pickle=avakaya
small fried balls of batter=punugulu
rice cooked with spices, and meat or vegetables=biryani|biriyani~piriyani
thick stew of wheat and meat=haleem
sweet bread pudding=double ka meetha
strong tea with thick milk=irani chai
steamed rice flour with coconut=puttu
black chickpea curry=kadala curry
soft lacy rice pancake=appam|aappam
mixed vegetables with coconut=avial|aviyal
feast on a banana leaf=sadya
pearl spot fish in a leaf=karimeen pollichathu|karimeen
tapioca=kappa
dry fried beef=beef ularthiyathu
banana fried in batter=pazham pori
sweet milk pudding=payasam|payasa|kheer|payesh|paal payasam
rice in its water, easy on the stomach=kanji|ganji
palm wine=toddy|kallu|tadi|കള്ള്
mutton in red gravy=rogan josh
soft meat balls in curd gravy=gushtaba
lentils=dal|daal|dhal|pappu|parippu|varan|ডাল~paruppu
lentils with fried spices=dal tadka|dal fry
lentils and rice=dal chawal|varan bhat|dal bhat
vegetable dish=sabzi|sabji|subzi|bhaji|torkari|palya|koora
potato=aloo|alu|batata
cauliflower=gobi|gobhi
potato and cauliflower=aloo gobi|aloo gobhi
potato and peas=aloo matar|aloo mutter
potato with cumin=jeera aloo|aloo jeera
fried cauliflower in sour sauce=gobi manchurian
spinach=palak
fresh white cheese=paneer
spinach with fresh cheese=palak paneer|saag paneer
peas with fresh cheese=matar paneer|mutter paneer
fresh cheese in mild creamy gravy=shahi paneer
peas=matar
okra=bhindi|bhendi
aubergine=baingan|begun|vangi|brinjal
smoked mashed aubergine=baingan bharta|begun pora
onion=pyaz|pyaaz|kanda
egg=anda|muttai|motte|mutta|ডিম~guddu
chicken=murg|murgh|murgi|murga|kozhi|kodi|koli|kombdi
goat or sheep meat=mutton|gosht|मटन
meat=mangsho|mansa|maas|mangxo~mangs|mansam|iraichi|irachi
pork=gahori|vawksa~gahri|pandri
pigeon=paro mangxo
minced meat=keema|kheema
liver=kaleji
pickle, salty and hot=achar|achaar|lonche|uppinakayi|oorugai
thin crisp wafer=papad|papadam|pappadam|appalam|happala
pounded chilli, very hot=thecha
curd with vegetables=raita
full plate: bread, rice and small dishes=thali
rice with vegetables, mild=pulao|pulav|polao|veg pulao
rice with cumin=jeera rice
fried noodles=chowmein|chow mein|chaumin
fried pastry filled with potato=samosa|singara|shingara|singada
fried bread in batter=bread pakora|bread pakoda
sour and spicy snacks=chaat
fried potato cake=aloo tikki
lentil cakes in curd=dahi vada|dahi bhalla|dahi bada|dahi wada
soft sweet with ghee=halwa|halva
sweet carrots with milk=gajar ka halwa|gajar halwa
crisp rings in syrup=jalebi|jilipi
fried milk balls in syrup=gulab jamun
sweet ball=laddu|ladoo|laddoo|ladu
milk sweet=barfi|burfi|peda
thick sweet milk=rabri|rabdi|basundi
ice cream, dense=kulfi
unrefined cane sugar=gur|gud|jaggery|bellam|vellam
sugar=chini|cheeni|sakhar|sakkare
salt=namak|உப்பு|ఉప్పు|ಉಪ್ಪು|ഉപ്പ്
chilli=mirch|mirchi|mircha
fresh lime with water=nimbu pani|nimbu paani|shikanji|shikanjvi|limbu sarbat
fresh coconut water=nariyal pani|daab|elaneer|elaneeru|karikku|ডাব~ilanir
sugar cane juice=ganne ka ras|usacha ras
mango=aam|amba~mambazham|mavu
banana=kela~vazhaippazham|balehannu
breakfast, snacks=nashta|nasta|nyahari|tiffin|tindi|jalpan|jolpan~sitrundi
clarified butter=ghee|toop
butter=makkhan|makhan|makhani
betel leaf to chew=paan
mild creamy gravy=korma|qorma|kurma
balls in gravy=kofta|malai kofta
with a lot of onion=do pyaza|do pyaaza`

/** Words that only hold others together. */
const SMALL = new Set(
  'है हैं का की के को से में और एवं तथा आहे चा ची चे च्या ਹੈ ਦਾ ਦੀ ਦੇ છે ની નો નું এর ও and the with of in special fresh hot plain veg'.split(' '),
)
const bare = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[\u200b-\u200d]/g, '')
    .replace(/[^\p{L}\p{M}]+/gu, ' ')
    .trim()
    .toLowerCase()
/** Nine scripts on one plan: প্রবেশ and પ્રવેશ are both प्रवेश, so the word is kept once. */
const inHindi = (s: string) =>
  s
    .replace(/ৱ/g, 'व')
    .replace(/ৰ/g, 'र')
    .replace(/ੰ/g, 'ं')
    .replace(/ੱ/g, '')
    .replace(/[\u0980-\u0b7f\u0c00-\u0d7f]/g, (c) => String.fromCharCode(0x0900 + (c.charCodeAt(0) & 0x7f)))
const asHindi = (s: string) =>
  fold(inHindi(s))
    .replace(/ब/g, 'व')
    .replace(/(?:ं|म्)$/, '')
/** The spelling of menus differs from street to street: chaat, chat; poori, puri; idly, idli. */
const asMenu = (s: string) =>
  s
    .replace(/sh/g, 's')
    .replace(/chh/g, 'ch')
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/([a-z])\1/g, '$1')
    .replace(/y(?= |$)/g, 'i')

interface Meaning {
  m: string
  dish: boolean
}
let book: Map<string, Meaning> | undefined
/** b and v are one letter in Bengal, and many end a word with an m that others leave out. */
const bySound = (s: string) => `~${asMenu(bare(s)).replace(/b/g, 'v')}`
/** Built at the first question, not when the app starts. */
function open(): Map<string, Meaning> {
  if (book) return book
  book = new Map()
  for (const [list, dish] of [
    [SAID, false],
    [FOOD, true],
  ] as const)
    for (const line of list.trim().split('\n')) {
      const [m = '', words = ''] = line.split('=')
      const [own = '', sounds] = words.split('~')
      for (const w of sounds?.split('|') ?? []) book.set(bySound(w), { m, dish })
      for (const w of own ? own.split('|') : []) {
        const b = bare(w)
        const key = isIndic(b) ? (/[\u0900-\u097f]/.test(b) ? asHindi(b) : b.replace(/[\u09bc\u0a3c\u0abc\u0b3c]/g, '')) : asMenu(b)
        if (!book.has(key)) book.set(key, { m, dish })
      }
    }
  return book
}
function look(t: string, food: boolean): Meaning | undefined {
  const b = open()
  if (!isIndic(t)) return b.get(asMenu(t))
  const hit = b.get(t.replace(/[\u09bc\u0a3c\u0abc\u0b3c]/g, '')) ?? (/[\u0b80-\u0bff]/.test(t) ? undefined : b.get(asHindi(t)))
  const heard = hit ?? b.get(bySound(spoken(t))) ?? (/[\u0b80-\u0bff]/.test(t) ? undefined : b.get(bySound(spoken(inHindi(t)))))
  if (heard) return heard
  // "ইডলি" is read "idli", and that is on the list. Only for dishes, and not for very short words.
  const said = b.get(asMenu(bare(spoken(t))))
  return said?.dish && t.length > (food ? 2 : 3) ? said : undefined
}
/** One letter wrong in the long name of a dish, as cameras read it. */
function nearly(t: string): Meaning | undefined {
  const k = asMenu(t)
  if (k.length < 7 || isIndic(t)) return
  const near = [...open()].filter(([w, v]) => v.dish && w[0] === k[0] && w.length > 5 && steps(k, w, 1) <= 1).map(([, v]) => v)
  return near.every((v) => v.m === near[0]?.m) ? near[0] : undefined
}
/**
 * What a word or a short phrase means, in simple English, or nothing.
 * On a sign every word has to be known, because one unknown word can turn the sense round. On a menu a part is enough.
 */
export function means(text: string, food = false): string | undefined {
  const t = bare(text)
  // The board of Puri station is no menu.
  if (!t || (!food && (isName(t) || (isIndic(t) && isName(spoken(t)))))) return
  const whole = look(t, food)
  if (whole) return whole.m
  const words = t.split(' ')
  if (words.length > 12) return
  const out: Meaning[] = []
  let unknown = 0
  for (let i = 0; i < words.length; i++) {
    let hit: Meaning | undefined
    for (let n = Math.min(6, words.length - i); n > 0 && !hit; n--) {
      const part = words.slice(i, i + n).join(' ')
      hit = look(part, food)
      if (hit) {
        if (!out.includes(hit)) out.push(hit)
        i += n - 1
      }
    }
    if (!hit && food) hit = nearly(words[i] as string)
    if (hit && !out.includes(hit)) out.push(hit)
    if (!hit && !SMALL.has(words[i] as string)) unknown++
  }
  if (!out.length) return
  if (unknown && !(out.every((o) => o.dish) && (food || words.length < 4))) return
  return [...new Set(out.map((o) => o.m))].slice(0, 3).join(', ')
}
