import { useEffect, useState } from 'react'
import { BAG } from '../core/bag'
import { listsFor } from '../core/checklists'
import { istDate, istTime, now, prettyDate, rehearsalOffset } from '../core/clock'
import { type BodyKind, db, keep, logSleep, removeRow, whyNot } from '../core/db'
import { inr, readMoney, TAGS } from '../core/money'
import { shelf } from '../core/shelf'
import { putDown } from '../journey/journeys'
import { Check, Sheet, Top, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { toggleCheck, useChecks, useTrip } from './store'
import { TodoList } from './Todo'
import './now.css'

/** One tap, one line. The buzz means it is on the disk; if it could not be kept, he reads why. */
const tap = async (write: () => PromiseLike<unknown>): Promise<boolean> => {
  try {
    await write()
    navigator.vibrate?.(15)
    return true
  } catch (e) {
    toast(whyNot(e))
    return false
  }
}
/** In a rehearsal it is only for show. */
const play = () => (rehearsalOffset() ? { play: true as const } : {})
export const log = (kind: BodyKind, value: number) => tap(() => keep(() => db.body.add({ at: now(), kind, value, ...play() })))
const undoLast = (kind: BodyKind) =>
  tap(async () => {
    const last = await db.body.where('kind').equals(kind).last()
    if (last?.key) await removeRow('body', last.key)
  })

function Glasses({ n }: { n: number }) {
  return (
    <span className="glasses" role="img" aria-label={`${n} of 8 glasses`}>
      {Array.from({ length: 8 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: eight fixed marks
        <i key={i} data-on={i < n} />
      ))}
    </span>
  )
}

const HOURS = [2, 3, 4, 5, 6, 7, 8, 9]
const FEEL = ['Empty', 'Low', 'Fine', 'Good', 'Flying']

/** One amount and what it was for. `back`: the line that says it is kept can take it back again. */
function Spend({ back = false }: { back?: boolean }) {
  const [amount, setAmount] = useState('')
  const [tag, setTag] = useState<string>('Food')
  return (
    <>
      <form
        className="spend"
        onSubmit={async (e) => {
          e.preventDefault()
          const n = Number(amount)
          if (!(n > 0)) return amount && toast('Write what you spent, without a minus.')
          let key = 0
          const write = () => db.money.add({ at: now(), amount: n, tag, note: '', cash: true, ...play() })
          if (!(await tap(async () => (key = await keep(write))))) return
          setAmount('')
          toast(`${inr(n)} on ${tag.toLowerCase()}`, back ? () => tap(() => removeRow('money', key)) : undefined)
        }}
      >
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.-]/g, ''))}
          inputMode="decimal"
          placeholder="₹"
          aria-label="Amount in rupees"
        />
        <button type="submit" className="btn main">
          Save
        </button>
      </form>
      <div className="seg small">
        {TAGS.map((x) => (
          <button key={x} type="button" aria-pressed={tag === x} onClick={() => setTag(x)}>
            {x}
          </button>
        ))}
      </div>
    </>
  )
}

/** The plus button: everything that takes one tap, in reach of the thumb. */
export function QuickLog({ onClose }: { onClose: () => void }) {
  const t = useTrip()
  const slept = t.bodyRows.some((r) => r.kind === 'sleep' && istDate(r.at) === t.today)
  return (
    <Sheet title="Write it down" onClose={onClose}>
      <div className="quick">
        <button type="button" className="tile" onClick={() => log('water', 1)}>
          <b>Water</b>
          <Glasses n={t.body.waterToday} />
        </button>
        <button type="button" className="tile" onClick={() => log('meal', 1)}>
          <b>Ate</b>
          <span>{t.body.mealsToday ? `${t.body.mealsToday} today` : 'Nothing yet'}</span>
        </button>
      </div>
      <h3>{slept ? `Slept ${t.body.lastSleep} h` : 'Slept how long?'}</h3>
      <div className="seg">
        {HOURS.map((h) => (
          <button
            key={h}
            type="button"
            aria-pressed={slept && t.body.lastSleep === h}
            onClick={() => tap(() => logSleep(h, now(), (r) => istDate(r.at) === t.today, db, Boolean(rehearsalOffset())))}
          >
            {h}
            {h === 9 ? '+' : ''}
          </button>
        ))}
      </div>
      <h3>Energy</h3>
      <div className="seg">
        {FEEL.map((f, i) => (
          <button key={f} type="button" aria-pressed={t.body.energy === i + 1} onClick={() => log('energy', i + 1)}>
            {f}
          </button>
        ))}
      </div>
      <h3>Spent</h3>
      <Spend />
      <button
        type="button"
        className="btn wide"
        onClick={() => {
          onClose()
          go(`/journal/${t.today}`)
        }}
      >
        Write in the journal
      </button>
    </Sheet>
  )
}

