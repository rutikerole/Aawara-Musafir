import type { Box, Line } from '../../src/ask/types'

export interface Read {
  id: string
  today: string
  blind: boolean
  foreign: boolean
  /** Pieces that must not be left in the text that is sent. */
  hide: string[]
  want: Record<string, unknown>
  lines: string[]
}
/** One line is "x y w h sure word|x y w h sure word". Short, because there are two thousand words. */
export const unpack = (l: string): Line => {
  const words = l.split('|').map((w): Box => {
    const [x, y, wide, h, sure, ...text] = w.split(' ')
    return { text: text.join(' ').replace('¦', '|'), x: Number(x), y: Number(y), w: Number(wide), h: Number(h), sure: Number(sure) }
  })
  const [x, y] = [Math.min(...words.map((w) => w.x)), Math.min(...words.map((w) => w.y))]
  return {
    text: words.map((w) => w.text).join(' '),
    sure: words.reduce((n, w) => n + w.sure, 0) / words.length,
    box: { x, y, w: Math.max(...words.map((w) => w.x + w.w)) - x, h: Math.max(...words.map((w) => w.y + w.h)) - y },
    words,
  }
}
