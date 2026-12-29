import { useEffect, useRef, useState } from 'react'
import { Engine } from './engine'
import { STROLL } from './places'

declare global {
  interface Window {
    __world?: Engine
  }
}

export default function World() {
  const cv = useRef<HTMLCanvasElement>(null)
  const [fail, setFail] = useState(false)
  useEffect(() => {
    if (!cv.current) return
    let e: Engine | null = null
    try {
      e = new Engine(cv.current, { order: STROLL, photos: {}, reduced: false, onFail: () => setFail(true) })
      window.__world = e
      const at = Number(new URLSearchParams(location.search).get('at') ?? 0.3)
      void e.start(at, false)
    } catch (x) {
      console.error(x)
      setFail(true)
    }
    return () => e?.dispose()
  }, [])
  return <canvas ref={cv} data-fail={fail} style={{ position: 'fixed', inset: 0, width: '100%', height: '100%' }} />
}