export function Body() {
  const t = useTrip()
  const b = t.body
  const days = Array.from({ length: 7 }, (_, i) => istDate(t.now - (6 - i) * 86_400_000))
  const sleepOf = (d: string) => t.bodyRows.filter((r) => r.kind === 'sleep' && istDate(r.at) === d).reduce((n, r) => n + r.value, 0)
  return (
    <main className="page">
      <Top title="Your body" up="/go" />
      <section className={`block nudge p-${b.pace}`}>
        <b className="huge">{b.say}</b>
        {b.why.map((w) => (
          <span key={w}>{w}</span>
        ))}
        {b.pace === 'stop' && (
          <button type="button" className="btn main wide" onClick={() => go(`/fix?why=${b.ill ? 'ill' : 'rest'}`)}>
            Show me the plan with a rest day
          </button>
        )}
      </section>
      <section className="block">
        <h3>Sleep this week</h3>
        <div className="bars" role="img" aria-label={days.map((d) => `${prettyDate(d)}: ${sleepOf(d) || 'not logged'}`).join(', ')}>
          {days.map((d) => (
            <div key={d}>
              <span style={{ height: `${Math.min(100, sleepOf(d) * 11)}%` }} data-low={sleepOf(d) > 0 && sleepOf(d) < 5} />
              <b>{sleepOf(d) || ''}</b>
              <small>{prettyDate(d).slice(0, 2)}</small>
            </div>
          ))}
        </div>
      </section>
      <section className="block">
        <h3>Today</h3>
        <div className="quick">
          <button type="button" className="tile" onClick={() => log('water', 1)}>
            <b>Water</b>
            <Glasses n={b.waterToday} />
          </button>
          <button type="button" className="tile" onClick={() => log('meal', 1)}>
            <b>Ate</b>
            <span>{b.mealsToday || 'Nothing yet'}</span>
          </button>
        </div>
        <div className="row">
          <button type="button" className="quiet" onClick={() => undoLast('water')}>
            Undo water
          </button>
          <button type="button" className="quiet" onClick={() => undoLast('meal')}>
            Undo meal
          </button>
        </div>
      </section>
      <button type="button" className={b.ill ? 'btn wide main' : 'btn wide alarm'} onClick={() => log('ill', b.ill ? 0 : 1)}>
        {b.ill ? 'I am well again' : 'I am ill'}
      </button>
      {b.ill && (
        <a {...link('/help/bad-stomach')} className="btn wide">
          What to do
        </a>
      )}
      <p className="dim">These are simple rules about sleep, food and water, not a doctor. If you feel properly unwell, see one.</p>
    </main>
  )
}

/** What all of a journey of his own may cost. It stands in the journey itself, so a change of plan and a backup take it along. */
function Budget({ set }: { set: number }) {
  const [typed, type] = useState<string | null>(null)
  // What was typed is saved now, or it was taken back. Either way the box shows what counts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the saved number may empty it
  useEffect(() => type(null), [set])
  const put = (budget: number | undefined) =>
    putDown(() => shelf.journeys.update(BAG, { budget, updatedAt: Date.now() })).catch((e) => {
      toast(whyNot(e), undefined, true)
      return 0
    })
  return (
    <form
      className="block"
      onSubmit={async (e) => {
        e.preventDefault()
        const n = Math.round(Number(typed ?? set))
        if (!Number.isFinite(n)) return toast('Write one number, for example 15000.')
        if (await put(n)) toast(n ? `Your budget is ${inr(n)} now.` : 'There is no budget now.', () => put(set))
      }}
    >
      <h3>{set ? 'Your budget' : 'What may this journey cost?'}</h3>
      <div className="spend" style={{ gridTemplateColumns: 'auto 1fr auto', alignItems: 'center' }}>
        <b aria-hidden="true" className="big">
          ₹
        </b>
        <input
          value={typed ?? (set || '')}
          onChange={(e) => type(e.target.value.replace(/[^\d.]/g, ''))}
          inputMode="numeric"
          autoComplete="off"
          aria-label="Budget for the whole journey, in rupees"
        />
        <button type="submit" className="btn main">
          Save
        </button>
      </div>
    </form>
  )
}

