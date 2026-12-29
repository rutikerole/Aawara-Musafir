/** Where the sun really stands, from date, time and place (NOAA approximation, good to a fraction of a degree). */
export function sunAt(ms: number, lat: number, lng: number): { alt: number; az: number } {
  const R = Math.PI / 180
  const d = ms / 86_400_000 + 2440587.5 - 2451545
  const g = R * (357.529 + 0.98560028 * d)
  const L = R * (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g))
  const e = R * 23.439
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const dec = Math.asin(Math.sin(e) * Math.sin(L))
  const gmst = 18.697374558 + 24.06570982441908 * d
  const ha = R * ((((gmst * 15 + lng) % 360) + 360) % 360) - ra
  const p = R * lat
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(ha))
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(ha))
  return { alt: alt / R, az: (az / R + 360) % 360 }
}
