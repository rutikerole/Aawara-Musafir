/**
 * What a seasoned friend knows about travelling in India, for any trip and any day. Nothing here belongs to a plan.
 * A rule, a number, a fee or a medical step stands here only with the page it was read on. What no page confirmed has
 * `source: null`, and `unsure` says how to find out. Phone numbers also stand in the saved list in help.json.
 */
export interface Basic {
  id: string
  /** The plain question it answers. */
  ask: string
  /** The answer, the first step first. */
  say: string
  more?: string[]
  source: { name: string; url: string; checked: string } | null
  /** What is not certain, and how to check it. */
  unsure?: string
}

const from = (name: string, url: string) => ({ name, url, checked: '2027-01-02' })

const IRCTC_TERMS = from('IRCTC, terms and conditions', 'https://contents.irctc.co.in/en/Terms%20and%20conditions.pdf')
const IRCTC_IDS = from('IRCTC, list of ID cards', 'https://contents.irctc.co.in/en/listOfGovtAuthorizedIDCards.pdf')
const LUGGAGE = from('Indian Railways, luggage rules', 'https://indianrail.gov.in/luggage_Rule.html')
const RAIL_139 = from('Ministry of Railways, helpline 139', 'https://pib.gov.in/PressReleasePage.aspx?PRID=1703201')
const LOWER_BERTH = from('Ministry of Railways, lower berths', 'https://pib.gov.in/PressReleasePage.aspx?PRID=2238430')
const WAITING_ROOM = from(
  'Amar Ujala, waiting rooms',
  'https://www.amarujala.com/photo-gallery/utility/indian-railway-rules-know-how-many-hours-you-can-stay-free-at-station-waiting-rooms-2026-06-15',
)
const UK_SAFETY = from('UK government, safety in India', 'https://www.gov.uk/foreign-travel-advice/india/safety-and-security')
const PERMITS = from(
  'Business Today, permits for Indian citizens',
  'https://www.businesstoday.in/india/story/from-colonial-lines-to-protected-zones-why-indian-citizens-need-permits-to-visit-parts-of-india-562040-2026-10-17',
)
const FLIGHT_RULES = from(
  'DGCA, rules for delayed and cancelled flights (a copy)',
  'https://livefromalounge.com/wp-content/uploads/2023/12/D3M-M4-1.pdf',
)
const COPY =
  'This is a copy of the 2019 text, and a newer one exists. Ask the airline desk, or read the passenger charter on the DGCA website.'
const SENSE = 'This is good sense, not a rule.'

