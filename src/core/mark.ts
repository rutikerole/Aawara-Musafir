/**
 * What the server takes as "this is the phone with my trip". It is made from the whole private plan, so nobody without the plan can make it,
 * and it says nothing about the plan. Scripts read this file too, so it must not import anything.
 */
/** The same plan gives the same text, in whatever order its parts were stored. */
const steady = (x: unknown): string => {
  if (Array.isArray(x)) return `[${x.map((v) => steady(v ?? null)).join()}]`
  if (x && typeof x === 'object')
    return `{${Object.entries(x)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${steady(v)}`)
      .join()}}`
  return JSON.stringify(x)
}
const hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
/** A new version of the trip brings the mark of the first one with it (`ask`), so the phone stays known. 64 signs, sent as a token. The server keeps only the hash of it. */
export const markOf = async (pack: object & { ask?: string }): Promise<string> =>
  /^[0-9a-f]{64}$/.test(pack.ask ?? '') ? (pack.ask as string) : hex(`aawara-ask:${steady(pack)}`)
