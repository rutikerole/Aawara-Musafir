import { useEffect, useState } from 'react'
import { istDate, istTime, prettyDate } from '../core/clock'
import { cleanCode } from '../core/crypto'
import { kvGet, kvSet, notKept, whyNot } from '../core/db'
import { leftStates } from '../core/publish'
import { publishNow, type Server, serverStatus, syncNow } from '../core/sync'
import { Top, toast } from '../ui/kit'
import { useLive, useOnline, useTrip } from './store'

export function SyncView() {
  const t = useTrip()
  const online = useOnline()
  const [server, setServer] = useState<Server | null | undefined>()
  const phrase = useLive(() => kvGet<string>('syncPhrase'))
  const at = useLive(() => kvGet<number>('syncAt'))
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState<'' | 'sync' | 'publish'>('')
  useEffect(() => {
    if (online) serverStatus().then(setServer)
    else setServer(null)
  }, [online])
  const run = async (what: 'sync' | 'publish') => {
    if (!phrase) return
    setBusy(what)
    try {
      if (what === 'sync') {
        const r = await syncNow(phrase)
        toast(r.pages ? `Done. ${r.pages} pages came over from the other device.` : 'Done. Both copies are the same.')
      } else {
        const r = await publishNow(phrase, t.plan)
        toast(`${r.pages} ${r.pages === 1 ? 'page is' : 'pages are'} on the public road.${r.waiting ? ` ${r.waiting} still waiting.` : ''}`)
      }
    } catch (e) {
      toast(e instanceof TypeError ? 'No signal. Nothing was lost; try again later.' : notKept(e) ? whyNot(e) : (e as Error).message)
    }
    setBusy('')
  }
  const left = leftStates(t.plan, t.now)
  return (
    <main className="page">
      <Top title="Sync and publish" up="/keep" />
      {server === undefined ? (
        <p className="lead">Asking the server.</p>
      ) : !server?.sync ? (
        <>
          <p className="big">{online ? 'Both are off.' : 'You are offline.'}</p>
          <p className="lead">
            {online
              ? 'Nothing is broken. Everything you write is safe on this phone, and a backup carries it anywhere.'
              : 'Everything you write is safe on this phone. Come back when there is signal.'}
          </p>
          {online && (
            <section className="block">
              <h3>To turn them on</h3>
              <p>On your laptop, in the project folder, run this once. It asks before it does anything.</p>
              <p className="code">npm run golive -- --sync</p>
            </section>
          )}
        </>
      ) : !phrase ? (
        <section className="block">
          <h3>Your phrase</h3>
          <p>It was shown on your laptop when you switched sync on. It stays on this phone.</p>
          <label className="field">
            20 letters and numbers
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button
            type="button"
            className="btn wide main"
            disabled={cleanCode(typed).length !== 20}
            onClick={() => kvSet('syncPhrase', typed).catch((e) => toast(whyNot(e)))}
          >
            Use this phrase
          </button>
        </section>
      ) : (
        <>
          <button type="button" className="btn wide main tall" disabled={Boolean(busy)} onClick={() => run('sync')}>
            {busy === 'sync' ? 'Carrying it across' : 'Sync now'}
          </button>
          <p className="dim">
            {at ? `Last time: ${prettyDate(istDate(at))}, ${istTime(at)}. ` : ''}Sealed on this phone. The server cannot read it.
          </p>
          <section className="block">
            <h3>The public road</h3>
            <p>
              Only pages you marked, and only from states you left a full day ago. Right now that is{' '}
              {left.length === 0 ? 'none' : left.length}. Dates, trains, stays and what comes next are never sent.
            </p>
            <button type="button" className="btn wide" disabled={Boolean(busy)} onClick={() => run('publish')}>
              {busy === 'publish' ? 'Pinning it up' : 'Update the public pages'}
            </button>
          </section>
          <button type="button" className="quiet" onClick={() => kvSet('syncPhrase', undefined).catch((e) => toast(whyNot(e)))}>
            Forget the phrase on this phone
          </button>
        </>
      )}
    </main>
  )
}
