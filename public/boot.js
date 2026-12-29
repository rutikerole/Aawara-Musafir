// Runs before everything else, also on a thin line: words within a second or two, then the flat print of the place.
// The moving walk takes over when it is ready. Names and inks are checked against the app by tests/e2e/world.spec.ts.
;(() => {
  const S = {
    rajasthan: 'RJ|राजस्थान|24|#26102c|#ffb556',
    gujarat: 'GJ|ગુજરાત|46|#fff6df|#3b70d4',
    'madhya-pradesh': 'MP|मध्य प्रदेश|21|#17221f|#f6dfae',
    chhattisgarh: 'CG|छत्तीसगढ़|19|#0f221b|#ebf1bd',
    telangana: 'TG|తెలంగాణ|27|#170f35|#d9caff',
    maharashtra: 'MH|महाराष्ट्र|50|#1f1230|#ffd79a',
    goa: 'GA|गोंय|50|#0a1f3d|#b4f0e4',
    karnataka: 'KA|ಕರ್ನಾಟಕ|27|#24122b|#ffe070',
    kerala: 'KL|കേരളം|36|#06262b|#d8f2ac',
    'tamil-nadu': 'TN|தமிழ்நாடு|22|#1a1242|#93d8ff',
    'andhra-pradesh': 'AP|ఆంధ్ర ప్రదేశ్|29|#1e0f26|#ffd9c2',
    odisha: 'OD|ଓଡ଼ିଶା|22|#142230|#ffcd84',
    'west-bengal': 'WB|পশ্চিমবঙ্গ|64|#10132c|#ffe250',
    jharkhand: 'JH|झारखंड|23|#fff6df|#37583a',
    bihar: 'BR|बिहार|49|#241a1c|#e9ddcb',
    'uttar-pradesh': 'UP|उत्तर प्रदेश|24|#1f1434|#ffd2ac',
    haryana: 'HR|हरियाणा|19|#1d2418|#e8f2d8',
    punjab: 'PB|ਪੰਜਾਬ|24|#1a1a2f|#bfe8ff',
    'himachal-pradesh': 'HP|हिमाचल प्रदेश|25|#0b1731|#d0e8f8',
    uttarakhand: 'UK|उत्तराखण्ड|29|#fff6df|#1d6071',
    sikkim: 'SK|सिक्किम|26|#101a3b|#ffc3ca',
    meghalaya: 'ML|Meghalaya|31|#0f2429|#d3e2e4',
    assam: 'AS|অসম|27|#0a2520|#e3f4c4',
    'arunachal-pradesh': 'AR|Arunachal Pradesh|28|#0e1a31|#ffd6b3',
    nagaland: 'NL|Nagaland|37|#fff6df|#4a2f4f',
    manipur: 'MN|ꯃꯅꯤꯄꯨꯔ|35|#0e1d39|#d0eaff',
    tripura: 'TR|ত্রিপুরা|28|#11201a|#fff1a2',
    mizoram: 'MZ|Mizoram|27|#fff6df|#2c4092',
  }
  // Asked at once: later nobody knows which script this is.
  const me = document.currentScript?.src ?? ''
  const boot = document.getElementById('boot')
  const [, page, state] = location.pathname.split('/')
  const slug = page ? state : 'rajasthan'
  if (boot && page && page !== 'walk') {
    // The companion on a thin line, the very first time. Later it is there before anyone could read this.
    const p = document.createElement('p')
    p.className = 'b-go'
    p.textContent = page === 'go' ? 'Your trip is coming to this phone. After this one time it opens without a signal.' : 'One moment.'
    boot.append(p)
  }
  if (!boot || (page && page !== 'walk') || !S[slug]) return
  const [code, own, x, ink, rim] = S[slug].split('|')
  const name = slug.replace(/(^|-)([a-z])/g, (_, a, b) => (a ? ' ' : '') + b.toUpperCase())
  const el = (tag, cls, text) => {
    const e = document.createElement(tag)
    e.className = cls
    if (text) e.textContent = text
    return e
  }
  boot.style.setProperty('--x', `${x}%`)
  const print = el('img', 'b-print')
  print.alt = ''
  print.fetchPriority = 'high'
  const wide = innerWidth > innerHeight
  const large = `/prints/${code}${wide ? '-w' : ''}.webp`
  let asked = 0
  print.onload = () => {
    // The small one came first. The sharp one takes its place without a blink, unless the walk itself needs the line more.
    if (print.src.endsWith(large) || performance.now() - asked > 600) return
    const next = new Image()
    next.fetchPriority = 'high'
    next.onload = () => {
      print.src = next.src
    }
    next.src = large
  }
  const words = el('div', 'b-words')
  const big = el('p', 'b-own', own)
  big.style.color = ink
  big.style.webkitTextStrokeColor = rim
  if (own.length > 9) big.classList.add('long')
  const slip = el('div', 'b-slip')
  if (own !== name) slip.append(el('b', '', name))
  slip.append(el('span', '', 'One of 28 states. One person walking.'))
  words.append(big, slip)
  const wait = el('p', 'b-wait')
  wait.append(boot.querySelector('svg').cloneNode(true), el('span', '', 'He is on his way. The line is slow here.'))
  boot.append(print, words, wait)
  const show = () => {
    boot.classList.add('on')
    asked = performance.now()
    print.src = `/prints/${code}-${wide ? 'ws' : 's'}.webp`
  }
  // How long this small file took says what the line is like. A busy phone on a quick line still gets its match.
  const slow = (performance.getEntriesByName(me)[0]?.duration ?? 0) > 300
  const id = setTimeout(show, slow ? 0 : 2500)
  window.__boot = { show, hide: () => clearTimeout(id) }
})()
