import { useEffect, useState } from 'react'
import { codesOf, useJourneys } from '../journey/journeys'
import { link } from '../ui/router'
import { Matchstick } from '../ui/Walker'
import { MyPages } from './App'
import { BackupIn, PackIn } from './Keep'
import { Sky } from './Sky'

/** The front door of the app, for a phone that holds no trip yet. Two boxes, and nothing to understand. */
export function Doors({ state }: { state: string }) {
  const journeys = useJourneys()
  const [mine, open] = useState(false)
  useEffect(() => {
    if (state !== 'idle') open(true)
  }, [state])
  if (state === 'opening')
    return (
      <main className="page doors">
        <Sky>
          <div className="say">
            <h1 className="huge">Opening the box</h1>
            <Matchstick left={1} label="Opening" />
          </div>
        </Sky>
      </main>
    )
  const last = journeys?.[0]
  return (
    <main className="page doors">
      <Sky>
        <div className="say">
          <h1 className="huge">Where does your road go?</h1>
          <p className="lead">One box tells you what comes next, also without a signal.</p>
        </div>
      </Sky>
      <div className="ground">
        {last && (
          <a {...link(`/j/${last.id}`)} className="door go-on">
            <b>Go on: {last.title}</b>
            <span>
              {last.days.length} {last.days.length === 1 ? 'day' : 'days'}, {codesOf(last).length}{' '}
              {codesOf(last).length === 1 ? 'state' : 'states'}
            </span>
          </a>
        )}
        <a {...link('/new')} className="door new">
          <b>Start a new journey</b>
          <span>Say where, or add your plan as a photo or PDF</span>
        </a>
        <button type="button" className="door mine" aria-expanded={mine} onClick={() => open(!mine)}>
          <b>I have a trip already</b>
          <span>Scan its code, or load its file</span>
        </button>
        {/* The file box is there from the start, also for whoever shares a file with the app. */}
        <div className="door-in" hidden={!mine} onChange={() => open(true)}>
          {state !== 'idle' && <p className="warn">{state}</p>}
          <p>Open the page with the code on your laptop and scan it with this phone. No laptop near you? Load the file.</p>
          <PackIn label="Load my trip file" main />
          <BackupIn>Bring back a backup</BackupIn>
        </div>
        <MyPages />
        <p className="row wrap foot">
          <a {...link('/')} className="quiet">
            Just walk along
          </a>
          <a {...link('/help')} className="quiet">
            Emergency numbers
          </a>
        </p>
      </div>
    </main>
  )
}
