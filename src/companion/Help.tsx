import { Fragment, useContext } from 'react'
import { STATES } from '../atlas/states'
import { prettyDate } from '../core/clock'
import { db, kvGet, type PaperRow, whyNot } from '../core/db'
import { oddFile } from '../core/journal'
import { elsewhere, permitNow } from '../core/planner'
import { attachPaper, savePaper, saveTyped, waiting } from '../core/typed'
import type { EmergencyNumber, Permit, Rule, Source, Trouble } from '../core/types'
import data from '../data/help.json'
import { FileCard } from '../ui/FileView'
import { Call, Top, Trust, toast, useTyped } from '../ui/kit'
import { link } from '../ui/router'
import { FormPhoto } from './FormPhoto'
import { TripContext, useLive, useTrip } from './store'

export const HELP = data as unknown as {
  troubles: Trouble[]
  emergency: EmergencyNumber[]
  railRules: Rule[]
  flightRules: Rule[]
  sources: Source[]
}

/** Works before a trip is loaded, without signal, for anyone. */
/** Life first, then danger, then trouble, and paperwork last. */
const urgency = (label: string) => {
  const order = [/^ambulance$|hospital/i, /ambulance/i, /police|panic|women/i, /railway/i, /rescue|disaster|control/i, /tourist|stolen/i]
  if (/permit/i.test(label)) return 99
  const i = order.findIndex((r) => r.test(label))
  return i < 0 ? 50 : i
}

export function Help({ code }: { code?: string }) {
  const national = HELP.emergency.filter((e) => e.scope === 'national')
  const calls = [...HELP.emergency.filter((e) => e.scope === code), ...national.filter((e) => e.number !== '112')]
    .filter((e) => e.number)
    .sort((a, b) => urgency(a.label) - urgency(b.label))
  const list = (some: typeof calls) => (
    <div className="calls">
      {some.map((e) => (
        <Call key={e.scope + e.number + e.label} number={e.number as string}>
          {e.label}
        </Call>
      ))}
    </div>
  )
  return (
    <main className="page help">
      <Top title="Help" up="/go" />
      <Call number="112">Police, ambulance, fire. Say where you are first.</Call>
      {list(calls.slice(0, 3))}
      <h2>What happened?</h2>
      <ul className="troubles">
        {HELP.troubles.map((x) => (
          <li key={x.id}>
            <a {...link(`/help/${x.id}`)}>{x.title}</a>
          </li>
        ))}
      </ul>
      <a {...link('/papers')} className="btn wide">
        My papers and people
      </a>
      <h2>More numbers</h2>
      {list(calls.slice(3))}
      <h2>No single number</h2>
      <dl className="facts">
        {national
          .filter((e) => !e.number)
          .map((e) => (
            <Fragment key={e.label}>
              <dt>{e.label}</dt>
              <dd>
                {e.worksFor} {e.howToCheck}
              </dd>
            </Fragment>
          ))}
      </dl>
      <a {...link('/rules')} className="btn wide">
        Rail and flight rules
      </a>
    </main>
  )
}

