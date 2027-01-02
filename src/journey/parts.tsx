import { useMemo, useState } from 'react'
import { INDIA, ISLANDS, project } from '../atlas/project'
import { STATES } from '../atlas/states'
import type { By } from '../core/shelf'
import type { StateCode } from '../core/types'
import { Sheet } from '../ui/kit'
import { photoUrl } from '../world/photos'
import { hopWords, km, ownPlace, PERMIT, TOWNS, type Town, townOf } from './atlas'
import { suggest } from './names'
import { photoNear } from './seen'

export const NTES = 'https://enquiry.indianrail.gov.in/mntes/'
export const IRCTC = 'https://www.irctc.co.in/'

/** India as the Government of India draws it, his states in their inks, and his way as a burning thread. */
export function RouteMap({
  from,
  stops,
  done = -1,
}: {
  from?: { lat: number; lng: number } | null
  stops: { lat: number; lng: number; code: StateCode; ut?: string }[]
  /** Index of the stop he is at. What lies behind him is burnt. */
  done?: number
}) {
  const mine = new Set(stops.filter((s) => !s.ut).map((s) => s.code))
  const at = (s: { lat: number; lng: number }) =>
    project(s.lat, s.lng)
      .map((v) => Math.round(v))
      .join(' ')
  const all = [...(from ? [from] : []), ...stops]
  const off = from ? 1 : 0
  const way = (l: typeof all) => (l.length > 1 ? `M${l.map(at).join('L')}` : '')
  const land = useMemo(
    () => (
      <g className="j-land">
        {INDIA.territories.map((t) => (
          <path key={t.n} d={t.d} />
        ))}
        {ISLANDS.map(([x, y]) => (
          <circle key={`${x}`} cx={x} cy={y} r="3" />
        ))}
      </g>
    ),
    [],
  )
  return (
    <svg
      className="j-map"
      viewBox={`-14 -14 ${INDIA.w + 28} ${INDIA.h + 28}`}
      role="img"
      aria-label={`Map of India with ${stops.length} stops`}
    >
      {land}
      <g className="j-land">
        {Object.entries(INDIA.states).map(([c, s]) => (
          <path key={c} d={s.d} style={mine.has(c as StateCode) ? { fill: STATES[c as StateCode].inks.land } : undefined} />
        ))}
      </g>
      <path className="j-way" key={way(all)} d={way(all)} pathLength="1" />
      {done >= 0 && <path className="j-way burnt" d={way(all.slice(0, done + 1 + off))} />}
      {from && <circle className="j-home" cx={project(from.lat, from.lng)[0]} cy={project(from.lat, from.lng)[1]} r="15" />}
      {stops.map((s, i) => {
        const [x, y] = project(s.lat, s.lng)
        return (
          <circle
            key={`${x}|${y}`}
            className={i === done ? 'j-dot here' : i < done ? 'j-dot burnt' : 'j-dot'}
            cx={x}
            cy={y}
            r={i === done ? 26 : 13}
          />
        )
      })}
    </svg>
  )
}

