import { STATES } from '../atlas/states'
import { istTime, prettyDate } from '../core/clock'
import { db } from '../core/db'
import { beThereBy, legsOn, optionOf } from '../core/planner'
import { Top } from '../ui/kit'
import { HELP } from './Help'
import { optionName } from './Now'
import { useLive, useTrip } from './store'

/** Two A4 sides that do the job of the whole app when the phone is dead. */
export function Paper() {
  const t = useTrip()
  const papers = useLive(() => db.papers.toArray()) ?? []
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
        <h1>AAWARA TRAVELLER</h1>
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
              const legs = legsOn(t.pack, d.src)
              return (
                <tr key={d.date}>
                  <td>
                    <b>{i + 1}</b> {prettyDate(d.date)}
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
                      const by = m ? beThereBy(m) : null
                      return (
                        <div key={l.id}>
                          {optionName(o)} {o.dep ? <b>{o.dep}</b> : 'time ?'}
                          {by ? ` (be there ${istTime(by)})` : ''}
                          {o.confidence === 'unverified' ? ' ⚠ check' : ''}
                        </div>
                      )
                    })}
                  </td>
                  <td>
                    {d.src.stay?.area}
                    {d.src.showDriver && (
                      <div lang={d.src.showDriver.lang} className="local">
                        {d.src.showDriver.local}
                      </div>
                    )}
                  </td>
                  <td>
                    {legs.map((l) => (
                      <div key={l.id}>{l.planB[0] ? `${optionName(l.planB[0])} ${l.planB[0].dep ?? ''}` : ''}</div>
                    ))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <h2>Numbers</h2>
        <p className="nums">
          {HELP.emergency
            .filter((e) => e.number)
            .map((e) => (
              <span key={e.scope + e.number + e.label}>
                {e.scope !== 'national' ? `${STATES[e.scope as 'MH']?.name ?? e.scope}: ` : ''}
                {e.label} <b>{e.number}</b>
              </span>
            ))}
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
