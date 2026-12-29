import type { PublicTrail } from '../core/publish'

export type Trail = PublicTrail
/** What the traveller has chosen to publish. Off until the site has somewhere to keep it, and silent when there is nothing. */
export async function loadTrail(): Promise<Trail | null> {
  if (import.meta.env.VITE_LIVE !== '1') return null
  try {
    const r = await fetch('/api/trail')
    if (!r.ok) return null
    const t = (await r.json()) as Trail
    return t.format === 'aawara-trail' ? t : null
  } catch {
    return null
  }
}
