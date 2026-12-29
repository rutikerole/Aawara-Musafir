import { link } from '../ui/router'
export default function World() {
  return (
    <main className="page">
      <a {...link('/go')}>Go</a>
    </main>
  )
}
