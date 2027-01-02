import { STATES } from '../atlas/states'
import { big } from '../core/backup'
import { istTime, istToMs, prettyDate } from '../core/clock'
import { faceOf, ridesOn } from '../core/days'
import { byWhen, departure, type Moment, nightAt, optionName, optionOf, sleepsIn, staysOn } from '../core/planner'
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
  // His people belong to the phone, not to one journey.
  const papers = useLive(() => big.papers.toArray()) ?? []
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
              // The rides that leave on this day, whatever page they were written on. So it stands on the page of the day, too.
              // A journey of his own has no plan hour by hour. There the rides are only in the list of his tickets.
              const rides = (
                t.pack.own
                  ? t.bookings
                      .filter((b) => b.date === d.date)
                      .map((b) => ({ leg: b.leg, option: b.option, date: b.date, start: b.departs, end: b.arrives }) as Moment)
                  : ridesOn(t.line, d.date)
              ).map((m) => ({ m, l: m.leg as Leg }))
              const src = d.type === 'trip' ? d.src : undefined
              const face = faceOf(t.pack, t.plan, t.line, d)
              return (
                <tr key={d.date}>
                  <td>
                    <b>{i + 1}</b> <span className="pdate">{prettyDate(d.date)}</span>
                    <br />
                    {face.states.join(' ')}
                  </td>
                  <td>
                    {rides.length === 0 && (face.other ? face.title : 'No ride')}
                    {rides.map(({ l }) => (
                      <div key={l.id}>
                        {l.from} → {l.to}
                      </div>
                    ))}
                  </td>
                  <td>
                    {rides.map(({ m, l }) => {
                      const o = m.option ?? optionOf(l, t.plan)
                      // A ride of his own journey is told like on the ticket page.
                      const own = o.rough && t.bookings.find((b) => b.leg.id === l.id)
                      const by = byWhen(t.line, m)
                      const late = m.delay && m.start > (departure(o, m.date) ?? m.start)
                      return (
                        <div key={l.id}>
                          {optionName(o)}{' '}
                          {m.cannot && m.cannot.why !== 'unsure' ? (
                            'does not work any more, choose another'
                          ) : own ? (
                            <>
                              {own.timed ? <b>{istTime(own.departs)}</b> : 'time not known'}
                              {own.status === 'booked' ? ', booked' : own.status === 'waitlisted' ? ', waiting list' : ''}
                              {own.status !== 'to-book' && own.ticket?.pnr && ` ${own.ticket.pnr}`}
                              {own.wrongDay && `. Your ticket is for ${prettyDate(own.wrongDay)}`}
                            </>
                          ) : m.guess ? (
                            'time not known, look it up'
                          ) : o.dep ? (
                            <>
                              <b>{late ? istTime(m.start) : o.dep}</b>
                              {late ? ` instead of ${o.dep}` : ''}
                              {staysOn(t.line, m) ? ', same train, do not get off' : by ? `, be there ${istTime(by)}` : ''}
                              {late ? `, in about ${istTime(m.end)}` : o.arr ? `, in ${o.arr}${daysLater(o)}` : ''}
                            </>
                          ) : (
                            <>
                              no fixed time, go by <b>{istTime(m.start)}</b>
                            </>
                          )}
                          {o.confidence === 'unverified' && own?.status !== 'booked' ? '. Not confirmed: ask there' : ''}
                        </div>
                      )
                    })}
                  </td>
                  <td>
                    {sleepsIn(nightAt(t.pack, t.plan, t.line, istToMs(d.date, '20:00'), t.done, t.now))}
                    {src?.showDriver && !face.other && (
                      <div lang={src.showDriver.lang} className="local">
                        {src.showDriver.local}
                      </div>
                    )}
                  </td>
                  <td>
                    {rides.map(({ m, l }) => {
                      const b = backup(l, m.option ?? optionOf(l, t.plan), m.date)
                      if (!b) return null
                      return (
                        <div key={l.id}>
                          {b.early ? 'Only earlier: ' : rides.length > 1 ? `To ${l.to.split(' (')[0]}: ` : ''}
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