/** One box, and the towns and states that begin like what he types. */
export function TownBox({
  label,
  onPick,
  near,
  skip,
  autoFocus = true,
}: {
  label: string
  /** The town it lies by. With it, a place I do not know can go in under its own name. */
  near?: string | undefined
  /** These are in it already. */
  skip?: string[] | undefined
  onPick: (t: Town, onlyState: boolean) => void
  autoFocus?: boolean
}) {
  const [typed, set] = useState('')
  const list = useMemo(() => {
    const by = near && !typed.trim() ? townOf(near) : undefined
    if (!by) return suggest(typed)
    return TOWNS.filter((t) => km(t, by) > 1 && !skip?.includes(t.name))
      .sort((a, b) => km(a, by) - km(b, by))
      .slice(0, 6)
      .map((town) => ({ town, onlyState: false, label: town.name }))
  }, [typed, near, skip])
  return (
    <div className="j-find">
      <label>
        <span>{label}</span>
        <input
          type="text"
          value={typed}
          onChange={(e) => set(e.target.value)}
          placeholder="Jaipur, Kerala, Banaras"
          autoComplete="off"
          enterKeyHint="done"
          // biome-ignore lint/a11y/noAutofocus: the sheet holds this one box and nothing else
          autoFocus={autoFocus}
          onKeyDown={(e) => {
            const first = list[0]
            if (e.key === 'Enter' && first && typed.trim()) onPick(first.town, first.onlyState)
          }}
        />
      </label>
      <ul className="j-hits">
        {list.map((h) => (
          <li key={`${h.label}|${h.onlyState}`}>
            <button type="button" onClick={() => onPick(h.town, h.onlyState)}>
              <i style={{ background: STATES[h.town.code].inks.land }} />
              <b>{h.label}</b>
              <span>{h.onlyState ? `we start in ${h.town.name}` : (h.town.ut ?? STATES[h.town.code].name)}</span>
            </button>
          </li>
        ))}
      </ul>
      {typed.trim().length > 2 && !list.length && (
        <>
          <p className="dim">I do not know this place. Try the next big town, or the name of the state.</p>
          {near && (
            <button type="button" className="btn wide" onClick={() => onPick(townOf(ownPlace(typed, near)) as Town, false)}>
              Put in “{typed.trim()}” all the same, near {near.replace(/ \(near .*/, '')}
            </button>
          )}
        </>
      )}
    </div>
  )
}
export function TownSheet({
  title,
  label,
  near,
  skip,
  onPick,
  onClose,
}: {
  title: string
  label: string
  near?: string | undefined
  skip?: string[] | undefined
  onPick: (t: Town, onlyState: boolean) => void
  onClose: () => void
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <TownBox label={label} near={near} skip={skip} onPick={onPick} />
    </Sheet>
  )
}

/** A real photograph of this place. If it was taken somewhere else in the state, it says where and how far away that is. */
export function Real({ code, at, n = 0 }: { code: StateCode; at: { town: string; lat: number; lng: number }; n?: number }) {
  const got = photoNear(code, at, n)
  const [gone, setGone] = useState('')
  // No signal and never seen before: better no picture than a broken one.
  if (!got || gone === got.photo.id) return null
  const { photo: p, km } = got
  const here = km !== null && km <= 35
  return (
    <figure className="j-photo">
      <img
        src={photoUrl(p, 's')}
        alt={p.alt}
        width={p.w}
        height={p.h}
        loading="lazy"
        decoding="async"
        onError={() => setGone(p.id)}
        style={{ objectPosition: `${p.focal[0] * 100}% ${p.focal[1] * 100}%` }}
      />
      <figcaption>
        <b>{p.place}</b>
        <span>
          {here ? p.title : `Not ${at.town}: elsewhere in ${STATES[code].name}${km ? `, about ${Math.round(km / 10) * 10} km away` : ''}`}
        </span>
        <a href={p.page} target="_blank" rel="noreferrer">
          Photo: {p.author}, {p.licence}
        </a>
      </figcaption>
    </figure>
  )
}

/** The bus companies of the states, their own pages. Looked at on 31 December 2026. */
const BUS: Partial<Record<StateCode, string>> = {
  MH: 'https://msrtc.maharashtra.gov.in',
  GA: 'https://ktclgoa.com',
  KA: 'https://ksrtc.in',
  KL: 'https://onlineksrtcswift.com',
  TN: 'https://www.tnstc.in',
  AP: 'https://www.apsrtconline.in',
  TG: 'https://www.tgsrtcbus.in',
  RJ: 'https://rsrtconline.rajasthan.gov.in',
  GJ: 'https://gsrtc.in',
  UP: 'https://www.upsrtconline.co.in',
  UK: 'https://utconline.uk.gov.in',
  HP: 'https://online.hrtchp.com',
  HR: 'https://hrtransport.gov.in',
  AS: 'https://astc.assam.gov.in',
}
/** Where to look up a ride. Never a number or an hour of our own: those are only on the pages of whoever runs it. */
export function Trains({ stn, by, codes = [] }: { stn?: string; by?: By | undefined; codes?: StateCode[] }) {
  if (by === 'car' || by === 'bike') return null
  if (by === 'flight') return <p className="dim">Look up flights on the airline's own page. Not every town here has an airport.</p>
  if (by === 'bus') {
    const list = [...new Set(codes)].filter((c) => BUS[c])
    return (
      <p className="j-trains">
        {list.map((c) => (
          <a key={c} className="chip" href={BUS[c]} target="_blank" rel="noreferrer">
            State buses: {STATES[c].name}
          </a>
        ))}
        {!list.length && <span className="dim">Ask at the bus stand the day before. Private buses leave from their own offices.</span>}
      </p>
    )
  }
  return (
    <p className="j-trains">
      <a className="chip" href={NTES} target="_blank" rel="noreferrer">
        Look up trains{stn ? `: ${stn}` : ''}
      </a>
      <a className="chip" href={IRCTC} target="_blank" rel="noreferrer">
        Book on IRCTC
      </a>
    </p>
  )
}
export const BY: Record<By, string> = { bus: 'By bus', train: 'By train', flight: 'By plane', car: 'By car', bike: 'By motorbike' }
export const Way = ({ h, ground }: { h: Parameters<typeof hopWords>[0]; ground?: boolean | undefined }) => (
  <p className="j-hop">
    <span>
      <b>
        {h.own && h.km < 60
          ? 'By road'
          : h.way === 'near'
            ? 'Next door'
            : h.way === 'sea'
              ? 'Over the sea'
              : h.by
                ? `${BY[h.by]}, about ${h.km} km`
                : `About ${h.km} km`}
      </b>{' '}
      {hopWords(h, ground)}
    </span>
  </p>
)

/** What a state asks of him before he may come in. */
export function Before({ codes }: { codes: StateCode[] }) {
  const ask = codes.filter((c) => PERMIT[c] !== undefined)
  if (!ask.length) return null
  return (
    <div className="howto j-before">
      <b>Get a permit first: {ask.map((c) => STATES[c].name).join(', ')}</b>
      <p>These states ask visitors from other states for an Inner Line Permit. Do this days before you go.</p>
      <p className="row wrap">
        {ask
          .filter((c) => PERMIT[c])
          .map((c) => (
            <a key={c} className="chip" href={PERMIT[c]} target="_blank" rel="noreferrer">
              {STATES[c].name}: permit page
            </a>
          ))}
      </p>
      {ask.includes('MN') && <p>Manipur has seen unrest. Ask about the roads just before you go, and have another plan ready.</p>}
    </div>
  )
}