export function TroubleView({ id }: { id: string }) {
  const x = HELP.troubles.find((t) => t.id === id)
  if (!x)
    return (
      <main className="page">
        <Top title="Help" up="/help" />
        <Call number="112">If you are in danger, call now.</Call>
      </main>
    )
  return (
    <main className="page help">
      <Top title={x.title} up="/help" />
      {x.when && <p className="lead">{x.when}</p>}
      <ol className="steps">
        {x.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {x.numbers?.map((n) => (
        <Call key={n} number={n}>
          {HELP.emergency.find((e) => e.number === n)?.label}
        </Call>
      ))}
      {x.dont && x.dont.length > 0 && (
        <section className="block">
          <h3>Do not</h3>
          <ul>
            {x.dont.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
      )}
      {x.confidence && <Trust claim={{ confidence: x.confidence, sourceIds: x.sourceIds }} sources={HELP.sources} what={x.title} />}
    </main>
  )
}

export function Rules() {
  const trip = useContext(TripContext)
  const mine = (trip?.pack.rules ?? []).map((r) => ({ r, from: trip?.pack.sources ?? [] }))
  const all = [...mine, ...[...HELP.railRules, ...HELP.flightRules].map((r) => ({ r, from: HELP.sources }))]
  return (
    <main className="page">
      <Top title="The rules" up="/help" />
      {all.map(({ r, from }) => (
        <section key={r.id} className="block">
          <p className="big">{r.value || r.rule}</p>
          {r.value && <p>{r.rule}</p>}
          {r.appliesTo && <p className="dim">{r.appliesTo}</p>}
          <Trust claim={r} sources={from} what={r.rule} />
        </section>
      ))}
    </main>
  )
}

/** The one line of the form that a changed plan makes wrong. */
function EntryDate({ p }: { p: Permit }) {
  const { pack, plan } = useTrip()
  if (!p.needed || !p.entryOn) return null
  const n = permitNow(pack, plan, p)
  if (!n.entry || !n.leave) return <p className="howto">Your plan does not go there any more, so you do not need this one.</p>
  return (
    <div className={n.moved ? 'block stuck' : 'howto'}>
      <p>
        Entry date to write: <b className="big">{prettyDate(n.entry)}</b>
      </p>
      <p>Exit date: {prettyDate(n.leave)} at the earliest. Write a day or two later: it does no harm.</p>
      {n.moved && (
        <p>
          <b>Your plan has moved.</b> The steps below still name {prettyDate(p.entryOn)}: write {prettyDate(n.entry)} instead.{' '}
          {n.stillGood
            ? `If you already hold a permit from ${prettyDate(p.entryOn)}, it still covers you.`
            : 'If you already hold a permit for the old date, change it on the portal before you go.'}
        </p>
      )}
    </div>
  )
}

export function Permits() {
  const { pack, plan } = useTrip()
  return (
    <main className="page">
      <Top title="Permits" up="/lists" />
      {pack.permits.map((p) => (
        <section key={p.state} className="block">
          <h3>{STATES[p.state]?.name ?? p.state}</h3>
          <p className="big">{p.name}</p>
          <p className="row wrap">
            {p.feeInr != null && <span className="chip">{typeof p.feeInr === 'number' ? `₹${p.feeInr}` : p.feeInr}</span>}
            {p.applyBy && <span className="chip">Apply by {prettyDate(p.applyBy)}</span>}
            <Trust claim={p} sources={pack.sources} what={p.name} />
          </p>
          <EntryDate p={p} />
          {p.processing && <p>{p.processing}</p>}
          {p.steps && (
            <ol className="steps">
              {p.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
          {p.portal && (
            <a className="btn wide" href={p.portal} target="_blank" rel="noreferrer">
              Open the official portal
            </a>
          )}
          {p.documents && <p className="dim">Have ready: {p.documents.join(', ')}.</p>}
          {p.photoSpec && (
            <p>
              <b>Photo:</b> {p.photoSpec}
            </p>
          )}
          {p.entryPointsOnArrival && (
            <p>
              <b>On arrival:</b> {p.entryPointsOnArrival}
            </p>
          )}
          {p.gotchas?.map((g) => (
            <p key={g} className="warn">
              {g}
            </p>
          ))}
          {p.ifRefusedOrLate && (
            <p>
              <b>If it is late or refused:</b>{' '}
              {elsewhere(pack, plan, p, p.ifRefusedOrLate) && (
                <i>Written for the first plan. The offices are right, the days and towns may not fit yours any more. </i>
              )}
              {p.ifRefusedOrLate}
            </p>
          )}
        </section>
      ))}
      <FormPhoto />
    </main>
  )
}

const PAPERS = [
  'Aadhaar',
  'PAN or licence',
  'Permits',
  'Health insurance',
  'Medicines and blood group',
  'Bank card helpline',
  'Person at home',
  'Second person',
]

function PaperNo({ label, saved, phone }: { label: string; saved: string; phone: boolean }) {
  const [v, set] = useTyped(waiting({ kind: 'paper', label }) ?? saved)
  return (
    <input
      className="paper-no"
      value={v}
      aria-label={`${label}, number or note`}
      inputMode={phone ? 'tel' : 'text'}
      placeholder={phone ? 'Phone number' : 'Number or note'}
      autoComplete="off"
      onChange={(e) => {
        set(e.target.value)
        saveTyped({ kind: 'paper', label, value: e.target.value, at: Date.now() }).catch((x) => toast(whyNot(x)))
      }}
    />
  )
}

/** One wrong tap must not cost him the picture of his ID. */
const takeOff = (label: string, id: string) =>
  savePaper(label, (p) => ({ fileIds: p.fileIds.filter((x) => x !== id) }))
    .then(() =>
      toast('Taken off.', () => savePaper(label, (p) => ({ fileIds: [...new Set([...p.fileIds, id])] })).catch((e) => toast(whyNot(e)))),
    )
    .catch((e) => toast(whyNot(e)))

/** A backup brought another number. He takes it, or sends it away. The one that steps back is kept. */
const swapNumber = (label: string, number: string, use: boolean) => {
  let before: Pick<PaperRow, 'number' | 'was'> | undefined
  return savePaper(label, (p) => {
    before = { number: p.number, was: p.was }
    const rest = (p.was ?? []).filter((x) => x.number !== number)
    return use
      ? { number, was: [...rest, ...(p.number ? [{ number: p.number, at: Date.now() }] : [])] }
      : { was: [...rest, { number, at: Date.now(), off: true as const }] }
  })
    .then(() => toast(use ? 'Changed.' : 'Hidden.', () => before && savePaper(label, () => before ?? {}).catch((e) => toast(whyNot(e)))))
    .catch((e) => toast(whyNot(e)))
}

export function Papers({ up = '/help' }: { up?: string }) {
  const rows = useLive(() => db.papers.toArray()) ?? []
  const synced = Boolean(useLive(() => kvGet<string>('syncPhrase')))
  return (
    <main className="page">
      <Top title="My papers" up={up} />
      <p className="lead">
        {synced
          ? 'On this phone. Sync is on, so a sealed copy is also in your own store. Only your phrase opens it.'
          : 'Only on this phone. A backup you make carries them too, so lock it.'}
      </p>
      {PAPERS.map((label) => {
        const r = rows.find((x) => x.label === label)
        const phone = label.startsWith('Person') || label.startsWith('Second') || label.includes('helpline')
        return (
          <section key={label} className="block">
            <h3>{label}</h3>
            <PaperNo key={r?.was?.map((w) => w.number).join()} label={label} saved={r?.number ?? ''} phone={phone} />
            {phone && r?.number && <Call number={r.number}>Call</Call>}
            {r?.was
              ?.filter((w) => !w.off)
              .map((w) => (
                <div key={w.number} className="option">
                  <p>
                    Another number came with a backup: <b>{w.number}</b>
                  </p>
                  {phone && <Call number={w.number}>Call</Call>}
                  <div className="row wrap">
                    <button type="button" className="btn" onClick={() => swapNumber(label, w.number, true)}>
                      Use this one
                    </button>
                    <button type="button" className="quiet" onClick={() => swapNumber(label, w.number, false)}>
                      It is wrong, hide it
                    </button>
                  </div>
                </div>
              ))}
            {r?.fileIds.map((id) => (
              <FileCard key={id} id={id} onRemove={() => takeOff(label, id)} />
            ))}
            {!phone && (
              <label className="btn">
                Add a picture
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (!f) return
                    try {
                      await attachPaper(label, f, f.name)
                      toast((await oddFile(f, f.name)) ?? 'Kept on this phone.')
                    } catch (x) {
                      toast(whyNot(x))
                    }
                  }}
                />
              </label>
            )}
          </section>
        )
      })}
      <p className="dim">Anyone who can unlock your phone can see these. Use a screen lock.</p>
    </main>
  )
}
