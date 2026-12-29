import type { StateCode } from '../core/types'
import lead from '../data/photos/lead.json'
import data from '../data/photos/photos.json'

export interface Photo {
  id: string
  state: StateCode
  place: string
  title: string
  alt: string
  /** Width and height of the largest file. */
  w: number
  h: number
  focal: [number, number]
  author: string
  authorUrl?: string
  licence: string
  licenceUrl?: string
  page: string
  taken?: string | null
}
export const PHOTOS = data as unknown as Photo[]
export const photosOf = (c: StateCode) => PHOTOS.filter((p) => p.state === c)
/** Two in the walk, so he is never a slideshow. The rest wait in the stack of prints. */
const LEAD = lead as Partial<Record<StateCode, string[]>>
export const walkOf = (c: StateCode) => {
  const all = photosOf(c)
  const best = LEAD[c]?.map((id) => all.find((p) => p.id === id)).filter((p): p is Photo => Boolean(p))
  return best?.length ? best : all.slice(0, 2)
}
export const WALK = [...new Set(PHOTOS.map((p) => p.state))].flatMap(walkOf)
/** Small for phones on thin data, large only where the pixels exist to show it. */
export const photoUrl = (p: Photo, size: 's' | 'l') => `/photos/${p.id}-${size}.webp`
