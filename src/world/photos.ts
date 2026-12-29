import type { StateCode } from '../core/types'
import lead from '../data/photos/lead.json'
import data from '../data/photos/photos.json'
import sides from '../data/photos/sides.json'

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
/** Up to three in the walk, the best first, so he is never a slideshow. The rest wait in the stack of prints. */
const LEAD = lead as Partial<Record<StateCode, string[]>>
export const walkOf = (c: StateCode) => {
  const all = photosOf(c)
  const best = LEAD[c]?.map((id) => all.find((p) => p.id === id)).filter((p): p is Photo => Boolean(p))
  return [...(best ?? []), ...all.filter((p) => !best?.includes(p))].slice(0, 3)
}
/** He stands on the side the picture does not need: right when its subject is on the left. */
const SIDE = sides as Record<string, number>
export const sideOf = (p: Photo) => SIDE[p.id] ?? (p.focal[0] < 0.42 ? 1 : -1)
export const WALK = [...new Set(PHOTOS.map((p) => p.state))].flatMap(walkOf)
/** Small for phones on thin data, large only where the pixels exist to show it. */
export const photoUrl = (p: Photo, size: 's' | 'l') => `/photos/${p.id}-${size}.webp`
