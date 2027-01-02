import { addDays, istDate, istTime } from '../core/clock'
import type { StateCode } from '../core/types'
import { steps } from '../journey/letters'
import { hits } from '../journey/names'
import { fold } from '../journey/own'
import { datesIn, soonIn, tidy } from '../journey/when'

/**
 * What a question is about. Every word, in whatever language, becomes one of a few ideas, and the rules below speak only of ideas.
 * A new word is one more word in a list, never a new rule. "*" stands for any ending: Indian verbs end in many ways.
 */
const IDEAS = `
when: when|whn|what hour|which hour|by when|what time|which time|timing*|time|kab|kitne baje|kis din|kis time|kadhi|kevha|keva|kiti vajta|kiti wajta|kiti vajat*|vajta|baje|samay|vel|कब|कितने बजे|किस दिन|कधी|केव्हा|किती वाजता|वाजता|बजे|टाइम|समय|वेळ|वेळी|कोणत्या दिवशी|कोणत्या वेळी|wen|whe|what tym|wat time|tym|timming|at what|kitne bjy|kitne bje|kitne bajey|kitni baje|kab tak|kabtak|kis waqt|kitni vajta|kiti la|kiti vajtaa|kitila|waqt|kavha|kevhapasun|वक़्त|वक्त|किस समय|कितने बजे तक|किस वक़्त|कितीला|कधीपर्यंत|कधीची|कधीचा|कबकी|कब की|कब का|fixed a time|fixed the time|time fixed|time is fixed|a time for|time pata chal*|time decide*|वेळ ठरल*|vel tharl*|टाइम फिक्स|pta chala|pata chala|pta chla|pata chla|पता चला|kalla ka|कळलं का|कळली का
where: where is my|where is the|where's my|wheres my|kaha hai|kahan hai|kuthe ahe|कहाँ है|कहां है|कुठे आहे|which city|which town|what city|what town|which place|what place|kis sheher*|kis shahar*|kis shehar*|kis jagah|kontya shahar*|kontya gava*|किस शहर*|कोणत्या शहर*|कोणत्या गाव*|where|whr|wher|where's|wheres|kaha|kahan|kahaan|kidhar|kuthe|kuthay|kuthla|kothe|कहां|कहाँ|कहा|किधर|कुठे|कुठं|कोठे|कुठल्या|wer|wher is|kidhr|kahaa|kaha pe|kaha par|kis taraf|kuth|kuthlya|kuthli|kutha|kute|कहाँ पर|कहां पर|कुठली|कुठला|कुठाय|कुठेय|whereabouts|location|kis sheher|kis shehar|kis gaon|konta gaav|kontya gavat|kontya gavi|konta shahar|कौन सी जगह|कौनसी जगह|किस शहर|किस गांव|कोणत्या गावात|कोणत्या गावी|कोणतं गाव|कोणत्या शहरात|town called
whereis: where is my|where is the|where's my|wheres my|kaha hai|kahan hai|kuthe ahe|कहाँ है|कहां है|कुठे आहे
from: from where|where from|kaha se|kahan se|kidhar se|kuthun|kuthna|pick up|pickup|boarding|board from|which stand|which stop|which station|which airport|konse stand|kaunse stand|kaunse station|konse station|कहां से|कहाँ से|किधर से|कुठून|कुठल्या स्टेशन*|कौन से स्टेशन|कोणत्या स्टेशन*
many: how much|how many|how mch|kitna|kitne|kitni|ktna|ktne|kiti|कितना|कितने|कितनी|किती|total|count|number of|no of|hw much|hw many|how much is|howmuch|kitnaa|kitney|kithna|kiticha|kitichi|kiti la|कितनों|कितीचा|कितीची|केवढ*|kevdh*|kewdh*
long: how long|how much longer|almost there|there yet|nearly there|much longer|duration|how many hours|how many hrs|kitna time|kitni der|kitne ghante|kitne ghanta|kiti vel|kiti tas|ghante|ghanta|hours|hrs|tas|कितनी देर|कितना समय|कितना टाइम|कितने घंटे|घंटे|किती वेळ|किती तास|तास|hw long|how long does|how much time|how many more hours|kitna tym|kitna waqt|kitna der|kitni deir|kiti wel|kiti ved|kitna lamba|कितना वक्त|कितना वक़्त|किती वेळात|किती तासात|time lagega|time lagel|vel lagel|vel lagto|वेळ लाग*|टाइम लग*|समय लग*
which: which|kaunsa|kaunsi|kaun sa|kaun si|kaun se|kaunse|konsa|konsi|konse|kon sa|konta|konti|kontya|konte|कौन सा|कौन सी|कौन से|कौनसा|कौनसी|कौनसे|कोणता|कोणती|कोणतं|कोणते|कोणत्या|whch|wich|konsaa|kaunsi wali|konsi wali|kaunse wali|konati|konata|konatya|kontay|konthi|कौनसा वाला|कोणतीय|kuthlya gadi*|kuthlya train*|kuthlya bus*|kontya gadi*|kontya train*|कुठल्या गाडी*|कुठल्या ट्रेन*|कोणत्या गाडी*|कोणत्या ट्रेन*|kuthli gadi*|kuthli train*|kuthli bus*|konti gadi*|konti train*|konti bus*|कुठली गाडी*|कुठली ट्रेन*|कुठली बस*|कोणती गाडी*|कोणती ट्रेन*|details|detail|info|jankari|jaankari|mahiti|जानकारी|माहिती
what: what|what's|whats|wat|kya|kay|kaay|क्या|काय|wht|wats|kyaa|kyu|kaai|kaaye|कायय|क्याा
do: what should i do|what do i do|what to do|what shall i do|what can i do|wat to do|what now|now what|kya kar*|kya karu*|kya kare*|kay karu|kay karaych*|kay karaycha|kay karav*|kay karayla|क्या कर*|काय कर*|tips|advice|what should i|what shud i do|what shall we do|what can i do now|what else can i do|kya karun|kya kru|kya kre|kya karna*|ab kya|aata kay|ata kay|aage kya|kay karu aata|अब क्या|आता काय|आगे क्या|पुढे काय|what are my options|kya option*
before: before|pehle|pahle|aadhi|adhi|agodar|पहले|आधी|अगोदर
earlier: earlier|sooner|an early one|jaldi wali|jaldi wala|jaldi ki|pehle wali|pahle wali|phle wali|pehle ki|isse pehle|is se pehle|usse pehle|us se pehle|aadhichi|adhichi|yachya aadhi|yachya adhi|tyachya aadhi|lavkarchi|lavkar chi|lawkarchi|पहले वाली|पहले की|इससे पहले|उससे पहले|जल्दी वाली|जल्दी की|आधीची|याच्या आधी|त्याच्या आधी|लवकरची|लवकर सुटणारी|subah wali|subeh wali|morning one|morning train|morning bus|सुबह वाली|sakalchi|sakal chi|सकाळची|lavkar pohch*|lavkar pohoch*|लवकर पोहोच*|jaldi pahunch*|jaldi pahuch*|जल्दी पहुंच*|जल्दी पहुँच*|morning wali|morning wala|morning chi|early wali|पहले वाली जल्दी
other: कोई और|और कोई|कोई दूसरी|कोई दूसरा|दुसरी कोणती*|आणखी कोणती*|अजून कोणती*|अजून एखादी|ajun konti|ajun ekhadi|koi aur|aur koi|another train*|another bus*|another one|another ride|other train*|other bus*|other option*|any other|something else|alternative*|alternate*|dusri gadi*|dusri gaadi*|dusri train*|dusri bus*|doosri gadi*|doosri gaadi*|doosri train*|doosri bus*|dusra option*|koi aur train|koi aur gadi|koi aur gaadi|koi aur bus|koi dusri|koi doosri|aur koi train|aur koi gadi|दूसरी गाड़ी*|दूसरी गाडी*|दूसरी ट्रेन*|दूसरी बस*|कोई और ट्रेन|कोई और गाड़ी|कोई दूसरी|दुसरी गाडी*|दुसरी ट्रेन*|दुसरी बस*|पर्याय*|paryay*
after2: later train*|later bus*|later flight*|later one*|a later|one later|baad wali|baad ki|bad wali|iske baad wali|uske baad wali|nantarchi|ushirachi|बाद वाली|बाद की|नंतरची|उशिराची|something later|smth later|sth later|anything later|later same day|later that day|later the same day|baad me koi|bad me koi|बाद में कोई|nantar konti|नंतर कोणती
next: after|comes after|ke baad|के बाद|next|nxt|nekst|upcoming|after this|then what|agla|agli|agle|aage|aagey|iske baad|uske baad|pudhe|pudh*|pudch*|yanantar|nantar|अगला|अगली|अगले|आगे|इसके बाद|उसके बाद|पुढे|पुढच*|पुढील|यानंतर|नंतर|whats next|upcomin|then|after that|afterwards|uske bad|iske bad|agala|agali|pudhe kay|pudhch|pudhchya|pudhil|पुढच्या|तदनंतर|त्यानंतर
if: if|तर|tar|what if|agar|jar|in case|suppose|अगर|यदि|जर
no: no|not|don't|dont|nahi|nahin|nai|nako|without|never|isn't|isnt|नहीं|नही|नाही|नको|मत|बिना|bina|nt|wont|won't|nope|naahi|nhi|nahiye|nahii|nahiy|नाहीये
ride: ride|journey|cab|jeep|sumo|taxi|ferry|boat|transport|gadi|gaadi|gaddi|savari|गाड़ी|गाडी|सवारी|प्रवास|टैक्सी|टॅक्सी|जीप|gaari|gaddy|gadya|vehicle|conveyance|vahan|वाहन|ट्रिप|rides|journeys|riding|kaunsi se|konsi se|kaunse se|konti ne|kontya ne|कौन सी से|कौनसी से|कोणत्या गाडीने|raat ki gadi|raat ki gaadi|रात की गाड़ी|रात की गाडी|रात्रीच्या गाडी*|ratrichi gadi|रात्रीची गाडी|गाडीत|gadit|gaadit|गाड़ी में|गाडी में|gadi me|gaadi me|gadi mein|dusri gadi*|dusri gaadi*|doosri gadi*|doosri gaadi*|koi aur gadi|koi aur gaadi|aur koi gadi|दूसरी गाड़ी*|दूसरी गाडी*|कोई और गाड़ी|दुसरी गाडी*|जाणारी|जाणारं|janari|jaanari|jaane wali|jane wali|जाने वाली|जानेवाली|kuthli gadi*|konti gadi*|कुठली गाडी*|कोणती गाडी*
local: auto|autos|rickshaw|riksha|rickshaws|ola|uber|rapido|tuktuk|tuk tuk|metro|ऑटो|रिक्शा|रिक्षा|ओला|मेट्रो|toto|e-rickshaw
train: train*|tren|trian|traain|rail|railway|express|rajdhani|ट्रेन*|रेल*|रेल्वे*|एक्सप्रेस|आगगाडी|trn|trein|tarin|ट्रेने|train no|local train|agin gadi|aag gadi|aagin gadi|railgadi|relgadi|रेलगाड़ी|रेलगाडी|vande bharat|shatabdi|duronto|superfast|sf exp|trains|raat ki train|रात की ट्रेन|ratrichi train|रात्रीची ट्रेन|dusri train*|doosri train*|another train*|other train*|koi aur train|aur koi train|दूसरी ट्रेन*|कोई और ट्रेन|दुसरी ट्रेन*|kuthli train*|konti train*|कुठली ट्रेन*|कोणती ट्रेन*
bus: बसचे|बसचा|बसच्या|बसचं|bus|buses|buss|volvo|st bus|बस|बसेस|एसटी|bas|sleeper bus|redbus|roadways|parivahan|बसची|बसने|raat ki bus|रात की बस|ratrichi bus|रात्रीची बस|dusri bus*|doosri bus*|another bus*|other bus*|koi aur bus|दूसरी बस*|दुसरी बस*|kuthli bus*|konti bus*|कुठली बस*
flight: flight*|plane|aeroplane|airplane|fly|flying|viman*|hawai jahaj|hawai jahaz|फ्लाइट|फ्लाईट|विमान*|हवाई जहाज|flght|fligt|indigo|air india|akasa|udaan|udan|उड़ान|उड्डाण|flights
airport: airport|aerodrome|एयरपोर्ट|विमानतळ|airpot|hawai adda|हवाई अड्डा|एअरपोर्ट
platform: where do i board|where to board|where should i board|boarding point|boarding place|where do i catch the|where do i get on|kaha se chadhna|kahan se chadhna|kaha se pakadna|kuthun chadhaych*|कहाँ से चढ़ना|कुठून चढायच*|platform*|platfrom*|plateform|platfarm|pltform|pf no|pf number|pf|falat|phalat|प्लेटफॉर्म*|प्लॅटफॉर्म*|प्लेटफार्म*|फलाट*|pltfrm|platfrm|platform no|plat form|platfom|plaftorm|falatavar|फलाटावर|track number|track no|which track
leave: time to go|time to leave|pack my*|pack up|leave*|leaving|depart*|departure|set off|start from here|nikal*|nikl*|nigh*|nigel*|sutte|sutel|sutnar*|sutat*|chhootti|chhutti hai|chhutegi|chhootegi|chalegi|chalti|jaati|jati|jati hai|निकल*|निघ*|निघेल|सुटते|सुटेल|सुटणार|सुटत*|छूटती|छूटेगी|चलेगी|रवाना|start off|head out|head off|heading out|take off|set out|get going|move out|niklu|niklna|nikalna|nikalne|niklaych*|nighaych*|nighu|nighave|nighava|chutti|chutne|chhutne|chhootne|chootegi|chalna|chalu hogi|ravana|rawana|nikalu|nikalun|निकलना|निकलूं|निघू|निघायच*|निघावं|छूटने|चलती|सुटायच*|दिन निकल*|leav|leavin|departs|dept time|departing|nikalna padega|nikalna padta|nikalna hoga|निकलना पड़ेगा|निकलना होगा|निघावे लागेल|निघावं लागेल|dep time|dep|departure time|deptime|out of the door|out the door|be out of the house
miss: left without me|gone without me|mi rahilo|mi rahile|मी राहिलो|मी राहिले|miss|missed|misd|missing my|left without me|chhut ga*|chut ga*|chhoot ga*|choot ga*|chhut ja*|chhoot ja*|chut ja*|nikal gay*|nikal gai|chukl*|chukal*|chukel|chukli|sutli|sutun geli|सुटली|छूट ग*|छूट जा*|छुट ग*|निकल गई|निकल गयी|चुकल*|चुकली|चुकेल|मिस*|mised|mis|mis ho*|miss ho*|miss zal*|miss jhal*|miss kar*|chukvli|chukwali|चुकवली|छूटी|छूट गई|छुट गई|निकल चुकी|nikal chuki|ja chuki|जा चुकी|nighun gel*|निघून गे*|left already|already left|just left|drove off|without me|mere bina|mazya shivay|मेरे बिना|माझ्याशिवाय
catch: hurry|rush|rushing|jaldi karn*|jaldi hai|ghai|जल्दी कर*|घाई|have time|enough time|time for|time hai|vel ahe|वेळ आहे|टाइम है|catch|make it|in time|reach on time|pakad*|pakdu|pakaru|mil jayegi|mil jaegi|mil payegi|milel ka|gathu|gaathu|pohochen ka|पकड़*|पकड*|मिल जाएगी|मिल पाएगी|मिलेल का|गाठ*|वेळेत|still get|able to get|able to make|get the train on time|pahunch paunga|pahunch pau*|mil paye*|mil sakti|mil sakegi|pakad pau*|milel na|gathta yeil|पकड़ पाऊ*|पहुँच पाऊ*|मिलेगी ना|गाठता येईल|late to ni*|vel purel|वेळ पुरेल|enough tym|how much time do i have
late: running today|is running|running or not|chal rahi hai|late|delay*|delayed|running late|running status|live status|on time|time pe|time par|der se|deri se|let hai|ushir*|ushira|usheer*|लेट*|देरी|देर से|उशीर*|उशिरा|टाइम पे|टाइम पर|वेळेवर|dilay|dely|delaye*|behind schedule|ontime|on tym|tym pe|lait|latt|let hogi|let he|deri|der se chal*|time se|kitni late|kitna late|status of*|running info|ushirane|ushirani|वेळेत आहे|समय पर|टाइम से|विलंब*|देर*|standing since|train khadi|ruki hui|रुकी हुई|खड़ी है
comes: come|comes|coming|aayega|aayegi|aaega|aaegi|ayega|ayegi|aa rahi|yeil|yenar|yete|येईल|येणार|येते|आएगा|आएगी|आयेगी|आ रही
arrive: pull in|pulls in|get us to|arrive*|arriv*|arival|reach*|get there|get in|get to|pahunch*|pahuch*|pohch*|pohoch*|pohach*|pochnar*|pochel|pochto|pochen|पहुंच*|पहुँच*|पोहोच*|पोहच*|पोच*|arival time|arrivl|pohnch*|pohoch|pahoch*|pahonch*|pouch*|pochayla|pochaych*|pochla|pohchel|pohchen|pohchnar|पहुचे*|पहुच*|पोचायला|पोचेन|पोचेल|पोहोचू|get home at|get thr|land at|landing|eta|e t a|expected arrival|land|lands|landing|touch down|लैंड*|उतरेगी|उतरणार|we get in|do we get in|get in at|when do we get in|time we get in|till i see|until i see|before i see|aane me|aane mein|ane me|aane ko|आने में|आने को|yayla|yeyla|यायला|utaregi|utarega|उतारेगी|उतारेगा|उतरवेल|utarvel
off: my stop|mera stop|get down|get off|getting down|getting off|step out|step off|alight|deboard|get out|utar*|utr*|utru|उतर*|उतरू|get dwn|getdown|gt down|hop off|jump off|exit the train|where to exit|utrna|utaru|utrayla|utraych*|utarna|utarne|utarayla|उतरना|उतरने|उतरायला|उतरायच*|destination|final stop|my station|mera station|majha station|मेरा स्टेशन|माझं स्टेशन|station ala|station aala|station aaya|station aaye|station aayega|station yeil|my station comes|स्टेशन आल*|स्टेशन आए*|स्टेशन आय*|station pe utha*|which stop is mine|stop is mine|station is mine|where is my stop|mine is which stop|konsa station mera|kaunsa station mera|maza station|maze station|माझं स्टॉप|मेरा स्टॉप
stops: next station|next stop|nxt station|nxt stop|agla station|agla stop|agle station|agla stoppage|stoppage*|halt*|stops|in between|pudhcha station|pudhche station|pudhil station|अगला स्टेशन|अगले स्टेशन|पुढचं स्टेशन|पुढचे स्टेशन|पुढील स्टेशन|पुढचा थांबा|which stations|station list|next halt|kitne station|kitne stop|abhi kaunsa station|abhi konsa station|कौनसा स्टेशन|कौन सा स्टेशन|कुठलं स्टेशन|कोणतं स्टेशन|aata kuthla station|konta station|kontya station la
station: station|stn|station pe|stand|bus stop|busstop|स्टेशन*|स्टॅंड|स्टैंड|स्टँड|stesan|stashun|steshan|satation|railway stn|junction|jn|bus stand|busstand|स्थानक*|अड्डा|sthanak*
pnr: pnr*|booking number|booking no|booking id|booking ref*|reference number|ticket number|ticket no|पीएनआर*|pnrr|pn r|p n r|pnr no|pnr number|booking code|confirmation number|पीएनआर नंबर
seat: seat*|berth*|coach*|bogie|bogi|dabba|dibba|upper berth|lower berth|सीट*|बर्थ*|कोच*|डब्बा|डिब्बा|seet|sit no|seat no|birth no|burth|berth no|कोच नंबर|सीट नंबर|side lower|window seat|compartment|bogey|boggy|डबा|डब्यात|डब्बे|बोगी*|lower|upper|middle berth|window or aisle
ticket: ticket*|tickt*|tkt|tiket*|tikit*|tikat*|टिकट*|टिकिट*|तिकीट*|तिकिट*|tikt|tikcet|ticekt|tikkit|tkts|tikits|tikeet|e-ticket|eticket|टिकिट|तिकिटं|तिकीट|ticket checker|tte|tt|t t e|tc|ticket collector|टीसी|टीटी
confirm: confirm*|confrm*|conform|cnf|कन्फर्म*|कन्फ़र्म*|cnfrm|confrm|confirmd|confrim*|kanfarm|pakki|pakka|पक्की|पक्का|पक्कं|कन्फ़र्म|clear|clears|clear ho*|clear hua|clear hui|doesnt clear|not clear|seat mili|seat mil gayi|seat mil gyi|seat mila|berth mili|सीट मिली|सीट मिल गई|seat milali|सीट मिळाली|जागा मिळाली
waitlist: waitlist*|wait list*|waiting list|waiting|waitng|wl|rac|वेटिंग*|वेटलिस्ट*|आरएसी|wait list|weiting|vetting|waitin|gnwl|rlwl|pqwl|wl status|latki|latka|latki hui|abhi bhi latk*|लटकी|लटका
rac: rac|आरएसी
book: unbooked|book*|boook*|reserv*|booked|बुक*|आरक्षण*|आरक्षित|bukd|bokd|boking|bookin|bookd|not bookd|buk|buking|बुक्ड|राखीव|sorted|arranged|fixed|soy|soi|सोय|इंतज़ाम|इंतजाम|व्यवस्था|intezam|intzam|arrange|arranged|to arrange|left to arrange
tatkal: tatkal*|tatkaal*|tatkl|tattkal|तत्काल*|तात्काळ*
left: unbooked|left|remain*|bacha|bache|bachi|bach*|baki|baaki|bakki|urle*|urla*|urli|uralet|ural*|shillak*|pending|still to|yet to|बचा*|बचे*|बची*|बाकी|बाकि|उरल*|उरले*|शिल्लक|राहिल*|rahil*|rahila*|lft|remaing|bakaya|shilak|urlay|urlet|urlele|urlya|bachya|bachat|balance|outstanding|what remains|rem|शिल्लकीत|उरलाय|उरलेत|बचत|बैलेंस|बॅलन्स|reh gaya kar*|karaycha rahil*|करना रह ग*|करायचं राहिल*|करायचे राहिल*
sleep: place to crash|place to stay|place to sleep|sleep*|thikana|ठिकाना|slep|stay*|hotel*|hotl|hostel*|room*|bed|lodge*|dorm*|accommodation|accomodation|night halt|check in|checkin|check-in|rukna|rukne|ruku|rukenge|rukunga|rukungi|sona|sone|sou|soun|soenge|thehr*|thaher*|zop*|jhop*|mukkam*|rahaych*|rahaay*|rahnar|rahaych|होटल*|हॉटेल*|होटेल*|रूम*|कमर*|खोली|सोना|सोने|सोऊं|रुकना|रुकने|रुकूं*|ठहर*|झोप*|मुक्काम*|राहायच*|राहायला|राहणार|koi room|koi kamra|koi hotel|koi jagah|कोई कमरा|कोई होटल|कोई रूम|koni room|some room|any room|room khali|कमरा खाली|slp|slepp|nite stay|night stay|stay tonight|overnight|guest house|guesthouse|homestay|home stay|oyo|airbnb|hotal|hotle|hottel|htl|hote|resort|lodging|crash at|put up|raat guzar*|raat kaat*|raat bita*|sona hai|so jau|soyenge|sounga|sojau|thehrna|rahna|rahne|rehna|rehne|rahu|rahat|rahun|rahayla|rahaycha|nivas|niwas|vasti|मुक्कामी|वस्ती|राहणे|राहू|रहना|रहने|रहूं|रहूँगा|रहूंगा|रहूँगी|रहेंगे|सोएंगे|सोऊंगा|झोपायच*|झोपू|रात बिता*|लॉज|धर्मशाला|dharamshala|dharmashala|do i crash|can i crash|crash tonight|crash here|ठिकाणा|reception|front desk|रिसेप्शन|खोली*|kholich*|kholi cha*|kholi
desk: checkout|check out|check-out|checkin|check in|check-in|चेक आउट|चेकआउट|चेक इन|चेकइन|चेक आऊट
address: address*|addres|adress|adres|hotel ka pata|ka pata|ka patta|pata batao|pata bata|pata do|pata dikha*|pata kya|patta|patta kay|hotelcha patta|पता बता*|का पता|पता क्या|पता दो|पत्ता*|एड्रेस|ऍड्रेस|अड्रेस|which street|what street
ref: booking number*|booking no|booking id|booking ref*|booking code|booking kramank|reservation number|reservation no|reservation id|confirmation number|confirmation no|confirmation code|confirmation id|booking ka number|booking ka no|booking cha number|booking cha no|बुकिंग नंबर|बुकिंग नंबर*|बुकिंग आईडी|बुकिंग का नंबर|बुकिंग क्रमांक|बुकिंगचा नंबर|reference number|ref number|ref no|booking id|some booking id|reception wants|reception asks|what do i show at the desk|show at the desk|show at reception|show at the reception
phone: phone*|fone|mobile|number|nmbr|nambar|contact|फोन|फ़ोन|मोबाइल|मोबाईल|नंबर|नम्बर|संपर्क|fon|phn|ph no|contact no|contact number|mob no|cell|numbr|no of hotel|fone no|फोन नंबर|क्रमांक|kramank|ka no do|ka no de|ka no|ka no.|their no|his no|नंबर दो|नंबर दे|ka number de*|ka number do|ka number bhej*|number bhej*|number dena|number dya|का नंबर दे*|नंबर दे*|their no|their number|whats the no|hotel no|hotel ka no|hotel cha no|contact no
call: nobody answers|not answering|no answer|not picking*|nobody opens|call|ring|lagao|phone laga*|phone kar*|call kar*|फोन कर*|फोन लगा*|कॉल*|cal|dial|phone them|ring them|fon lava|fon kara|फोन करा|फोन लावा|baat kar*|बात कर*|bolaych*
money: money|paisa|paise|paisaa|paese|budget*|buget|bajet|rupee*|rupay*|funds|पैसे*|पैसा|पैसों|बजट*|बजेट*|रुपय*|रुपए|mony|moni|paisay|pese|pesa|paishe|paisha|rokad|funding|wallet balance|kharchi|budjet|budgt|bajat|paisey|पैशे|पैशांचा|पैशाचा|रुपये|jeb khali|jeb khaali|khisa rikama|जेब खाली|खिसा रिकामा|pockets empty|pocket is empty|pockets are empty|how broke|am i broke|im broke|i am broke|gone broke|going broke|kangal|कंगाल
spend: blow|blew|burn* through|splurg*|shell* out|cost me|cost us|spent|spend*|spnt|expense*|expence*|kharch*|kharach*|khrch*|ud gaye|udaya|udaye|udae|uda diy*|paise gele|paise gaye|hisab*|hisaab*|hishob*|खर्च*|हिसाब*|हिशोब*|पैसे गेले|उड़ा*|उड़*|spnd|spendings|spendng|expnse|kharcha|kharche|kharcha kiya|kharchle|kharch zal*|laga diy*|paisa laga|paise lage|paise lag gay*|paise udaa*|gaya paisa|खर्चा|खर्चले|पैसे लगे|पैसे लाग*|udavle|udavale|उडवले|burned through|burnt through|went on|shelled|paisa gaya|udd gaye|पैसे गए|पैसा गया|gone on|damage so far|the damage|damage|total kitna|total kitne|kitna laga total|kul kitna|कुल कितना|एकूण किती
perday: afford|daily limit|per day|a day|each day|daily|per din|roz*|har din|har roz|dar divas*|darroj|dararoj|रोज*|दररोज|हर दिन|प्रति दिन|प्रतिदिन|दिवसाला|divsala|for the day|perday|every day|a day limit|ek din ka|ek din me kitna|roj ka|rojcha|rojche|din ka|divsacha|एका दिवसा*|एक दिन का|एक दिन में|रोजचा|रोजचे|daily budget|day limit|roj|roz|रोज|रोज़
over: over|over budget|overspen*|exceed*|too much|on track|within|under budget|zyada|jyada|jast|ज़्यादा|ज्यादा|जास्त|overspent|budget cross|budget ke bahar|over spend*|limit cross*|budget bahar|बजट से*|बजेटच्या बाहेर|बजेट बाहेर
week: week|weekly|hafta|hafte|athavda|athavdy*|athavdyat|हफ्ता|हफ्ते|हफ़्ते|आठवडा|आठवड्यात|आठवडे|this wk|wk|saptah|सप्ताह|athvda|आठवड्याभर*
all: in all|aaj tak|aajtak|aajparyant|आज तक|आजपर्यंत|so far|altogether|overall|till now|until now|ab tak|abtak|aata paryant|ata paryant|sagla|sagle|sab milake|whole trip|entire trip|अब तक|आतापर्यंत|एकूण|कुल|सगळ*|total|totally|in total|sab kuch|sabkuch|sagl*|ekun|ekoon|ekun kiti|kul|kul milake|poora|pura|puri trip|poori trip|कुल मिलाकर|पूरा|पूरे|सगळं|एकुण|since start|from the start|shuru se|suruvatipasun|सुरुवातीपासून
eat: rice|चावल|भात|eat*|food*|hungry|hungr*|lunch*|dinner*|breakfast*|brekfast|snack*|dish*|restaurant*|khana|khane|khaane|khaana|khau|khaun|khaye|khaya|khaych*|khayla|jevan*|jevay*|jevu|nashta|nasta|bhook*|bhukh*|bhuk|tasty|thali|खाना|खाने|खाऊ*|खाऊं|खाएं|खाय*|जेवण*|जेवाय*|जेवू|नाश्ता|न्याहारी|भूख*|भूक*|खाने का|पदार्थ|eet|fud|foood|khanna|khaa|khane ko|khana kha*|khaun kya|khayenge|khaenge|khaayla|jevan kuthe|jevla*|nasta pani|brkfst|bf|brunch|supper|meal|meals|dine|dining|cafe|dhaba|dhabe|canteen|cuisine|speciality|specialty|famous food|special dish|vegetarian|veg food|non veg|भोजन|ढाबा|चाय नाश्ता|उपाहार*|खायला|खायचं|पोटपूजा|petpuja|pet puja|starving|starve*|craving|bhook|veg|mess food|hostel mess|dosa*|idli*|poha|pohe|biryani*|biriyani*|paratha*|momo|momos|litti|chokha|misal|vada pav|vadapav|pav bhaji|samosa*|thukpa|dal bati|daal baati|लिट्टी|चोखा|डोसा|इडली|पोहा|पोहे|बिरयानी*|बिर्याणी*|पराठा*|मोमो|समोसा*|मिसळ|वडापाव|वडा पाव|दाल बाटी|pantry*|pantry car*|पैंट्री*|पँट्री*
see: see|visit*|sight*|sightseeing|attraction*|things to do|places|famous|spots|explore|dekhna|dekhne|dekhu|dekhe|dekhen|dekho|dekhla*|ghumna|ghumne|ghoomne|ghoomna|ghumu|baghaych*|baghayla|baghu|baghnya*|firaych*|firayla|phirayla|देखना|देखने|देखूं|देखें|देखू|घूमना|घूमने|घूमे|बघायच*|बघायला|बघू|बघण्या*|पाहायच*|पाहायला|पाहण्या*|फिरायला|फिरायच*|seeing|tourist place*|tourist spot*|must see|must visit|what to visit|roam|roam around|hangout|hang out|ghoom*|ghum*|ghumaych*|dekhne layak|dekhne wali|paryatan|phirna|firna|bhatakn*|bhatkayla|pahaych*|pahayla|pahnya*|घूम*|घुमायच*|पर्यटन|दर्शनीय|देखने लायक|प्रेक्षणीय*|फिरणे|फिरू|highlights|worth seeing|nice places|cool places|landmark*|temples|forts|museums|nice spots|फिरण्या*|फिरण्यासारख*|firnyasarkh*|time to kill|hours to kill|ghoomne*|time pass|timepass|time kaise kat*|time kaise nikal*|time kaat*|vel kasa ghalav*|वेळ कसा घालव*|टाइम पास|what to do in|ppl do|people do|even do in|to do in|ppl do in|people do in|do there|do around|what to do there|baghun|bagun|pahun hoil|बघून|पाहून|बघता येईल|pahta yeil|baghta yeil
sight: temple*|mandir*|museum*|fort|forts|palace*|mahal|monument*|memorial*|cemetery|beach*|waterfall*|falls|lake*|cave|caves|garden*|park|parks|viewpoint*|view point*|church*|mosque*|masjid*|gurudwara*|monastery|monasteries|market*|bazaar*|bazar*|zoo|tomb*|statue*|festival*|mela|ghat|killa|kila|qila|samudra|bagicha|dongar|lene|leni|मंदिर*|संग्रहालय*|किला*|किल्ला*|महल*|झील*|झरना*|गुफा*|बाग*|मस्जिद*|गुरुद्वारा*|बाज़ार*|बाजार*|मेला*|धबधब*|तलाव*|लेणी*|समुद्र*|चिड़ियाघर|प्राणीसंग्रहालय|worth seeing|worth a visit|worth visiting|worth a look|worth the visit|sightseeing|dekhne layak|dekhne jaisa|dekhne wali|baghnyasarkh*|baghnyasarakh*|बघण्यासारख*|पाहण्यासारख*|देखने लायक|देखने वाली
art: film*|movie*|cinema|song*|gana|gaana|gaane|gane|gaan|music|novel*|netflix|youtube|video*|serial|web series|series|episode*|game|games|comic*|story|stories|kahani*|joke*|shayari|poem*|kavita|actor*|actress*|hero|heroine|singer*|fillum|pikchar|picture|chitrapat*|gani|फिल्म*|फ़िल्म*|सिनेमा*|गाना|गाने|गीत*|मूवी*|कहानी*|चुटकुला*|चित्रपट*|गाणं|गाणे|गाणी|विनोद*|गोष्ट*|सीरियल*|जोक*|watched|watching a|binge|gangs of|dialogue|sher|couplet|poet|shayar*|शेर|कविता|शायर*|कवि|शायरी|character|villain|lol|serial dekh*|ott|drama|play the|पिक्चर*|picture*|pic hai
open: open|opens|opening|closed|close|closes|closing|shut|khula|khuli|khulta|khulega|khulte|band hai|band ahe|ughad*|ughda|hours of|खुला|खुली|खुलता|खुलेगा|खुलते|बंद|उघड*|opn|opens at|closing time|opening time*|kab khul*|kab band|kiti vajta ughad*|chalu ahe ka|timing of|खुलने|बंद होता|चालू आहे का|उघडणार|open now|visiting hours
weather: weather|wether|temperature|temp|forecast|rain*|raining|cold there|hot there|how cold|how hot|barish|baarish|mausam|mosam|thand*|garmi|paus|paaus|havaman|hawaman|thandi|barf|snow*|jacket|sweater|umbrella|fog*|kohra|dhuk*|बारिश*|मौसम*|ठंड*|गर्मी|पाऊस*|हवामान*|थंडी*|कोहरा|धुक*|तापमान|wheather|weathr|climate|chilly|humid|sunny|cloudy|storm|ukad*|unhala|thand lag*|thandi lag*|sardi*|swetar|sweatar|blanket|raincoat|chhata|chhatri|chatri|oon|snowfall|degree|degrees|कितनी ठंड|सर्दी*|गरम*|उकाड*|ऊन|स्वेटर*|छाता|छत्री*|बर्फ*|बरफ|garam kapde|गरम कपड़े|गरम कपडे|coldest|hottest
sun: sun|suraj|surya|सूरज|सूर्य
sunrise: sunrise*|sun come* up|sun comes up|sun up|sun rise*|suryoday*|surya uday|suraj nikal*|suraj ugta|suraj kab nik*|first light|dawn|सूर्योदय*|सूरज निकल*|सूरज कब निक*|पहाट|sunrse|suryodaya|sun rises|suraj ugega|suraj ugel|surya ugav*|सूर्य उगव*|सूरज उग*|suraj kitne baje nik*|suraj kitne baje ug*|सूरज कितने बजे निक*|सूर्य कधी उगव*|surya kadhi ugav*|golden hour|blue hour|magic hour|sun timing*
sunset: sunset*|sun go down|sun goes down|sun down|sun set*|suryast*|suraj dub*|suraj kab dub*|suraj doob*|suraj kab doob*|gets dark|get dark|dark|doobega|doobta|doobegi|dubega|dubta|mavalt*|mavalel|mavalnar|डूबेगा|डूबता|मावळ*|andhera|andhar*|dusk|सूर्यास्त*|सूरज डूब*|सूरज कब डूब*|अंधेरा|अंधार*|sunst|suryasta|suraj dhal*|surya mavalt*|सूर्य मावळ*|सूरज ढल*|sundown|when is it dark|kalokh*|काळोख*|golden hour|blue hour|magic hour|sun timing*
state: state*|stat|rajya*|raajya*|राज्य*|राज्यों|matchstick*|states|rajy|rajyaa|pradesh count|राज्यं|राज्ये|प्रदेश
done: done|finished|completed|complete|covered|visited|seen so far|ho gay*|ho gaye|ho gya|ho chuke|hue|zale|zali|zala|jhale|jhali|dekh liy*|paar|हो गए|हो गये|हो चुके|हुए|झाले|झाली|झालं|देख लिए|done with|ticked off|ho gaya kya|visited so far|been to|covered so far|pura hua|पूर्ण|पूरे हुए|फिरून झाल*|firun zal*|ghumle|ghum liy*|घूम लिए|घूम चुके|ghum chuke
days: how many days|how many more days|kitne din|kitne aur din|kiti divas|कितने दिन|किती दिवस|days left|days to go|days remain*|din bache|din baki|din baaki|divas urle|divas rahile|divas baki|दिन बचे|दिन बाकी|दिवस उरले|दिवस राहिले|दिवस बाकी
day: which day|what day|what date|which date|todays date|today's date|aaj kya din|aaj kaunsa din|aaj konsa din|aaj kaun sa din|aaj konta var|aaj konta divas|day number|day no|kitva divas|kitwa divas|kaunsa din|konsa din|kitwa din|tarikh|tareekh|taarikh|date|तारीख|कौन सा दिन|कौनसा दिन|कोणता दिवस|कोणता वार|कितवा दिवस
clock: what time is it|what is the time|what is the time now|current time|what's the time|whats the time|time now|time kya*|kitne baje hai|kitne baje hain|kitne baj*|kiti vajle*|kiti wajle*|कितने बजे हैं|कितने बज*|समय क्या*|टाइम क्या*|किती वाजले*
home: home|ghar|ghari|gharo|back home|way back|return*|wapas|wapis|vapas|parat|घर|घरी|घरला|वापस|वापसी|परत|hom|going home|go home|reach home|ghr|gharr|ghar wapsi|ghar vapsi|wapsi|vapsi|परतणार|घर वापसी|getting home|get home|fly home|gharla|घरी जा*|sleeps till im back|sleeps till i am back|sleeps till home|sleeps to home|nights till home|till im back home|when i am back|when im back|when am i back|when i get back|back in my city
end: be over|end|ends|ending|finish|finishes|trip end*|trip over|journey end*|trip finish*|last day|trip khatam|safar khatam|end of the trip|end of trip|khatam|sampel|sampnar*|sampte|खत्म|संपेल|संपणार|संपते|trip ends|last date|trip khatm|trip sampt*|khatm|khtm|sampla|sampto|ट्रिप संप*|सफर खत्म|प्रवास संप*|yatra khatam|wrap up|finish line
permit: permit*|parmit*|permt|ilp|inner line*|entry pass|permission*|parwana|parvana|paravana|parvangi|anumati|परमिट*|परवान*|परवानगी*|अनुमति|आयएलपी|permitt|perrmit|pass for|entry permit|gate pass|e-ilp|eilp|innerline|ijazat|इजाजत|पास चाहिए|apply|apply online|stamp*|ilp online|permit banwa*|e-pass*|epass*|pass required|pass needed|pass to enter|need a pass|pass lagta|pass lagega|पास लगता|पास लगेगा|पास लागतो|प्रवेश परवाना
need: need|require*|necessary|documents|document|papers for|chahiye|lagta|lagti|lagega|lagte|lagel|lagnar|हवं|चाहिए|लगता|लगती|लगेगा|लागते|लागतं|लागेल|लागतो|कागद*|needed|req|requird|zaruri|zaroori|jaruri|jaroori|zarurat|garaj|जरूरी|ज़रूरी|जरूरत|गरज|lagnaar|पाहिजे|pahije|havay|hava|havi|हवाय|हवा आहे
pack: what should i pack|what to pack|what do i pack|packing|kya pack*|kay pack*
todo: todo*|to-do*|to do|task*|checklist|check list|kaam|kam baki|kame|things left|must do|what.s pending|prepare|काम|कामे|कामं|करायच*|to dos|tasklist|due|duties|errands|chores|kaam kya|kay kam|kaam baki|kaam baaki|काय काम|बाकी काम|काम बाकी|pending work|pending kaam|forgot to do|aaj ka kaam|aajche kam|karna baki|karna baaki|karna bacha|karna reh gaya|karne ka baki|left to do|still to do|have to do today|करना बाकी|करना रह गया|करायचं राहिल*|karaycha rahil*|karayche rahil*|kya karna baki|kya karna baaki|kya kya karna baki|kya karna bacha|kya karna reh gaya|क्या करना बाकी|काय करायचं राहिल*|kya reh gay*|kya reh gya|kya rah gay*|kya rah gya|kya baki*|kya baaki*|kya bacha*|kay rahila*|kay rahile*|kay rahla*|क्या रह ग*|क्या बाकी*|क्या बचा*|काय राहिल*|काय बाकी*
cash: cash|nakad|naqad|rokh|roakh|change for|upi|gpay|नकद|कैश|कॅश|रोख*|यूपीआई|casht|nagad|rokad|notes|note chahiye|paytm|phonepe|card chalega|card chalta|card accept*|नगद|कार्ड चल*
atm: atm*|cash machine|withdraw*|bank|एटीएम*|बैंक|बँक*|a t m|atm machine|paisa nikal*|paise nikal*|paise kadh*|पैसे निकाल*|पैसे काढ*|cash kaha|withdrawl|cash nikal*|cash kadh*|cash kaha milega|withdraw cash|withdraw money|withdraw|draw cash|कैश निकाल*|कॅश काढ*|नकद निकाल*
net: 2g|3g|4g|5g|network*|netwrk|signal*|internet|wifi|wi-fi|range|jio|airtel|bsnl|data pack|sim|नेटवर्क*|सिग्नल*|इंटरनेट*|रेंज|nettwork|ntwork|tower|hotspot|no signal|no network|no net|data nahi|coverage|नेट|नेटवर्क नाही|टावर|रेंज नाही|net chal*|net milega|net ahe|net|नेट|internet
chemist: chemist*|pharmacy|pharmac*|medical store|medical shop|medical|medicine*|dawai*|dawaai|dava|davai|aushadh*|केमिस्ट|मेडिकल*|दवाई*|दवा|औषध*|chemst|medcine|medicin|medicins|tablet*|paracetamol|crocin|ors packet|goli|golya|goliya|dawakhana medical|dawa|dawai ki dukan|दवा की दुकान|गोळी|गोळ्या|गोली|medical kuthe|मेडिकल स्टोर|ors|o r s|electral|ओआरएस|ओ आर एस|band aid*|bandaid*|bandage*|dolo|pain killer*|painkiller*|sanitary pad*|sanitary napkin*|tablets finished|tablets over|tablets are over|medicines over|ran out of medicine*|ran out of tablet*|dawai khatam|dawa khatam|goli khatam|davai khatam|goli sampli|aushadh sampl*|दवाई खत्म|दवा खत्म|औषध संपल*|गोळ्या संपल*
water: fill my bottle|refill*|bottle|bottles|water|drinking water|pani|paani|पानी|पाणी|watr|drink water|water bottle|bisleri|pine ka pani|peene ka paani|pyaas*|tahan|तहान*|प्यास*|पीने का पानी|प्यायचं पाणी|pinyache pani
toilet: toilet*|washroom*|bathroom*|restroom*|loo|shauchalay*|sandas|टॉयलेट*|शौचालय*|बाथरूम*|tolet|toilt|loo break|pee|susu|potty|wash room|bath room|urinal*|पेशाब*|टॉयलेट|मुतारी|संडास
hospital: hospital*|hosptal|doctor*|docter|daktar*|clinic|aspatal|haspatal|davakhana|dawakhana|अस्पताल*|हॉस्पिटल*|डॉक्टर*|डाक्टर|दवाखान*|रुग्णालय*|hospitl|hospitel|dr|doctr|doctor chahiye|ilaj|इलाज|clinic kaha|phc|nurse
police: police*|polis|thana|cops|पुलिस*|पोलीस*|पोलिस*|थाना|polce|police station|chowki|पुलिस स्टेशन|पोलीस स्टेशन|चौकी
start: start*|begin*|began|shuru*|suru*|शुरू*|सुरू*|सुरु*
still: still|abhi bhi|ajun|ajunahi|अभी भी|अजून*
full: full|sold out|houseful|bhar gay*|bhar chuk*|फुल|भर गए|भर गया|भरल*
paid: paid|pay|bharle|दिए पैसे|भरले|paid for|already paid|payment done|payment kiya|paise dile|paise diye|paisa diya|paise de diye|paise bharle|paise bhare|bill paid|पैसे दिले|पैसे दिए|पैसे दे दिए|पैसे भरले|पेमेंट|advance diya|advance dila
safe: safe|safely|surakshit|potable|सुरक्षित
night: night|nights|nite|raat wali|raat wala|raat ki gadi|raat ki gaadi|raat ki train|raat ki bus|rat wali|ratrichi|ratri chi|रात वाली|रात की ट्रेन|रात की गाड़ी|रात की गाडी|रात की बस|रात्रीची|रात्रीच्या गाडी*|overnight|ratrichi gadi|रात्रीची गाडी|ratrichi train|रात्रीची ट्रेन|ratrichi bus|रात्रीची बस
gate: gate|border|check post|checkpost|checkpoint|naka|नाका|सीमा
doit: change my|change the|book me|book a|book an|order me|order a|order|get me a|arrange|arrange me|mangwa*|mangva*|bula do|book kar do|book karo|book kar de|बुक कर दो|बुक करो|बुक करा
near: near*|nearest|nearby|closest|close by|around here|around me|paas mein|paas me|aas paas|aaspaas|aspas|nazdik*|najdik*|nazdeek*|jawal*|javal*|पास|आस पास|आसपास|नजदीक*|नज़दीक*|जवळ*|neareast|near by|nerby|nearme|around|walking distance|kareeb|karib|qareeb|paas wala|paas wali|sabse paas|jawalch*|javalpas|jawalpas|करीब|सबसे पास|जवळपास|जवळच*|इथून जवळ
emergency: emergency|emergancy|ambulance*|ambulans|112|108|sos|helpline*|fire brigade|एम्बुलेंस*|एंबुलेंस*|रुग्णवाहिका|इमरजेंसी|आपातकाल*|आणीबाणी|हेल्पलाइन
rescue: help me|need help|please help|help needed|madad chahiye|madad karo|madad kar do|madat kara|madat havi|madat pahije|bachao|मदद चाहिए|मदद करो|मदत करा|मदत हवी|मदत पाहिजे|बचाओ|वाचवा|halp|hellp|heeelp|helpp|helppp|plz help|pls help|help plz|help pls|madad|मदद|मदत|madat
help: help|madad*|madat*|bachao|मदद*|मदत*|बचाओ|वाचवा|hlp|assist|assistance|sahayata|सहायता|साहाय्य|guide me
grave: in my drink|water is coming in*|water coming in*|gas smell|smell of gas|smell gas|lips are sw*|chest is tight|chest tight|overturn*|capsiz*|passed out|blacked out|on fire|there is smoke|full of smoke|smoke coming|throat is closing|throat closing|choking|chokes|strangl*|heart is racing|heart racing|dil bahut tez|dil tez|gala pakd*|gala daba*|palat gay*|ulat gay*|पलट ग*|गला दब*|गला पकड़*|दम घुट*|not waking up|won't wake up|wont wake up|doesn't wake up|not responding|not respond|unresponsive|heart pain|heart hurts|paralys*|can't see anything|cant see anything|and can't see|and cant see|going blind|electric shock|current laga*|current lag*|burned my*|burnt my*|got burned|got burnt|jal gay*|bhajl*|hit by|got hit|ran over|run over|fell from|fell off|fell down|main gir gay*|mai gir gay*|gir gaya hu|gir gayi hu|gir gaya hoon|niche gir*|has a knife|with a knife|has a gun|with a gun|stab*|beating me|beaten up|beat me up|hitting me|maar rahe*|mar rahe hai|maar raha*|marat ahe*|bit me|bites me|snake bit*|kaat liya*|kat liya*|ne kaat*|ne kata|chavla|chawla|chava ghet*|काट लिया|ने काटा|चावा|चावला|चावली|चावलं|डंक*|allergic reaction|allergy attack|face is sw*|throat is sw*|tongue is sw*|gas leak*|derail*|drugged|spiked|overdose*|जल गय*|भाजल*|गिर गय*|पडलो|पडले|मार रह*|मारत आहे*|labour pain*|miscarriage|breathe|breathing|dam ghut*|साँस|सांस|श्वास|unconscious|not breathing|can't breathe|cant breathe|cannot breathe|hard to breathe|chest pain*|heart attack|bleeding|bleed*|fainted|behosh*|beshudh*|seizure|poisoned|doob raha*|doob gay*|डूब रह*|डूब गया|बुडत*|snakebite*|dog bite|dog bit|bitten|broke my leg|broke my arm|broke my hand|broke my ankle|broken leg|broken arm|broken bone|fractur*|haddi*|हड्डी*|हाड मोड*|saans nahi*|sans nahi*|seene me*|seene mein*|बेहोश*|बेशुद्ध*|सांस नहीं*|साँस नहीं*|सीने में*|श्वास*|साप चाव*|stabbed|raped|rape|assault*|molest*|kill me|kill us|going to kill|want to kill|maar denge|maar dega|maar dalenge|jaan se maar*|jivay maar*|मार देंगे|मार देगा|मारून टाक*|dying here|is dying|heart rukk*|can't stand up|cant stand up|uth nahi pa*|उठ नहीं पा*|fire extinguisher|aag lag*|आग लग*|आग लाग*|aag lagl*|current lagla|करंट लग*|करंट लाग*|snake in|saanp aa*|saanp ghus*|साप आला|साप निघाला|साप दिसला|सांप आ*|सांप घुस*|blood in|khoon aa*|khoon beh*|khoon nik*|khoon nahi ruk*|खून आ*|खून बह*|खून निक*|रक्त ये*|रक्त थांबत*|रक्त वाह*|accident ho gay*|accident hua|accident zal*|accident jhal*|अपघात झाल*|एक्सीडेंट हो*|एक्सीडेंट हुआ|too many pills|too many sleeping pills|too many tablets|too many goli*|swallowed*|sleeping pills|goliyan kha li*|goliya kha li*|neend ki goli*|neend ki goliyan*|झोपेच्या गोळ्या*|नींद की गोलि*|fell in the*|fell into*|fallen into*|can't swim|cant swim|swept away|beh gaya|beh gayi|बह गया|बह गई|वाहून गे*|haath toot*|hath toot*|haath tut*|hath tut*|pair toot*|pair tut*|pay tut*|paay tut*|hat tut*|haat tut*|sar phat*|sir phat*|doka phut*|हाथ टूट*|पैर टूट*|हात तुट*|पाय तुट*|सर फट*|सिर फट*|डोकं फुट*|se gir gaya|se gir gayi|se gir gye|से गिर गया|से गिर गई|वरून पडल*|kuch pila diya|pila diya|पिला दिया|पाजल*|kuch khila diya|injection laga diya|khoon ki ul*|ulti me khoon*|ulti mein khoon*|vomiting blood|vomit blood|vomited blood|throwing up blood|puking blood|coughing blood|blood in my*|blood in vomit|खून की उल*|उलटी में खून|उल्टी में खून|रक्ताची उल*|उलटीत रक्त|blood coming|khansi me khoon|stampede|bhagdad*|bhagdar*|भगदड*|भगदड़*|चेंगराचेंगरी*|chengrachengri*|मला मारत*|मला मारतो*|मला मारता*|mala mart*|mala maart*|मुझे मार रह*|mujhe mar rah*|mujhe maar rah*|halla zala*|halla jhala*|halla kela*|hamla hua*|hamla kiya*|hamla kar*|हल्ला झाला*|हल्ला केला*|हमला हुआ*|हमला किया*|attacked me|been attacked|was attacked|got attacked
peril: fire|aag|आग|blood|khoon|khun|खून*|रक्त*|accident*|apghat*|अपघात*|एक्सीडेंट*|दुर्घटना*|durghatna|snake|saanp|सांप*|bomb|explosion|pistol|poison*|zehar|zeher|jeher|ज़हर|जहर|flood*|बाढ़|crashed|attacked|drown*|drowning|sinking|stroke|breath|saans|sans|shwas|numb|collapsed|faint|choke|sting|stung|chaku*|chaaku|चाकू*|bandook|dasa|kidnap*|toppled|धूर|dhuan|dhuaan|धुआँ|धुआं|छाती*|chhati*|snakes|saap|साप|gun|knife|attack|killed|murder*|dead|dying|died|die|kill|maut|mar gaya|mar gayi|mar rah*|मर ग*|मर रह*|मौत|बंदूक*|बम|bomb*|धमाका|dhamaka|blast|scorpion|bichhoo|bichoo|बिच्छू|विंचू|विषारी|विष|jal raha*|जल रह*|फायर|gas|raktachya|raktacha|raktachi|raktache|raktane
tame: legs are dead|legs dead|feet are dead|feet dead|dead tired|dead on my feet|dead slow|dead end|paay gele|pair toot gaye|dying to|die for|dying of hunger|dying for|dying of boredom|to death|killing time|kill time|kill for|killing it|killer|killed it|drop dead|dead cheap|deadline*|stroke of luck|a shot of|shot of|take a shot|photo shoot|photoshoot|shoot a|on fire today|fire brand|fire cracker*|fire work*|camp fire|campfire|bonfire*|bon fire|fire paan|blood bank|blood group|blood donation|blood pressure tablet*|blood sugar tablet*|blood moon|blood red|bath bomb*|bhook se mar*|bhukh se mar*|bhookh se mar*|has has ke mar*|hasi se mar*|thand se mar*|garmi se mar*|bhukene mar*|bhuk ne mar*|भूख से मर*|भुकेने मर*|ठंड से मर*|थंडीने मर*|गर्मी से मर*|हँस हँस के मर*|jaan nikal*|jeev gela|phone mar*|battery mar*|net mar*|battery dead|battery is dead|network dead|network is dead|dead sea|dead battery|gas station|gas pipeline|gas bill|accident insurance|accident cover|accident policy|accidental insurance|insurance|bima|बीमा|विमा|saanp seedhi|saap shidi|snakes and ladders|snake and ladder|snakes n ladders|snake ladder|सांप सीढ़ी|साप शिडी|bam bam bhole|bam bhole|bum bum bhole|bam bam|बम बम|बम भोले|suicide point|suicide squad|suicide pod|aag ka dariya|aag ka darya|आग का दरिया|khooni darwaza|khooni bhandara|khuni darwaza|खूनी दरवाज़ा|खूनी दरवाजा|खूनी भंडारा|chakkar maar*|chakkar laga*|chakkar kaat*|ek chakkar|चक्कर लगा*|चक्कर मार*|एक चक्कर|चक्कर मारून|guns n roses|top gun|blood orange|bloody mary|dead body temple|die hard|bullet train|bullet baba|knife edge|kill bill|murder mystery|murder a|could murder|blood test*|blood report*|maut ka kuan|maut ka kuaan|maut ka kua|मौत का कुआं|मौत का कुआँ|मौत का कुंआ|maut cha kuva|मौत का कुवां|jaan nikal rahi|garmi ne maar*|guilty|heat is killing|sun is killing|haha|hahaha|hehe|lol|lmao|rofl|jk|just kidding|mazak|mazaak|time maar*|time maarna|time marna|टाइम मार*|ekdum zeher|ek dum zeher|ekdam jeher|एकदम ज़हर|एकदम जहर|zeher lag*|ज़हर लग*|aag lago|aag lage|आग लागो|आग लगे|just curious|ekdum bomb|full bomb|totally bomb|the bomb|so bomb|bomb ja rah*|bomb lag rah*|drowning in work|drowning in emails|drowning in mails|drowning in calls|drowning in messages|attack on titan|raktdan|rakta dan|rakt dan|रक्तदान*|khoon dan|blood donor|donate blood|donating blood|donated blood|aag par bhun*|aag pe bhun*|आग पर भुन*|आगीवर भाज*|aagivar bhaj*|fire roasted|roasted on fire|over the fire|over open fire|open fire grill*|back stroke|breast stroke|backstroke|breaststroke|freestyle stroke|butterfly stroke|brush stroke*|aag lagi hai daam*|bhav aag*|lutla rav|lutlay rav|looted by the auto|लुटलं राव|लुटलंय राव|is murder|pure murder|pyaas se mar*|pyas se mar*|bhook se mar*|bhukh se mar*|hasi se mar*|has has ke mar*|bore hoke mar*|प्यास से मर*|भूख से मर*|हंसी से मर*|तहानेने मे*|भुकेने मे*|डोकं फुटायची*|डोकं फुटायला*|dok futaychi*|doka futaychi*|sar phatne*|gappa mar*|gappa maar*|गप्पा मार*|फेरी मार*|फेरफटका मार*|thak ke mar*|thak kar mar*|थक के मर*|थक कर मर*|थकून मे*|thakun me*|jhural*|jhurl*|cockroach*|tilchatt*|chipkali*|lizard*|झुरळ*|कॉकरोच*|तिलचट्ट*|छिपकली*|battery is dying|battery dying|battery about to die|battery is dead|phone is dying|phone dying
threat: chasing me|chasing us|chases me|not letting me go|won't let me go|wont let me go|banging on|ghoor rah*|ghur rah*|maage laag*|leering|मागे लाग*|घूर रह*|touched me|touching me|touches me|grabbed me|grabbing me|grop*|break into|breaking into|broke into|locked the doors|locked me|driver locked|taking me somewhere|galat raste*|chukichya rasta*|forcing me|forced me|following me|following us|follows us|follows me|keeps following|robbing|being robbed|tras det*|tras de rah*|pareshan kar*|peeche pad*|pichhe pad*|piche pad*|mage lag*|picha kar*|peecha kar*|pichha kar*|chhed*|won't leave me|wont leave me|not leaving me|staring at me|पीछा*|पाठलाग*|छेड़*|परेशान कर*|त्रास दे*|touched my|touching my|touch kar*|haath laga*|hath laga*|haat lav*|हाथ लगा*|हात लाव*|raping|trying to rob|loot liya|loot rahe*|lut liya|लूट*|lutl*|लुटल*|dhamki*|धमकी*|धमक्या|knife dikha*|chaku dikha*|चाकू दिखा*|following since|peeche aa rah*|piche aa rah*|पीछे आ रह*|पीछे पड*|पीछे पड़*|mage yet*|maage yet*|mage yeto*|मागे ये*|मागे लागल*|blackmail*|spy cam*|hidden camera*|won't open the door|dragging me|pulled me|catcall*|eve teas*|छेडछाड*|छेडत*|jabardasti*|zabardasti*|jabar dasti*|जबरदस्ती*|ज़बरदस्ती*|balatkar*|बलात्कार*|haath pakad*|hath pakad*|haath nahi chhod*|hath nahi chhod*|haat sod*|hath sod*|हात सोड*|हाथ पकड*|हाथ नहीं छोड*|हात पकड*|hand and wont let*|won't let go|wont let go|not letting go|breaking down my door|breaking my door|kicking my door|darwaza tod*|darwaja tod*|dar tod*|daar tod*|दरवाज़ा तोड*|दरवाजा तोड*|दार तोड*|hit me and|mara mala|marla mala|marle mala|मारलं मला|मला मारल*|मुझे मारा|mujhe mara|mujhe maara|maar ke le gaye|pinned me|pushed me|raped|and hit me|hit me and|beat me|punched me|slapped me|kicked me|mujhe peeta|mujhe pita|मुझे पीटा|follow kar rah*|follow kr rah*|follow karto*|follow kartoy*|follow kartat*|follow कर रह*|follow करत*|फॉलो कर रह*|फॉलो करत*|pathlag*|paathlag*|pathlaag*|peecha ho rah*|peechha ho rah*|picha ho rah*|pichha ho rah*
stranger: someone|somebody|some one|sm1|people|ppl|stranger*|man|men|guy|guys|boys|person|persons|drunk*|koi|kisi|kisne|kisine|kuch log|log|logo|logon|aadmi|admi|ladke|ladka|banda|bande|sharabi|anjaan|anjan|koni|koni tari|konitari|kunitari|konitri|lok|manus|manse|mansa|mulga|mule|कोई|किसी|कुछ लोग|लोग|आदमी|लड़के|लड़का|शराबी|अनजान|कोणी|कोणीतरी|कोणी तरी|लोक|माणूस|माणसं|माणसे|मुलं|मुलगा|अनोळखी
prowl: knock*|nock|nocking|bang on|banging|peep*|peek*|trying to open|trying to get in|trying to enter|tries to open|break in|broke in|entered|entering|came in|got into|barged*|creeping|lurking|khatkhat*|khat khat|jhaank*|jhank*|jhaak*|jhak rah*|ghus*|dhakka*|thothav*|thok*|dokav*|dokavt*|ghusl*|vajavt*|wajavt*|खटखट*|खट खट|झांक*|झाँक*|घुस*|धक्का*|पीट रह*|ठोठाव*|ठोकत*|डोकाव*|घुसल*|वाजवत*|hiding in my*|hiding under*|hides under|chhupa hua*|chupa hua*|chhupa hai|chupa hai|छुपा*|छिपा*|लपून*|लपल*|lapun*|lapla*|breaking down
lurk: standing|stands|stand there|waiting|outside|inside|hanging around|looking|watching|sitting|khade*|khada*|khadi*|khare|bahar|baahar|andar|dekh rah*|baith*|ubhe|ubha|ubhi|ube|uba|baher|baaher|aat|pahat*|baghtoy|baghat*|basla*|खड़े|खड़ा|खड़ी|खडे|बाहर|अंदर|देख रह*|बैठ*|उभे|उभा|उभी|बाहेर|आत|पाहत*|बघत*|बसल*|थांबल*
mine: door|doors|room|rooms|window|windows|bed|tent|balcony|darwaza|darwaze|darwaje|darwaja|darvaza|darvaja|kamra|kamre|kamare|khidki|khidkee|bistar|palang|daar|dar|dara|daravaja|darvajya*|kholi|kholichya|kholit|khidkit*|दरवाज़*|दरवाज*|कमरा|कमरे|खिड़की*|खिडकी*|बिस्तर|पलंग|दार|दारात|दारा*|खोली*|रूम*|बालकनी
menace: fighting|a fight|knocking|galat jagah|wrong place|wrong direction|गलत जगह|gunda|gunde|gundo|goons|गुंडे|गुंडा|threat*|harass*|maramari|मारामारी|मारपीट|maar peet|wrong route|different route|locked in|locked inside|robbery|thief|thieves|chor aa*|daku|डाकू
unsafe: don't feel safe|dont feel safe|not feel safe|not feeling safe|not safe|surakshit nahi|unsafe|followed|scared|afraid|frightened|creepy|drunk men|dar lag*|darr lag*|bhiti*|bhiti vat*|bhayanak|डर लग*|भीती*|असुरक्षित
low: ending it all|end it all|not worth living|nobody cares|want to die|wanna die|don't want to live|dont want to live|no reason to live|jeene ka man*|jina nahi*|jeena nahi*|marna chah*|marun ja*|jagaych nahi*|जीना नहीं*|जीने का मन*|मरून जा*|जगायचं नाही|self harm|want to hurt myself|hurting myself|kill myself|end my life|so alone|akela lag*|ekta vat*|rona aa*|अकेला लग*|मरना चाह*|एकटं वाट*|एकटा वाट*|suicide|suicidal|i want suicide|not want to be alive|want to be alive|be alive any*|alive anymore|alive any more|no point living|no point in living|tired of living|sick of living|marne ka man|marne ka mann|mar jaane ka man|mar jane ka man|mar jane ka mann|marne ki ichha|मरने का मन|मर जाने का मन|मरने की इच्छा|jeev dya*|jiv dya*|jeev dyav*|जीव द्या*|जीव दे*|jaan de du*|jaan dene*|जान दे दू*|जान देन*|aatmahatya*|atmahatya*|आत्महत्या*|khudkushi*|khudkhushi*|ख़ुदकुशी*|खुदकुशी*|want to disappear|jump off the|jump in front|cut myself on purpose|मरावंस वाट*|maraws vat*|maravasa vat*|जगावंसं वाटत नाही|jagavasa vatat nahi|jagavs vat*|not wish to go on living|no wish to live|not wish to live|not want to go on|do not want to go on living
gloom: hopeless|depress*|panic*|lonely|not worth it|nobody left|no one left|mar jana|marna hai|मरना है|mar jau*|निराश*|मर जाऊ*
lost: dropped|left behind|harvl*|left my bag|left my phone|left my wallet|forgot my*|reh gay*|rah gay*|bhool gay*|bhul gay*|visarl*|भूल ग*|रह ग*|विसरल*|lost|stolen|stole|robbed|snatched|pickpocket*|theft|chori*|chor|chorl*|kho gay*|kho gya|khogaya|gum ho*|gum gay*|harav*|haravl*|missing|चोरी*|चोर*|खो ग*|गुम*|हरव*|lst|misplaced|cant locate|stolen from|pickpocketed|chori ho*|chori zal*|uda liya|uda le gaya|kisi ne le li*|khoya|kho di*|kho chuka|gum|harvla|harvli|harvle|harawla|harawli|हरवला|हरवली|हरवलं|खोया|गुम गया|चोरीला|चोरी हुई|took my|has taken my|someone took|somebody took|stole my|le gaya mera|le gaye mera|utha le gaya|cheen liya|chheen liya|hisk*|हिसक*|छीन*|उठा ले गया|ate my card|swallowed my card|eaten my card|kept my card|card kha ga*|card kha li*|card fas ga*|card phas ga*|card atak*|card adak*|card gilla*|कार्ड खा*|कार्ड फंस*|कार्ड अटक*|कार्ड अडक*|कार्ड गिळ*
gone: gone|is gone|has gone|nahi hai kahi*
nofind: can't find|cant find|cannot find|can not find|couldn't find|nahi mil raha*|nahi mil rahi|nahi mil rahe|sapadat nahi|sapdat nahi|नहीं मिल रह*|सापडत नाही
astray: i am lost|i'm lost|im lost|lost my way|rasta bhool*|rasta bhul*|raasta bhul*|vat chukl*|wat chukl*|रास्ता भूल*|रस्ता चुकल*|वाट चुकल*
wallet: wallet*|purse|bag|bagpack|backpack|card|debit card|credit card|batua|pakit|paakit|बटुआ|पाकीट|बैग|बॅग|पर्स|कार्ड|walet|wallit|valet|parse|pars|pakeet|paket|atm card|jholi|suitcase|trolley|पैशाचं पाकीट|पॉकेट|pocket|सूटकेस|ate my card|swallowed my card|eaten my card|kept my card|card kha ga*|card kha li*|card fas ga*|card phas ga*|card atak*|card adak*|card gilla*|कार्ड खा*|कार्ड फंस*|कार्ड अटक*|कार्ड अडक*|कार्ड गिळ*
papers: id|ids|papers|paper|documents|docs|aadhaar*|aadhar*|adhar*|passport|licence|license|id card|id proof|pan card|voter id|photo id|my id|identity|ओळखपत्र*|आधार*|पहचान पत्र|aadar|adhar card|aadhar card|kagaz|kagaj|kagad|kagadpatr*|kagzat|kagjat|dastavez|dastawez|documnt*|dl|driving licence|कागज*|काग़ज़*|कागदपत्र*|दस्तावेज*|आईडी|आयडी|identity card|proof|tc ko kya dikh*|tte ko kya dikh*|tt ko kya dikh*|tc la kay dakhv*|tte la kay dakhv*|what to show the tc|what do i show the tc|show to the tc|show the tte|टीसी को क्या दिखा*|टीसीला काय दाखव*|टीटी को क्या दिखा*
fever: high temperature|fever*|bukhar*|bukhaar*|taap*|tap ala|tap aala|बुखार*|ताप|ताप आ*|fevr|feaver|feverish|bukhaar|bukhr|tapp|ang garam|badan garam|अंग गरम|बदन गरम|temperature high|body is hot|ताप आलाय|ताप आला
stomach: vomit*|threw up|throw up|puk*|food poisoning|throwing up|loose motion*|lose motion*|diarr*|stomach*|tummy|food poison*|ulti|ultiya|dast|julab|pet kharab|pet dard|pet me*|pot dukh*|pot bighad*|upset stomach|उल्टी*|उलट्या|दस्त|जुलाब|पेट खराब|पेट दर्द|पेट में*|पोट*|stomache|stomac|stomak|loosemotion*|motions|latrine|acidity|gas ho*|constipat*|nausea*|nauseous|vomitting|vomitted|ultee|ulti aa*|ji machal*|jee machal*|malmal*|potat*|pota dukh*|जी मचल*|मळमळ*|उलटी*|जुलाब*|puking|pet ki*|पेट ख़राब|बदहज़मी|pet gadbad*|pet gadbad|pet garbar|पेट गड़बड़*|पेट गडबड*|पोट बिघड*|tummy upset
altitude: breathless here|altitude*|mountain sickness|height sickness|dizzy up here|breathless|unchai*|उंचावर*|ऊंचाई*
shiver: shiver*|hypotherm*|soaked|freezing|drenched|bheeg*|kaanp*|भीग*|कांप*|कुडकुड*
tired: tired*|exhaust*|worn out|thak*|damlo|damle|damlela|damloy|burnt out|थक*|दमल*|tierd|tird|sleepy|no energy|knackered|drained|burnout|thaka*|thakva|thakwa|thaklo|thakle|thakli|थकलो|थकले|थकवा|थका*|थकान*|दमलो|दमले|neend aa*|झोप येत*
hurt: ankle|slipped|fisal gay*|ghasar*|pain|pains|painful|paining|hurt|hurts|swelling|swollen|hurting|dard|dukh*|cut my*|cut myself|can't move|cant move|twisted|sprain*|injur*|chot|chot lag*|zakhm*|jakhm*|lagla mala|दर्द|दुख*|चोट*|ज़ख्म*|जखम*|can't walk|cant walk|murgal*|मुरगळ*|moch|मोच|twisted*|sujan|सूजन|सूज|lachak*|लचक*|fallen near|i have fallen
ill: dizzy|spinning|head hurts|chakkar*|चक्कर*|weak|kamzor*|ashakt*|sick|ill|unwell|not well|not feeling well|not feeling good|bimar*|beemar*|tabiyat*|tabyet*|tabyat*|aajari*|ajari*|headache*|sar dard|sir dard|doke dukh*|first aid|बीमार*|तबीयत*|तबियत*|तब्येत*|आजारी*|सिर दर्द|सर दर्द|डोकं दुख*|injur*|sprain*|sik|feeling low|feeling off|feel sick|under the weather|cold and cough|cough*|khansi|khokla|sardi zukam|zukam|jukam|sneez*|sore throat|body ache*|badan dard|ang dukh*|tabiet|tabiyat kharab|खांसी|खोकला|जुकाम|ज़ुकाम|सर्दी जुकाम|अंग दुख*|बदन दर्द|तबियत खराब|बरं नाही|bara nahi|bar nahi|bar vatat nahi|बरं वाटत नाही|अशक्त*|कमज़ोर*|कमजोर*
noroom: room nahi hai|room nahi h|room nahi ahe|room khali nahi*|hotel me room nahi|rooms nahi*|रूम नहीं है|रूम खाली नहीं*|कमरा खाली नहीं*|खोली नाही*|हॉटेल फुल|होटल फुल|hotel bhara*|hotel bhar gay*|no room|no rooms|hotel full|hotels full|rooms full|no hotel*|room nahi mil*|hotel nahi mil*|kamra nahi*|kuthe room nahi*|nowhere to sleep|no place to sleep|कमरा नहीं*|होटल नहीं मिल*|रूम नहीं मिल*|हॉटेल मिळत नाही|खोली मिळत नाही
deadphone: nearly empty|almost empty|phone is empty|phone empty|phone band ho*|phone dying|phone is dying|battery*|phone dead|phone died|phone is dead|बैटरी*|बॅटरी*|battry|batri|betri|low battery|phone off|phone switch off|switched off|battery khatam|charge nahi|charge khatam|no charge|चार्ज नाही|चार्जिंग संप*|बैटरी खत्म
blocked: chakka jam*|chakkajam|chaka jam|rasta roko|raasta roko|चक्का जाम*|चक्काजाम|रास्ता रोको|रस्ता रोको|road block*|road is block*|road closed|landslide*|rasta band|raasta band|jam|traffic|stuck on the road|रास्ता बंद|रस्ता बंद|दरड*|भूस्खलन|लैंडस्लाइड*|road bandh|road band|block road|road is closed|roads closed|jaam|traffic jam|tree fell|pahad gir*|rasta jam|रास्ता जाम|रस्ता जाम|रोड बंद|घाट बंद|snowed in
bandh: bandh|curfew|strike*|hartal*|hadtal|riot*|protest*|हड़ताल*|कर्फ्यू|संप|दंगा*|bharat band|city band|shahar band|sheher band|sab band hai|sagla band|भारत बंद|सब बंद|सगळं बंद
cancelled: cancelled|canceled|cancled|got cancel*|is cancel*|was cancel*|been cancel*|cancel ho*|cancel zal*|cancel jhal*|radd ho*|radd zal*|radd jhal*|कैंसिल हो*|कैंसल हो*|रद्द हो*|रद्द झाल*|कॅन्सल झाल*|not running|canceld|cancl|cancel hui|cancel ki|cancel hogayi|cancel ho gai|cancel jhali|cancel zali|called off|कैंसल हुई|रद्द कर दी*|रद्द केल*|कॅन्सल*|scrapped|scraped|called off|been pulled|withdrawn|axed|not running|nahi chalegi|nahi chal rahi|नहीं चलेगी|नहीं चल रही|धावणार नाही|cancel hai|cancel h|cancel he|cancel hai kya|cancel to nahi|cancel toh nahi|cancel aahe|cancel ahe|radd ahe|radd aahe|radd hai|कैंसल है|कैंसिल है|रद्द है|रद्द आहे|radd kar di*|radd kr di*|radd kardi*|cancel kar di*|cancel kr di*|cancel kardi*|रद्द कर दी*|रद्द कर दिय*|कैंसिल कर दी*|कैंसिल कर दिय*|radd keli*|cancel keli*|रद्द केली*|रद्द केल*
cancel: cancel|cancell*|cancle|cancelling|canceling|cancel kar*|radd|रद्द*|कैंसिल*|कैंसल*|कॅन्सल*|cancal|cancel karna|cancel karaych*|cancel karu|रद्द कर*|रद्द करायच*
refund: refund*|refnd|money back|paise wapas|paise vapas|paisa wapas|paise parat|tdr|रिफंड*|पैसे वापस|पैसा वापस|पैसे परत|परतावा|refud|refunds|paise milenge|paisa milega|paise parat milt*|money return|return my money|वापस मिल*|परत मिळ*|reimburs*|compensation
store: cloakroom|cloak room|cloakrm|locker|lockers|left luggage|क्लोक रूम|क्लोकरूम|क्लॉकरूम|store|keep|rakh*|thev*|ठेव*|रख*|chhod*|छोड़*|छोड*|sod*
luggage: how heavy|how much weight|kg|kgs|luggage*|lugage|baggage|bag weight|kitna saman|kitna samaan|saman|samaan|samaan*|weight limit|kilos|सामान*|सामान|वजन*|lugagge|luggag|lagej|lugej|suitcase weight|kitna wajan|kitna vajan|kiti vajan|kitne kilo|kiti kilo|how many kilos|how many bags|excess baggage|कितना सामान|कितना वजन|किती वजन|किती सामान|सामान कितना|cloakroom|cloak room|cloakrm|locker|lockers|left luggage|क्लोक रूम|क्लोकरूम|क्लॉकरूम
flame: matches|matchbox*|matchstick*|lighter*|machis|maachis|stove*|gas cylinder*|cylinder*|cracker*|fireworks|kerosene|petrol|माचिस*|लाइटर*|पटाखे|फटाके|काडेपेटी|काडीपेटी|सिलेंडर*|सिलिंडर*
smoke: smok*|cigar*|cigret*|beedi|bidi|सिगरेट*|बीड़ी|धूम्रपान|ciggi|cigrette|ciggarette|sutta|vape|vaping|tambaku|धूम्रपान*|विडी|बिडी|cigarate|dhumrapan
alcohol: vodka|brandy|feni|gin|alcohol*|liquor*|beer*|wine|whisky|whiskey|rum|drinks|booze|daru|daaru|sharab*|dry day*|dry state*|शराब*|दारू*|दारु*|बीयर*|बियर*|alchohol|alcohal|alchol|booz|drinking allowed|liqour|sharaab|daroo|peg|bar open|wine shop|theka|ड्राय*|ड्राई*|ठेका|मद्य*|शराबबंदी
powerbank: power bank*|powerbank*|पावर बैंक*|पॉवर बँक*|पावरबैंक|camera batteries|camera battery|spare batter*|extra batter*|batteries
charging: charge my*|charging*|charge phone|charger|socket*|plug point*|चार्ज*|charg|chargng|charging point|चार्जर|प्लग|charge my|charge the phone|phone charge|charge karu|charge kar*|charge kaha|to charge|charge point
may: pee sakte|pee sakta|pee sakti|pee sakthe|pi sakte|pi sakta|पी सकते|पी सकता|can i|can we|may i|am i allowed|is it allowed|is it ok to|kya main|kya mai|sakta hu|sakte hai|मैं सकता|सकता हूं|सकते हैं|शकतो का|शकते का|shakto ka|chalega|chalegi|chalta hai|chalti hai|chalel|chalel ka|chalta|चलेगा|चलेगी|चालेल|चालते का|चालतो का|चालतं का|चालते|chalte ka|chalto ka|chalta ka|चलता है|चलती है
board: board|get on|chadh*|chadu|चढ़*|चढ*
moveboard: change boarding*|boarding change*|boarding point change|change my boarding*|change the boarding*
mean: mean|means|meaning|matlab|mtlb|arth|मतलब|अर्थ|म्हणजे
how2: how does|how do|how to|kaise|kase|कैसे|कसे|कसं
general: unreserved|general ticket*|general class|general coach|general dabba|general compartment|uts|railone|rail one|जनरल*|अनारक्षित
fine: fine for|penalty|without ticket|without a ticket|ticketless|no ticket|bina ticket|vina ticket|jurmana|dand|जुर्माना*|बिना टिकट|विना तिकीट|दंड*
drop: remove|delete|erase|undo that|take out|hata do|hatao|hata de|mita do|mitao|nikal do|kadhun tak|kadhun taka|pusun tak|हटा दो|हटाओ|मिटा दो|मिटाओ|काढून टाक*|पुसून टाक*|wrong amount|galat likha|galat amount|chukun lihil*
rail: railway|railways|rail|irctc helpline|रेलवे|रेल्वे|रेल
complaint: complain*|complaint*|dirty|rail madad|railmadad|shikayat*|takrar*|शिकायत*|तक्रार*|seat pe koi|seat par koi|in my seat|on my seat|in my berth|on my berth|my seat is taken|seat occupied|someone took my seat|mazya seat var|majhya seat var|seat var koni|मेरी सीट पर|सीट पर कोई|माझ्या सीटवर|सीटवर कोणी|ganda*|gandi|gandagi*|गंदा*|गंदी*|गंदगी*|घाण*|ghaan*|kisko bol*|kisse bol*|किसको बोल*|किससे बोल*|किसे बोल*|kunala sang*|konala sang*|कुणाला सांग*|कोणाला सांग*|who do i complain
retiring: retiring room*|waiting room*|dormitory|cloak room*|cloakroom*|locker*|रिटायरिंग*|वेटिंग रूम
rules: rule*|allowed|allow|can i carry|can i take|can we carry|policy|niyam*|le ja sakt*|leke ja sakt*|neu shakt*|neta yeil|neta yete|नियम*|ले जा सक*|नेऊ शक*|नेता येईल|नेता येते|चालेल का|चलेगा क्या|limit|light band*|lights band*|light kiti la band*|light kitne baje band*|light off|lights off|lights out|batti band*|लाइट बंद*|लाईट बंद*|बत्ती बंद*
far: how far|distance*|far|km|kms|kilomet*|kitni door|kitna door|kitna dur|kitni dur|kitne km|kiti lamb|kiti dur|kiti antar|kiti km|door|dur|lamb|antar|दूर|दूरी|कितनी दूर|किती लांब|किती दूर|लांब|अंतर*|किलोमीटर|किमी|how fr|hw far|kitni duri|kitna duur|kitni doori|kiti laamb|laamb|kitne kilometer|kiti kilometer|कितने किलोमीटर|किती किलोमीटर|distnce
way: how do i get|how to get|how to go|how to reach|how do i reach|how can i reach|directions|direction|navigate|the way to|show me the way|route to|rasta|raasta|kaise jau*|kaise jaa*|kaise pahunch*|kase jay*|kasa jay*|kas jay*|रास्ता|रस्ता|कैसे जा*|कैसे पहुं*|कैसे पहुँ*|कसं जाय*|कसे जाय*|कसा जाऊ|rout|dirction|directon|how far walk|how to go to|how can i go|take me to|guide me to|kaise pahuch*|kaise pohch*|kaise jana|kaise jaana|kasa jaycha|kasa jau|kasa pohch*|kasa poch*|कैसे जाना|कैसे जाऊ*|कसं जायचं|कसं पोहोच*|रास्ता दिखा*|map
plan: plan*|plann*|schedule*|itinerary|programme|program|agenda|प्लान*|प्लॅन*|कार्यक्रम|paln|plann|shedule|schedual|routine|aajcha plan|karyakram|aaj kya kya|din bhar|aajcha divas|दिनभर|दिवसभर*|शेड्यूल|शेड्युल|whats on|what's on|lined up|on the cards|day look like|ke hisab se|ke hisaab se|के हिसाब से|च्या हिशोबाने|free hu*|free hoon|free ahe*|am i free|फ्री हूँ|फ्री हूं|मोकळा आहे*|मोकळी आहे*|khali hu*
say: how do i say|how to say|how do you say|translate*|meaning of|in kannada|in tamil|in bengali|in assamese|in hindi|in marathi|in malayalam|in telugu|in punjabi|in gujarati|kaise bol*|kaise kah*|kasa mhan*|kas mhan*|कैसे बोल*|कैसे कह*|कसं म्हण*|कसे म्हण*|अनुवाद|word for|kannada|tamil|telugu|malayalam|bengali|bangla|odia|oriya|punjabi|gujarati|assamese|konkani|sanskrit|मलयालम|कन्नड*|कन्नड़|तमिल|तमिळ|तेलुगु|तेलुगू|बंगाली|पंजाबी|गुजराती|मराठी|marathi|hindi|हिंदी|हिन्दी|kaise bolte|kaise bolu|kasa bolaycha|कसं बोल*|काय म्हणतात|kay mhantat|kya kehte|क्या कहते
price: price*|cost*|fare*|how much is the|how much is a|how much does|how expensive|rate|kitne ka|kitne ki|kiraya|kiraaya|bhada|bhaada|kevdhyala|कितने का|कितने की|किराया*|भाडे|भाडं|केवढ्याला|किंमत*|prise|fair|rates|how costly|costly|expensive|mehnga|mahag*|sasta|swasta|kimat|kimmat|daam|dam kya|कीमत*|दाम|महंगा|महाग*|सस्ता|स्वस्त*|charge|charges|cost me|rate kya|kitna lagega|kitna lega|kitna leta|kitna lete|kitne me|kitne ka pada|कितने में|कितीला|kitila|zyada maang*|jyada maang*|zyada mang*|jyada mang*|jasta maang*|jast magt*|kitna likha|kitne likha|ज़्यादा माँग*|ज्यादा मांग*|जास्त माग*
driver: show driver|driver ko|show the driver|address|pata|patta|पता|पत्ता|ड्राइवर*|ड्रायव्हर*
log: log|write down|note down|note|add expense|add to expenses|likh*|likho|lihi*|lihun|nond*|लिख*|लिहि*|लिही*|नोंद*|jod do|jodo|jod de|add kar*|add karo|जोड़ दो|जोड़ो|जोड दे|ऍड कर*|मिळव*|टाक|put it down|put that down|note it down|put down|note kar*|likh le|likh lo|put down for
hello: hi|hii|hiii|hello|helo|hey|heya|namaste|namaskar|namaskaar|good morning|good evening|good afternoon|good night|ram ram|salaam|salam|नमस्ते|नमस्कार|राम राम|हैलो|हॅलो|सुप्रभात|hlo|hellow|hey there|yo|sup|whats up|wassup|namskar|namste|pranam|प्रणाम|शुभ प्रभात|good nite|gm|gn|jai hind|jai maharashtra|राधे राधे|hi there|shubh prabhat|shubh ratri|shubh sandhya|suprabhat|su prabhat|शुभ रात्रि|शुभ रात्री|शुभ संध्या|वणक्कम|vanakkam|sat sri akal|sat shri akal|jai shree krishna|jai shri krishna|jai shree ram|adaab|khamma ghani|kem cho
thanks: thanks*|thank you|thank u|thanku|thx|tysm|shukriya|dhanyawad*|dhanyavad*|dhanyvad|aabhari|abhari|धन्यवाद|शुक्रिया|आभारी|आभार|thnx|thnks|tnx|ty|thanq|thankyou|thank yu|dhanyawaad|shukriyaa|meherbani|थैंक्स|थँक्स|थैंक्यू|थँक्यू
who: who are you|who r u|what are you|who made you|are you a robot|are you human|are you real|are you ai|your name|tum kaun|tu kaun|aap kaun|kaun ho*|kon ahes|kon aahes|tu kon|tumhara naam|tujha nav|tuze nav|तुम कौन|आप कौन|तू कौन|कौन हो|तू कोण|तुझं नाव|तुम्हारा नाम
can: what can you do|what can i ask|what all can you|what do you know|how do you work|how does this work|kya kya kar sakt*|kya kar sakt*|kay karu shakt*|tu kay kar*|help with|क्या कर सकते|क्या क्या कर सक*|काय करू शकत*|तू काय कर*
fine2: ok|okay|okk|k|cool|great|nice|got it|theek hai|thik hai|thik ahe|accha|acha|achha|bara|barr|ठीक है|ठीक आहे|अच्छा|बरं|yes|haan|हां|हाँ
bye: bye|goodbye|see you|alvida|tata|अलविदा|टाटा
how: how are you|how r u|kaise ho|kaisa hai tu|kasa ahes|kashi ahes|kya haal*|कैसे हो|कसा आहेस|क्या हाल*
today: today|todays|today's|tdy|aaj|aj|this morning|this afternoon|this evening|आज|आजच*|2day|todey|aaj ka|aaj ki|aaj ke|aajcha|aajchi|aajche|aajla|ajcha|aaj din|आज का|आज की|आजचा|आजची|आजचे|आजचं
tonight: tonight|tonite|2nite|tonigt|tonght|aaj raat|aaj rat|aaj ratri|aj ratri|ratri|raat|raat ko|this night|आज रात*|रात*|आज रात्री|रात्री*|2night|tonit|tonihgt|this nite|aaj raatko|aj rat|aaj rat ko|aaj rati|rati|aajchi ratra|आज रात को|आज रात्रीचा
now: now|right now|abhi|ab|aata|ata|atta|aatta|currently|अभी|अब|आता|आत्ता|सध्या
yesterday: yesterday*|yday|ystrday|kaal|kal raat ka|gaya kal|काल|कालच*|yesturday|yestrday|ytd|last nite|last night|beeta kal|kalcha|kalche|kalchi|कालचा|कालची|कालचे|बीता कल
tomorrow: agle din|agla din|agle roz|अगले दिन|अगला दिन|अगले रोज़|दुसऱ्या दिवशी|दुसर्या दिवशी|dusrya divshi|पुढच्या दिवशी|pudhchya divshi|the following day|tmr|tmrw|tomo|tomoro|tomorow|tomorrw|tommorow|tomorrow*|2moro|2mrw|udya*|उद्या*|tommorrow|tomrow|tmrrw|tomarrow|next day|udyacha|udyachi|udyache|udyala|aane wala kal|kal subah|kal sham|उद्याचा|उद्याची|उद्याचं|कल सुबह|कल शाम|next morning
kal: kal|कल
past: kiya|kiye|hua|hui|tha|thi|gaya|gaye|gele|kela|keli|kele|hota|hoti|hote|zala|did|was|were|किया|किए|हुआ|हुई|था|थी|थे|गया|गए|केला|केली|केले|होता|होती|होते|झाला
here: here|yaha|yahan|yahaan|idhar|ithe|ithla|this town|this place|this city|यहां|यहाँ|इधर|इथे|इथं|इथल*
there: there|waha|wahan|wahaan|udhar|tithe|tikde|वहां|वहाँ|उधर|तिथे|तिकडे
me: am i|i am|i'm|main|mai|hum|mi|मैं|हम|मी|आम्ही
first: first|pehli|pahili|first train|पहली|पहिली
last: last|aakhri|akhri|shevatch*|आखरी|आखिरी|शेवटच*
alarm: alarm*|wake*|waking|get up|uth*|jaag*|jagao|jaga do|jagana|उठ*|जगा*|अलार्म|गजर|alaram|alram|uthaych*|uthayla|uthna|uthne|uthu|kitne baje uthu|जागे|उठायच*|उठना|uthava|snooze|get me up|wkup|wakeup
body: how am i doing|am i ok|am i okay|am i fit|should i rest|sleep enough|slept|how did i sleep|glasses|kitna soya|kiti zoplo|how am i feeling|energy level|do i need rest|need a break|should i take a break
rest: rest|aaram*|araam*|vishranti|आराम*|विश्रांती
noise: pata karo|pata kar|pata nahi|pata nahin|pata hai|pata chala|पता करो|पता नहीं|पता है|पता चला|you know|by the way|kaun kaun|कौन कौन|bolna hai|bolna h|bolna|batana hai|batana h|बोलना है|बताना है|सांगायचं|sangaycha ahe|sangaychay|sun raha hu|sun rahi hu|suna hai|suna h|aisa suna|sunne me aaya|sunne mein aaya|mhane|म्हणे|aikla|aiklay|ऐकलं|ऐकलंय|सुना है|सुन रहा हूं|सुन रही हूं|i heard|i hear|heard that|न्यायला|nyayla|le jana|le jaana|ले जाना|ले जाने
trivia: history|history of|itihas|how old is|who built|who made|how tall|how high is|in which year|who was|which year was|kisne banaya|kisne banwaya|kitna purana|koni bandhla|kiti juna|इतिहास|किसने बनाया|किसने बनवाया|कितना पुराना|कोणी बांधला|किती जुना|कोणी बांधलं|who wrote|meaning of
live: convert|dollar*|euro|euros|exchange rate|news|score|cricket|ipl|who won|match|live location|traffic update|cricket score|match score|news today|headlines|trending|election*|minister|president|politic*|bjp|congress|sarkar|vote|votes|voting|stock*|sensex|gold rate|share market|bitcoin|lottery|horoscope|rashifal|rashi|kundli|lyrics|recipe*|homework|essay|bollywood|tollywood|celebrity|cm of|capital of|population|math|maths|calculate|plus|minus|multiplied|divided|square root|meaning of life|boyfriend|girlfriend|shaadi|marry|astrology|चुनाव*|निवडणूक*|मंत्री*|मुख्यमंत्री*|प्रधानमंत्री*|पंतप्रधान*|सरकार|समाचार|ख़बर*|खबर*|बातम्या|बातमी|स्कोर|स्कोअर|क्रिकेट|मैच|मॅच|राशिफल|राशी*|भविष्य|रेसिपी|जोडून*|गणित
chart: chart|charting|charts|चार्ट
`
/** Little words that carry nothing here. They are never taken for a slip of something else. */
const LITTLE = new Set(
  "direct somewhere msg sms aaya तारखेला taarikhela mili mile मिली मिले gelo hoto hotos madhun मधून इंतज़ाम इंतजाम intezam intezaam vyavastha व्यवस्था एखादी एखादा ekhadi ekhada own republic जनवरी जानेवारी फरवरी फेब्रुवारी मार्च अप्रैल एप्रिल जून जुलाई जुलै अगस्त ऑगस्ट सितंबर सप्टेंबर अक्टूबर ऑक्टोबर नवंबर नोव्हेंबर दिसंबर डिसेंबर january jan inbetween continue havent haven't thru anyone one fixed ekdum जाणारी जाणारा जाणारे जाणारं यादीत jaanari janari janara yaadit yadit mrng morng mornin abhi tak hotoy hotay hote hoti hotat होतोय होते aajkal chal आजकल चल band kartat kartay kartoy karto karte karta करते करता करतात kaun कौन dost दोस्त friend mitra मित्र टप्पा tappa step leg stage quick quickly jaldi lavkar लवकर जल्दी karo करो kara करा pata पता someone कोणीतरी think thought is this any kind required here's checker ekun एकूण rahunga rahungi rahoge ya yaa original photo list pada padi pade dikhana dikhani curious taking taken lower upper बगल शोर रहेगा रहेगी रहेंगे rahega rahegi rahenge rahenga online sheher shehar शहर smth smthing gimme oops khud khudka amount last halka zyada jyada ज़्यादा ज्यादा total kaam online offline eh ugh layak लायक येतं येते yeta don दोन tas hona होना min mins minute minutes hrs hr मिनट मिनिट मिनिटे b4 w b r n batana bataana btao bta btana बताना बता बताओ बोलो बोल सांगा सांगना stuff guy kind sort ones oclock o'clock whoever change changing hour hours bring cleared clear damage already carry carrying drink drinking pina pine peena peene pyayla piyu peeyu पीना पीने प्यायला how yet road ahead because whole doing scene padega padegi padel padnar parso parson parwa parva narso sunday monday tuesday wednesday thursday friday saturday sun mon tue wed thu fri sat somvar mangalvar budhvar guruvar shukravar shanivar ravivar somwar mangalwar budhwar guruwar shukrawar shaniwar raviwar subah sham shaam dopahar sakal sakali sandhyakal dupari evening morning afternoon noon midnight later soon safar safari journey tour travel travelling traveling yatra musafir pravas थोडा थोडं thoda thode thodi jara zara plzz pls plss plz kindly abe oye arey aho bas just lemme gimme wanna gonna gotta dont know idk hmm umm um uh ok so well then actually basically honestly seriously man bro buddy dear maam madam ji जी परसों परवा सोमवार मंगलवार बुधवार गुरुवार शुक्रवार शनिवार रविवार मंगळवार सुबह शाम दोपहर सकाळी सकाळ संध्याकाळी दुपारी रात्री सफर प्रवास यात्रा ज़रा जरा भाई यार दादा अहो रहूँगा असणार असेन असू होणार होतं होते करू करायचं करायचे लगेगा पड़ेगा पडेल पाहिजेत होंगे होऊ early details detail jagah chhota chhoti chota choti and aur ani aani और आणि pan but another other good bad best feel feels feeling happen happens happened happening woman everybody got gets getting more extra since before until till im ive id's trip place town city village side set been already lot badly terrible bahut bohot khup khoop arre are damn oh please kindly anything something everything nothing keep they them their both status each january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec lagi laga lag milega milegi milel milta milti days din divas paas hi waise matlab again suddenly currently right still खूप बहुत दिन दिवस मिलेगा मिलेगी मिळेल मिळतो मिळते गेलं गेला गेली तर तरी अरे a an the i me my mine we us our you your he she it its is are am be been being do does did done? will would shall should can could may might must have has had of to in on at for by with from as or so that this these those there's than too very just also only any some please pls plz tell show give find get let know want like about into out up down again bhai yaar boss dude bro sir musafir hey btw actually exactly really much go going take make thing things something hai hain he h ho hu hoon hun hoga hogi honge ka ki ke ko se me mein mai par pe tak bhi hi to toh na ne mujhe mujhko hume mera meri mere apna apni apne koi kuch kuchh batao bata bataiye bolo dikhao dikha dikhado do de dena dedo chahta chahti raha rahi rahe sakta sakti sakte jaana jana jaa ja jaye jayega jayegi aayega aayegi aana wala wali wale liye saath kyu kyun kaise kaisa kaisi kar karo karna kare mala maza mazi maze majha majhi majhe majhya mazya amhi aamhi tula tu tumhi ahe aahe ahet aahet asel asnar cha chi che chya la ne na nahi? re ga ho hoy var madhe madhye sathi pasun paryant sang sanga dakhav dakhva de ja jau jaycha jaychay jayche jayla jaych yeil yete hoil kas kasa kashi kase kon kuni है हैं हूं हूँ हो होगा होगी का की के को से में पर तक भी ही तो ना ने मुझे मेरा मेरी मेरे हमें अपना कोई कुछ बताओ बता दिखाओ दो जाना जा रहा रही रहे सकता सकती वाला वाली वाले लिए साथ कैसे कैसा कैसी कर करो करें मला माझा माझी माझे माझं माझ्या आमचा तुला तू तुम्ही आहे आहेत असेल चा ची चे च्या ला वर मध्ये साठी पासून पर्यंत सांग सांगा दाखव दाखवा दे जायचं जायचंय जायचे जायला येईल होईल कसं कसा कशी कोण यह ये वह वो इस उस हा ही हे ते तो ती या त्या".split(
    /\s+/,
  ),
)

