import { STATES } from '../atlas/states'
import { istTime, istToMs, prettyDate } from '../core/clock'
import { db } from '../core/db'
import { byWhen, departure, legsOn, nightAt, optionName, optionOf, sits, sleepsIn, staysOn } from '../core/planner'
import { daysLater } from '../core/rough'
import type { Leg, LegOption } from '../core/types'
import { Top } from '../ui/kit'
import { HELP } from './Help'
import { useLive, useTrip } from './store'

/** Someone who has just missed a train needs the next one, not an earlier one. If only an earlier one exists, the card says so. */
function backup(l: Leg, main: LegOption, date: string): { o: LegOption; early: boolean } | null {
  const go = departure(main, date)
  const rest = l.planB.filter((o) => o !== main && o.confidence !== 'unverified')
  const later = rest.find((o) => {
    const at = departure(o, date)
    return o.rescue || !at || !go || at > go
  })
  const o = later ?? rest[0]
  return o ? { o, early: !later } : null
}

const label = (scope: string, text: string) => {
  const state = STATES[scope as 'MH']?.name
  return !state || text.startsWith(state) ? text : `${state}: ${text}`
}

/** Two A4 sides that do the job of the whole app when the phone is dead. */
export function Paper() {
  const t = useTrip()
  const papers = useLive(() => db.papers.toArray()) ?? []
  const common = new Set(HELP.emergency.filter((e) => e.scope === 'national').map((e) => e.number))
  /** On a journey of his own only the numbers of its states. */
  const states = new Set<string>(t.pack.days.flatMap((d) => d.states))
  const people = papers.filter((p) => /person/i.test(p.label) && p.number)
  return (
    <main className="paper">
      <div className="no-print">
        <Top title="Paper card" up="/more" />
        <p className="lead">Print two. One in the bag, one in your pocket.</p>
        <button type="button" className="btn wide main" onClick={() => print()}>
          Print
        </button>
      </div>
      <section className="sheet-a4">
        <h1>AAWARA MUSAFIR</h1>
        <p className="em">
          Emergency <b>112</b> · Trains <b>139</b> · Ambulance <b>108</b>
          {people.map((p) => (
            <span key={p.id}>
              {' '}
              · {p.label} <b>{p.number}</b>
            </span>
          ))}
        </p>
        <table>
          <thead>
            <tr>
              <th>Day</th>
              <th>Go</th>
              <th>By</th>
              <th>Sleep near</th>
              <th>If it breaks</th>
            </tr>
          </thead>
          <tbody>
            {t.plan.days.map((d, i) => {
              if (d.type !== 'trip')
                return (
                  <tr key={d.date}>
                    <td>
                      <b>{i + 1}</b> {prettyDate(d.date)}
                    </td>
                    <td colSpan={4}>Rest</td>
                  </tr>
                )
              const legs = legsOn(t.pack, d.src, t.plan)
              return (
                <tr key={d.date}>
                  <td>
                    <b>{i + 1}</b> <span className="pdate">{prettyDate(d.date)}</span>
                    <br />
                    {d.src.states.join(' ')}
                  </td>
                  <td>
                    {legs.map((l) => (
                      <div key={l.id}>
                        {l.from} → {l.to}
                      </div>
                    ))}
                  </td>
                  <td>
                    {legs.map((l) => {
                      const o = optionOf(l, t.plan)
                      const m = t.line.find((x) => x.leg?.id === l.id)
                      // A ride of his own journey is told like on the ticket page.
                      const own = o.rough && t.bookings.find((b) => b.leg.id === l.id)
                      const by = m ? byWhen(t.line, m) : null
                      return (
                        <div key={l.id}>
                          {optionName(o)}{' '}
                          {own ? (
                            <>
                              {own.timed ? <b>{istTime(own.departs)}</b> : 'time not known'}
                              {own.status === 'booked' ? ', booked' : own.status === 'waitlisted' ? ', waiting list' : ''}
                              {own.status !== 'to-book' && own.ticket?.pnr && ` ${own.ticket.pnr}`}
                              {own.wrongDay && `. Your ticket is for ${prettyDate(own.wrongDay)}`}
                            </>
                          ) : o.dep ? (
                            <>
                              <b>{o.dep}</b>
                              {m && staysOn(t.line, m) ? ', same train, do not get off' : by ? `, be there ${istTime(by)}` : ''}
                              {o.arr ? `, in ${o.arr}${daysLater(o)}` : ''}
                            </>
                          ) : (
                            <>
                              no fixed time{m ? ', go by ' : ''}
                              {m && <b>{istTime(m.start)}</b>}
                            </>
                          )}
                          {o.confidence === 'unverified' && own?.status !== 'booked' ? '. Not confirmed: ask there' : ''}
                        </div>
                      )
                    })}
                  </td>
                  <td>
                    {sleepsIn(nightAt(t.pack, t.plan, t.line, istToMs(d.date, '20:00'), t.done))}
                    {d.src.showDriver && (
                      <div lang={d.src.showDriver.lang} className="local">
                        {d.src.showDriver.local}
                      </div>
                    )}
                  </td>
                  <td>
                    {legs.map((l) => {
                      const b = backup(l, optionOf(l, t.plan), sits(t.plan, d, l))
                      if (!b) return null
                      return (
                        <div key={l.id}>
                          {b.early ? 'Only earlier: ' : legs.length > 1 ? `To ${l.to.split(' (')[0]}: ` : ''}
                          {optionName(b.o)} {b.o.dep && <b>{b.o.dep}</b>}
                          {b.o.depDayOffset ? (b.o.depDayOffset > 0 ? ' next day' : ' the day before') : ''}
                        </div>
                      )
                    })}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <h2>Numbers</h2>
        <p className="nums">
          {HELP.emergency
            .filter(
              (e) =>
                e.number &&
                e.confidence !== 'unverified' &&
                !/^SBI/.test(e.label) &&
                (e.scope === 'national' || (!common.has(e.number) && (!t.pack.own || states.has(e.scope)))),
            )
            .map((e) => (
              <span key={e.scope + e.number + e.label}>
                {label(e.scope, e.label)} <b>{e.number}</b>
                {e.confidence === 'single' ? '*' : ''}
              </span>
            ))}
        </p>
        <p className="em">* Found in one place only. If it does not answer, dial 112.</p>
        <p className="blanks">
          <span>Call for me:</span>
          <span>Blood group:</span>
          <span>Bank, block card:</span>
          <span>SIM, block:</span>
        </p>
        <h2>If you are stuck</h2>
        <ul>
          <li>Station at night: enquiry counter, then the waiting room. Show any ticket.</li>
          <li>Phone dead: charging points are at the waiting room and most tea stalls near the station.</li>
          <li>Ill: ORS, boiled water, stop for the day. Blood, high fever or no urine for 8 hours: hospital.</li>
          <li>Lost: go where there are families and light. Ask a woman with children or a shopkeeper.</li>
        </ul>
      </section>
    </main>
  )
}
