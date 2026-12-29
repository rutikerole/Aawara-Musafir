import type { StateCode } from '../core/types'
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
/** Words go to the top when what matters sits low in the picture. They must never cover it. */
export const capUp = (p: Photo) => p.focal[1] >= 0.62
/** Small for phones on thin data, large only where the pixels exist to show it. */
export const photoUrl = (p: Photo, size: 's' | 'l') => `/photos/${p.id}-${size}.webp`
