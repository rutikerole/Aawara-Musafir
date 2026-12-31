import { link } from '../ui/router'

const mine = () => {
  try {
    return localStorage.getItem('aw.mine') === '1'
  } catch {
    return false
  }
}
/** The way from looking to going. Whoever has a trip on this phone or laptop goes straight to what comes next. */
export function Begin() {
  return (
    <a {...link('/go')} className="pill begin">
      <i aria-hidden="true" />
      {mine() ? 'Open my trip' : 'Start my trip'}
    </a>
  )
}
