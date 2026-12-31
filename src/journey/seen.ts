import type { JourneyRow } from '../core/shelf'
import type { StateCode } from '../core/types'
import { type Photo, photosOf, photoUrl } from '../world/photos'
import { km, townOf } from './atlas'

/** Where each photograph was taken, as the archive names the place. Those without a place belong to the whole state, and are never shown as a town. */
const AT: Record<string, string | [number, number]> = {
  'mh-1': 'Mumbai',
  'mh-2': 'Lonavala',
  'mh-3': 'Mumbai',
  'ga-1': [15.314, 74.314],
  'ga-2': 'Arambol',
  'ga-3': [15.554, 73.79],
  'ka-1': 'Hampi',
  'ka-2': [12.71, 75.72],
  'ka-3': 'Shravanabelagola',
  'kl-1': 'Thiruvananthapuram',
  'kl-2': 'Kochi',
  'tn-1': 'Kumbakonam',
  'tn-2': 'Thanjavur',
  'tn-3': [12.2, 79.93],
  'tn-4': 'Mamallapuram',
  'ap-1': 'Gandikota',
  'ap-2': 'Visakhapatnam',
  'ap-3': [16.6, 81.95],
  'tg-1': [19.38, 78.64],
  'tg-2': 'Hyderabad',
  'tg-3': 'Hyderabad',
  'cg-1': 'Chitrakote Falls',
  'cg-3': 'Jagdalpur',
  'od-1': 'Puri',
  'od-2': 'Konark',
  'mp-1': [26.33, 77.81],
  'mp-2': 'Orchha',
  'mp-3': 'Bhimbetka',
  'mp-4': 'Maheshwar',
  'gj-1': 'Sasan Gir',
  'gj-2': 'Junagadh',
  'gj-3': [22.09, 74.05],
  'rj-1': [25.09, 73.16],
  'rj-2': 'Jaipur',
  'rj-3': 'Bundi',
  'rj-4': 'Bundi',
  'pb-1': 'Amritsar',
  'pb-2': 'Amritsar',
  'pb-3': 'Anandpur Sahib',
  'pb-4': [30.97, 76.53],
  'hr-1': 'Kurukshetra',
  'hr-3': 'Gurugram',
  'jh-1': 'Netarhat',
  'jh-2': 'Hazaribagh',
  'jh-3': 'Deoghar',
  'wb-1': 'Kolkata',
  'wb-2': 'Bishnupur',
  'wb-3': 'Darjeeling',
  'sk-1': 'Lachen',
  'sk-2': 'Gangtok',
  'sk-3': 'Pelling',
  'as-1': 'Majuli',
  'as-2': 'Kaziranga',
  'as-3': [26.2, 91.5],
  'ml-1': 'Tura',
  'ml-2': 'Nongriat',
  'ml-3': 'Dawki',
  'ar-2': 'Tawang',
  'ar-3': 'Tawang',
  'nl-1': 'Longwa',
  'nl-2': 'Dzukou Valley',
  'nl-3': 'Kohima',
  'mn-2': 'Moirang',
  'mn-3': 'Moirang',
  'mz-1': [22.2, 92.9],
  'mz-2': [22.49, 92.98],
  'mz-3': [22.53, 92.9],
  'tr-1': 'Agartala',
  'tr-2': 'Unakoti',
  'tr-3': 'Agartala',
  'br-1': 'Bhagalpur',
  'br-2': 'Nalanda',
  'br-3': 'Bodh Gaya',
  'up-1': 'Varanasi',
  'up-2': [27.71, 77.38],
  'up-3': 'Varanasi',
  'up-4': 'Fatehpur Sikri',
  'uk-1': [30.38, 79.97],
  'uk-2': 'Rishikesh',
  'uk-3': 'Jim Corbett',
  'hp-1': 'Kaza',
  'hp-2': [31.27, 77.6],
  'hp-3': 'Kaza',
  'hp-4': [31.42, 78.26],
}
export const spotOf = (p: Photo): { lat: number; lng: number } | null => {
  const at = AT[p.id]
  if (Array.isArray(at)) return { lat: at[0], lng: at[1] }
  return at ? (townOf(at) ?? null) : null
}
/** The photograph that belongs to this town. If there is none, the nearest one of the state, and how far away it was taken. */
export function photoNear(code: StateCode, at: { lat: number; lng: number }, n = 0): { photo: Photo; km: number | null } | null {
  const all = photosOf(code).map((photo) => {
    const s = spotOf(photo)
    return { photo, km: s ? Math.round(km(at, s)) : null }
  })
  const here = all.filter((x) => x.km !== null && x.km <= 35)
  if (here.length) return here[n % here.length] ?? null
  return all.sort((a, b) => (a.km ?? 1e4) - (b.km ?? 1e4))[0] ?? null
}

/** Fetches the photographs of his journeys once, one after the other. The offline half keeps what it has seen. */
export async function keepPhotos(rows: Pick<JourneyRow, 'days'>[]) {
  const want = new Set(
    rows.flatMap((j) =>
      j.days.flatMap((d, i) => {
        const s = d.stops[0]
        const got = s && !s.home && !(s as { ut?: string }).ut && photoNear(s.code, s, i)
        return got ? [photoUrl(got.photo, 's')] : []
      }),
    ),
  )
  for (const u of want) await fetch(u, { priority: 'low' }).catch(() => {})
}
