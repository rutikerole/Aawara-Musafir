import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { type Trip, undoPlan } from '../companion/store'
import { BAG } from '../core/bag'
import { db, kvGet, whyNot } from '../core/db'
import type { PlanOp } from '../core/planner'
import { shelf } from '../core/shelf'
import { begun, sameButDelay } from '../core/steps'
import type { TripPack } from '../core/types'
import { toast } from '../ui/kit'
import { past } from './past'

/**
 * His last change, whichever kind it was. Another ride or a day of rest is a small step and lies with the trip itself;
 * a plan moved on the map is a big one and lies in the history. A big one empties the small steps, so any that are there came after it.
 */
const rows = async () =>
  (
    await past.rows
      .where('journey')
      .equals(BAG || 'trip')
      .reverse()
      .sortBy('id')
  ).filter((r) => !r.undone)
const steps = async () => {
  const ops = (await kvGet<PlanOp[]>('ops')) ?? []
  // A delay he told is no choice. There is nothing to take back in it.
  return ((await kvGet<PlanOp[][]>('opsPast')) ?? []).filter((x) => !sameButDelay(x, ops)).length
}

/** What he changed last, in words. Null when there is nothing to take back. */
export function useLast(): string | null {
  const [say, set] = useState<string | null>(null)
  useEffect(() => {
    const have: { small?: number; big?: string | null } = {}
    const put = (x: typeof have) => {
      Object.assign(have, x)
      set(have.small ? '' : (have.big ?? null))
    }
    const a = liveQuery(steps).subscribe({ next: (small) => put({ small }), error: () => {} })
    const b = liveQuery(rows).subscribe({ next: (r) => put({ big: r[0]?.say ?? null }), error: () => {} })
    return () => {
      a.unsubscribe()
      b.unsubscribe()
    }
  }, [])
  return say
}

export async function takeLast(t: Trip): Promise<boolean> {
  try {
    if ((await steps()) && (await undoPlan(begun(t.line, t.now)))) {
      toast('Your last change is undone.')
      return true
    }
    const all = await rows()
    const r = all[0]
    if (!r) {
      toast('There is nothing to take back.')
      return false
    }
    if (BAG) {
      const j = await shelf.journeys.get(BAG)
      if (!j) return false
      await (await import('./desk')).backOnOwn(r, all, j, t.beds)
    } else {
      const raw = ((await db.kv.get('pack'))?.v as TripPack | undefined) ?? t.pack
      await (await import('./tripdesk')).backOnTrip(r, all, { raw, pack: t.pack, line: t.line, now: t.now })
    }
    toast(`Taken back: ${r.say}.`)
    return true
  } catch (e) {
    toast(whyNot(e), undefined, true)
    return false
  }
}