export function Money() {
  const t = useTrip()
  const v = readMoney(t.money, t.pack.budget.totalInr, t.plan.days.length, t.dayNo, t.now)
  const last = Math.max(0, ...t.money.map((m) => m.at))
  const quiet = last && t.dayNo > 0 ? Math.floor((t.now - last) / 864e5) : 0
  /** Without a budget nothing can be left of it, and nobody can be over it. */
  /** The journey is over. What was left for each day is of no use to anybody. */
  const home = Boolean(t.pack.home)
  const open = Boolean(BAG) && !t.pack.budget.totalInr
  return (
    <main className="page">
      <Top title="Money" up="/more" />
      <p className="kicker">{home ? 'Spent in all' : open ? 'Spent so far' : v.byTag.length ? 'Left' : 'Your whole budget'}</p>
      <p className="huge">{inr(home || open ? v.spent : v.left)}</p>
      <p className="lead">
        {home
          ? `${t.pack.budget.totalInr ? (v.left < 0 ? `${inr(-v.left)} more than your budget of ${inr(t.pack.budget.totalInr)}` : `Of a budget of ${inr(t.pack.budget.totalInr)}`) : 'For the whole journey'}. You are home.`
          : open
            ? `${v.byTag.length ? `${inr(v.today)} spent today. ` : ''}Write down what it may cost, and you see what is left for each day.`
            : v.byTag.length
              ? `${inr(v.perDayLeft)} a day from here. ${inr(v.today)} spent today.`
              : `Write down what you spend${BAG ? '' : ' with the + button'}. Until then I cannot tell you how you are doing.`}
      </p>
      {BAG && (
        <section className="block">
          <h3>What did you spend?</h3>
          <Spend back />
        </section>
      )}
      {BAG && <Budget set={t.pack.budget.totalInr} />}
      {!home && quiet >= 2 && <p className="warn">Nothing written down for {quiet} days. What you spent since then is missing here.</p>}
      {!home && !open && t.dayNo > 0 && v.byTag.length > 0 && quiet < 2 && (
        <p className={v.ahead < 0 ? 'warn' : ''}>
          {v.ahead >= 0 ? `${inr(v.ahead)} under plan.` : `${inr(-v.ahead)} over plan. The next cheap day fixes it.`}
        </p>
      )}
      <section className="block">
        <h3>Where it went</h3>
        {v.byTag.length === 0 && <p>Nothing written down yet.</p>}
        {v.byTag.map(([k, n]) => (
          <div key={k} className="tagbar">
            <span>{k}</span>
            <i style={{ width: `${(n / Math.max(1, v.spent)) * 100}%` }} />
            <b>{inr(n)}</b>
          </div>
        ))}
      </section>
      <section className="block">
        <h3>Latest</h3>
        <ul className="ledger">
          {[...t.money]
            .reverse()
            .slice(0, 40)
            .map((m) => (
              <li key={m.key}>
                <span>
                  {prettyDate(istDate(m.at))}, {istTime(m.at)}
                </span>
                <b>{m.tag}</b>
                <span>{inr(m.amount)}</span>
                <button
                  type="button"
                  className="quiet"
                  aria-label={`Remove ${inr(m.amount)}`}
                  onClick={() => tap(() => removeRow('money', m.key as number))}
                >
                  Remove
                </button>
              </li>
            ))}
        </ul>
      </section>
      <p className="dim">{t.pack.budget.note}</p>
    </main>
  )
}

export function Lists() {
  const t = useTrip()
  const checks = useChecks()
  const lists = listsFor(t.pack, t.plan, t.now, t.today)
  return (
    <main className="page">
      <Top title="Lists" up="/more" />
      {t.pack.home ? (
        <p className="lead">You are home. Nothing is left to do.</p>
      ) : (
        <section className="block" id="todo">
          <h3>To do, the most urgent first</h3>
          <TodoList limit={5} />
        </section>
      )}
      {lists.map((l, i) => {
        const left = l.items.filter((x) => !checks.has(x.id)).length
        return (
          <details key={l.id} className="block list" open={i === 0}>
            <summary>
              <b>{l.title}</b>
              <span>{left ? `${left} left` : 'All done'}</span>
            </summary>
            <p className="dim">{l.sub}</p>
            {l.items.map((x) => (
              <div key={x.id} className="check-row">
                <Check on={checks.has(x.id)} onChange={(on) => toggleCheck(x.id, on)}>
                  <b>{x.text}</b>
                  {x.why && <span>{x.why}</span>}
                  {x.deadline && <small>By {x.deadline}</small>}
                </Check>
                {x.url && (
                  <a href={x.url} target="_blank" rel="noreferrer" className="quiet">
                    Open
                  </a>
                )}
              </div>
            ))}
            {l.id === 'permits' && (
              <a {...link('/permits')} className="btn wide">
                How to apply, step by step
              </a>
            )}
          </details>
        )
      })}
    </main>
  )
}
