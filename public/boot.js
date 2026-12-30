// Runs before everything else, also on a thin line: words within a second or two, then the flat print of the place.
// The moving walk takes over when it is ready. Names and inks are checked against the app by tests/e2e/world.spec.ts.
;(() => {
  const S = {
    rajasthan: 'RJ|राजस्थान|17|#26102c|#ffb556',
    gujarat: 'GJ|ગુજરાત|57|#fff6df|#3b70d4',
    'madhya-pradesh': 'MP|मध्य प्रदेश|30|#17221f|#f6dfae',
    chhattisgarh: 'CG|छत्तीसगढ़|22|#0f221b|#ebf1bd',
    telangana: 'TG|తెలంగాణ|25|#170f35|#d9caff',
    maharashtra: 'MH|महाराष्ट्र|49|#1f1230|#ffd79a',
    goa: 'GA|गोंय|47|#0a1f3d|#b4f0e4',
    karnataka: 'KA|ಕರ್ನಾಟಕ|24|#24122b|#ffe070',
    kerala: 'KL|കേരളം|54|#06262b|#d8f2ac',
    'tamil-nadu': 'TN|தமிழ்நாடு|50|#1a1242|#93d8ff',
    'andhra-pradesh': 'AP|ఆంధ్ర ప్రదేశ్|25|#1e0f26|#ffd9c2',
    odisha: 'OD|ଓଡ଼ିଶା|19|#142230|#ffcd84',
    'west-bengal': 'WB|পশ্চিমবঙ্গ|23|#10132c|#ffe250',
    jharkhand: 'JH|झारखंड|14|#fff6df|#2f3a68',
    bihar: 'BR|बिहार|49|#241a1c|#e9ddcb',
    'uttar-pradesh': 'UP|उत्तर प्रदेश|23|#fff6df|#7c4b7a',
    haryana: 'HR|हरियाणा|39|#1d2418|#e8f2d8',
    punjab: 'PB|ਪੰਜਾਬ|31|#1a1a2f|#bfe8ff',
    'himachal-pradesh': 'HP|हिमाचल प्रदेश|16|#0b1731|#d0e8f8',
    uttarakhand: 'UK|उत्तराखण्ड|18|#fff6df|#1d6071',
    sikkim: 'SK|सिक्किम|24|#101a3b|#ffc3ca',
    meghalaya: 'ML|Meghalaya|30|#0f2429|#d3e2e4',
    assam: 'AS|অসম|17|#0a2520|#e3f4c4',
    'arunachal-pradesh': 'AR|Arunachal Pradesh|46|#0e1a31|#ffd6b3',
    nagaland: 'NL|Nagaland|29|#fff6df|#4a2f4f',
    manipur: 'MN|ꯃꯅꯤꯄꯨꯔ|32|#0e1d39|#d0eaff',
    tripura: 'TR|ত্রিপুরা|25|#11201a|#fff1a2',
    mizoram: 'MZ|Mizoram|23|#fff6df|#2c4092',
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
  /** Where the page is put for a state: one is four screens of road, as in the walk itself. */
  const spot = (n) => (n + (n ? 0.14 : 0.085)) * innerHeight * 4
  let at = -1
  let asked = 0
  let on = false
  /** Where the thumb took hold of this print, when it last moved, and whether this swipe has turned one already. */
  let own = 0
  let last = 0
  let turned = false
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
  slowly.textContent = 'He is coming on a slow line. Scroll, and turn the prints.'
  wait.append(boot.querySelector('svg').cloneNode(true), slowly)
  const src = (small, n = at) => `/prints/${S[all[n]].slice(0, 2)}${wide ? (small ? '-ws' : '-w') : small ? '-s' : ''}.webp`
  const got = new Set()
  const ahead = (n) => {
    if (!on || !all[n] || got.has(n)) return
    const i = new Image()
    i.onload = () => got.add(n)
    i.src = src(true, n)
  }
  print.onload = () => {
    // The print opens out of the flame, once.
    boot.classList.add('lit')
    got.add(at)
    // The next one is fetched ahead, so that turning a page is not a page of darkness.
    ahead(at + 1)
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
    boot.style.setProperty('--x', `${S[all[n]].split('|')[2]}%`)
    if (on) {
      // Every state has its own match: dark, until its print is here.
      if (!got.has(n)) boot.classList.remove('lit')
      asked = performance.now()
      print.src = src(true)
      dispatchEvent(new Event('aw-flat'))
    }
  }
  /** Another print is laid on the pile, whole and with him in it. The one before stays under it until it lies there. */
  const lay = (n) => {
    if (n === at || !all[n]) return
    const under = got.has(n) && got.has(at) ? print.cloneNode() : null
    const back = n < at
    if (under) print.before(under)
    place(n)
    print.classList.remove('turn')
    boot.style.setProperty('--from', back ? '-104%' : '104%')
    if (!under) return
    void print.offsetWidth
    print.classList.add('turn')
    setTimeout(() => under.remove(), 420)
  }
  /** One swipe turns one print, however hard it was. Whoever keeps rolling, or lets him walk, gets the next after most of a screen. */
  const turn = () => {
    const now = performance.now()
    if (now - last > 160) {
      own = before
      turned = false
    }
    last = now
    before = scrollY
    const d = scrollY - own
    if (Math.abs(d) > (turned ? innerHeight * 0.8 : 56)) {
      window.__boot.moved = true
      own = scrollY
      turned = true
      lay(Math.max(0, Math.min(all.length - 1, at + Math.sign(d))))
    }
  }
  let before = 0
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
      scrollTo(0, spot(first))
    }
    own = before = scrollY
    addEventListener('scroll', turn, { passive: true })
    dispatchEvent(new Event('aw-flat'))
  }
  // How long this small file took says what the line is like. A busy phone on a quick line still gets its match.
  const slow = (performance.getEntriesByName(me)[0]?.duration ?? 0) > 300
  const id = setTimeout(show, slow ? 0 : 2500)
  window.__boot = {
    moved: false,
    show,
    /** Which state's print lies on top, and another one asked for by name. */
    at: () => at,
    go: (n) => {
      scrollTo(0, spot(n))
      own = before = scrollY
      last = performance.now()
      turned = true
      lay(n)
    },
    hide: () => {
      clearTimeout(id)
      removeEventListener('scroll', turn)
      document.body.style.minHeight = ''
    },
  }
})()
