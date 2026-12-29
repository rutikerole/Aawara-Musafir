import { STATES } from '../atlas/states'
import { useTitle } from '../ui/kit'
import { back } from '../ui/router'
import { Walker } from '../ui/Walker'
import { PHOTOS } from './photos'
import { STROLL } from './places'

export function Credits() {
  useTitle('Pictures and thanks')
  return (
    <main className="credits">
      <button type="button" className="pill" onClick={() => back('/')}>
        Back to the road
      </button>
      <Walker size={120} />
      <h1>Pictures and thanks</h1>
      <p>
        Every photograph is real and shows the place it names. Each one belongs to the person who stood there. They are cropped to fit the
        screen and made smaller; nothing else was changed.
      </p>
      {STROLL.map((c) => {
        const list = PHOTOS.filter((p) => p.state === c)
        return list.length ? (
          <section key={c}>
            <h2>{STATES[c].name}</h2>
            <ul>
              {list.map((p) => (
                <li key={p.id}>
                  <a href={p.page} target="_blank" rel="noreferrer">
                    {p.title}
                  </a>
                  , {p.place}. {p.authorUrl ? <a href={p.authorUrl}>{p.author}</a> : p.author},{' '}
                  {p.licenceUrl ? <a href={p.licenceUrl}>{p.licence}</a> : p.licence}
                </li>
              ))}
            </ul>
          </section>
        ) : null
      })}
      <section>
        <h2>The rest</h2>
        <ul>
          <li>
            Boundaries: <a href="https://github.com/datameet/maps">DataMeet community maps</a>, under{' '}
            <a href="https://creativecommons.org/licenses/by-sa/2.5/in/">CC BY-SA 2.5 India</a> and{' '}
            <a href="https://opendatacommons.org/licenses/odbl/">ODbL</a>. Made simpler for this site and shared again under the same
            licences. Compared by eye with the political map of the <a href="https://surveyofindia.gov.in">Survey of India</a>.
          </li>
          <li>
            Mountains: <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>, from SRTM, GMTED2010, ETOPO1 and other
            public elevation data.
          </li>
          <li>
            Streets: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
          </li>
          <li>
            Letters: <a href="https://github.com/EkType/Anek">Anek by Ek Type</a>, Yatra One by Catherine Leigh Schmidt, Noto Sans Meetei
            Mayek. SIL Open Font Licence.
          </li>
          <li>The walker, the 28 prints and the sound were made for this site.</li>
        </ul>
      </section>
    </main>
  )
}
