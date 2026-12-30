// Runs before everything else, also on a thin line: words within a second or two, then the flat print of the place.
// The moving walk takes over when it is ready. Names and inks are checked against the app by tests/e2e/world.spec.ts.
;(() => {
  const S = {
    rajasthan: 'RJ|राजस्थान|24|#26102c|#ffb556',
    gujarat: 'GJ|ગુજરાત|46|#fff6df|#3b70d4',
    'madhya-pradesh': 'MP|मध्य प्रदेश|30|#17221f|#f6dfae',
    chhattisgarh: 'CG|छत्तीसगढ़|20|#0f221b|#ebf1bd',
    telangana: 'TG|తెలంగాణ|27|#170f35|#d9caff',
    maharashtra: 'MH|महाराष्ट्र|50|#1f1230|#ffd79a',
    goa: 'GA|गोंय|47|#0a1f3d|#b4f0e4',
    karnataka: 'KA|ಕರ್ನಾಟಕ|24|#24122b|#ffe070',
    kerala: 'KL|കേരളം|36|#06262b|#d8f2ac',
    'tamil-nadu': 'TN|தமிழ்நாடு|50|#1a1242|#93d8ff',
    'andhra-pradesh': 'AP|ఆంధ్ర ప్రదేశ్|25|#1e0f26|#ffd9c2',
    odisha: 'OD|ଓଡ଼ିଶା|19|#142230|#ffcd84',
    'west-bengal': 'WB|পশ্চিমবঙ্গ|19|#10132c|#ffe250',
    jharkhand: 'JH|झारखंड|21|#fff6df|#37583a',
    bihar: 'BR|बिहार|49|#241a1c|#e9ddcb',
    'uttar-pradesh': 'UP|उत्तर प्रदेश|27|#1f1434|#ffd2ac',
    haryana: 'HR|हरियाणा|38|#1d2418|#e8f2d8',
    punjab: 'PB|ਪੰਜਾਬ|23|#1a1a2f|#bfe8ff',
    'himachal-pradesh': 'HP|हिमाचल प्रदेश|16|#0b1731|#d0e8f8',
    uttarakhand: 'UK|उत्तराखण्ड|18|#fff6df|#1d6071',
    sikkim: 'SK|सिक्किम|26|#101a3b|#ffc3ca',
    meghalaya: 'ML|Meghalaya|30|#0f2429|#d3e2e4',
    assam: 'AS|অসম|15|#0a2520|#e3f4c4',
    'arunachal-pradesh': 'AR|Arunachal Pradesh|28|#0e1a31|#ffd6b3',
    nagaland: 'NL|Nagaland|37|#fff6df|#4a2f4f',
    manipur: 'MN|ꯃꯅꯤꯄꯨꯔ|32|#0e1d39|#d0eaff',
    tripura: 'TR|ত্রিপুরা|26|#11201a|#fff1a2',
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
    // No key in the address and nothing kept here yet: a stranger, or the owner with the file still to load.
    const fresh = page === 'go' && !location.hash && !navigator.serviceWorker?.controller
    if (fresh) {
      boot.classList.add('first')
      const b = document.createElement('b')
      b.textContent = 'This box belongs to one traveller'
      const walk = document.createElement('a')
      walk.href = '/'
      walk.textContent = 'I just want to walk along'
      p.append(b, 'Is it yours? Get your trip file ready, or the code on your laptop. It opens in a few seconds, and later without a signal.', walk)
    } else p.textContent = page === 'go' ? 'Your trip is coming to this phone. After this one time it opens without a signal.' : 'One moment.'
    boot.append(p)
    // Whoever opens this in trouble does not wait for anything.
    const q = document.createElement('p')
    q.className = 'b-go b-call'
    for (const [n, what] of [
      ['112', 'Danger'],
      ['139', 'Trains'],
    ]) {
      const a = document.createElement('a')
      a.href = `tel:${n}`
      a.textContent = `${what} ${n}`
      q.append(a)
    }
    boot.append(q)
  }
  if (!boot || (page && page !== 'walk') || !S[slug]) return
  const el = (tag, cls) => {
    const e = document.createElement(tag)
    e.className = cls
    return e
  }
  const all = Object.keys(S)
  const wide = innerWidth > innerHeight
  /** One state is four screens of road, as in the walk itself. */
  const road = () => innerHeight * 4
  let at = -1
  let asked = 0
  let on = false
  let own = 0
  const print = el('img', 'b-print')
  print.alt = ''
  print.fetchPriority = 'high'
  const words = el('div', 'b-words')
  const big = el('p', 'b-own')
  const slip = el('div', 'b-slip')
  const eng = el('b', '')
  const says = el('span', '')
  says.textContent = 'One of 28 states. One person walking.'
  slip.append(eng, says)
  words.append(big, slip)
  const wait = el('p', 'b-wait')
  const slowly = el('span', '')
  slowly.textContent = 'He is on his way. The line is slow. Scroll, and turn the prints.'
  wait.append(boot.querySelector('svg').cloneNode(true), slowly)
  const src = (small, n = at) => `/prints/${S[all[n]].slice(0, 2)}${wide ? (small ? '-ws' : '-w') : small ? '-s' : ''}.webp`
  const got = new Set()
  const ahead = (n) => {
    if (!on || !all[n] || got.has(n)) return
    got.add(n)
    new Image().src = src(true, n)
  }
  print.onload = () => {
    // The print opens out of the flame, once.
    boot.classList.add('lit')
    // The next one is fetched ahead, so that turning a page is not a page of darkness.
    if (window.__boot.moved) ahead(at + 1)
    else setTimeout(() => ahead(at + 1), 1200)
    // The small one came first. The sharp one takes its place without a blink, unless the walk itself needs the line more.
    if (!print.src.endsWith(src(true)) || performance.now() - asked > 600) return
    const next = new Image()
    const n = at
    next.fetchPriority = 'high'
    next.onload = () => {
      if (n === at) print.src = next.src
    }
    next.src = src(false)
  }
  const place = (n) => {
    at = n
    const [, name, , ink, rim] = S[all[n]].split('|')
    const latin = all[n].replace(/(^|-)([a-z])/g, (_, a, b) => (a ? ' ' : '') + b.toUpperCase())
    big.textContent = name
    big.style.setProperty('--ink', ink)
    big.style.setProperty('--rim', rim)
    big.classList.toggle('long', name.length > 9)
    eng.textContent = name === latin ? '' : latin
    if (on) {
      // Every state has its own match: dark, until its print is here.
      if (!got.has(n)) boot.classList.remove('lit')
      asked = performance.now()
      print.src = src(true)
    }
  }
  /** Under the thumb the print moves along, and at the border the next one comes. */
  const turn = () => {
    const p = Math.max(0, Math.min(all.length - 0.001, scrollY / road()))
    if (Math.abs(scrollY - own) > 24) window.__boot.moved = true
    if (Math.floor(p) !== at) place(Math.floor(p))
    const x = +S[all[at]].split('|')[2]
    const u = window.__boot.moved ? p - at - (at === first ? own / road() - at : 0) : 0
    boot.style.setProperty('--x', `${Math.max(0, Math.min(100, x + u * 45))}%`)
    boot.style.setProperty('--by', `${(-u * 5).toFixed(2)}%`)
    boot.style.setProperty('--big', 1 + Math.min(0.12, Math.abs(u) * 0.3))
  }
  const first = all.indexOf(slug)
  place(first)
  boot.append(print, words, wait)
  const show = () => {
    if (on) return
    on = true
    boot.classList.add('on')
    asked = performance.now()
    print.src = src(true)
    // The road is there before the walk is, so the first touch is answered.
    if (!scrollY) {
      history.scrollRestoration = 'manual'
      document.body.style.minHeight = `${all.length * 400 + 200}lvh`
      scrollTo(0, (first + (first ? 0.14 : 0.085)) * road())
    }
    own = scrollY
    turn()
    addEventListener('scroll', turn, { passive: true })
    dispatchEvent(new Event('aw-flat'))
  }
  // How long this small file took says what the line is like. A busy phone on a quick line still gets its match.
  const slow = (performance.getEntriesByName(me)[0]?.duration ?? 0) > 300
  const id = setTimeout(show, slow ? 0 : 2500)
  window.__boot = {
    moved: false,
    show,
    hide: () => {
      clearTimeout(id)
      removeEventListener('scroll', turn)
      document.body.style.minHeight = ''
    },
  }
})()
