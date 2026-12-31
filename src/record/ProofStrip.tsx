import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import { link } from '../ui/router'
import { tally, useBook } from './book'
import { Eye, inksOf, Match, NotKept, Shoot, useKeeping } from './parts'

/** On the first screen: this state wants a photograph and a reel. Two taps, two cameras. */
export function ProofStrip({ journey, code, town }: { journey: string; code: StateCode; town?: string }) {
  const book = useBook(journey)
  const keeping = useKeeping()
  const s = STATES[code]
  if (!book) return null
  const t = tally(book.rows, [code]).by.get(code)
  const has = t?.has ?? 0
  const say = keeping
    ? 'Keeping it. Leave this open.'
    : has === 2
      ? 'Photo and reel kept'
      : t?.photo.length
        ? 'Now a reel'
        : t?.video.length
          ? 'Now a photo'
          : 'One photo, one reel'
  return (
    <section className={`r-strip has${has}`} style={inksOf(code)} aria-label={`Proof for ${s.name}`}>
      <a {...link('/record')} className="r-strip-say">
        <b>{s.name}</b>
        <span>{say}</span>
        <Match has={has} />
      </a>
      <Shoot journey={journey} code={code} town={town} kind="photo" className={t?.photo.length ? 'on' : ''} label={`Photo of ${s.name}`}>
        <Eye />
        <span>{t?.photo.length ? 'Kept' : 'Photo'}</span>
      </Shoot>
      <Shoot journey={journey} code={code} town={town} kind="video" className={t?.video.length ? 'on' : ''} label={`Reel of ${s.name}`}>
        <Eye film />
        <span>{t?.video.length ? 'Kept' : 'Reel'}</span>
      </Shoot>
      <NotKept />
    </section>
  )
}
