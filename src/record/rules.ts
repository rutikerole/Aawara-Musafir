export interface Rule {
  text: string
  url?: string
  /** two sources, one source, or nobody has confirmed it yet */
  sure: 'two' | 'one' | 'no'
}
/** Looked up on 31 December 2026. The answer that decides most stands first. */
export const RULES: Rule[] = [
  {
    text: 'Guinness wants your application approved before you start. A journey already under way without it can most likely not become a Guinness title.',
    url: 'https://www.guinnessworldrecords.com/news/2023/7/longest-marathon-records-you-could-attempt-and-what-you-need-to-know-first-755566',
    sure: 'one',
  },
  {
    text: 'Their answer can take up to 20 weeks, and the paid fast lane is closed for now.',
    url: 'https://www.guinnessworldrecords.com/records/the-application-process/current-wait-times',
    sure: 'one',
  },
  { text: 'We found no published Guinness title for visiting all the states of India.', sure: 'no' },
  {
    text: 'What Guinness asks for in general: a log book, photos, video from start to finish, and at least two witnesses who are not family.',
    url: 'https://www.guinnessworldrecords.com/records/how-to-collect-and-submit-evidence/guide-to-your-evidence-2022.pdf',
    sure: 'one',
  },
  {
    text: 'India Book of Records seems to take proof of something already done. It has listed journeys through the states before. Ask them about the deadline and the fee.',
    url: 'https://indiabookofrecords.in/official-india-book-of-records-application-process/',
    sure: 'one',
  },
  {
    text: 'Limca Book of Records takes claims afterwards but advises against it. They like to hear of it a month before. No fee.',
    url: 'https://www.hachetteindia.com/Home/LBRFaqs',
    sure: 'one',
  },
]
/** Filming at a station. */
export const FILMING: Rule[] = [
  {
    text: 'Film short and for yourself, from the platform, without a tripod. The rules do not agree with each other, so stop when staff say so.',
    sure: 'no',
  },
  {
    text: 'Never on the tracks, in the open door or on a roof. People have been fined and reported to the police for reels like that.',
    url: 'https://outlookindia.com/national/lodge-fir-against-reel-creators-if-they-pose-safety-threat-railway-board-to-zones',
    sure: 'one',
  },
  { text: 'Sikkim has no open railway station yet. There a town board or a bus stand does the same.', sure: 'one' },
]
