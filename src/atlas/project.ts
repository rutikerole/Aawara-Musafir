import india from '../data/india.json'

const { w, e, n } = india.box
const my = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const K = 1000 / (((e - w) * Math.PI) / 180)
/** Degrees to map units. The map is 1000 units wide, Mercator, drawn from the boundary the Government of India publishes. */
export const project = (lat: number, lng: number): [number, number] => [((lng - w) / (e - w)) * 1000, (my(n) - my(lat)) * K]
/** Map units in one kilometre at this latitude. */
export const unitsPerKm = (lat: number) => 1000 / ((e - w) * 111.32 * Math.cos((lat * Math.PI) / 180))
export function kmBetween(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180
  const h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
export const INDIA = india

/**
 * Islands too small to survive at this scale. The Survey of India's 2026 political map marks each of them, so this one does too.
 * [latitude, longitude]
 */
const ISLETS: Record<string, [number, number]> = {
  Chetlat: [11.69, 72.71],
  Bitra: [11.6, 72.18],
  Kiltan: [11.48, 73.0],
  Kadmat: [11.23, 72.78],
  Amini: [11.12, 72.73],
  Agatti: [10.85, 72.19],
  Andrott: [10.81, 73.68],
  Kavaratti: [10.57, 72.64],
  Suheli: [10.09, 72.28],
  Kalpeni: [10.08, 73.65],
  Minicoy: [8.28, 73.04],
  Narcondam: [13.43, 94.27],
  Barren: [12.28, 93.86],
}
export const ISLANDS = Object.values(ISLETS).map(([a, b]) => project(a, b))
