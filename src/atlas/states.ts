import type { StateCode } from '../core/types'

/**
 * Five inks per state, like a matchbox label: sky, hot, land, deep, key.
 * Chosen from what is really there in January: mustard in Punjab, salt in Gujarat, jade river in Uttarakhand.
 */
export interface Inks {
  sky: string
  hot: string
  land: string
  deep: string
  key: string
}
export interface StateLook {
  code: StateCode
  name: string
  /** The name as people there write it. Latin where that is the everyday script. */
  own: string
  lang: string
  font: string
  inks: Inks
}

const s = (
  code: StateCode,
  name: string,
  own: string,
  lang: string,
  font: string,
  inks: [string, string, string, string, string],
): StateLook => ({
  code,
  name,
  own,
  lang,
  font,
  inks: { sky: inks[0], hot: inks[1], land: inks[2], deep: inks[3], key: inks[4] },
})

export const STATES: Record<StateCode, StateLook> = {
  MH: s('MH', 'Maharashtra', 'महाराष्ट्र', 'mr', 'deva', ['#ffd79a', '#ff5a1f', '#cf8a2e', '#7a3328', '#1f1230']),
  GA: s('GA', 'Goa', 'गोंय', 'kok', 'deva', ['#b4f0e4', '#ff4468', '#12a89f', '#07586e', '#0a1f3d']),
  KA: s('KA', 'Karnataka', 'ಕರ್ನಾಟಕ', 'kn', 'knda', ['#ffe070', '#dc2b2b', '#e58c3a', '#842c3c', '#24122b']),
  KL: s('KL', 'Kerala', 'കേരളം', 'ml', 'mlym', ['#d8f2ac', '#ffae00', '#2ba64c', '#0b5c4b', '#06262b']),
  TN: s('TN', 'Tamil Nadu', 'தமிழ்நாடு', 'ta', 'taml', ['#93d8ff', '#ff3a7d', '#f4b02c', '#1f5fa8', '#1a1242']),
  AP: s('AP', 'Andhra Pradesh', 'ఆంధ్ర ప్రదేశ్', 'te', 'telu', ['#ffd9c2', '#e0142f', '#efb27a', '#6b1f45', '#1e0f26']),
  TG: s('TG', 'Telangana', 'తెలంగాణ', 'te', 'telu', ['#d9caff', '#ff8516', '#8c70d4', '#412b7d', '#170f35']),
  CG: s('CG', 'Chhattisgarh', 'छत्तीसगढ़', 'hi', 'deva', ['#ebf1bd', '#f25a24', '#83a03a', '#2f5d36', '#0f221b']),
  OD: s('OD', 'Odisha', 'ଓଡ଼ିଶା', 'or', 'orya', ['#ffcd84', '#f0421c', '#e59c4c', '#2a6d7c', '#142230']),
  JH: s('JH', 'Jharkhand', 'झारखंड', 'hi', 'deva', ['#ffc08f', '#ff4a17', '#c4562a', '#2f3a68', '#191310']),
  WB: s('WB', 'West Bengal', 'পশ্চিমবঙ্গ', 'bn', 'beng', ['#ffe250', '#e2222b', '#f8b400', '#274c92', '#10132c']),
  SK: s('SK', 'Sikkim', 'सिक्किम', 'ne', 'deva', ['#ffc3ca', '#ffcf33', '#92bbe0', '#304c89', '#101a3b']),
  AS: s('AS', 'Assam', 'অসম', 'as', 'beng', ['#e3f4c4', '#ff542f', '#3fa04b', '#146140', '#0a2520']),
  ML: s('ML', 'Meghalaya', 'Meghalaya', 'kha', 'latn', ['#d3e2e4', '#ffcb26', '#6fae8c', '#2a6460', '#0f2429']),
  AR: s('AR', 'Arunachal Pradesh', 'Arunachal Pradesh', 'en', 'latn', ['#ffd6b3', '#ff5726', '#4c9288', '#24526e', '#0e1a31']),
  NL: s('NL', 'Nagaland', 'Nagaland', 'en', 'latn', ['#f7c9b0', '#ee2a2a', '#a8743f', '#4a2f4f', '#160b1c']),
  MN: s('MN', 'Manipur', 'ꯃꯅꯤꯄꯨꯔ', 'mni', 'mtei', ['#d0eaff', '#ff589e', '#4aa6a5', '#225c80', '#0e1d39']),
  MZ: s('MZ', 'Mizoram', 'Mizoram', 'lus', 'latn', ['#d5e5ff', '#ff7426', '#5b81d4', '#2c4092', '#121543']),
  TR: s('TR', 'Tripura', 'ত্রিপুরা', 'bn', 'beng', ['#fff1a2', '#e73028', '#72b23b', '#245f3d', '#11201a']),
  BR: s('BR', 'Bihar', 'बिहार', 'hi', 'deva', ['#e9ddcb', '#f05f23', '#caa546', '#8c4b32', '#241a1c']),
  UP: s('UP', 'Uttar Pradesh', 'उत्तर प्रदेश', 'hi', 'deva', ['#ffd2ac', '#ff7510', '#daa578', '#7c4b7a', '#1f1434']),
  UK: s('UK', 'Uttarakhand', 'उत्तराखण्ड', 'hi', 'deva', ['#dff4ee', '#ffaa10', '#3fb3a5', '#1d6071', '#0c1f2f']),
  HP: s('HP', 'Himachal Pradesh', 'हिमाचल प्रदेश', 'hi', 'deva', ['#d0e8f8', '#ff5442', '#3c826d', '#1f4060', '#0b1731']),
  PB: s('PB', 'Punjab', 'ਪੰਜਾਬ', 'pa', 'guru', ['#bfe8ff', '#ff2a7a', '#ffc900', '#39913b', '#1a1a2f']),
  HR: s('HR', 'Haryana', 'हरियाणा', 'hi', 'deva', ['#e8f2d8', '#ff6512', '#dcc833', '#5a8d39', '#1d2418']),
  RJ: s('RJ', 'Rajasthan', 'राजस्थान', 'hi', 'deva', ['#ffb556', '#df1a57', '#f28a38', '#912d57', '#26102c']),
  GJ: s('GJ', 'Gujarat', 'ગુજરાત', 'gu', 'gujr', ['#f4edff', '#ff3557', '#dbe4f2', '#3b70d4', '#17163b']),
  MP: s('MP', 'Madhya Pradesh', 'मध्य प्रदेश', 'hi', 'deva', ['#f6dfae', '#e95425', '#aaa648', '#3f6c5f', '#17221f']),
}
