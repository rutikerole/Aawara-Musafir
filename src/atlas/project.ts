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
