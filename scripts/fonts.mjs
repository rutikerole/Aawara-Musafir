// Downloads the few glyphs we need, once, and self-hosts them. All fonts: SIL Open Font License.
import fs from 'node:fs'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
const LATIN = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '₹–—‘’“”•·…°×→←↑↓éèāīūṭṇḍśṣĀĪŪ½✓'
const jobs = [
  ['anek', 'Anek+Latin:wdth,wght@75..125,300..800', LATIN],
  ['yatra', 'Yatra+One', `${LATIN}आवारामुसाफ़िरमाचिस`],
  [
    's-deva',
    'Anek+Devanagari:wght@800',
    'महाराष्ट्र गोंय छत्तीसगढ़ झारखंड सिक्किम बिहार उत्तर प्रदेश उत्तराखण्ड हिमाचल प्रदेश हरियाणा राजस्थान मध्य प्रदेश आवारा मुसाफ़िर',
  ],
  ['s-knda', 'Anek+Kannada:wght@800', 'ಕರ್ನಾಟಕ'],
  ['s-mlym', 'Anek+Malayalam:wght@800', 'കേരളം'],
  ['s-taml', 'Anek+Tamil:wght@800', 'தமிழ்நாடு'],
  ['s-telu', 'Anek+Telugu:wght@800', 'ఆంధ్ర ప్రదేశ్ తెలంగాణ'],
  ['s-orya', 'Anek+Odia:wght@800', 'ଓଡ଼ିଶା'],
  ['s-beng', 'Anek+Bangla:wght@800', 'পশ্চিমবঙ্গ অসম ত্রিপুরা'],
  ['s-guru', 'Anek+Gurmukhi:wght@800', 'ਪੰਜਾਬ'],
  ['s-gujr', 'Anek+Gujarati:wght@800', 'ગુજરાત'],
  ['s-mtei', 'Noto+Sans+Meetei+Mayek:wght@800', 'ꯃꯅꯤꯄꯨꯔ'],
]
fs.mkdirSync('public/fonts', { recursive: true })
for (const [name, fam, text] of jobs) {
  const css = await (
    await fetch(`https://fonts.googleapis.com/css2?family=${fam}&text=${encodeURIComponent([...new Set(text)].join(''))}`, {
      headers: { 'user-agent': UA },
    })
  ).text()
  const url = css.match(/src: url\((https:[^)]+)\) format\('woff2'\)/)?.[1]
  if (!url) {
    console.log(name, 'FAILED', css.slice(0, 200))
    continue
  }
  const b = Buffer.from(await (await fetch(url)).arrayBuffer())
  fs.writeFileSync(`public/fonts/${name}.woff2`, b)
  console.log(name, `${(b.length / 1024).toFixed(1)} KB`)
}
