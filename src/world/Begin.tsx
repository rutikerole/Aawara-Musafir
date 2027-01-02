import { burnLink } from '../ui/burn'

const app = () => import('../companion/App')

/** A journey he planned himself and that is under way today. The app writes it down whenever it is open. */
const running = () => {
  const [id, first, last] = (localStorage.getItem('aw.road') ?? '').split('|')
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
  return id && first && last && first <= today && today <= last ? id : null
}
const where = () => {
  try {
    const id = localStorage.getItem('aw.mine') === '1' ? null : running()
    // Two journeys on the same days: the list, and he says which.
    return id === '*' ? '/j' : id ? `/j/${id}` : '/go'
  } catch {
    return '/go'
  }
}
const mine = () => {
  try {
    return localStorage.getItem('aw.mine') === '1' || Boolean(running())
  } catch {
    return false
  }
}
/** The way from looking to going. Whoever has a trip on this phone or laptop goes straight to what comes next. */
export function Begin() {
  return (
    <a {...burnLink(where(), app)} onPointerEnter={app} onTouchStart={app} className="pill begin">
      <i aria-hidden="true" />
      {mine() ? 'Open my trip' : 'Start my trip'}
    </a>
  )
}
