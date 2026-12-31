import { useEffect, useState } from 'react'
import type { StateCode } from '../core/types'

/** The small print is on the phone from the first day. The large one lies over it where it can be had, and nobody asks for it without a signal. */
export function Print({ code }: { code: StateCode }) {
  const small = `/prints/${code}-s.webp`
  const [src, set] = useState(small)
  useEffect(() => {
    let on = true
    const big = `/prints/${code}.webp`
    set(small)
    const kept = 'caches' in window ? caches.match(big).then(Boolean, () => false) : Promise.resolve(false)
    kept.then((has) => {
      if (!on || !(has || navigator.onLine)) return
      const img = new Image()
      img.onload = () => on && set(big)
      img.src = big
    })
    return () => {
      on = false
    }
  }, [code, small])
  return <img src={src} alt="" />
}