export const BASICS: Basic[] = [
  // ---------- the station ----------
  {
    id: 'leave-bag',
    ask: 'Where can I leave my bag for a few hours?',
    say: 'Look for the Cloak Room at a big station. Lock every bag first, and have your ticket and ID card ready.',
    more: [
      'Keep the receipt. You need it to get the bag back.',
      'Carry phone, money and papers with you.',
      'Small station? Ask your hotel.',
    ],
    source: null,
    unsure: 'No official page would open. Ask at the enquiry window if there is one, what it costs and when it shuts.',
  },
  {
    id: 'waiting-room',
    ask: 'Can I sit in the waiting room?',
    say: 'Yes, it is free with a train ticket. Reports say up to 2 hours before the train and 2 hours after you arrive.',
    more: ['Is your train late at night or before dawn? You may wait there all night.', 'Show the ticket and your ID at the door.'],
    source: WAITING_ROOM,
    unsure: 'Only a newspaper says so. Ask the person at the door.',
  },
  {
    id: 'retiring-room',
    ask: 'Can I sleep at the station?',
    say: 'Big stations have retiring rooms, and some have dormitory beds. Ask the station manager, or look on the IRCTC website under Retiring Rooms.',
    more: ['You book with the PNR of your ticket.', 'They fill up early. Keep a hotel in mind.'],
    source: null,
    unsure: 'The booking page would not open. It shows the free beds, the price and the hours.',
  },
  {
    id: 'shower-station',
    ask: 'Where can I take a shower or use a clean toilet?',
    say: 'Try the waiting room at a big station first. Many also have a pay-and-use toilet, and some of those have a bath.',
    more: ['Carry soap, a small towel and slippers.', 'Keep small change.', 'Do not leave your bag outside the door.'],
    source: null,
    unsure: 'It differs at every station. Ask at the enquiry window.',
  },
  {
    id: 'platform-change',
    ask: 'What if my train changes platform?',
    say: 'Listen to the announcements and look at the board again shortly before the train. The platform can change at the last minute.',
    more: [
      'Ask a porter or the enquiry window.',
      'Read the train number on the coach before you get in.',
      'Use the bridge. Never cross the tracks.',
    ],
    source: null,
    unsure: 'Only the board and the announcement at the station are right on the day.',
  },
  {
    id: 'arrive-3am',
    ask: 'I arrive at 3 in the morning. What now?',
    say: 'Stay inside the station until it is light. Sit in the waiting room, near other people or the railway police.',
    more: [
      'Must you leave? Book a cab in an app, or use the prepaid counter.',
      'Call the hotel before you go, and ask if the door is open.',
      'Send the vehicle number home.',
    ],
    source: null,
    unsure: 'Ask at the waiting room door how long you may stay with your ticket.',
  },

  // ---------- the ticket ----------
  {
    id: 'ticket-on-phone',
    ask: 'Is the ticket on my phone enough?',
    say: 'Yes. For a reserved e-ticket, the IRCTC message or the ticket on the phone is enough, together with your original ID.',
    more: [
      'Save a screenshot. There may be no network on the train.',
      'Phone dead? You can still travel with the original ID, but you pay a penalty.',
      'An unreserved RailOne ticket is different: no screenshot counts.',
    ],
    source: IRCTC_TERMS,
  },
  {
    id: 'ticket-print',
    ask: 'Do I have to print my e-ticket?',
    say: 'No. The SMS from IRCTC counts as well as a print. But carry one print: it still works when the phone is dead.',
    more: ['No print and no phone to show costs a penalty, even with the right ID.'],
    source: IRCTC_TERMS,
  },
  {
    id: 'train-id',
    ask: 'Which ID card do I need on the train?',
    say: 'One original photo ID: Aadhaar, voter card, driving licence, PAN or passport. One person on the ticket must show it.',
    more: [
      'A student card from a recognised school or college counts too.',
      'So does the passbook of a nationalised bank, if it has your photo.',
      'No ID means you count as travelling without a ticket.',
    ],
    source: IRCTC_TERMS,
  },
  {
    id: 'aadhaar-photo',
    ask: 'Is a photo of my Aadhaar enough?',
    say: 'Not on the train. Open the mAadhaar app, or DigiLocker under "Issued Documents". A photo of the card is not on the list.',
    more: [
      'What you uploaded to DigiLocker yourself does not count.',
      'The downloaded e-Aadhaar is accepted.',
      'Log in before you travel. It may need a code by SMS.',
    ],
    source: IRCTC_IDS,
  },
  {
    id: 'waitlist-chart',
    ask: 'The chart is made and I am still on the waiting list. Can I go?',
    say: 'No, if everyone on the e-ticket is still waiting. The names drop off the chart, and on board you count as travelling without a ticket.',
    more: [
      'The ticket is cancelled by itself, and the money comes back.',
      'Is one of you confirmed or RAC? Then all names stay on the chart. Ask the examiner for a berth.',
      'RAC lets you board. Check the PNR once more, or call 139.',
    ],
    source: from('IRCTC, waiting list e-tickets', 'https://contents.irctc.co.in/en/Waitlisted_E-Ticket.html'),
  },
  {
    id: 'board-later',
    ask: 'Can I get on at a later station?',
    say: 'Yes, but change the boarding station first, in the IRCTC app. It works until 30 minutes before the train leaves its first station.',
    more: [
      'The first station is where the train starts, not where you get on.',
      'Without the change, your berth can go to someone else.',
      'After the change you cannot board at the old station.',
    ],
    source: from('Ministry of Railways, new rules of 2026', 'https://pib.gov.in/PressReleasePage.aspx?PRID=2244597'),
    unsure: 'The ministry announced it as coming soon. The app shows if the change still works for your ticket.',
  },
  {
    id: 'seat-taken',
    ask: 'Someone is sitting in my seat. What do I do?',
    say: 'Show your coach and berth number, and ask kindly to see theirs. Often it is the wrong coach.',
    more: [
      'They will not move? Find the ticket examiner. Do not argue.',
      'No examiner in sight? Call 139.',
      'Check your own date and coach too.',
    ],
    source: null,
    unsure: SENSE,
  },
  {
    id: 'lower-berth-quota',
    ask: 'Who gets a lower berth first?',
    say: 'Senior citizens, pregnant women and women of 45 and over. The system gives them a lower berth by itself, if one is free.',
    more: [
      'Some lower berths in every sleeper, 3A and 2A coach are kept for them.',
      'None left? Ask the examiner on the train for a free one.',
    ],
    source: LOWER_BERTH,
  },
  {
    id: 'ladies-quota',
    ask: 'What is the ladies quota?',
    say: 'Berths kept for women travelling alone or with children under 12. Choose "Ladies" under quota when you book.',
    more: ['It is mostly in sleeper class and second sitting.', 'None left? You get a berth from the general quota, if there is one.'],
    source: IRCTC_TERMS,
  },

  // ---------- on the train ----------
  {
    id: 'bedding',
    ask: 'Do I get a blanket and sheets on the train?',
    say: 'In the AC sleeping classes, yes: two sheets, a pillow cover, a hand towel and a blanket. In sleeper class bring your own.',
    more: ['Ask the coach attendant if yours is missing.', 'AC is cold at night. Keep a warm layer with you.'],
    source: from('Ministry of Railways, bed linen', 'https://pib.gov.in/PressReleasePage.aspx?PRID=2288887'),
    unsure: 'Some trains sell a bedroll in sleeper class. Ask the attendant, or call 139.',
  },
  {
    id: 'middle-berth',
    ask: 'When may the middle berth be down?',
    say: 'For sleeping from 10 at night to 6 in the morning. In the day it is folded, so that everyone can sit below.',
    more: [
      'Want to sleep earlier? Ask the others. Most say yes.',
      'Please make room for someone who is ill, disabled or pregnant.',
      'With side upper you have no right to the side lower seat at night.',
    ],
    source: from(
      'The News Minute, Railway Board circular of 2017',
      'https://www.thenewsminute.com/article/railways-cuts-sleeping-time-trains-you-can-only-snooze-between-10pm-and-6am-68544',
    ),
  },
  {
    id: 'which-berth',
    ask: 'Which berth is best: lower, middle or upper?',
    say: 'Upper, if you want to sleep in the day and keep your bag close. Lower, if you are older, get up often or like the window.',
    more: ['Middle has the least room, and is folded in the day.', 'Side berths are shorter, and people walk past.'],
    source: null,
    unsure: 'This is taste, not a rule. The app cannot promise the berth you choose.',
  },
  {
    id: 'train-food',
    ask: 'How do I order food on the train?',
    say: 'Use IRCTC eCatering or its app, Food on Track. Type your PNR, choose a station ahead, and the food comes to your seat.',
    more: [
      'IRCTC warns against other food websites. Some are not allowed on trains.',
      'Pay online or when it comes.',
      'Carry biscuits and fruit. A late train means late food.',
    ],
    source: from('IRCTC eCatering', 'https://www.ecatering.irctc.co.in/'),
  },
  {
    id: 'pantry-price',
    ask: 'The seller on the train asks too much. What now?',
    say: 'Ask for the printed price and a bill before you pay. No bill, or more than the price? Call 139 and complain.',
    more: ['RailMadad takes the same complaint in writing.', 'Note the train number, the coach and the time.'],
    source: RAIL_139,
  },
  {
    id: 'train-water',
    ask: 'What does water cost at the station?',
    say: 'A sealed bottle of 1 litre costs Rs 14, and half a litre Rs 9, at stations and on trains. Every brand, not only Rail Neer.',
    more: ['Look at the seal before you pay.', 'Keep small change ready.'],
    source: from(
      'All India Radio News, water prices from September 2025',
      'https://www.newsonair.gov.in/railways-reduces-prices-of-packaged-drinking-water-under-gst-benefit',
    ),
  },
  {
    id: 'train-toilet',
    ask: 'The toilet or the coach is dirty. Who do I tell?',
    say: 'Tell the coach attendant first. Nothing happens? Call 139, or write it in the RailMadad app with your PNR.',
    more: ['Carry tissue and soap.', 'Early in the morning there is a queue.', 'Broken AC, fan or light: the same number.'],
    source: RAIL_139,
  },
  {
    id: 'luggage-limit',
    ask: 'How much luggage can I take on the train?',
    say: 'Free: 35 kg in second class, 40 kg in sleeper, 3A and chair car, 50 kg in 2A, and 70 kg in AC first class.',
    more: [
      'Largest box in the coach: 100 x 60 x 25 cm. In 3A and AC chair car 55 x 45 x 22.5 cm.',
      'More than that? Book it at the luggage office before you board.',
    ],
    source: LUGGAGE,
  },
  {
    id: 'tie-bag',
    ask: 'How do I keep my bag safe on the train?',
    say: 'Push it under the lower berth and lock it to the ring or the frame with a chain. Sellers at big stations have chains.',
    more: [
      'Sleep with phone, money and ID on your body.',
      'Be awake when the train stops at a big station.',
      'Stolen? Tell the examiner or the guard. They have the police form on board.',
    ],
    source: LUGGAGE,
  },
  {
    id: 'sleep-safe',
    ask: 'How do I sleep safely alone on a train?',
    say: 'Take an upper berth if you can. Keep phone and money on your body, and take no food or drink from strangers.',
    more: [
      'Set an alarm before your station.',
      'Someone troubles you? Call 139, or walk to the examiner.',
      'Tell someone at home your coach and berth.',
    ],
    source: UK_SAFETY,
  },
  {
    id: 'sleep-platform',
    ask: 'Can I sleep on the platform?',
    say: 'Better not. Use the waiting room. If you must wait outside, sit in the light, near families or the railway police.',
    more: ['Keep one arm through the strap of your bag.', 'Never follow someone who offers a cheap room.'],
    source: null,
    unsure: 'Ask the station manager for the waiting room or a dormitory bed.',
  },
  {
    id: 'missed-stop',
    ask: 'I slept past my station. What now?',
    say: 'Get down at the next stop where the train stands still. Then tell the ticket examiner or the station staff at once.',
    more: ['Never jump from a moving train.', 'Buy a ticket back before you board again.', 'Call the hotel. You will be late.'],
    source: null,
    unsure: 'Ask the examiner what you owe for the extra part.',
  },

  // ---------- auto, taxi, bus ----------
  {
    id: 'auto-fare',
    ask: 'How do I agree on a fare with an auto?',
    say: 'Look at the price in a taxi app first. Then ask for the meter, or agree on the full price before you sit down.',
    more: [
      'Say it clearly: for everyone, with luggage, to the door.',
      'Too much? Walk on. The next one is often cheaper.',
      'Have small notes. Change is often "not there".',
    ],
    source: null,
    unsure: 'Fares differ in every city. Ask your hotel what is normal.',
  },
  {
    id: 'prepaid-taxi',
    ask: 'Where do I find the prepaid taxi?',
    say: 'Look for the prepaid counter at the exit of the airport or a big station. You pay there, and the driver has nothing to bargain about.',
    more: [
      'Keep the slip until you have arrived.',
      'Ignore anyone who says the counter is shut.',
      'No counter? Book in an app, or ask the hotel.',
    ],
    source: UK_SAFETY,
    unsure: 'Not every station has one. Ask at the enquiry window.',
  },
  {
    id: 'night-taxi',
    ask: 'Is it safe to take a taxi at night?',
    say: 'Book it in an app, or let the hotel call one. Do not stop a taxi on the street at night, least of all alone.',
    more: [
      'Check the number plate before you get in.',
      'Share the trip with someone at home.',
      'Sit in the back, and keep your bag beside you.',
    ],
    source: UK_SAFETY,
  },
  {
    id: 'cab-cancel',
    ask: 'The app driver wants cash or cancels. What can I do?',
    say: 'Do not pay extra outside the app. Cancel, give the reason "driver asked", and book another.',
    more: ['Take a picture of the screen before you cancel.', 'Charged for it? Complain in the app under that trip.'],
    source: null,
    unsure: 'Rules differ by state. The app shows the fee before you cancel.',
  },
  {
    id: 'drunk-driver',
    ask: 'The driver is drunk or drives madly. What do I do?',
    say: 'Get out at the next place with light and people. Say you feel sick, and do not argue about the money.',
    more: [
      'The driver will not stop? Call 112, and say the number plate and the road.',
      'On a bus, tell the conductor, and get down at the next stand.',
    ],
    source: null,
    unsure: SENSE,
  },
  {
    id: 'motion-sickness',
    ask: 'I get sick on hill roads. What helps?',
    say: 'Sit in front, look far ahead and open the window. Do not read or look at the phone.',
    more: [
      'Eat light before you go. Nothing spicy, no alcohol.',
      'Ask for a short stop and walk a little.',
      'A pharmacist can give you something. Ask before the ride.',
    ],
    source: from('NHS, motion sickness', 'https://www.nhs.uk/conditions/motion-sickness/'),
  },
  {
    id: 'night-bus',
    ask: 'What do I carry on a night bus?',
    say: 'A warm layer, water, a power bank, tissue and something to eat. Keep money, phone and ID on your body.',
    more: [
      'Use the toilet before you board. Most buses have none.',
      'At a stop, note the number plate before you walk off.',
      'Put your own lock on the bag in the hold.',
    ],
    source: null,
    unsure: SENSE,
  },
  {
    id: 'bus-no-show',
    ask: 'My bus did not come. What now?',
    say: 'Call the number on the ticket, and ask at the next shop if the pick-up point is right. Often it is across the road.',
    more: [
      'Take a picture of the place with the time.',
      'Really gone? Ask for the refund in the app you booked in.',
      'Look for a state bus at the main stand.',
    ],
    source: null,
    unsure: 'The refund rule stands on your ticket, or in the app under that booking.',
  },

  // ---------- money and phone ----------
  {
    id: 'no-cash',
    ask: 'I have no cash and the ATM does not work. What now?',
    say: 'Try the ATM of another bank, best one inside a branch. Or pay by UPI, and ask a hotel or shop for cash against UPI.',
    more: [
      'Money gone but no cash came out? Keep the slip and tell your bank today.',
      'In the hills, take cash in the last big town.',
      'Keep a few small notes apart from your wallet.',
    ],
    source: null,
    unsure: 'Your bank app shows ATMs nearby, but not if they have cash.',
  },
  {
    id: 'upi-offline',
    ask: 'How do I pay by UPI without internet?',
    say: 'Dial *99# from the number your bank knows, and follow the menu. It needs network, but no internet. Up to Rs 5,000 each time.',
    more: ['You need your UPI PIN.', 'It may cost a small fee.', 'Try it once at home. Not every bank and network has it.'],
    source: from(
      'Ujjivan Small Finance Bank, UPI without internet',
      'https://www.ujjivansfb.bank.in/banking-blogs/banking-services/upi-payments-without-internet',
    ),
    unsure: 'The NPCI page would not open, and others name a higher limit. The menu tells you if the amount is too high.',
  },
  {
    id: 'upi-lite',
    ask: 'What is UPI Lite?',
    say: 'A small purse inside your UPI app. You fill it once, then pay up to Rs 1,000 each time without a PIN.',
    more: [
      'It helps when the bank is slow. Plain UPI Lite still needs internet.',
      'Only UPI Lite X works offline, by touching two phones that both have NFC. Up to Rs 500.',
      'Lose the phone, and someone may spend what is in it.',
    ],
    source: from(
      'Ujjivan Small Finance Bank, UPI Lite',
      'https://www.ujjivansfb.bank.in/banking-blogs/banking-services/upi-lite-litex-vs-regular-upi-guide',
    ),
  },
  {
    id: 'upi-failed',
    ask: 'UPI says failed but the money is gone. What now?',
    say: 'Wait, and do not pay again at once. Look in your bank account first: most of these come back by themselves.',
    more: ['Show the shop your screen, with the reference number.', 'Still gone tomorrow? Complain in the UPI app, under that payment.'],
    source: null,
    unsure: 'Your UPI app shows the state of the payment, and has a help button beside it.',
  },
  {
    id: 'sim-kashmir',
    ask: 'Does my SIM work in Jammu, Kashmir and Ladakh?',
    say: 'Postpaid, yes. A prepaid SIM from another state does not work there, for security reasons.',
    more: [
      'Ask your operator before you leave. Going postpaid takes time.',
      'Or buy a local SIM with your original ID.',
      'Save maps and tickets on the phone.',
    ],
    source: from(
      'Greater Kashmir, prepaid roaming',
      'https://www.greaterkashmir.com/jammu/no-plan-to-remove-ban-on-prepaid-mobile-roaming-for-jk/',
    ),
    unsure: 'The report is from 2018. Travel pages still say the same. Your operator knows for sure.',
  },
  {
    id: 'sim-northeast',
    ask: 'Does my SIM work in the north-east?',
    say: 'Most likely yes, prepaid too. But signal is thin in the hills, so save maps, tickets and permits on the phone.',
    more: ['Ask at the hotel which network works best there.', 'Two SIMs from two companies help.'],
    source: null,
    unsure: 'The page of the telecom department would not open. Ask your operator before you leave.',
  },

  // ---------- hotel ----------
  {
    id: 'hotel-full',
    ask: 'The hotel says it is full although I paid. What now?',
    say: 'Show the booking and the payment, and call the site you booked on while you stand at the desk. Ask for another room of the same kind.',
    more: [
      'Get the "no" in writing, or take a picture.',
      'No help? The consumer helpline is 1915, from 8 in the morning to 8 at night.',
      'Late at night, take a room first and fight tomorrow.',
    ],
    source: from('National Consumer Helpline', 'https://consumerhelpline.gov.in/public/'),
  },
  {
    id: 'hotel-id',
    ask: 'Does the hotel need my original ID?',
    say: 'The hotel must check who you are, so have an original photo ID with you. It need not be Aadhaar: licence, voter card or passport are fine.',
    more: [
      'Show it, and take it back at once. Do not leave it at the desk.',
      'They want a copy of Aadhaar? Ask if it is enough to show it, or give another ID.',
      'Ask by phone first if they take local IDs and single guests.',
    ],
    source: from(
      'Business Today, ID at hotels',
      'https://www.businesstoday.in/india/story/do-you-still-need-aadhaar-for-hotel-check-ins-heres-what-is-changing-552102-2026-08-30',
    ),
    unsure: 'New rules against Aadhaar copies are on the way. Ask the hotel what it accepts.',
  },
  {
    id: 'early-check-in',
    ask: 'Can I check in early?',
    say: 'Call the hotel the evening before and ask. If the room is not ready, leave the bag at the desk and go for breakfast.',
    more: ['Ask what it costs before you say yes.', 'Coming before dawn? Booking the night before may be the only sure way.'],
    source: null,
    unsure: 'Every hotel decides for itself. The hour stands on your booking.',
  },
  {
    id: 'shower-after-checkout',
    ask: 'Where can I shower after I check out?',
    say: 'Ask the hotel kindly. Many have a spare bathroom, and let you leave the bag until the evening.',
    more: ['Or ask for a late check-out, and for the price.', 'At a big station, try the waiting room.'],
    source: null,
    unsure: 'Ask at check-in, not at the end.',
  },

  // ---------- manners ----------
  {
    id: 'temple-clothes',
    ask: 'What do I wear to a temple?',
    say: 'Cover shoulders and knees. Some temples ask for more: at Tirumala men wear a dhoti or pyjama with an upper cloth, women a saree or churidar.',
    more: ['Carry a light cloth. It covers head, shoulders or legs.', 'In a gurudwara everyone covers the head.'],
    source: from('Tirumala Tirupati Devasthanams, dress code', 'https://www.tirumala.org/DressCode.aspx'),
    unsure: 'Every temple has its own rule. Look at the board outside.',
  },
  {
    id: 'temple-shoes',
    ask: 'Where do I leave my shoes at a temple?',
    say: 'At the shoe stand by the gate. Take the token, and keep it. Shoes never go inside.',
    more: ['Carry socks. Stone is hot at noon and cold at dawn.', 'Wear old slippers on a temple day.'],
    source: null,
    unsure: 'The stand may be free or ask for a few coins. Ask before you hand them over.',
  },
  {
    id: 'temple-phone-leather',
    ask: 'Can I take a phone, camera or leather into a temple?',
    say: 'Often not. Look at the board at the gate, and leave phone, belt and wallet of leather at the counter or in the hotel.',
    more: [
      'Take the money out of the wallet first.',
      'Agree where to meet. Nobody can call inside.',
      'Never photograph the main idol without asking.',
    ],
    source: null,
    unsure: 'It differs from temple to temple. The temple website or the guard at the gate knows.',
  },
  {
    id: 'photo-ban',
    ask: 'What must I not photograph?',
    say: 'No army posts, soldiers, border posts or checkpoints. Be careful at airports, railway stations and government buildings too.',
    more: [
      'At a bridge or a dam, look for a "no photography" board.',
      'Someone in uniform says no? Put it away, and delete it if asked.',
      'Ask people before you take their picture.',
    ],
    source: UK_SAFETY,
    unsure: 'No list of forbidden bridges was found. If a guard stands there, ask first.',
  },
  {
    id: 'tipping',
    ask: 'How much do I tip?',
    say: 'Nobody can demand a tip. Round up the bill in a small place, and leave a little more where you were served well.',
    more: [
      'Look at the bill first. A service charge may be on it already.',
      'A porter or a guide: agree on the price before, then add a little.',
    ],
    source: null,
    unsure: 'This is custom, not a rule. Ask your hotel what is usual there.',
  },
  {
    id: 'bargain',
    ask: 'How do I bargain?',
    say: 'Smile, ask the price at two or three stalls, then say what you want to pay. Ready to walk away? Then you get the best price.',
    more: ['Not where a price is printed.', 'Once you both say yes, you buy.', 'Do not fight over ten rupees with someone poor.'],
    source: null,
    unsure: 'This is custom, not a rule.',
  },
  {
    id: 'alcohol-states',
    ask: 'Where is alcohol forbidden?',
    say: 'In Bihar, Gujarat, Mizoram and Nagaland. Do not drink it, and do not carry any through: you can be arrested.',
    more: [
      'Elsewhere the age differs from state to state. Ask before you buy.',
      'Never drink in a park or on the street.',
      'On festivals and election days shops are often shut.',
    ],
    source: UK_SAFETY,
    unsure: 'The same page names Lakshadweep too, where the law is changing. Ask your hotel.',
  },
  {
    id: 'veg-jain',
    ask: 'How do I find vegetarian or Jain food?',
    say: 'Look for "Pure Veg" on the board. For Jain food say: no onion, no garlic, no potato, nothing that grows under the ground.',
    more: [
      'On a packet, a green mark means vegetarian.',
      'Ask if the gravy or the oil is shared with meat or egg.',
      'In the north-east carry something of your own.',
    ],
    source: null,
    unsure: 'The food authority page would not open. Ask the cook, not only the waiter.',
  },

  // ---------- health ----------
  {
    id: 'water-safe',
    ask: 'Is the water safe to drink?',
    say: 'Not from the tap. Drink from a sealed bottle, or water that was boiled or filtered. No ice.',
    more: ['Feel if the seal of the bottle is whole.', 'Brush your teeth with safe water too.', 'Hot tea is a good choice.'],
    source: from('CDC, food and water on a journey', 'https://wwwnc.cdc.gov/travel/page/food-water-safety'),
  },
  {
    id: 'street-food',
    ask: 'Can I eat street food?',
    say: 'Eat what is cooked in front of you and comes steaming hot. Leave cut fruit, raw salad, chutney and open juice.',
    more: ['Go where many people eat.', 'Fruit you peel yourself is fine.', 'Wash your hands first.'],
    source: from('CDC, food and water on a journey', 'https://wwwnc.cdc.gov/travel/page/food-water-safety'),
  },
  {
    id: 'loose-motion',
    ask: 'I have loose motions. What do I do?',
    say: 'Drink ORS in small sips, again and again, and rest. Blood in it, or no water stays down? See a doctor today.',
    more: [
      'Mix it with safe water, just as the packet says.',
      'No fruit juice and no fizzy drinks.',
      'Very weak, confused or a terrible belly pain: call 108 or 112 now.',
    ],
    source: from('NHS, diarrhoea and vomiting', 'https://www.nhs.uk/conditions/diarrhoea-and-vomiting/'),
  },
  {
    id: 'fever',
    ask: 'I have a fever. What do I do?',
    say: 'Rest and drink a lot of water. See a doctor today, and ask for a dengue and a malaria test.',
    more: [
      'No ibuprofen and no aspirin: with dengue they can make you bleed.',
      'Bleeding, hard to breathe, bad belly pain or confused: call 108 or 112 now.',
      'Feeling worse when the fever falls is a warning. Go to hospital.',
    ],
    source: from('WHO, dengue', 'https://www.who.int/news-room/fact-sheets/detail/dengue-and-severe-dengue'),
  },
  {
    id: 'dog-monkey-bite',
    ask: 'A dog or a monkey bit me. What do I do?',
    say: 'Wash the wound now with soap and running water for 15 minutes. Then go to a hospital today for the rabies vaccine.',
    more: [
      'A scratch counts too. So does a lick on broken skin.',
      'No chilli, turmeric, oil or lime on it.',
      'Do not wait to see if the animal falls ill. Once rabies shows, it is too late.',
    ],
    source: from('WHO, rabies', 'https://www.who.int/news-room/fact-sheets/detail/rabies'),
  },
  {
    id: 'snake-bite',
    ask: 'A snake bit me. What do I do?',
    say: 'Keep still and get to a hospital now: call 108 or 112. Do not walk or drive yourself, and keep the bitten limb from moving.',
    more: [
      'Take off rings, watch and shoes before it swells.',
      'Do not tie it, cut it, suck it or wash it. Eat and drink nothing.',
      'Do not catch the snake. Go even if it does not hurt.',
    ],
    source: from(
      'Indian health ministry, snake bite guidelines',
      'https://ncdc.mohfw.gov.in/uploads/pdf/Standard-Treatment-Guidelines-for-Management-of-Snake-Bite.pdf',
    ),
  },
  {
    id: 'leech',
    ask: 'A leech is on my leg. What do I do?',
    say: 'Stay calm and do not tear it off: a part can stay in the skin. When it is full it lets go by itself, in about 20 to 40 minutes.',
    more: [
      'Then wash the place and press a clean cloth on it.',
      'It bleeds for a while. Bleeding that does not stop: see a doctor today.',
      'In wet forest, pull long socks over your trousers.',
    ],
    source: from('DermNet, leeches', 'https://dermnetnz.org/topics/leeches'),
    unsure: 'Health pages disagree on how to get it off sooner. Ask your guide.',
  },
  {
    id: 'altitude',
    ask: 'How do I avoid mountain sickness?',
    say: 'Go up slowly. Above 2,500 metres, rest on the first day, drink water and take no alcohol.',
    more: [
      'Headache or feeling sick? Go no higher today.',
      'Worse, or no better after 1 day? Go down 300 to 1,000 metres.',
      'Confused, stumbling or breathless at rest: go down now and call 108 or 112.',
    ],
    source: from('NHS, altitude sickness', 'https://www.nhs.uk/conditions/altitude-sickness/'),
  },
  {
    id: 'january-cold',
    ask: 'How cold is it in January, and what do I wear?',
    say: 'In the north and in the hills the nights are bitter. Wear several loose layers, and cover head, neck, hands and feet.',
    more: [
      'Stay dry. Change wet socks at once.',
      'Never burn coal in a closed room. Its gas can kill.',
      'Shivering that will not stop? Get indoors now.',
    ],
    source: from(
      'Punjab government, cold wave advice',
      'https://revenue.punjab.gov.in/sites/default/files/Advisory%20for%20Cold%20Wave-2023-24%20%26%20Do%27s%20and%20Don%27ts%20_Dt%2019.12.2023_0.pdf',
    ),
  },
  {
    id: 'january-fog',
    ask: 'What does the fog in January do to my trip?',
    say: 'In the north, trains and morning flights run hours late. Check the train before you leave for the station, and plan no tight change.',
    more: [
      'Take a noon flight rather than one at dawn.',
      'Do not go by road in thick fog. Wait until it lifts.',
      'Carry food, water and a warm layer.',
    ],
    source: from(
      'All India Radio News, fog and trains',
      'https://www.newsonair.gov.in/dense-fog-conditions-in-northern-parts-of-country-impacted-train-operations',
    ),
  },

  // ---------- trouble ----------
  {
    id: 'followed',
    ask: 'Someone is following me. What do I do?',
    say: 'Go where there are people and light: a shop, a hotel, a ticket office. Say "please help me", and call 112.',
    more: [
      'Do not go to your room while they can see it.',
      'Call someone, and say loudly where you are.',
      'On a train, call 139 and walk to the examiner.',
    ],
    source: UK_SAFETY,
  },
  {
    id: 'fight',
    ask: 'There is a fight, or someone wants one. What do I do?',
    say: 'Walk away, even if you are right. Say sorry, keep your hands low, and go where other people are.',
    more: ['Do not film it.', 'Hurt, or they will not let you go? Call 112.', 'After an accident, go to the police, not into the crowd.'],
    source: null,
    unsure: SENSE,
  },
  {
    id: 'lost-phone',
    ask: 'My phone is lost or stolen. What do I do first?',
    say: 'Call your operator from another phone and block the SIM. Then block UPI and cards at your bank.',
    more: [
      'Go to the police for a report.',
      'Then block the phone itself on sancharsaathi.gov.in. You need its IMEI number.',
      'Found again? You can unblock it there.',
    ],
    source: from('Sanchar Saathi, lost phone', 'https://sancharsaathi.gov.in/'),
    unsure: 'The form on that page shows which papers it wants. Have the police report ready.',
  },
  {
    id: 'lost-wallet',
    ask: 'I lost my wallet. What do I do first?',
    say: 'Block the cards now, in the bank app or with the number on your bank papers. Then look where you last paid.',
    more: [
      'Money already gone from the account? Call 1930.',
      'Get a police report for the ID cards.',
      'DigiLocker shows your Aadhaar and licence meanwhile.',
    ],
    source: null,
    unsure: 'Take the number of your bank from its own app, never from a web search.',
  },
  {
    id: 'bank-fraud',
    ask: 'Money was stolen from my account. What do I do?',
    say: 'Call 1930 at once, then your bank. The faster you call, the better the chance to stop the money.',
    more: [
      'Report it on cybercrime.gov.in too.',
      'Keep the messages and the reference number.',
      'Nobody honest asks for your PIN or OTP to give money back.',
    ],
    source: from('Ministry of Home Affairs, cyber crime', 'https://i4c.mha.gov.in/ncrp.aspx'),
  },
  {
    id: 'police-complaint',
    ask: 'How do I make a police complaint far from home?',
    say: 'Go to any police station. They must take it even if it happened elsewhere: ask for a "Zero FIR", and for your free copy.',
    more: [
      'Write down place, time and what is missing before you go.',
      'They refuse? Ask for the officer in charge, and stay polite.',
      'On a train, the examiner has the form.',
    ],
    source: from(
      'Government of India, the new criminal laws',
      'https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/jul/doc2025730595601.pdf',
    ),
  },
  {
    id: 'permits',
    ask: 'Where do I need a permit as an Indian?',
    say: 'For Arunachal Pradesh, Nagaland, Mizoram and Manipur you need an Inner Line Permit before you enter. Get it on the website of the state.',
    more: [
      'In Sikkim and Ladakh only places near the border need one, such as Nathu La or Pangong.',
      'Carry a print and the same ID you applied with.',
      'Use only a site that ends in .gov.in.',
    ],
    source: PERMITS,
    unsure: 'Rules change. Look at the website of the state a week before.',
  },
  {
    id: 'bandh',
    ask: 'There is a bandh. What do I do?',
    say: 'Stay in, and ask the hotel until when it lasts. Keep away from crowds and marches: they can turn violent.',
    more: [
      'Buy water and food while a shop is open.',
      'Roads may be shut and the internet off. Send a message home now.',
      'Call 139 or the airline before you set out.',
    ],
    source: UK_SAFETY,
  },
  {
    id: 'landslide',
    ask: 'There is a landslide on the road. What do I do?',
    say: 'Get away from it, and out of the valley bottom. More can come down, so never walk across it.',
    more: [
      'Listen: cracking trees or knocking stones mean go now.',
      'A stream that turns muddy all at once is a warning too.',
      'Turn back to the last town, and take a room.',
    ],
    source: from('Manipur disaster authority, landslides', 'https://msdma.mn.gov.in/uploads/site1/docs/Landslide.pdf'),
  },
  {
    id: 'festival-crowd',
    ask: 'How do I stay safe in a festival crowd?',
    say: 'Stay at the edge, and know your way out. If it gets so tight that you are pushed, leave at once, to the side.',
    more: [
      'In a crush, stay on your feet and keep your face up for air.',
      'Fallen? Curl up, arms over the chest, head in.',
      'Agree on a meeting point. Phones may not work.',
    ],
    source: from(
      'Deccan Herald, crowd safety',
      'https://www.deccanherald.com/specials/from-kumbh-mela-to-concerts-crowd-safety-rules-everyone-must-know-3781634',
    ),
  },

  // ---------- flights ----------
  {
    id: 'flight-delayed',
    ask: 'My flight is delayed. What can I ask for?',
    say: 'Food and drink at the desk, after 2 hours on a short flight. More than 6 hours late: another flight or all your money back.',
    more: [
      'Over 24 hours, or over 6 hours for a flight between 8 pm and 3 am: a hotel.',
      'In fog or a storm the airline need not pay for these.',
      'Ask, and keep your bills. Nobody offers it unasked.',
    ],
    source: FLIGHT_RULES,
    unsure: COPY,
  },
  {
    id: 'flight-cancelled',
    ask: 'My flight is cancelled. What can I ask for?',
    say: 'You choose: another flight, or all your money back. Go to the desk and call the airline at the same time.',
    more: [
      'Told late, and it is their fault? They may owe you money on top.',
      'Not for fog, storm or a strike.',
      'Give the airline your own phone number when you book.',
    ],
    source: FLIGHT_RULES,
    unsure: COPY,
  },
  {
    id: 'web-check-in',
    ask: 'How does web check-in work?',
    say: 'Open the app of the airline, type the PNR and your name, and save the boarding pass on the phone.',
    more: [
      'A seat may cost money. Look for a free one, or skip that step.',
      'With a bag to check in, still go to the counter.',
      'Carry your original ID to the airport.',
    ],
    source: null,
    unsure: 'The airline pages would not open. Your booking mail says when check-in opens and closes.',
  },
  {
    id: 'power-bank-flight',
    ask: 'Can I take a power bank on the flight?',
    say: 'Yes, in your hand bag only, never in the checked bag. Do not charge anything with it on board.',
    more: ['Keep it with you, not in the locker above.', 'It gets hot or smells? Call the crew at once.'],
    source: from(
      'Deccan Herald, DGCA rule on power banks',
      'https://www.deccanherald.com/india/no-charging-power-banks-on-flights-dgca-issues-stricter-safety-norms-3851979',
    ),
  },
]

const byId = new Map(BASICS.map((b) => [b.id, b]))
export const basicsOf = (id: string): Basic | undefined => byId.get(id)
