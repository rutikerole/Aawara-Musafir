/**
 * Streets are most of the trip file, so they are packed as text: every number is the step from the last one,
 * written in the 64 letters below. Whole metres. scripts/streets.mjs writes it and the map reads it.
 */
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const VALUE = new Map([...ABC].map((c, i) => [c, i]))

/** Flat list of x, y, x, y. */
export function packLine(p: number[]): string {
  let out = ''
  p.forEach((v, i) => {
    const d = Math.round(v) - (i > 1 ? Math.round(p[i - 2] as number) : 0)
    let n = d < 0 ? -2 * d - 1 : 2 * d
    do {
      out += ABC[(n & 31) | (n > 31 ? 32 : 0)]
      n >>= 5
    } while (n > 0)
  })
  return out
}
export function readLine(s: string): number[] {
  const out: number[] = []
  let n = 0
  let at = 0
  for (const c of s) {
    const v = VALUE.get(c) ?? 0
    n |= (v & 31) << at
    at += 5
    if (v & 32) continue
    out.push((n & 1 ? -(n + 1) / 2 : n / 2) + (out.length > 1 ? (out[out.length - 2] as number) : 0))
    n = 0
    at = 0
  }
  return out
}

/** One town as it lies in the trip file. Metres east and north of `at`. */
export interface Sheet {
  at: [number, number]
  /** Where every small street is drawn: x, y, radius. Outside of these only the main roads are. */
  spots: [number, number, number][]
  names: string[]
  /** One text for each class, 0 rail, 1 trunk .. 5 path. "12:AbC" carries names[12]. */
  ways: string[]
  water: string
  park: string
  /** h hospital, p pharmacy, a ATM, k bank, s station, b bus, w water, c police, t toilet */
  pois: [string, number, number, string][]
  /** Things he can see from the street. m market, t temple, q mosque, x church, f fort or monument, g park, v water, o other */
  marks: [string, number, number, string][]
}