export type Idea = string
/** The sound of a word, so that "kahaan", "kahan" and "kaha" are one. */
const sound = (w: string) =>
  /\d/.test(w)
    ? w
    : /[\u0900-\u097f]/.test(w)
      ? fold(w).replace(/ं/g, '')
      : w
          .replace(/ee/g, 'i')
          .replace(/oo/g, 'u')
          .replace(/(.)\1+/g, '$1')
          .replace(/ph/g, 'f')
          .replace(/[vw]/g, 'w')
          .replace(/z/g, 'j')
          .replace(/(?<=[bdgkptj])h/g, '')
          .replace(/y$/, 'i')
          .replace(/(?<=..[ae])n$/, '')

const WHOLE = new Map<string, Idea[]>()
const HEARD = new Map<string, Idea[]>()
const STEMS: { key: string; idea: Idea }[] = []
/** How many words the longest entry has. */
let most = 1
const put = (m: Map<string, Idea[]>, k: string, idea: Idea) => {
  const had = m.get(k)
  if (!had) m.set(k, [idea])
  else if (!had.includes(idea)) had.push(idea)
}
const neat = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
const parts = (s: string) => neat(s).match(/[\p{L}\p{M}\p{N}]+(?:['-][\p{L}\p{M}\p{N}]+)*/gu) ?? []
const spoken = (words: string[]) => words.map(sound).join(' ')
for (const line of IDEAS.trim().split('\n')) {
  const at = line.indexOf(':')
  const idea = line.slice(0, at)
  for (const said of line.slice(at + 1).split('|')) {
    const word = said.trim()
    const key = parts(word.replace(/\*$/, '')).join(' ')
    if (!key) continue
    most = Math.max(most, key.split(' ').length)
    if (word.endsWith('*')) STEMS.push({ key, idea })
    put(WHOLE, key, idea)
    put(HEARD, spoken(key.split(' ')), idea)
  }
}
const SOUNDS = STEMS.map((s) => ({ key: spoken(s.key.split(' ')), idea: s.idea })).filter((s) => s.key.length > 3)
/** By their first two letters, the longest first: an old phone goes through a few of them and not through a thousand. */
const shelf = (list: typeof STEMS) => {
  const out = new Map<string, typeof STEMS>()
  for (const s of [...list].sort((a, b) => b.key.length - a.key.length)) {
    const k = s.key.slice(0, 2)
    out.set(k, [...(out.get(k) ?? []), s])
  }
  return out
}
const BY_STEM = shelf(STEMS)
const BY_SOUND = shelf(SOUNDS)
/** Long enough that one wrong letter cannot make another word of it: "place" is no "plane", and "prime" no "price". */
const LONG = [...WHOLE].filter(([k]) => k.length > 4 && !k.includes(' ') && /^[a-z]+$/.test(k))

/** The longest stem that fits, and every idea that has this stem. An ending is part of a word: "train late" is not "train" with an ending. */
const stemmed = (all: typeof BY_STEM, w: string): Idea[] | undefined => {
  const list = all.get(w.slice(0, 2))
  const first = list?.find((s) => w.startsWith(s.key) && !w.includes(' ', s.key.length))
  return first && list?.filter((s) => s.key === first.key).map((s) => s.idea)
}
function slip(w: string): Idea[] | undefined {
  if (w.length < 6 || !/^[a-z]+$/.test(w)) return undefined
  const room = w.length > 8 ? 2 : 1
  let best: { off: number; ideas: Idea[] } | undefined
  for (const [k, ideas] of LONG) {
    if (k[0] !== w[0] || Math.abs(k.length - w.length) > room) continue
    const off = steps(w, k, room)
    if (off <= room && (!best || off < best.off)) best = { off, ideas }
  }
  return best?.ideas
}
/** What one word, or a few that belong together, stand for. Exact first, then by its stem and by its sound. */
function meaning(words: string[]): Idea[] | undefined {
  const key = words.join(' ')
  const own = WHOLE.get(key)
  if (own) return own
  if (words.length === 1 && LITTLE.has(key)) return []
  // "Il call" is no illness: two or three letters sound like too many other words.
  if (words.length === 1 && /^[a-z]{1,3}$/.test(key)) return stemmed(BY_STEM, key)
  return stemmed(BY_STEM, key) ?? HEARD.get(spoken(words)) ?? stemmed(BY_SOUND, spoken(words))
}
/** What a word nobody knows could be, with more than one slip in it. Good enough to ask back, and never to answer. */
export function maybe(w: string): Idea[] {
  const key = sound(w)
  if (key.length < 4) return []
  const room = key.length > 7 ? 3 : key.length > 5 ? 2 : 1
  let best = room + 1
  let out: Idea[] = []
  for (const [k, ideas] of HEARD) {
    if (k.includes(' ') || k.length < 4 || Math.abs(k.length - key.length) > room) continue
    const off = k.length > 3 && (key.startsWith(k) || k.startsWith(key)) ? 1 : steps(key, k, room)
    if (off > room || off > best) continue
    out = off < best ? [...ideas] : [...out, ...ideas]
    best = off
  }
  return [...new Set(out)]
}

// ---------- danger, or only a word of it ----------
/** What a temple, a dish or a film is called. "Fire temple" is a sight, and "blood orange" is a juice. */
const NAMED =
  /^(?:temple|mandir|museum|memorial|cemetery|monument|fort|palace|park|garden|hill|peak|lake|fall|waterfall|river|cave|beach|island|valley|point|view|viewpoint|gate|tower|festival|fair|mela|dance|show|ceremony|puja|aarti|boat|race|statue|gallery|market|bazaar|cafe|restaurant|bar|dhaba|paan|momo|chicken|curry|wing|noodle|pizza|burger|juice|sauce|chutney|chilli|dosa|kebab|kabab|orange|roast|coffee|tea|chai|masala|biryani|thali|fry|soup|cake|shake|powder|film|movie|picture|song|gaana|gana|book|novel|series|game|band|album|comic|story|kahani|farm|charmer|plant|squad|department|station|insurance|policy|test|report|sugar|donation|camp|shop|store|dukan|dukaan|gali|chowk|colony|street|baba|brand|shirt|tattoo|दुकान|गली|चौक|point|bhel|chaat|pav|vada|misal|samosa|roll|maggi|paratha|toast|shot|soda|cocktail|wine|whisky|rum|beer|lassi|खाना|भेल|पाव|मिसळ|मंदिर|संग्रहालय|किला|महल|मेला|फिल्म|फ़िल्म|गाना|पान|चित्रपट|गाणं|नाच|डांस|पार्क|उद्यान)(?:s|es)?$/
/** A fire IN the mouth is a hot dish. "Aag lagi hai, muh pe kapda rakha" is a fire, and so is anything with smoke or acid. */
const HOT =
  /\b(?:(?:muh|munh|moonh|mooh|jeebh|zeebh|jibh) (?:me|mein|mai|main|pe)|tondat|tondala|jibhela|mouth is|mouth's|tongue is) (?:\S+ ){0,2}(?:on fire|aag|jal\w*|burning)|\bfire in my mouth\b|(?:मुंह|मुँह|जीभ) (?:में|पे|पर) (?:\S+ ){0,2}(?:आग|जल)|(?:तोंडाला|तोंडात|जिभेला) (?:\S+ ){0,2}(?:आग|जळ)/
/** "Thecha is pure fire": the dish has the heat, and nothing burns. "The chilli shop has caught fire" is another thing. */
const DISH =
  /\b(?:tandoor\w*|aag (?:pe|par) (?:bana|paka|bhun)\w*|thecha|mirchi|mirach\w*|chilli|chili|chutney|chatni|misal|rassa|curry|tikhat|teekha|tikha|spicy|sauce|pickle|achar|masala)\b(?!.*\b(?:lagi|lagli|laagli|lag gay\w*|caught|dukan|shop|kitchen|eyes?|aankh\w*)\b)|ठेचा|मिर्ची|मिरची|चटणी|चटनी|मिसळ|तिखट|तीखा/
const NOT_HOT = /smoke|dhua|acid|tezab|chemical|poison|zeh|धुआ|धूर|तेज़ाब|तेजाब|ऍसिड|एसिड|ज़हर|जहर|विष/
/** "Aag ka mandir": little words between the two. */
const LINKS = /^(?:ka|ki|ke|wala|wale|wali|vala|vale|vali|cha|chi|che|chya|का|की|के|वाला|वाले|वाली|चा|ची|चे|च्या|and|&|n|-)$/
/** It is happening, or it happened. Then "near the temple" only says where. */
const HAPPENS =
  /\b(?:lag gay\w*|lagi|lagli|laagli|ho gay\w*|ho raha|ho rahi|hua|hui|zala|zali|jhala|jhali|nikla|nikal\w*|aaya|aala|ghus\w*|help|hurry|there'?s an?|there is an?|theres an?|just now|is coming|leaking|(?<!\b(?:can|where|could|do|will) )(?:i|we) (?:can )?(?:see|saw|smell)|happened|broke|burning|near me|next to me|in my(?! (?:plan|list|trip|route|book|way))|on my(?! (?:route|way|list|plan|trip|mind))|my friend|ambulance|hospital)\b|लग ग|लगी|हो ग|हुआ|हुई|झाला|झाली|आला|निघाला|लागली/
/** He wonders, or he wants to see, to eat, to know. Nobody in need asks for the price of it. */
const WONDERS: Idea[] = ['may', 'rules', 'price', 'open', 'art', 'tame', 'fine', 'refund']
const WISHES: Idea[] = ['see', 'eat', 'sight', 'many', 'when', 'which', 'far', 'way', 'say', 'next']
const WONDERING =
  /^(?:when|where|which|how (?:many|far|old|much)|is there any|are there|any|who|why did|what is|can (?:i|we)|may i|am i allowed|kab|kaha|kidhar|kitn|kaun|kuthe|kadhi|kiti|kon)\b|^(?:कब|कहाँ|कहां|कौन|कितन|कधी|कुठे|किती|कोण)/
/** "Can I keep a knife in my bag": who asks for the rule has no knife at his throat. */
const CARRIES =
  /\b(?:can|may|could|allowed|ok|okay|legal|rule|rules)\b.*\b(?:carry|carrying|keep|take|bring|pack|have)\b|\b(?:le ja|le jaa|rakh|lekar ja|leke ja)\w* (?:sak\w*|chal\w*|allow\w*)|\b(?:neu|nyayla|nyaycha|thevu|thevta|gheun jau) (?:shak\w*|chal\w*|yet\w*|ka)|(?:ले जा|रख|लेकर जा)\S* (?:सक|चल)|(?:नेऊ|न्यायला|ठेवू|ठेवता|घेऊन जाऊ) (?:शक|चाल|येत|का)/
/** What he watches or reads on the way. */
const SCREEN = /\b(?:downloa?d\w*|episodes?|season \d|anime|manga|trailer|dekhi|dekhni|binge)\b|डाउनलोड|एपिसोड/
/** The danger words of one sentence, each with its place in it. */
function calm(words: string[], at: number[], ideas: ReadonlySet<Idea>): boolean {
  const happens = HAPPENS.test(words.join(' '))
  const named = at.every((i) => {
    let k = i + 1
    while (k < words.length && LINKS.test(words[k] as string)) k++
    const linked = k > i + 1
    return NAMED.test(words[k] ?? '') && (linked || !happens)
  })
  if (named) return true
  const all = words.join(' ')
  // A child asks why snakes have no legs. Tea can be poison on the tongue, a fan can be dead, and a mosquito wants blood.
  const play =
    /^(?:is|are) \S+(?: \S+)? (?:common|safe|likely|a problem|usual|normal)\b|\bif (?:some ?(?:one|body)|any ?(?:one|body)|a (?:person|passenger)|people) .*\b(?:accident|dies|hurt|died|killed)\b|\b(?:compensation|muawza|muavza)\b|मुआवज़ा|मुआवजा|भरपाई/.test(
      all,
    ) ||
    /\b(?:jaisa|jaise|jaisi|sarkh[aie]|looks like|as red as)\b|जैसा|जैसे|जैसी|सारखा|सारखी|सारखं/.test(
      words.slice(Math.min(...at), Math.max(...at) + 2).join(' '),
    ) ||
    /\b(?:kid|kids|child|son|daughter|beta|beti|bach?ch?\w*|mulg\w*|mul[ae])\b.*\b(?:asks?|asking|askng|wants? to kno\w*|curious|pu?ooch\w*|puch\w*|vichar\w*)\b|(?:बच्च|बेटा|बेटी|मुलग|मुलं)\S* .*(?:पूछ|विचार)/.test(
      all,
    ) ||
    /\b(?:tea|chai|chaha|coffee|food|khana|sabzi|sabji|daal|dal|jevan|water|paani)\b (?:\S+ )?(?:zeher|zehar|jeher|poison) ?(?:h|hai|he|ahe|tha|thi)?\b|(?:चाय|चहा|खाना|सब्ज़ी|सब्जी|जेवण)(?: \S+)? (?:ज़हर|जहर|विष)/.test(
      all,
    ) ||
    /\b(?:fans?|lights?|ac|plug|plugs|sockets?|charger|battery|sim|tv|wifi|net|network|screen|app|signal)\b(?: \S+){0,2} (?:dead|died|dying|killed)\b|\bdead (?:fan|battery|phone|plug|socket|sim|screen|signal)\b/.test(
      all,
    ) ||
    /\b(?:mosquito\w*|machh?ar\w*|mach?har\w*|daas|dhekun|khatmal)\b|मच्छर|डास|खटमल|ढेकूण/.test(all)
  if (play && !ideas.has('rescue') && !ideas.has('emergency') && (!ideas.has('hurt') || /\bif \S+/.test(all)) && !ideas.has('hospital'))
    return true
  if ((CARRIES.test(words.join(' ')) || SCREEN.test(words.join(' '))) && !ideas.has('hurt') && !ideas.has('emergency')) return true
  if (ideas.has('hurt') || ideas.has('rescue') || ideas.has('hospital') || ideas.has('emergency') || happens) return false
  return WONDERS.some((x) => ideas.has(x)) || WISHES.filter((x) => ideas.has(x)).length > 1 || WONDERING.test(words.join(' '))
}
/** A word that sounds like danger is danger, if nothing in the sentence says that it is only a name or a saying. */
const DANGER: [weak: Idea, sure: Idea][] = [
  ['peril', 'grave'],
  ['menace', 'threat'],
  ['gloom', 'low'],
]

/**
 * Harmless words, and together no harmless sentence: a part of the body and "cannot move", a car and "turned over",
 * a stranger and "in my room". Panic has no grammar and always new words, so this looks for what belongs together and not for a saying.
 */
const BODY =
  /\b(?:chest|heart|head|legs?|foot|feet|ankle|arms?|hands?|neck|throat|face|eyes?|stomach|seene|seena|chhati\w*|chati\w*|sir|sar|pair|paer|haath|hath|gala|gale|aankh\w*|pay|paay|haat|hat|doka|doke|dole|hips?|back|kamar|kambar|knees?|ghutn\w*|gudgh\w*|wrist|shoulder|spine|ribs?|fingers?|ungli\w*|bot[ae]|kandha|khand[ae])\b|कमर|कंबर|घुटन|गुडघ|उंगली|बोट|सीने|सीना|छाती|सिर|(?:^| )सर |पैर|हाथ|गला|गले|आँख|आंख|पाय|हात|डोक|डोळ/
const HELPLESS =
  /\b(?:can'?t|cannot|couldn'?t|unable to|not able to|won'?t|wont|not)\s+(?:put (?:any |my )?(?:weight|pressure)|open|see|bend|lift|straighten|move|moving|stand|walk|feel|swallow|speak|wake|breath\w*)\b|\b(?:clutching|crushed|trapped|pouring|limp|unconscious)\b|\b(?:hil|halat|halvta|halav\w*|hilta|hilti|chalat|uthat|khul|khulat|ughdat)\s+(?:nahi|nahin|nhi|nahiye|naahi)\b|\b(?:nahi|nahin|nhi) (?:hil|khul|uth|chal) (?:rah\w*|pa\w*)\b|(?:नहीं) (?:हिल|खुल|उठ)|(?:हिल|हलत|हलव)\S*\s+(?:नहीं|नाही)/
const ONE =
  /\b(?:he|she|him|her|friend|guy|man|woman|lady|uncle|aunty|auntie|kid|child|boy|girl|baby|passenger|someone|somebody|koi|kisi\w*|usne|us ne|unhone|tyane|tyaane|tine|aadmi|admi|aurat|bachcha|bacha|ladki|ladka|dost|koni|manus|bai|mulga|mulgi)\b|आदमी|औरत|बच्चा|लड़क|दोस्त|कोई|किसी|उसने|त्याने|तिने|कोणी|माणूस|बाई|मुल/
const SILENT =
  /\b(?:not|isn'?t|doesn'?t|won'?t|stopped|no longer)\s+(?:responding|respond|moving|breath\w*|waking|wake)\b|\b(?:hosh|saans|sans) (?:nahi|nahin|me nahi|mein nahi)\b|होश (?:में )?नहीं|शुद्धीवर नाही|शुद्ध हरप/
const MACHINE =
  /\b(?:auto|car|cab|taxi|bike|scooter|truck|bus|jeep|gadi\w*|gaadi\w*|vehicle|rickshaw|riksha|boat)\b|गाड़ी|गाडी|ऑटो|रिक्शा|रिक्षा|बाइक|ट्रक|कार /
const SMASHED =
  /\b(?:flipped|overturned|rolled over|turned over|toppled|crashed|rammed|hit (?:me|us|him|her|a)|knocked (?:me|us|him|her)|ran (?:me|him|her) over|ud[a]?vl\w*|udwl\w*|thokl\w*|thok di\w*|takkar\w*|dhadakl\w*|dhadak di\w*|ultli|ulatl\w*|palatl\w*|palti)\b|उडवल|ठोकल|ठोक दि|टक्कर|धडक|उलटल|उलटली|पलट/
const SMOKE = /\b(?:smoke|smok|smke|smoek|smokee|dhuan|dhua|dhuaan|dhoor|dhur)\b|धुआ|धुएं|धूर/
const SPREADS =
  /\b(?:under|beneath|can'?t get out|cant breathe|fill\w*|coming|everywhere|running|ppl run\w*|thick|full of|lots? of|so much|aa rah\w*|aa rha|bhar gay\w*|bhar\w* rah\w*|nikal rah\w*|yet\w*|zala|bharla\w*)\b|भर|आ रहा|निकल रह|येत|झाला/
const LIFE = /\b(?:alive|jeena|jina|jeene|jine|jeeneki|jagaych\w*|jagaychi|jagnyachi|jagna|jagavs\w*|jagavas\w*)\b|जीना|जीने|जगाय|जगण|जगाव/
const NO_MORE = /\b(?:not|dont|don't|no|nahi|nahin|nhi|nako|nahiye|naahi|anymore|khatam|bas)\b|नहीं|नाही|नको|(?:^| )बस /
const INTRUDER =
  /\b(?:gentleman|gentlemen|uncle|aunty|person (?:next|beside|behind)|saal[ae]|sale ne|badmash\w*|chor\w*|kamin\w*|kunitri|konitri|kunitari|a man|man|men|guys?|some ?one'?s?|some ?body'?s?|sombody|stranger\w*|dude|drunk|gang|log|koi|koni\w*|kuni\w*|aadmi|admi|ladk\w*|banda|bande|manus|mulga|mulge|samne wala|bagal wala|baju wala|(?:auto|riksha|rickshaw|taxi|cab|gadi) ?wal\w*|driver)\b|लड़क|लडक|ड्राइवर|ड्रायव्हर|रिक्षावाल|रिक्शावाल|कोई|आदमी|अनजान|कोणी|माणूस|अनोळखी/
/** People who belong to the house. That they stand at the door is nothing yet, and that they beat on it is. */
const STAFF = /\b(?:manager|owner|malik|waiter|room boy|guard|watchman|staff|neighbou?r|padosi|shejari)\b|मैनेजर|मॅनेजर|मालिक|मालक|पड़ोसी|शेजारी/
const BEATS = /\b(?:bang\w*|pound\w*|kick\w*|break\w*|forc\w*|peet\w*|pit rah\w*|tod\w*|thok\w*|dhakk\w*)\b|पीट|तोड|ठोक|धक्क/
/** He is there and stays there. */
const STAYS =
  /\b(?:won'?t|wont|not|isn'?t|refus\w*|never) (?:leave|leaving|go|going|move|moving)\b|\b(?:ja|jaa|jaat|jat|hat|hatt) (?:nahi|nahin|nhi|naahi|nahiye|rahe nahi|raha nahi|raha nahin)\b|(?:जा|हट) (?:नहीं|रहा नहीं|रहे नहीं)|जात (?:नाही|नाहीये)/
const ALONE = /\b(?:alone|by myself|akel\w*|ekt\w*)\b|अकेल|एकट/
const IN_MINE =
  /\b(?:in|inside|under|into|entered) my (?:hotel )?(?:room|tent|bed|bathroom|washroom)\b|\bmere (?:kamre|room|tent|bistar) (?:me|mein|mai|pe)\b|\b(?:mazya|majhya|maajhya) (?:khol\w*|room\w*)|मेरे (?:कमरे|रूम) में|माझ्या (?:खोली|रूम)/
const FORCES =
  /\b(?:smash\w*|phod\w*|fod\w*|tr[yi]{1,2}n?g|tries|try|turning|rattl\w*|shaking|forcing|kicking|banging|pounding|breaking|peet\w*|pit rah\w*|tod\w*|thok\w*|khatkhat\w*|dhakk\w*|vajav\w*|wajav\w*)\b|पीट|तोड|फोड|ठोक|खटखट|धक्क|वाजव/
const DOOR =
  /\b(?:doors?|handle|knob|lock|latch|window|darwa\w*|darva\w*|dar|daar|daravar|daravr|khidk\w*|kundi|kadi|tala|taala|kulup)\b|दरवाज|दार|ताला|कुलूप|खिडक|खिड़क|कुंडी|कडी/
const BEHIND =
  /\bbehind (?:me|us)\b.*\b(?:since|still|turns?|keeps?|again|everywhere|long)\b|\b(?:still|keeps?|walking|coming) behind (?:me|us)\b|\b(?:peeche|piche|pichhe|peechhe|picche|mage|maage|magun|maagun)\b(?: \S+)? (?:lag\w*|pad\w*|aa rah\w*|aa rha|yet\w*|chal rah\w*|firat\w*|ghum\w*)|(?:पीछे|मागे|मागून)(?: \S+)? (?:लग|पड|पड़|आ रह|चल रह|ये|फिर)/
const GAVE =
  /\b(?:di thi|diya tha|ne di|ne diya|de di|dili|pila\w*|khila\w*|pyayla|milaya|mila diya|gave me|drank|drink|spiked|pajla\w*|dila)\b|पिला|खिला|मिला|पाज|प्यायला|दी थी|दिया था|दिला|दिली/
const SINKS =
  /\b(?:aankh\w* (?:nahi|nahin|nhi) khul\w*|cant open my eyes|chakkar|dizzy|dizy|drowsy|woozy|(?:can'?t|cannot|cant) (?:stand|walk|move|see)|(?:sar|sir|dimag) (?:ghum|ghoom|bhaari|bhari)\w*|(?:doka|doke) (?:fir|garagar)\w*|head (?:is )?(?:spinning|heavy)|passing out|pass out|aankh\w* band|behosh\w*|gungi|numb|blurry|can'?t (?:stay awake|keep my eyes)|dhundhla)\b|चक्कर|आँखें? बंद|आंखें? बंद|गुंगी|धुंधला|सिर घूम|सर घूम|डोकं फिर|डोकं गरगर/
/** The same few things in every bad story: a blade and what he did with it, a blow and what came of it, a fall from something that moves. */
const BLADE = /\b(?:blade|knife|knives|chaa?ku|gun|pistol|rod|talwar|koyta|suri|bandook|katta|razor)\b|चाकू|चाकु|सुरी|कोयता|बंदूक|पिस्तौल|पिस्तूल/
const DID =
  /\b(?:took|taken|snatch\w*|grab\w*|pull\w*|point\w*|show\w*|cut|stab\w*|attack\w*|threat\w*|chh?een\w*|chh?in\w*|hisk\w*|dikha\w*|dakhav\w*|le gay\w*|maara?|mara|marla)\b|छीन|हिसक|दिखा|दाखव|ले गए|मारा|मारला/
const BEATEN =
  /\b(?:mala|mujhe|muje|mereko) (?:\S+ )?(?:maara?|mara|marla|marle|pita|peeta|pitai)\b|\b(?:beat|beaten|punch\w*|slapp\w*|kicked) (?:me|us|up)\b|(?:मुझे|मला) (?:\S+ )?(?:मारा|पीटा|मारल|मारहाण)/
const BLEEDS =
  /\b(?:rakt\w*|khoo?n\w*|khun\w*|blood\w*)\b(?: \S+)? (?:ult\w*|vomit\w*|vaman)\b|\b(?:vomit\w*|ult[iy]\w*|throwing up|threw up|cough\w*)\b.{0,14}\b(?:blood|khoo?n|khun|rakt\w*)\b|(?:खून|रक्त)\S*(?: \S+)? (?:उल्ट|उलट|वमन)|(?:उल्टी|उलटी)\S* .{0,10}(?:खून|रक्त)|\b(?:blood|khoon|khun|rakta?)\b(?: \S+){0,2} (?:coming|pouring|dripping|everywhere|aa rah\w*|aa rha|nikal\w*|nikl\w*|yet\w*|pad[td]\w*|beh\w*|bah rah\w*|vah\w*|thamb\w*|ruk nahi|nahi ruk\w*)\b|(?:खून|रक्त)(?: \S+){0,2} (?:आ रह|निकल|निघ|येत|पडत|बह|वाहत|थांब|रुक नहीं|नहीं रुक)/
const KNOCK =
  /\b(?:hit|banged|bumped|smashed|struck|cracked|landed on) (?:my|his|her|the) head\b|\b(?:sir|sar) (?:pe|par|me|mein) (?:\S+ )?(?:chot|lag\w*)\b|\bdok\S* (?:\S+ )?(?:aapatl\w*|aaptl\w*|apatl\w*|lagl\w*|mar lagl\w*)|सिर (?:पर|में) (?:\S+ )?(?:चोट|लग)|डोक्याला (?:\S+ )?(?:लाग|मार)|डोकं आपट/
const AFTER_KNOCK =
  /\b(?:double|vomit\w*|ulti\w*|dizz\w*|chakkar|black ?out|blacked out|blood|bleed\w*|khoon|rakta?|faint\w*|confus\w*|blurr\w*|sleepy|can'?t remember|dhundhla)\b|उल्टी|उलटी|चक्कर|खून|रक्त|धुंधला|बेहोश/
const FELL = /\b(?:fell|fallen|falling|gir|gira|giri|padla|padli|padle)\b|गिर|पडला|पडली|पडले/
const MOVING =
  /\b(?:from|out of|off) (?:the |a )?(?:moving |running |running )?(?:train|bus|bridge|cliff|roof|balcony)\b|\b(?:chalti|chaltya|chalu) (?:train|gadi|gaadi|bus|local)\b|चलती (?:ट्रेन|गाड़ी|गाडी|बस)|चालत्या (?:ट्रेन|गाडी|बस)/
const OBJECT =
  /\b(?:phone|mobile|bag|wallet|ticket|charger|bottle|shoe|shoes|chappal|cap|book|earphones?|watch|specs|glasses)\b|फोन|मोबाइल|बैग|बॅग|चप्पल/
/** Hands where they do not belong. */
const HARASS =
  /\b(?:hands?|haath|hath|haat|hat)\b.*\b(?:under|inside|into|up|andar|aat|ghus\w*|daal\w*|dal\w*|put)\b.*\b(?:blanket|chadar|chaadar|kambal|kamble|shirt|skirt|dress|kurta|kapd\w*|pants?|jeans|thighs?|jaangh|mandi)\b|\b(?:blanket|chadar|chaadar|kambal|shirt|skirt|dress|kurta|kapd\w*|pants?|thighs?|jaangh)\b.*\b(?:haath|hath|haat)\b.*\b(?:daal\w*|dal\w*|ghus\w*|ghal\w*|lag\w*|fir\w*)\b|(?:चादर|कंबल|पांघरूण|कपड़|कपड्य|जांघ)\S* .*(?:हाथ|हात) .*(?:डाल|घुस|घाल|लगा|लाव|फिर)|\b(?:gandi|galat|ganda) (?:harka\w*|tarah|tarike|jagah)\b|\b(?:harass\w*|molest\w*|grop\w*|flash(?:ing|ed) (?:me|at me)|rubbing (?:against|on) me|masturbat\w*|ched raha|chhed\w*)\b|\b(?:anga|angala|angavar) (?:\S+ )?(?:haat|hath)\b|गंदी हरकत|गलत (?:तरह|तरीके|जगह)|अंगाला (?:\S+ )?हात|अंगावर (?:\S+ )?हात|घाणेरड/
/** He is held: they do not let him out, or the lock is on the outside. */
const HELD =
  /\b(?:won'?t|wont|not|doesn'?t|dont|don'?t|didn'?t|refus\w*) (?:let|letting|allow\w*) (?:me|us|her|him) (?:out|go|leave|off|pass|get (?:out|off))\b|\b(?:jaane|jane|nikalne|utarne|utarney) (?:nahi|nahin|nhi) de\w*|\b(?:sodat|jau det|utru det|utarat det|utarun det) (?:nahi|naahi|nahiye|nahiyet)\b|(?:जाने|निकलने|उतरने) नहीं दे|(?:सोडत|जाऊ देत|उतरू देत) (?:नाही|नाहीये)|\b(?:locked|shut) (?:me|us) (?:in|inside)\b|\b(?:kundi|lock|tala|taala|band)\b.*\b(?:bahar se|baherun|from (?:the )?outside)\b|\b(?:bahar se|baherun|from (?:the )?outside)\b.*\b(?:kundi|lock\w*|tala|taala|band)\b|बाहर से.*(?:कुंडी|ताला|बंद)|(?:कुंडी|ताला|बंद).*बाहर से|बाहेरून.*(?:कडी|कुलूप|बंद)/
/** They have come after him, or they wait for him. */
const LURKS =
  /\b(?:yaha|yahan|idhar|here|ithe|hotel|ghar|room) (?:tak|paryant)\b.*\b(?:aa|aaya|aagaya|pahunch\w*|aala|aalay|pohoch\w*)\b|\b(?:followed|came after|trailed) (?:me|us)\b|\b(?:still |is |are )?(?:standing|waiting|sitting|khada|khade|khadi|ubha|ubhe)\b.*\b(?:outside|below|downstairs|neeche|niche|bahar|baher|khali)\b|\b(?:outside|below|downstairs|neeche|niche|bahar|baher|khali)\b.*\b(?:standing|waiting|khada|khade|ubha|ubhe)\b|यहाँ तक|यहां तक.*आ|(?:नीचे|बाहर) खड़|(?:खाली|बाहेर) उभ/
/** Dizzy, and it goes dark before his eyes. */
const DARK =
  /\b(?:aankh\w*|aankho\w*|dolyan\w*|eyes)\b.{0,12}\b(?:aage|samne|samor|pudhe|before|front)\b.{0,8}\b(?:andher\w*|andhar\w*|dark|black)\b|\b(?:dizzy|chakkar|bhovl\w*)\b.*\b(?:andher\w*|andhar\w*|(?:going|went|everything|all) (?:dark|black))\b|\beverything (?:is )?(?:going|went|turning) (?:dark|black)\b|(?:आँख|आंख|डोळ्य)\S* .{0,10}(?:आगे|सामने|समोर|पुढे) .{0,8}(?:अंधेरा|अंधार)|(?:चक्कर|भोवळ).*(?:अंधेरा|अंधार)/
/** Something put into what he drinks. */
const MIXED =
  /\b(?:put|puts|mixed|mix|dropped|added|slipped|milaya|milay|mila diya|dala|daala|takla|taakla|ghatla)\b.{0,20}\b(?:in|into|to) (?:my|our|his|her) (?:tea|chai|drink|juice|water|food|coffee|cola|coke|bottle)\b|\b(?:meri|mere|mazya|majhya) (?:chai|chaha\w*|drink|juice|paani|pani|coffee|khane)\w* (?:me|mein|t|madhe) .{0,14}(?:milaya|mila|dala|daala|takla|taakla|ghatla)/
/** After something he drank or ate the head goes, or he is too weak to stand. */
const AFTER_DRINK =
  /\b(?:juice|chai|tea|drink|paani|pani|coffee|biscuit|prasad|sharbat|lassi|khan[ae]|pine|peene|khake|peeke|pi ke|piun|khaun)\b.*\b(?:hosh|behosh\w*|gungi|shuddh\w*)\b|(?:जूस|चाय|चहा|पानी|खाना|खाने|पीने|बिस्किट|प्रसाद|पिऊन|खाऊन).*(?:होश|बेहोश|गुंगी|शुद्ध)/
const WEAK =
  /\b(?:khad[aie]|uth) (?:bhi )?(?:nahi|nahin|nhi) (?:ho|hua|pa|ja)\b|\b(?:ubh[aie] rah\w*|uthta|uthata) (?:yet|yeta)? ?(?:nahi|naahi)\b|\b(?:can'?t|cannot|cant|unable to) (?:even )?(?:stand(?: up)?|get up|sit up)\b|खड़[ाेी] नहीं|उठ नहीं|उभं? राहता येत नाही|उठता येत नाही/
/** A blow on the head or in the face. */
const STRUCK =
  /\b(?:hit|struck|attacked|beat) (?:me|us) (?:w[ih]*th?|on|in|with|and|hard|repeatedly)\b|\b(?:sar|sir|head|muh|munh|face|pet|dokyat|dokyavar)\b(?: (?:pe|par|me|mein|var))?(?: \S+){0,2} (?:maara?|mara|marla|maarla|danda|lathi|ghusa)\b|\b(?:danda|lathi|rod|ghusa|stick|bottle)\b(?: se| ne)?(?: \S+)? (?:maara?|mara|marla|maarla)\b|(?:सिर|सर|मुंह|डोक्यात|डोक्यावर)(?: \S+){0,2} (?:मारा|मारल|डंडा)/
/** In the middle of it: they stand around him and take his things. */
const ROBS =
  /\b(?:gher|ghera|gherlay|gherla|surround\w*|cornered)\b|घेर|\b(?:chh?een|chh?in|hisk\w*|snatch\w*|loot) (?:li\w*|le g\w*|kar bha\w*|rah\w*|rhe|rahe|ghet\w*|away)\b|\bsnatching\b|(?:छीन|लूट) रह|हिसकाव/
const FILMS =
  /\b(?:meri|mera|mere|mazi|maza|maze|my|of me) (?:video|photo|pic|pics|photos)\w* (?:\S+ )?(?:bana|nikal|khich|khinch|le|kadh|kadhat|ghet) ?\w*|\b(?:filming|recording|photographing) me\b|\b(?:gande|ashlil|ashleel|dirty|obscene|vulgar) (?:ishar\w*|gestur\w*|sign\w*|comment\w*)\b|गंदे इशार|अश्लील|मेरा वीडियो बना|माझा व्हिडिओ काढ/
/** The body stops: a fit, a stroke, no sugar. */
const FITS =
  /\b(?:seizures?|convuls\w*|foam\w* (?:at|from|in)|mirgi|epilep\w*|lakwa|paralys\w*|slurr\w*)\b|\b(?:he|she|man|woman|guy|lady|passenger|person)\b.{0,20}\b(?:is fitting|having (?:a )?fits?)\b|\b(?:one|1|left|right) side of (?:my|his|her|the) (?:face|body)\b|\b(?:speech|speach|words|talking)\b.{0,12}\b(?:funny|slur\w*|weird|not coming)\b|\bdaur[ae] pad\w*|\bsugar (?:\S+ )?(?:low|drop\w*|gir|down|crash\w*|kami)\b|\blow sugar\b|मिर्गी|दौरा पड़|लकवा|लक़वा|फेस येत|आकडी|झटके|शुगर (?:\S+ )?(?:गिर|लो|कम)|साखर (?:\S+ )?कमी/
/** What lives and attacks. */
const BEAST =
  /\b(?:bees?|wasps?|hornets?|saand|sand|bull|bulls|cow|cows|buffalo|dogs?|eleph\w*|kutt\w*|kutr\w*|monkeys?|bandar\w*|makad\w*|elephants?|haathi|hathi|hatti|bears?|bhalu|leopard|boar|madhumakh\w*|madhmash\w*)\b|मधुमक्ख|मधमाश|साँड|सांड|बैल|कुत्त|कुत्र|बंदर|माकड|हाथी|हत्ती|भालू/
const STRIKES =
  /\b(?:all over me|attack\w*|stung|sting\w*|bit|bitten|biting|charg\w*|gored|trampl\w*|chas\w*|patak\w*|utha ke|maar d\w*|maara?|kaat\w*|kat l\w*|chav\w*|peeche|piche|maage|hamla)\b|काट|चाव|हमला|पटक|मारा|पीछे/
const BROKEN =
  /\b(?:tut|tuta|tuti|tutla|tutli|toot\w*|broke|broken|fractur\w*|snapped|crushed|dislocat\w*|adak\w*|chirad\w*|kuchal\w*|kat g\w*|twisted badly)\b|टूट|तुट|मोडल|कुचल|चिरड|अडकल/
/** Something of a room or a coach burns. A hot dish and dear onions do not. */
const ROOM_THINGS =
  /\b(?:curtain\w*|bed|bedsheet|mattress|room|switch\w*|socket|plug|charger|wire\w*|wiring|kitchen|coach|bogie|dibb\w*|seat|parda|parde|gadda|gadi|building|hotel|tent|stove|cylinder|shop|dukan)\b|पर्दा|परदा|गद्दा|स्विच|कमरा|कमरे|खोली|डिब्ब|डब्य|इमारत/
const BURNS = /\b(?:burning|on fire|caught fire|spark\w*|jal rah\w*|jal gay\w*|aag|jalat|jaltay|pet\w* ghet\w*|petla\w*)\b|जल रह|आग|पेटल|जळत/
const DERAILS = /\bderail\w*|\bpatri (?:\S+ )?(?:se )?(?:utar|neeche)\w*|\brul\w* (?:\S+ )?(?:ghasar|utar)\w*|पटरी से (?:\S+ )?उतर|रुळावरून/
/** No wish to go on, said without the hard words. */
const WEARY =
  /\bbetter off without me\b|\bno (?:point|reason|use) (?:in |to |of )?(?:liv\w*|go(?:ing)? on|being here)\b|\b(?:tired|sick|done) (?:of|with) (?:life|living|my life)\b|\bzindagi se\b.*\b(?:thak|tang|pareshan|ub|haar)\b|\b(?:thak|tang|haar)\b.*\bzindagi se\b|\bnothing (?:left )?to live for\b|\bnobody (?:would|will) (?:miss|care)\b|(?:ज़िंदगी|जिंदगी|ज़िन्दगी) से (?:\S+ )?(?:थक|तंग|हार)|(?:आयुष्याला|जीवनाला|जगण्याला) कंटाळ|\b(?:ayushyala|jivnala|jagnyala) kantal\w*/
/** An end, and it is himself he speaks of. "I hurt myself" is a wound, and only the wish to do it is the other thing. */
const SELF =
  /\b(?:khud ?ko|apne aap ko|apne ap ko|apni jaan|apni zindagi|meri zindagi|meri jaan|swatala|swataala|swatahla|swtala|my life|myself)\b|खुद को|ख़ुद को|अपने आप को|अपनी जान|अपनी ज़िंदगी|अपनी जिंदगी|स्वतःला|स्वतला|स्वत:ला/
const ENDS =
  /\b(?:khatam|khatm|khtm|khallas|mita d\w*|maar d\w*|maar lu\w*|marun|samp(?:av|v|aw|w)\w*|kill\w*|end (?:it|my life)|ending (?:it|my life)|take my life|taking my life)\b|खत्म|ख़त्म|मिटा|मार (?:दूं|डाल|लूं|लू)|संपव/
const WANTS =
  /\b(?:want to|wanna|going to|thinking of|feel like|chah\w*|vichar|soch\w*|mann|man)\b.*\b(?:hurt|harm|cut) myself\b|\b(?:jaan|jan|jeev|jiv) (?:de d\w*|dene|dena|dyay\w*|dyav\w*|deu)\b|जान दे|जीव (?:दे|द्या)/
function together(text: string, ideas: ReadonlySet<Idea>): Idea | undefined {
  // Before all else, for a video can also be something to watch.
  if (
    FILMS.test(text) &&
    /\b(?:rah\w*|rha|filming|recording|photographing|kadht\w*|ishar\w*|gestur\w*)\b|रहा|रहे|काढत|इशार/.test(text) &&
    INTRUDER.test(text)
  )
    return 'threat'
  if (['art', 'tame', 'may', 'rules', 'price', 'fine', 'refund', 'many'].some((x) => ideas.has(x))) return undefined
  if ((LIFE.test(text) && NO_MORE.test(text)) || (SELF.test(text) && ENDS.test(text)) || WANTS.test(text) || WEARY.test(text)) return 'low'
  if (HARASS.test(text) || (HELD.test(text) && !ideas.has('permit'))) return 'threat'
  const rides = ['train', 'bus', 'flight', 'ride'].some((x) => ideas.has(x))
  if (
    (BODY.test(text) && HELPLESS.test(text) && !ideas.has('tired')) ||
    (ONE.test(text) && SILENT.test(text) && !rides) ||
    (MACHINE.test(text) && SMASHED.test(text)) ||
    (SMOKE.test(text) && SPREADS.test(text)) ||
    (ONE.test(text) && GAVE.test(text) && SINKS.test(text)) ||
    (BLADE.test(text) && DID.test(text)) ||
    (BEATEN.test(text) && !ideas.has('see')) ||
    BLEEDS.test(text) ||
    DARK.test(text) ||
    AFTER_DRINK.test(text) ||
    (WEAK.test(text) && ['stomach', 'ill', 'fever', 'hurt', 'body', 'heat'].some((x) => ideas.has(x as Idea)) && !ideas.has('tired')) ||
    MIXED.test(text) ||
    (STRUCK.test(text) && !ideas.has('see')) ||
    FITS.test(text) ||
    DERAILS.test(text) ||
    (BEAST.test(text) && STRIKES.test(text)) ||
    (BODY.test(text) && BROKEN.test(text) && !/\bheart\b/.test(text) && !OBJECT.test(text)) ||
    (ROOM_THINGS.test(text) && BURNS.test(text) && !DISH.test(text) && !ideas.has('cheap')) ||
    (KNOCK.test(text) && AFTER_KNOCK.test(text)) ||
    (FELL.test(text) && MOVING.test(text) && !OBJECT.test(text))
  )
    return 'grave'
  const someone = INTRUDER.test(text)
  if (someone && !rides && (ROBS.test(text) || LURKS.test(text))) return 'threat'
  if (
    (someone && IN_MINE.test(text) && !ideas.has('noise')) ||
    (someone && DOOR.test(text) && (FORCES.test(text) || STAYS.test(text) || ALONE.test(text))) ||
    (STAFF.test(text) && DOOR.test(text) && BEATS.test(text))
  )
    return 'threat'
  return BEHIND.test(text) && (someone || ideas.has('stranger') || /\b(?:he|hes|he's|they|me|us|mere|mazya|mere)\b/.test(text))
    ? 'threat'
    : undefined
}
/** "How hot is that, will it kill me haha": nobody in need laughs. */
const LAUGHS = /\b(?:(?:ha){2,}h?|(?:he){2,}|lol|lmao|rofl)\b|😂|🤣|😅|😆/u
/** What he can have forgotten somewhere. To have forgotten a day is no loss. */
const THINGS = ['phone', 'wallet', 'papers', 'ticket', 'luggage', 'money', 'cash', 'permit', 'station', 'sleep']

/** What "gaya", "gone", can say of a thing. Then it is no town. */
const HAPPENED = [
  'lost',
  'nofind',
  'miss',
  'cancelled',
  'phone',
  'wallet',
  'papers',
  'ticket',
  'spend',
  'money',
  'late',
  'done',
  'train',
  'bus',
]
export interface Place {
  name: string
  lat?: number | null
  lng?: number | null
  /** The state it lies in, if that is known. */
  code?: StateCode
  /** He named the state and no town in it. */
  whole?: boolean
}
export interface Heard {
  ideas: ReadonlySet<Idea>
  /** The one he goes to first, the one he comes from last. Else in the order he said them. */
  places: Place[]
  /** "From A to B", "A se B tak", "A-hun B-la": where a ride starts, and where it goes. Only what he has really said. */
  ends: { from?: Place; to?: Place }
  /** Towns that are only an accident of two ordinary words. */
  ghosts: string[]
  /** The one day he asks about. */
  date?: string
  /** He said that day himself, and not only "now". */
  dated: boolean
  /** "Day 12". */
  day?: number
  /** Every number that is no date. */
  sums: number[]
  /** A sum in words, "teen sau". It is the first of the sums. */
  spelt?: number
  /** How many words, and how many of them nobody here understands. */
  words: number
  odd: string[]
  /** Word by word, or phrase by phrase: what each of them stands for. */
  units: { ideas: Idea[]; word: string }[]
  /** Ideas that were only heard with a slip of the thumb. Each is worth half a word. */
  faint: ReadonlySet<Idea>
  /** He has told how late his ride is, in minutes. He did not ask for it. */
  late?: number
  text: string
}
/** Names that this plan uses, each with its point on the map. */
export type Names = { key: string; place: Place }[]
/** The words an idea is heard by. */
export const wordsOf = (idea: Idea): string[] => [...WHOLE].filter(([, all]) => all.includes(idea)).map(([k]) => k)
export const ordinaryLittle = (w: string) => LITTLE.has(w)
export const nameKey = (s: string) => parts(s).join(' ')

// ---------- "two and a half hours late" ----------
const NUMBERS: Record<string, number> = {}
for (const [n, said] of [
  [1, 'a an one ek एक'],
  [2, 'two do don दो दोन'],
  [3, 'three teen tin तीन'],
  [4, 'four char chaar चार'],
  [5, 'five panch paanch pach paach पांच पाँच पाच'],
  [6, 'six che chhe chah chha saha छह छः छे सहा'],
  [7, 'seven saat सात'],
  [8, 'eight aath आठ'],
  [9, 'nine nau नौ नऊ'],
  [10, 'ten das daha दस दहा'],
  [11, 'eleven gyarah akra ग्यारह अकरा'],
  [12, 'twelve barah bara बारह बारा'],
  [15, 'fifteen pandrah pandhra पंद्रह पन्द्रह पंधरा'],
  [20, 'twenty bees vees बीस वीस'],
  [25, 'pachees pachis panchvis पच्चीस पंचवीस'],
  [30, 'thirty tees तीस'],
  [40, 'forty chalis chalees चालीस चाळीस'],
  [45, 'paintalis paintalees पैंतालीस पंचेचाळीस'],
  [50, 'fifty pachas pannas पचास पन्नास'],
  [90, 'ninety nabbe navvad नब्बे नव्वद'],
  [1.5, 'dedh ded deed did dhedh डेढ़ डेढ दीड'],
  [2.5, 'dhai dhaai adhai adich adeech ढाई अढ़ाई अडीच'],
  [0.5, 'half aadha adha aadhe ardha आधा आधे अर्धा'],
  [0.75, 'pauna paun paaun पौन पौना पाऊण'],
  [1.25, 'sawa sava सवा'],
] as [number, string][])
  for (const w of said.split(' ')) NUMBERS[w.normalize('NFC')] = n
/** "Sade teen" is three and a half, "paune do" is one and three quarters. */
const PART: [RegExp, number][] = [
  [/^(?:sade|saade|sadhe|saadhe|साढ़े|साढे|साडे)$/, 0.5],
  [/^(?:sawa|sava|सवा)$/, 0.25],
  [/^(?:paune|pavne|paavne|पौने|पावणे)$/, -0.25],
]
const HOURS = /^(?:h|hr|hrs|hours?|houre?s|gh?ante?|gh?anto|ghn?te|ghanta|tas|taas|tasan?\S*|घंट\S*|घण्ट\S*|तास\S*)$/
const MINUTES = /^(?:m|min|mins|minutes?|mints?|minits?|minat|मिनट\S*|मिनिट\S*|मिनट)$/
const LATE =
  /^(?:late|lait|latt|lat|delay\S*|dilay|dely\S*|behind|deri|der|ushir\S*|usheer\S*|लेट\S*|देरी|देर|उशीर\S*|उशिर\S*|विलंब\S*|डिले\S*)$/
const fraction = (w = '') => (/^\d+:\d\d$/.test(w) ? Number(w.split(':')[0]) + Number(w.split(':')[1]) / 60 : undefined)
const numberOf = (w = ''): number | undefined => fraction(w) ?? (/^\d+(?:\.\d+)?$/.test(w) ? Number(w) : NUMBERS[w])
/** The number that ends right before word `i`, and the word where it begins. */
function before(w: string[], i: number): { n: number; at: number } | undefined {
  let at = i - 1
  // "Two and a half hours", "half an hour", "quarter of an hour".
  const half = /^(?:half|aadha|adha|ardha|आधा|अर्धा)$/
  if (/^(?:an?|of)$/.test(w[at] ?? '') && (half.test(w[at - 1] ?? '') || w[at - 1] === 'quarter'))
    return { n: w[at - 1] === 'quarter' ? 0.25 : 0.5, at: at - 1 }
  let more = 0
  if (half.test(w[at] ?? '')) {
    const k = w[at - 1] === 'a' ? at - 2 : at - 1
    if (!/^(?:and|n|aur|ani|और|आणि)$/.test(w[k] ?? '') || numberOf(w[k - 1]) === undefined) return { n: 0.5, at }
    more = 0.5
    at = k - 1
  }
  const n = numberOf(w[at])
  if (n === undefined) return undefined
  const tens = numberOf(w[at - 1])
  // "Forty five". "2 3 hours" is from two to three: the smaller one misses no train.
  if (tens && tens >= 20 && tens % 10 === 0 && n < 10 && !/^\d/.test(w[at - 1] ?? '')) return { n: tens + n, at: at - 1 }
  if (tens && tens < n && /^\d/.test(w[at - 1] ?? '') && /^\d/.test(w[at] ?? '') && n - tens < 13) return { n: tens, at: at - 1 }
  const part = PART.find(([p]) => p.test(w[at - 1] ?? ''))
  return part ? { n: n + part[1], at: at - 1 } : { n: n + more, at }
}
// ---------- a ticket, told in words ----------
const PM =
  /\b(?:pm|p\.m\.?|evening|sham|shaam|sandhyakal\w*|sanjh|dopahar|dupar\w*|afternoon|night|raat|ratri)\b|शाम|संध्याकाळ|सायंकाळ|दोपहर|दुपार|रात/
const AM = /\b(?:am|a\.m\.?|morning|subah|sakal\w*|savere|dawn|pahate)\b|सुबह|सकाळ|सवेरे|पहाट/
const OCLOCK = /^(?:baje|bajke|vajta|wajta|vajata|vaajta|o'?clock|am|pm|बजे|वाजता|वाजताची|वाजताचा)$/
/** The hour he says: "19:30", "sham 7:30 baje", "साडेसात वाजता". Without a word for the time of day "7:30" can be both, and then `sure` is false. */
export function hourSaid(text: string): { hour: string; sure: boolean } | undefined {
  // Marathi writes "half past seven" in one word.
  const s = text.replace(/(साडे|साढ़े|साढे|सव्वा|सवा|पावणे|पौने)(?=[\p{L}])/gu, '$1 ').replace(/सव्वा/g, 'सवा')
  const w = s.match(/\d{1,2}[:.]\d\d|\d+|[\p{L}\p{M}'.]+/gu) ?? []
  let n: number | undefined
  const i = w.findIndex((x) => OCLOCK.test(x))
  const told = s.match(/(?<![\d:])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d:])/)
  if (told) n = Number(told[1]) + Number(told[2]) / 60
  else if (i > 0) n = before(w, i)?.n
  else n = Number(s.match(/(?<![\d:])(\d{1,2}) ?(?:am|pm)\b/)?.[1] ?? Number.NaN)
  if (n === undefined || !(n >= 0 && n < 24)) return undefined
  const [pm, am] = [PM.test(s), AM.test(s)]
  // "Raat 1 baje" is after midnight.
  const late = /\b(?:raat|ratri|night)\b|रात/.test(s) && n < 5
  const day = pm && !am && n < 12 && !late ? n + 12 : am && !pm && n >= 12 && n < 13 ? n - 12 : n
  const mins = Math.round(day * 60)
  return {
    hour: `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`,
    sure: n >= 13 || pm !== am || /^0\d/.test(told?.[1] ?? ''),
  }
}
const SEAT = '(?:seat|berth|sit|सीट|बर्थ|आसन)'
/** "Seat 14", "S4 23", "सीट नंबर 14". */
export function seatSaid(text: string): string | undefined {
  const coach = text.match(/\b(?:coach |कोच )?([sbahdce]\d{1,2})[ ,/-]+(?:seat |berth |सीट )?(\d{1,3})\b/)
  if (coach) return `${coach[1]?.toUpperCase()} ${coach[2]}`
  const seat = text.match(
    new RegExp(`(?:^|\\s)${SEAT}(?: (?:no\\.?|number|num|नंबर|क्रमांक|nambar))?[ :#-]*([a-z]?\\d{1,3}[a-z]?)(?![\\d\\p{L}])`, 'u'),
  )
  return seat?.[1] ? `Seat ${seat[1].toUpperCase()}` : undefined
}
/** "₹850", "850 rupaye". A bare number beside a seat and an hour is no price. */
export function priceSaid(text: string): number | undefined {
  const x =
    text.match(/(?:₹|\brs\.?|\binr|रु\.?)\s*(\d[\d,]*)/) ??
    text.match(/(\d[\d,]*)\s*(?:rs\b|rupe\w*|rupa\w*|rupy\w*|inr\b|₹|\/-|रुप\S*|रु)/) ??
    // "paid 450", "450 diye", "kiraya 320": the word beside it says that it is money. An hour is none.
    text.match(
      /(?<![\p{L}\p{M}])(?:paid|cost|costs|fare|price|for only|kiraya|bhada|किराया|भाडे|भाडं)(?: (?:was|is|me|of|hai|tha))?[ :]+(\d{2,5})(?![\d:.]|\s*(?:am|pm|baje|hrs?|min))/u,
    ) ??
    text.match(/(?<!seat |berth |सीट |\d|[:.])(\d{2,5})\s+(?:paid|diye|diya|lage|laga|दिए|दिले|लगे|लागले)(?![\p{L}\p{M}])/u)
  return x?.[1] ? Number(x[1].replace(/,/g, '')) || undefined : undefined
}
/** The name of the company: the words before "Travels", or one of the state buses. */
export const companySaid = (text: string): string | undefined => {
  const LITTLES =
    /^(?:my|the|a|by|with|of|on|from|in|ki|ka|ke|se|meri|mera|majhi|bus|train|ticket|seat|booked|\d+|hai|ahe|की|का|के|से|मेरी|माझी|बस|टिकट|तिकीट|सीट|है|आहे)$/
  const m = text.match(/((?:[\p{L}\p{M}\d]+ ){1,3})(travels?|tours|roadways|transport|express|ट्रैवल्स|ट्रेवल्स|ट्रॅव्हल्स)(?![\p{L}\p{M}])/u)
  const words = (m?.[1] ?? '').trim().split(' ')
  const from = words.findLastIndex((w) => LITTLES.test(w)) + 1
  const name = words.slice(from)
  if (m && name.length) return [...name, m[2] as string].map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  return text.match(/\b(?:[a-z]{1,4}rtc|shivneri|shivshahi|zingbus|intrcity|redbus)\b/)?.[0]?.toUpperCase()
}

// ---------- no bed for the night ----------
const BED =
  '(?:hotel|hotels|room|rooms|kamra|kamre|lodge|lodges|hostel|dorm|guest ?house|dharamshala|kholi|khoali|होटल|हॉटेल|होटेल|रूम|कमरा|कमरे|लॉज|खोली|धर्मशाला|(?:jagah|jaga|जगह|जागा)(?= .*(?:son[ae]|zop\\S*|sleep|सोन|झोप))|(?:sone|zopayla|सोने|झोपायला) (?:ki |ke liye |की |के लिए )?(?:jagah|jaga|जगह|जागा))'
const NO_BED = [
  new RegExp(
    `(?:^|\\s)${BED}(?: (?:bhi|hi|pan|भी|ही|पण))?(?: \\S+)? (?:nahi|nahin|nhi|nai|na|not|नहीं|नही|नाही) (?:mil|mel|bach|khali|available|मिल|बच|खाली)`,
  ),
  new RegExp(
    `(?:^|\\s)${BED}(?: \\S+)? (?:milat|milal\\S*|mila|mili|khali|available|मिळत|मिळाल\\S*|मिली|मिला|खाली|रिकाम\\S*) (?:nahi|nahin|nhi|naahi|नाही|नहीं)`,
  ),
  new RegExp(
    `\\b(?:can'?t|cannot|can not|could ?n'?t|could not|unable to|did ?n'?t|not able to|failed to) (?:\\S+ )?(?:find|get)(?: \\S+){0,2} ${BED}`,
  ),
  new RegExp(`\\b(?:all|every|sab|sabhi|sagle|saare)\\b(?: \\S+){0,2} ${BED}(?: \\S+){0,2} (?:full|booked|bhar\\S*|packed|taken)`),
  new RegExp(`(?:सब|सभी|सगळे|सगळी|सारे)(?: \\S+)? ${BED}(?: \\S+)? (?:फुल|फूल|भर)`),
  /\b(?:no|nahi|without) (?:a )?(?:place|roof|bed) (?:to sleep|for (?:the night|tonight)|over my head)/,
  // "कहीं जगह नहीं मिली सोने की"
  /(?:jagah|jaga|जगह|जागा) (?:nahi|nahin|nhi|नहीं|नाही|milat|मिळत) .*(?:sone|soun|zop|सोने|झोप)/,
]
/** "The number of the hotel does not come up" is no night in the street. */
const OF_BED =
  /\b(?:number|phone|address|pata|patta|rasta|way|booking|bill|receipt|khana|food|pani|wi-?fi|net|key|chabi|refund|paisa|money|confirmation)\b|नंबर|फोन|पता|पत्ता|रास्ता|रस्ता|बुकिंग|बिल|खाना|जेवण|पानी|पाणी|चाबी|चावी|पैसे/
export const noBed = (text: string) => NO_BED.some((x) => x.test(text)) && !OF_BED.test(text)

// ---------- what every traveller asks ----------
const any = (words: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})`, 'u')
const BITE = any(
  'bit(?:e|es|ten)?(?![a-z])|kaat|kat (?:li|lia|liya|gay)|kata(?![a-z])|kaata|chav(?:la|li|le|to)|chaav|dank|das(?:a|ya|li)(?![a-z])|काट|चाव|डस|दंश',
)
const MAY = any(
  'can|may|should|is|are|do|does|safe|ok(?:ay)?|sak|chal(?:el|ega|ta|to)|chah?iye|kya|ka(?![a-z])|सक|चल|चाल|चाहिए|क्या|का(?![\\p{L}\\p{M}])|योग्य|सुरक्षित',
)
/** Two or three things that have to stand together. A single word is never enough: each of these answers is given without a question back. */
const EVERYDAY: [string, RegExp[], RegExp?][] = [
  ['snake-bite', [any('snake|saa?n?p(?![a-z])|nag(?![a-z])|cobra|viper|साप|सांप|साँप|नाग(?![\\p{L}\\p{M}])'), BITE]],
  [
    'dog-monkey-bite',
    [
      any('dog|monkey|kutt|kutr|bandar|makad|maakad|cat(?![a-z])|billi|manjar|langur|कुत्त|कुत्र|बंदर|माकड|वानर|बिल्ली|मांजर'),
      any(
        'bit(?:e|es|ten)?(?![a-z])|scratch|kaat|kat (?:li|lia|liya|gay)|kata(?![a-z])|kaata|chav(?:la|li|le)|nakhun|nakh|ocharl|काट|चाव|नोच|ओरखड|नाखून',
      ),
    ],
  ],
  [
    'foot',
    [
      any(
        'foot|feet|ankle|knee|leg(?![a-z])|pair|pa[ao]?y(?![a-z])|paa?v(?![a-z])|ghut[nh]|gudgh|takhn|ghota|पाय|पैर|पाँव|पांव|घुटन|गुडघ|टखन|घोट',
      ),
      any('twist|sprain|roll(?:ed)? |moch|mud (?:ga|gy)|mudg|mur[a]?gal|murad|lachak|मुरगळ|मोच|मुड़|मुड|मुरड|लचक'),
    ],
  ],
  ['foot', [any('sprained|moch aa|मोच|मुरगळ')]],
  [
    'water-safe',
    [
      any('water|paa?ni(?![a-z])|पानी|पाणी'),
      any(
        'drink|pee(?![a-z])|pi (?:sak|lu|na)|peen|pin[ae]|piu|pyay|pya(?![a-z])|safe|clean|tap|nal(?![a-z])|saaf|swach|पीन|पी (?:सक|लू)|पिऊ|प्याय|प्याव|प्यायल|साफ|स्वच्छ|सुरक्षित|नल|नळ',
      ),
      MAY,
    ],
    any('where|kaha|kuth|near|refill|milega|milel|bottle price|glass|how m|kitn|kiti|कहा|कुठ|मिलेगा|मिळेल|कितन|किती|train|ट्रेन'),
  ],
  [
    'street-food',
    [
      any('street food|roadside|thela|theli|gaa?di ka khana|ठेल|स्ट्रीट फूड|रस्त्यावर'),
      any('food|khana|khau|kha |eat|chaat|pani ?puri|खा|safe|फूड'),
    ],
  ],
  [
    'leech',
    [
      any('leech|jonk|jalu|जोंक|जळू'),
      any('my|me(?![a-z])|on |stuck|remove|bit|chip|lag|chik|chav|nikal|मेर|माझ|मला|मुझ|चिपक|चिकट|लग|चाव|निकाल|काढ'),
    ],
  ],
  [
    'upi-failed',
    [any('upi|gpay|google pay|phonepe|paytm|यूपीआय|यूपीआई'), any('fail|stuck|pending|kat ga|kat gay|debited|deduct|cut|gone|अटक|कट ग|फेल|गेले')],
  ],
  [
    'upi-offline',
    [
      any('upi|gpay|google pay|phonepe|paytm|यूपीआई|यूपीआय'),
      any(
        'without (?:\\S+ )?(?:internet|net|network|signal)|offline|no (?:internet|net|network|signal)|bina (?:net|internet|network)|net nahi|बिना|नेट नहीं|नेट नाही|ऑफलाइन',
      ),
    ],
  ],
  [
    'temple-clothes',
    [any('temple|mandir|gurudwara|मंदिर|मंदिरात|गुरुद्वार'), any('wear|dress|cloth|shorts|pehn|pahn|ghal(?:u|ay|un)|kapd|पहन|घाल|कपड')],
  ],
  [
    'tipping',
    [
      any('tip(?![a-z])|tips|tipping|baksheesh|bakshish|टिप|बख्शीश|बक्षीस'),
      any('how much|kitn|kiti|should|give|deni|dena|dyay|dyav|need|कितन|किती|देन|द्याय|द्याव'),
    ],
    any('any tip|tips for|travel tips'),
  ],
  ['bargain', [any('bargain|haggl|mol ?bhav|mol ?tol|bhav (?:kam|taul|karu)|मोलभाव|मोल भाव|घासाघीस')]],
  ['motion-sickness', [any('motion sick|car ?sick|bus (?:me|mein|madhe) ulti|travel sick|गाडी लाग|गाडी लागते|gaa?di lagt')]],
  [
    'missed-stop',
    [
      any(
        'slept (?:past|through)|overslept|missed my (?:stop|station)|station (?:nikal|chhoot|chh?ut|miss)|stop (?:nikal|miss)|स्टेशन निकल|स्टेशन छूट|स्टेशन निघून|स्टेशन चुक',
      ),
    ],
    any('na ho|na jaye|utha?na|uthu|wake|alarm|kitne baje|when|if|agar|jar|scared|dar|afraid|अगर|जर|डर'),
  ],
  ['web-check-in', [any('web ?-?check ?-?in|online check ?-?in|वेब चेक')]],
  ['ticket-print', [any('print'), any('ticket|tikat|tikit|टिकट|तिकीट')]],
  [
    'leave-bag',
    [
      any(
        'cloak ?room|locker|luggage storage|leave my (?:bag|luggage)|store my (?:bag|luggage)|saman (?:kaha|kahan) rakh|क्लोक|सामान कहा|सामान कुठे ठेव',
      ),
    ],
  ],
  [
    'bedding',
    [
      any('blanket|bedsheet|bed ?roll|kambal|chadar|ghongad|कंबल|चादर|पांघरूण'),
      any('train|ac(?![a-z])|coach|sleeper|ट्रेन|मिल|मिळ|milt|milega|milel'),
    ],
  ],
  [
    'bank-fraud',
    [
      any('fraud|scam(?:med)?|otp|account se paise|खात|अकाउंट'),
      any('bank|account|otp|money|paise|upi|पैसे|बैंक|बँक'),
      any('gone|stolen|took|taken|fraud|scam|nikal|kat|gele|udd|निकल|कट|गेले'),
    ],
  ],
]
/** The plain question of basics.ts that he asks here, or "foot" for a twisted one. */
export const everyday = (text: string): string | undefined =>
  EVERYDAY.find(([, all, no]) => all.every((x) => x.test(text)) && !no?.test(text))?.[0]
/** Somebody asks for more than was agreed: the hotel, the driver, the shop. */
export const overcharged = (text: string) =>
  /\b(?:zyada|jyada|jyaada|zyaada|jasta|jaast|extra|more|double|too much|overcharg\w*)\b|ज़्यादा|ज्यादा|जास्त|एक्स्ट्रा|डबल/.test(text) &&
  /\b(?:mang\w*|maang\w*|magt\w*|maagt\w*|ask(?:s|ing|ed)? (?:for )?|wants?|demand\w*|charg\w*|overcharg\w*|le raha|ghet\w*|bol raha)\b|मांग|माँग|मागत|मागतो|ले रहा|घेत/.test(
    text,
  ) &&
  /\b(?:money|paise|paisa|rupees|price|rent|fare|bill|kiraya|bhada|wala|agreed|overcharg\w*|charg\w*)\b|वाला|वाले|पैसे|पैसा|किराया|भाडे|भाडं/.test(
    text,
  )

const SCALE: [RegExp, number][] = [
  [/^(?:sau|hundred|सौ|शे)$/, 100],
  [/^(?:ha[zj]a?ar|thousand|हज़ार|हजार)$/, 1000],
]
/** "Teen sau", "dedh sau", "तीनशे पन्नास": a sum in words. */
function sumOf(text: string): number | undefined {
  // Marathi writes the two in one word.
  const w = text.replace(/([\p{L}\p{M}]{2,})(she|शे)(?![\p{L}\p{M}])/gu, '$1 शे').match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? []
  let sum = 0
  for (let i = 0; i < w.length; i++) {
    if (/^(?:shambhar|शंभर)$/.test(w[i] as string)) sum += 100
    const by = SCALE.find(([re]) => re.test(w[i] as string))?.[1]
    const n = by && before(w, i)?.n
    if (!by || !n) continue
    sum += n * by
    const rest = numberOf(w[i + 1])
    if (rest && rest < by && Number.isInteger(rest) && !SCALE.some(([re]) => re.test(w[i + 2] ?? ''))) sum += rest
  }
  return sum || undefined
}
/**
 * How late his ride is, if he tells it: "my train is 2 hours late", "गाडी दीड तास उशिरा आहे".
 * A question, a "what if", yesterday's train and a person who is late himself are none of this.
 */
export function lateBy(q: string): number | undefined {
  for (const said of neat(q)
    .slice(0, 400)
    .split(/[,;!\n]|\.(?!\d)|(?<=\?)/)) {
    const w =
      said
        .replace(/^(\s*)(?:were|wer) (?=running|going|about|already|late|\d)/, "$1we're ")
        .match(/\d+(?::\d\d|\.\d+)?|[\p{L}\p{M}']+/gu) ?? []
    const late = w.findIndex((x, i) => LATE.test(x) || (x === 'let' && /^(?:h|hai|he|ho|hui|chal)$/.test(w[i + 1] ?? '')))
    if (late < 0) continue
    let sum = 0
    let from = -1
    let to = -1
    for (let i = 0; i < w.length; i++) {
      const unit = HOURS.test(w[i] as string) ? 60 : MINUTES.test(w[i] as string) ? 1 : 0
      const n = unit ? before(w, i) : undefined
      if (!n) continue
      // "1 hour 20 min" is one length of time. "1 hour, now 2 hours": the last word counts.
      const joined = from >= 0 && unit === 1 && n.at - to <= 2
      if (!joined) {
        sum = 0
        from = n.at
      }
      sum += n.n * unit
      to = i
      // "An hour and a half", "2 hours 20".
      if (unit === 60 && /^(?:and|n)$/.test(w[i + 1] ?? '') && /^half$/.test(w[i + 3] ?? w[i + 2] ?? '')) sum += 30
      else if (unit === 60 && /^[1-5]?\d$/.test(w[i + 1] ?? '') && !HOURS.test(w[i + 2] ?? '') && !MINUTES.test(w[i + 2] ?? ''))
        sum += Number(w[i + 1])
    }
    if (from < 0 || sum < 1 || sum > 48 * 60) continue
    // "My train goes in 2 hours, am I late": that is no delay.
    if (/^(?:in|within|after|since|for|before|every|under)$/.test(w[from - 1] ?? '')) continue
    if (/^(?:me|mein|men|mai|में|madhe|madhye|मध्ये|baad|bad|nantar|नंतर|बाद|pehle|पहले|ago|before|left|baki|se|से|later)$/.test(w[to + 1] ?? ''))
      continue
    if (Math.max(from - late, late - to) > 6) continue
    const text = w.join(' ')
    const first = Math.min(from, late)
    const head = w.slice(0, first).join(' ')
    const tail = w.slice(Math.max(to, late) + 1).join(' ')
    const ride =
      /\b(?:train|tr(?:ai)?n|bus|flight|plane|gaa?d[di]i|gaa?ri|gadi|ferry|cab|taxi|it|this|he|ye|yeh|hi|ti|express|rail\S*|\d{5})\b|ट्रेन|गाड़ी|गाडी|बस|फ्लाइट|फ्लाईट|विमान|रेल/
    if (
      /^(?:(?:hey|hi|ok|okay|musafir|bhai|yaar|so|and|then|btw) )*(?:is|are|was|were|will|does|did|do|can|could|should|would|has|have|kya|क्या|काय)(?: |$)/.test(
        text,
      )
    )
      continue
    if (
      /\b(?:if|agar|jar|yadi|suppose|why|kyu|kyun|kyon|usually|always|often|normally|lately|hamesha|aksar|nehmi|roz|daily|was|were|tha|thi|not|isn't|isnt|nahi|nahin|nahiye|naahi|never)\b|अगर|यदि|(?:^| )जर |क्यों|हमेशा|अक्सर|नेहमी|था|थी|होती|नहीं|नाही/.test(
        `${head} ${w.slice(first, Math.max(to, late) + 2).join(' ')}`,
      )
    )
      continue
    if (/(?:^| )(?:kya|ka|kay|क्या|का|काय|or not|ya nahi|ki nahi|या नहीं|की नाही)$/.test(text)) continue
    if (said.trim().endsWith('?') && /^(?:(?:hai|he|h|ahe|aahe|है|आहे|now|today|na|right|aaj|ab|abhi) ?)*$/.test(tail)) continue
    if (
      !/^(?:we|we're) (?:are )?(?:now )?running\b/.test(text) &&
      /^(?:i|i'm|im|we|we're|main|mai|hum|mi|aamhi|amhi|मैं|हम|मी|आम्ही)(?: |$)/.test(text) &&
      !ride.test(head)
    )
      continue
    return Math.round(sum)
  }
  return undefined
}

/** "छब्बीस जनवरी": only in front of a month is such a word a date. */
const DATES = (
  '1 pehli|pahili|पहली|पहिली;2 दूसरी;13 terah|tera|तेरह|तेरा;14 chaudah|chauda|चौदह|चौदा;15 pandrah|pandhra|पंद्रह|पन्द्रह|पंधरा;16 solah|sola|सोलह|सोळा;' +
  '17 satrah|satra|सत्रह|सतरा;18 atharah|athara|अठारह|अठरा;19 unnis|ekonis|उन्नीस|एकोणीस;21 ikkis|ekvis|इक्कीस|एकवीस;22 bais|bavis|बाईस|बावीस;' +
  '23 teis|tevis|तेईस|तेवीस;24 chaubis|chovis|चौबीस|चोवीस;25 pachis|pachchis|panchvis|पच्चीस|पंचवीस;26 chhabbis|chabbis|savvis|छब्बीस|सव्वीस;' +
  '27 sattais|sattavis|सत्ताईस|सत्तावीस;28 atthais|athais|atthavis|अट्ठाईस|अठ्ठावीस;29 untis|unatis|ekontis|उनतीस|एकोणतीस;31 iktis|ektis|इकतीस|एकतीस;' +
  '11 gyarah|akra|ग्यारह|अकरा;12 barah|bara|बारह|बारा;20 bees|vees|बीस|वीस;30 tees|तीस;10 das|daha|दस|दहा'
)
  .split(';')
  .map((x): [RegExp, string] => {
    const [n = '', w = ''] = x.split(' ')
    return [new RegExp(`(?<![\\p{L}\\p{M}])(?:${w})(?= (?:jan|feb|dec|जन|जाने|फर|फ़र|फेब्रु|दिस|डिसें))`, 'giu'), n]
  })
const inDigits = (s: string) => DATES.reduce((t, [re, n]) => t.replace(re, n), s)

/** The screen asks the same sentence again every minute. Looking for every town in it is the slow part, and the towns never change. */
const READ = new Map<string, ReturnType<typeof hits>>()
function townsIn(text: string) {
  const old = READ.get(text)
  if (old) return old
  const found = hits(text)
  if (READ.size > 40) READ.clear()
  READ.set(text, found)
  return found
}

/** A town in the sentence, and where it stands in it. */
interface Spoken {
  place: Place
  from: number
  to: number
}
const AT = '(?:\\s+(?:jn|junction|station|stn|city|railway station|स्टेशन|जंक्शन))?'
const COMES = /(?:^|\s)(?:from|leaving|leave|leaves|depart|departs|departing|exit|out of)\s+(?:the\s+)?$/
const GOES = /(?:^|\s)(?:to|for|towards|into|reach|reaching|until|till)\s+$/
// "Raipur se pehle" is before Raipur, and no start.
const SE = new RegExp(
  `^${AT}\\s+(?:se|sey|hun|hoon|varun|warun|pasun|paasun|से|हून|वरून|पासून)(?=[\\s?.,]|$)(?!\\s+(?:pehle|pahle|pahile|phle|पहले))`,
)
const TAK = new RegExp(
  `^${AT}\\s+(?:tak|ko|la|ke liye|jana|jaana|jaane|jane|jau\\w*|pahu\\w*|pohoch\\w*|paryant|sathi|तक|को|ला|के लिए|जाना|जाने|पहुं\\S*|पहुँ\\S*|पोहोच\\S*|पर्यंत|साठी)(?=[\\s?.,]|$)`,
)
/** In Marathi the end of the word says it: "पटनाहून रायपूरला". "Shimla" only looks like that. */
const HUN = /(?:हून|वरून|पासून|[a-z](?:hun|hoon|varun|pasun))$/
const LA = /(?:ला|पर्यंत|साठी|[a-z](?:la|paryant|sathi))$/
function endsOf(text: string, all: Spoken[]): Heard['ends'] {
  const said = all.toSorted((a, b) => a.from - b.from)
  // "The train after Raipur", "Goa ke baad wali gadi": the one that starts there.
  const ride = /\b(?:trai?ns?|trns?|bus|flight|gaa?di|ride|one)\b|गाड़ी|गाडी|ट्रेन|बस|फ्लाइट/.test(text)
  const role = said.map(({ from, to }): 'from' | 'to' | undefined => {
    const [before, name, after] = [text.slice(0, from), text.slice(from, to), text.slice(to)]
    if (SE.test(after) || HUN.test(name)) return 'from'
    if (
      ride &&
      (/(?:^|\s)after\s+$/.test(before) ||
        /^\s+(?:ke |k |chya |च्या |के )?(?:baad|bad|nantar|बाद|नंतर)\s*(?:wal\w*|vali|ki|ka|chi|cha|ch[iya]+|ka?un\w*|konsi\w*|konti|kuthli|which|kab|कौन\S*|कोणती|कुठली|कब|वाल\S*|की|ची|चा)(?=\s|$)/.test(
          after,
        ))
    )
      return 'from'
    if (COMES.test(before)) return 'from'
    if (GOES.test(before) || TAK.test(after)) return 'to'
    return LA.test(name) && townsIn(name.replace(LA, '')).length > 0 ? 'to' : undefined
  })
  const [x, y] = said
  if (said.length === 2 && x && y) {
    const between = text.slice(x.to, y.from).trim()
    const loose = x.place.whole || y.place.whole
    if (/^(?:to|-|–|—|>|→|->)$/.test(between) || (!between && !role[0] && !role[1] && !loose)) return { from: x.place, to: y.place }
    // One end is said, and the other town stands beside it: "B ka ticket A se". "A and B" are no two ends.
    if (!/(?:^|\s)(?:and|or|aur|ya|ani|kiwa|kinva|via|और|या|आणि|किंवा)(?:\s|$)|,/.test(between)) {
      if (role[0] && !role[1]) role[1] = role[0] === 'from' ? 'to' : 'from'
      else if (role[1] && !role[0]) role[0] = role[1] === 'from' ? 'to' : 'from'
    }
  }
  const from = said[role.indexOf('from')]?.place
  const to = said[role.indexOf('to')]?.place
  return { ...(from ? { from } : {}), ...(to ? { to } : {}) }
}

/** Words of every day, and no name. A village called "For" is not what he means. */
export const ordinary = (name: string) => parts(neat(name)).every((w) => WHOLE.has(w) || LITTLE.has(w))
/** Words that only carry the question. Spoken aloud there are many of them, and they hide what is asked. */
const MANNERS =
  /\bif (?:it(?:'?s| is) not too much trouble|you (?:do not|don'?t) mind)\b|\b(?:would|will|could|can) you (?:please |kindly |be so kind as to |tell me please )?(?:tell|say|let me know|inform me|help me know)(?: me)?\b|\b(?:would|will|could) you (?:please |kindly )?be so kind as to (?:tell|say)?\b|\b(?:may|might|can) i (?:please |kindly )?(?:know|ask)\b|\b(?:pardon|excuse|forgive) me\b|\b(?:i am |i'm )?(?:so )?sorry to bother(?: you)?\b|\bkindly\b|\b(?:so )?(?:just )?tell me (?:straight|fast|quickly|honestly)\b|\bokay (?:so|listen)\b|\bhey can you tell me\b|\b(?:kripya|krupaya|krupya)(?: kar(?:ke|un))?\b|\bmaaf ki(?:jiye|jiyega)\b|\b(?:ji )?zara bata\w*(?: (?:dijiye|dijie|do|de))?\b|\bbata (?:dijiye|dijie|dena|dena ji)\b|\bmujhe (?:ye|yeh) batao(?: ki)?\b|\bmala sang(?:a|al)? ?(?:na|ka)?\b|\bjara sang\w*(?: ka)?\b|\b(?:are|arre|arey) (?:yaar|sun na|suno na|sun)\b|\bac?hh?a suno?\b|\bsuno na\b|(?<=^|\s)(?:कृपया|कृपा करके|क्षमा करें|क्षमा करा|माफ़? कीजिए|माफ करा|मुझे (?:ये |यह )?बताओ|मुझे बताइए|(?:ज़रा|जरा) (?:बताइए|बताओ|बता दो|सांगता का|सांगाल का|सांगा)|मला सांगा?(?: ना)?|सांगाल का|सांगता का|बता दीजिए|बता दें|बताइए)(?=\s|[,?.]|$)/gi
const SPOKEN_DIGITS: Record<string, string> = Object.fromEntries(
  [
    'zero oh o shunya शून्य',
    'one ek एक',
    'two do don दो दोन',
    'three teen तीन',
    'four char chaar चार',
    'five paanch panch pach पांच पाँच पाच',
    'six chhe che saha छह छः सहा',
    'seven saat sat सात',
    'eight aath आठ',
    'nine nau नौ नऊ',
  ].flatMap((l, n) => l.split(' ').map((w) => [w, String(n)])),
)
const upTo31 = (l: string) => l.split(' ')
/** The days of a month as they are said. Only beside a month or the word "tarikh", for "do" and "das" are many things. */
const SPOKEN_DAYS: Record<string, number> = Object.fromEntries(
  [
    'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth twenty-first twenty-second twenty-third twenty-fourth twenty-fifth twenty-sixth twenty-seventh twenty-eighth twenty-ninth thirtieth thirty-first',
    'ek do teen char paanch chhe saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees ikkis bais teis chaubis pachchis chhabbis sattais atthais untis tees ikattis',
    'pahilya don tin chaar pach saha sat ath naau daha akra bara tera chauda pandhra sola satra athra ekonis vees ekvis bavis tevis chovis panchvis savvis sattavis atthavis ekontis tis ekattis',
    'pehli dusrya tisrya chauthya pachvya sahavya satvya athvya navvya dahavya akravya baravya teravya chaudavya pandhravya',
    'एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस',
    'पहिल्या दोन पहिली चार पाच सहा सातव्या आठव्या नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस एकवीस बावीस तेवीस चोवीस पंचवीस सव्वीस सत्तावीस अठ्ठावीस एकोणतीस तिसाव्या एकतीस',
  ].flatMap((l) => upTo31(l).flatMap((w, i) => (w === 'पहिली' ? [] : [[w, i + 1]]))),
)
const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|जनवरी|जानेवारी|फरवरी|फेब्रुवारी|मार्च|अप्रैल|एप्रिल|मई|मे|जून|जुलाई|जुलै|अगस्त|ऑगस्ट|सितंबर|सप्टेंबर|अक्टूबर|ऑक्टोबर|नवंबर|नोव्हेंबर|दिसंबर|डिसेंबर)'
const DAY_OF = new RegExp(
  `(?<=^|\\s)(twenty |thirty )?([^\\s\\d,?.]+)(?= (?:of )?${MONTH}(?:\\s|[,?.]|$)| (?:tar\\w*kh\\w*|tar\\w*kela|तार[ीि]ख\\S*)(?:\\s|[,?.]|$))`,
  'gi',
)
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const ONES =
  ' one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
/** "Two hundred and sixty" is one sum, and not two hundred. */
const sums = (s: string) =>
  s.replace(
    /\b(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a)[ -])+(?:hundred|thousand)(?:(?: and| |-)+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b)*/gi,
    (all) => {
      let [sum, part] = [0, 0]
      for (const w of all.toLowerCase().split(/[ -]+/)) {
        if (w === 'hundred') part = (part || 1) * 100
        else if (w === 'thousand') [sum, part] = [sum + (part || 1) * 1000, 0]
        else part += TENS[w] ?? (w === 'a' ? 1 : Math.max(0, ONES.indexOf(w)))
      }
      return String(sum + part)
    },
  )
const numbersSaid = (s: string) =>
  sums(
    // "Nine zero zero two five" is the number of a train.
    digitRuns(s)
      .replace(DAY_OF, (all, tens: string | undefined, w: string) => {
        const n = SPOKEN_DAYS[w.toLowerCase()]
        return n ? String(n + (tens && n < 10 ? (TENS[tens.trim().toLowerCase()] ?? 0) : 0)) : all
      })
      .replace(new RegExp(`\\b(${MONTH}) (?:the )?(\\S+th|first|second|third)\\b`, 'gi'), (all, m: string, w: string) => {
        const n = SPOKEN_DAYS[w.toLowerCase()]
        return n ? `${n} ${m}` : all
      }),
  )
function digitRuns(s: string): string {
  const out: string[] = []
  let run: string[] = []
  let was: string[] = []
  const shut = () => {
    out.push(...(run.join('').length >= 4 ? [run.join('')] : was))
    run = []
    was = []
  }
  const words = s.split(/\s+/)
  for (let i = 0; i < words.length; i++) {
    const w = (words[i] as string).toLowerCase().replace(/[,?.]+$/, '')
    const twice = w === 'double' ? SPOKEN_DIGITS[(words[i + 1] ?? '').toLowerCase()] : undefined
    const d = twice ?? SPOKEN_DIGITS[w]
    if (d === undefined) {
      shut()
      out.push(words[i] as string)
      continue
    }
    run.push(twice ? d + d : d)
    was.push(words[i] as string)
    if (twice) was.push(words[++i] as string)
  }
  shut()
  return out.join(' ')
}
/** What stays of a name when it is only heard: "crook shetra" and "Kurukshetra" have the same bones. */
const bones = (w: string) =>
  w
    .toLowerCase()
    .replace(/sh/g, 's')
    .replace(/ph/g, 'f')
    .replace(/ck|c(?!h)|q/g, 'k')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/[aeiouyh]/g, '')
    .replace(/(.)\1+/g, '$1')
/** A phone that listens writes "rye pur" and "shill long". Two or three words that are no words here, and together a town of the plan. */
function joined(s: string, names: Names): string {
  const towns = names.filter((x) => /^[a-z]{5,}$/.test(x.key) && !x.place.whole)
  const words = s.split(/\s+/)
  const known = (w: string) => WHOLE.has(w) || LITTLE.has(w)
  for (let i = 0; i < words.length - 1; i++)
    for (const n of [3, 2]) {
      const some = words.slice(i, i + n).map((w) => w.toLowerCase().replace(/[,?.]+$/, ''))
      if (some.length < n || some.some((w) => !/^[a-z]+$/.test(w)) || some.some((w) => names.some((x) => x.key === w))) continue
      const all = some.join('')
      // "Tok" is a lookout in the hills: "Ganesh Tok" is a place of its own, and no town misheard.
      if (some.at(-1) === 'tok' && !towns.some((x) => x.key === all)) continue
      const b = bones(all)
      if (b.length < 3) continue
      const cue =
        /^(?:to|from|for|in|till|until|reach|at)$/i.test(words[i - 1] ?? '') ||
        /^(?:se|ko|tak|ki|ka|ke|wali|aane|train|la|hun)$/i.test(words[i + n] ?? '')
      if (!cue && some.every(known)) continue
      const hit = towns.find(
        ({ key }) =>
          Math.abs(key.length - all.length) <= 2 &&
          steps(key, all, 4) <= (b.length > 3 ? 4 : 2) &&
          key[0] === all[0]?.replace('c', key[0] === 'k' ? 'k' : 'c') &&
          (bones(key) === b || (b.length > 4 && steps(bones(key), b, 1) === 1)),
      )
      if (!hit) continue
      words.splice(i, n, hit.place.name)
      break
    }
  return words.join(' ')
}
/** "Somvari" is "on Monday" in Marathi, and "ill be late" is no illness. */
export const plainly = (s: string) => {
  const t = numbersSaid(s)
    // "Does my ticket permit me to" is the verb, and no paper.
    .replace(/\bpermit(?:s|ted)? (?=(?:me|us|you|to)\b)/gi, 'allow ')
    .replace(/\bill (?=(?:be|go|take|need|reach|get|come|have|call|miss|just|pay|stay|arrive|leave|not|never|try|ask)\b)/gi, "i'll ")
    .replace(/\b(som|mangal|budh|guru|shukra|shani|ravi)[vw]ari\b/gi, '$1var')
    .replace(/\bsm1\b/gi, 'someone')
    .replace(/\bsmth?n?g\b/gi, 'something')
    .replace(/\bfrnd/gi, 'friend')
    .replace(MANNERS, ' ')
  // Who thanks at the end of a question has asked something.
  const u =
    t.split(/\s+/).length > 6 ? t.replace(/\b(?:thank you|thanks|thank u)(?: (?:so|very) much| a lot| in advance)?\b|धन्यवाद/gi, ' ') : t
  return u.replace(/^[\s,.]+/, '').trim() ? u.replace(/\s+/g, ' ').replace(/^[\s,.]+/, '') : s
}

export function hear(said: string, now: number, names: Names): Heard {
  const q = joined(plainly(said), names)
  const today = istDate(now)
  const text = neat(q).slice(0, 400).replace(/\s+/g, ' ').trim()
  const words = parts(text)
  const ideas = new Set<Idea>()
  const odd: string[] = []
  const units: { ideas: Idea[]; word: string }[] = []
  const sharp = new Set<Idea>()
  const faint = new Set<Idea>()
  const risky = new Map<Idea, number[]>()
  const places: Place[] = []
  const ghosts: string[] = []
  const echoes: string[] = []
  const spoken: Spoken[] = []
  const add = (p: Place, said: string) => {
    if (places.some((x) => x.name === p.name)) return
    places.push(p)
    const from = text.indexOf(said)
    if (from >= 0) spoken.push({ place: p, from, to: from + said.length })
  }
  /** Words that are part of a name say nothing else: "Gate" in "Gateway of India" is no gate. */
  const taken = new Set<number>()
  for (let i = 0; i < words.length; i++)
    for (let n = Math.min(5, words.length - i); n >= 1; n--) {
      const key = words.slice(i, i + n).join(' ')
      const hit = taken.has(i) ? undefined : names.find((x) => x.key === key)
      if (!hit) continue
      add(hit.place, key)
      for (let k = 0; k < n; k++) taken.add(i + k)
      break
    }
  const plain = q.normalize('NFC').slice(0, 400)
  for (const h of townsIn(plain)) {
    const said = parts(h.said)
    // "Kal ka plan" is the plan of tomorrow, and no trip to Kalka.
    if (said.length > 1 && said.every((w) => WHOLE.has(w) || LITTLE.has(w))) {
      if (h.town) ghosts.push(h.town.name)
      continue
    }
    // "Kota" is a town. A word that means something here already, or one that only looks like a name, is not.
    if (
      said.length === 1 &&
      (WHOLE.has(said[0] as string) || LITTLE.has(said[0] as string) || (h.off > 0 && (meaning(said) ?? slip(said[0] as string))?.length))
    ) {
      if (
        h.town &&
        !new RegExp(`\\b(?:to|via|in|from|at|visit|add) ${said[0]}\\b|\\b${said[0]} (?:ja|jana|jaana|jau|jaun|jaenge|tak|mein|ko)\\b`).test(
          text,
        )
      )
        (h.off > 0 ? ghosts : echoes).push(h.town.name)
      continue
    }
    const at = words.findIndex((_, i) => said.every((w, k) => words[i + k] === w))
    if (at >= 0 && taken.has(at)) continue
    for (let k = 0; at >= 0 && k < said.length; k++) taken.add(at + k)
    const as = neat(h.said).replace(/\s+/g, ' ').trim()
    if (h.town) add({ name: h.town.name, lat: h.town.lat, lng: h.town.lng, ...(h.town.ut ? {} : { code: h.town.code }) }, as)
    else if (h.state) add({ name: h.state, code: h.state, whole: true }, as)
  }
  const ends = endsOf(text, spoken)
  const rank = (p: Place) => (p === ends.to ? 0 : p === ends.from ? 2 : 1)
  places.sort((x, y) => rank(x) - rank(y))
  for (let i = 0; i < words.length; i++) {
    if (taken.has(i)) continue
    let used = 0
    for (let n = Math.min(most, words.length - i); n >= 1 && !used; n--) {
      const some = words.slice(i, i + n)
      if (some.some((_, k) => taken.has(i + k))) continue
      // Several words are one idea only as they stand in the list, or sound. A slip in a phrase is caught word by word.
      const sure = meaning(some)
      const got = sure ?? (n === 1 ? slip(some[0] as string) : undefined)
      if (!got) continue
      if (got.length) units.push({ ideas: got, word: some.join(' ') })
      for (const x of got) {
        ideas.add(x)
        ;(sure ? sharp : faint).add(x)
        if (DANGER.some(([weak]) => weak === x)) risky.set(x, [...(risky.get(x) ?? []), i + n - 1])
      }
      used = n
    }
    if (!used && !/^\d/.test(words[i] as string)) odd.push(words[i] as string)
    i += Math.max(0, used - 1)
  }
  // "Mera phone kho gaya" is about a phone. "Gaya jana hai" is about a town.
  const ended =
    /\b(?:utar|aa|gir|ho|kho|mar|chala|toot|tut|bhag|bhaag|reh|rah|so|baith|phas|fas|nikal|mil|pad|lag|kha|pi|thak|ruk|bhool|bhul|chh?oo?t|chuk|ban|bach|jal|kat|dikh|pahu\w+|de|le|bhar|bhi) (?:gay[aie]|gya|gyi|gye)\b/.test(
      text,
    )
  if (ended || HAPPENED.some((x) => ideas.has(x))) {
    ghosts.push(...echoes)
    // Only the end of a verb then: "cancel ho gayi".
    for (let i = odd.length; i--; )
      if (/^(?:gay[ai]|gaye|gya|gyi|gye|geli|gela|गई|गया|गए|गेली|गेला)$/.test(odd[i] as string)) odd.splice(i, 1)
  }
  // ---------- danger ----------
  // "Muh me aag lag gayi" after the food is only hot food.
  if ((HOT.test(text) || (DISH.test(text) && !HAPPENS.test(text))) && !NOT_HOT.test(text)) {
    for (const x of ['peril', 'grave'] as const) ideas.delete(x)
    risky.delete('peril')
  }
  for (const [weak, sure] of DANGER) {
    const at = risky.get(weak)
    if (at && !calm(words, at, ideas)) ideas.add(sure)
  }
  // "Onions are on fire", and he speaks of the price.
  if (
    /\b(?:daam|dam|bhav|price\w*|rates?|kee?mat|mehn?gai|mahagai|petrol|onions?|pyaz|kanda|tamatar|tomato\w*)\b|दाम|भाव|महंगाई|महागाई|कीमत|किंमत/.test(
      text,
    ) &&
    /\b(?:aag|fire)\b|आग/.test(text) &&
    !ROOM_THINGS.test(text)
  )
    for (const x of ['peril', 'grave'] as const) {
      ideas.delete(x)
      risky.delete(x)
    }
  const sum = together(text, ideas)
  if (sum) ideas.add(sum)
  if (LAUGHS.test(text)) for (const x of ['grave', 'peril', 'menace'] as const) ideas.delete(x)
  // Somebody in his seat: who, where and that he sits. Each of the three has a dozen words.
  if (
    /\b(?:seat|berth|siit|sit no|jaga|jagah)\b|सीट|बर्थ|जागा|जागे/.test(text) &&
    INTRUDER.test(text) &&
    /\b(?:sitting|sleeping|sat|taken|took|occupied|baith\w*|bait\w*|leta|let gaya|so raha|bas[lu]\w*|zopl\w*)\b|बैठ|लेट|बस|झोप/.test(text)
  )
    ideas.add('complaint')
  // "Put 240 for auto": a sum and what it was for.
  if (
    /\b(?:put|add|enter|save|write|likh\w*|lihi\w*|daal\w*|dal do)\b(?: \S+){0,2} (?:rs\.? ?|₹ ?)?\d{2,6} (?:rs |rupees |rupaye )?(?:for|on|in|ka|ke|cha|che)\b/.test(
      text,
    )
  )
    ideas.add('log')
  // "Net hi nahi aa raha": in the middle of a sentence "hi" is no greeting.
  if (/\S hi /.test(text) && !/\b(?:hello|hey|namaste|namaskar)\b/.test(text)) ideas.delete('hello')
  // "Which day is it, I forgot", and "what is left to book": nothing is lost, if he names no thing.
  const thing = THINGS.some((x) => ideas.has(x))
  if (!thing && /\b(?:forgot|bhool|bhul|visarl\w*)\b|भूल|विसरल/.test(text)) ideas.delete('lost')
  if (!thing && /\b(?:reh|rah) g\w+|\brahil\w*|रह ग|राहिल/.test(text)) {
    ideas.delete('lost')
    ideas.add('left')
  }
  // "Phone at 3 percent" is trouble. "18 percent of 2350" is arithmetic, and the phone here is no help with it.
  if (/\d\s*(?:%|percent|per cent|pct|takke|टक्के|प्रतिशत|परसेंट)/.test(text)) {
    const few = /(?:^|\D)(?:1?\d|20)\s*(?:%|p|t|ट|प)/.test(text)
    if (few && (words.length < 4 || ['phone', 'charging'].some((x) => ideas.has(x))) && !/\bof\b/.test(text)) ideas.add('deadphone')
    else ideas.add('trivia')
  }
  if (/\d\s*(?:[x*+/÷×]|plus|minus|into|times|divided by|multiplied by)\s*\d/.test(text)) ideas.add('trivia')
  // Strangers, what they do, and his own door: three harmless words, and together no harmless sentence.
  if (
    !['price', 'many', 'may', 'when', 'art'].some((x) => ideas.has(x)) &&
    ((ideas.has('prowl') && (ideas.has('mine') || ideas.has('stranger'))) ||
      (ideas.has('stranger') && ideas.has('lurk') && ideas.has('mine')))
  )
    ideas.add('threat')
  // ---------- the day ----------
  const even = tidy(inDigits(plain))
  const spelt = datesIn(even, today)
  const soon = soonIn(even, today).map((d) => {
    // "Monday 18": of all Mondays the one with this number. "Monday 9 o'clock" has no such day, and stays the next one.
    const beside =
      even.slice(d.to).match(/^\s*,?\s*(?:the |tarikh |tareekh |तारीख )?(\d{1,2})(?!\d|\s*(?::|am|pm|baje|vajta|o'?clock|बजे|वाजता))/i) ??
      even.slice(0, d.from).match(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*$/i)
    const dow = (x: string) => new Date(`${x}T12:00:00Z`).getUTCDay()
    const hit =
      beside &&
      Array.from({ length: 62 }, (_, i) => addDays(today, i - 7)).find(
        (x) => Number(x.slice(8)) === Number(beside[1]) && dow(x) === dow(d.date),
      )
    return hit && !/kal|tom|कल|उद्या|udya/i.test(even.slice(d.from, d.to)) ? { ...d, date: hit } : d
  })
  const past = ideas.has('past') || ideas.has('spend')
  // Between midnight and three, "tonight" is the night he is in.
  const night = Number(istTime(now).slice(0, 2)) < 3 ? addDays(today, -1) : today
  const date =
    spelt[0]?.date ??
    (ideas.has('yesterday') || (ideas.has('kal') && past && !['confirm', 'waitlist', 'book', 'tatkal'].some((x) => ideas.has(x)))
      ? addDays(today, -1)
      : ideas.has('tomorrow') || ideas.has('kal')
        ? addDays(today, 1)
        : (soon[0]?.date ?? (ideas.has('tonight') ? night : ideas.has('today') ? today : undefined)))
  const nth = text.match(
    /(?:^|\s)(?:day|din|divas|दिन|दिवस)\s*(?:no\.?|number|#)?\s*(\d{1,3})(?!\s*(?:se|to|-)\s*\d)(?=\D|$)|(\d{1,3})(?:st|nd|rd|th)\s+(?:day|din)\b/u,
  )
  const day = nth ? Number(nth[1] ?? nth[2]) : undefined
  const bare = spelt.reduceRight((s, d) => s.slice(0, d.from) + s.slice(d.to), even)
  const sums = [...bare.matchAll(/(?<![\d:.,/-])(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?(?![\d:/-])/g)].map((m) =>
    Number((m[1] as string).replace(/,/g, '')),
  )
  const late = lateBy(q)
  const inWords = sumOf(text)
  return {
    ideas,
    places,
    ends,
    ghosts,
    ...(late ? { late } : {}),
    ...(date ? { date } : {}),
    dated: Boolean(date),
    ...(day ? { day } : {}),
    sums: inWords ? [inWords, ...sums] : sums,
    ...(inWords ? { spelt: inWords } : {}),
    words: words.length,
    units,
    odd,
    faint: new Set([...faint].filter((x) => !sharp.has(x))),
    text,
  }
}
