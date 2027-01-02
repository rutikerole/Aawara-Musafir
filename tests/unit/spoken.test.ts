import { describe, expect, it } from 'vitest'
import { isIndic, means, spoken } from '../../src/ask/spoken'

describe('spoken', () => {
  it.each([
    ['स्टेशन', 'steshan'],
    ['प्लेटफार्म', 'pletfarm'],
    ['कोहिमा', 'kohima'],
    ['शौचालय', 'shauchalay'],
    ['बस स्टैंड', 'bas staind'],
    ['गुरुवार', 'guruvar'],
    ['मुंबई', 'mumbai'],
    ['আগরতলা', 'agartala'],
    ['ਪਾਣੀ', 'pani'],
    ['અમદાવાદ', 'amdavad'],
    ['ପୁରୀ', 'puri'],
    ['சென்னை', 'chennai'],
    ['மதுரை', 'madurai'],
    ['హైదరాబాద్', 'hyderabad'],
    ['ಹಂಪಿ', 'hampi'],
    ['കൊച്ചി', 'kochi'],
    ['ꯃꯅꯤꯄꯨꯔ', 'manipur'],
  ])('%s is %s', (text, said) => {
    expect(spoken(text)).toBe(said)
  })
  it('leaves Latin letters and numbers as they are', () => {
    expect(spoken('Platform 4')).toBe('Platform 4')
    expect(spoken('प्लेटफार्म ४')).toBe('pletfarm 4')
    expect(isIndic('Platform 4')).toBe(false)
  })
  it('every script comes out in plain Latin letters', () => {
    for (const t of ['निकास', 'প্রবেশ', 'ਬੰਦ', 'બંધ', 'ବିପଦ', 'கழிப்பறை', 'ప్రమాదం', 'ಅಪಾಯ', 'അപകടം', 'ꯏꯁꯤꯡ', 'ᱫᱟᱜ'])
      expect(spoken(t)).toMatch(/^[a-z ]+$/)
  })
})

describe('means', () => {
  it.each([
    ['शौचालय', 'toilet'],
    ['खतरा', 'danger'],
    ['सोमवार को बंद', 'Monday, closed'],
    ['गुरुवार को बंद', 'Thursday, closed'],
    ['रास्ता बंद है', 'road closed'],
    ['খাবার জল', 'drinking water'],
    ['প্রবেশ নিষেধ', 'no entry'],
    ['ਪ੍ਰਵੇਸ਼', 'entry'],
    ['ବିପଦ', 'danger'],
    ['கழிப்பறை', 'toilet'],
    ['ప్రమాదం', 'danger'],
    ['ಮಹಿಳೆಯರು', 'ladies'],
    ['അപകടം', 'danger'],
    ['ꯏꯁꯤꯡ', 'water'],
  ])('%s: %s', (text, sense) => {
    expect(means(text)).toBe(sense)
  })
  it('deep water is never "open, water", in no script', () => {
    for (const t of ['खोल पाणी', 'ଖୋଲ ପାଣୀ', 'ఖోల పాణీ']) expect(means(t)).toBe('deep water')
  })
  it('says nothing about a sign with a word it does not know', () => {
    expect(means('खतरा अबकदम')).toBeUndefined()
    expect(means('Live chat with us')).toBeUndefined()
    expect(means('')).toBeUndefined()
  })
  it('the name of a town is no dish on a sign, but it is one on a menu', () => {
    expect(means('ପୁରୀ')).toBeUndefined()
    expect(means('Puri', true)).toBe('small puffed bread, fried')
  })
  it.each([
    ['aloo paratha', 'flat bread filled with potato'],
    ['Pakhala', 'rice kept in water, a little sour'],
    ['Jadoh', 'rice cooked with pork'],
    ['Veg Momo', 'dumplings, steamed or fried'],
    ['இட்லி', 'soft steamed rice cakes'],
  ])('on a menu %s is %s', (text, sense) => {
    expect(means(text, true)).toBe(sense)
  })
  it('a letter that was read wrong does not hide a long dish', () => {
    expect(means('Hyderabadi Biryanl', true)).toContain('rice')
  })
})
