import type { MouseEvent } from 'react'
import { chosenStill } from '../world/moves'
import { go } from './router'

/**
 * The way between looking and going. The picture catches fire where he touched it, burns away,
 * and the next place stands behind it. A browser that cannot do it simply goes there.
 */
const LONG = 1050
const POINTS = 132
const STEPS = 14

type Moving = Document & {
  startViewTransition?: (f: () => Promise<void>) => { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void> }
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
/** The next place is there when something of it can be seen. It is never waited for longer than a breath. */
async function stands(world: boolean) {
  const there = () => document.querySelector(world ? '.world-top, .prints' : '.app > .page:not([aria-busy])')
  for (let i = 0; i < 70 && !there(); i++) await wait(16)
  const img = document.querySelector<HTMLImageElement>('.stage img')
  if (!world && img && !img.complete) await Promise.race([img.decode().catch(() => {}), wait(350)])
}

/** The edge of the hole at every moment: it runs out in all directions, and never as a circle. */
function edges(x: number, y: number) {
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.12
  const seed = Array.from({ length: POINTS }, (_, i) => {
    const a = (i / POINTS) * Math.PI * 2
    return 0.55 * Math.sin(a * 3 + x) + 0.3 * Math.sin(a * 8 + y) + 0.2 * Math.sin(a * 19 + x) + 0.26 * (Math.random() - 0.5)
  })
  return Array.from({ length: STEPS + 1 }, (_, k) => {
    const t = k / STEPS
    // It smoulders first and then runs.
    const r = far * (0.12 * t + 0.88 * t ** 2.2)
    return seed.map((s, i) => {
      const a = (i / POINTS) * Math.PI * 2
      const lick = 1 + (0.17 * s + 0.035 * Math.sin(i * 0.9 + k * 1.7)) * (1 - 0.35 * t)
      return [x + Math.cos(a) * r * lick, y + Math.sin(a) * r * lick] as const
    })
  })
}
type Edge = ReturnType<typeof edges>

/** Char, ember and flame along the edge, and sparks that fly up from it. */
function fire(cv: HTMLCanvasElement, e: Edge, since: number) {
  const g = cv.getContext('2d')
  if (!g) return
  const k = Math.min(1.5, devicePixelRatio || 1)
  cv.width = innerWidth * k
  cv.height = innerHeight * k
  g.scale(k, k)
  g.lineJoin = 'round'
  const sparks: { x: number; y: number; vx: number; vy: number; born: number; r: number }[] = []
  const draw = () => {
    const now = performance.now()
    const t = Math.min(1, (now - since) / LONG)
    if (!cv.isConnected) return
    g.clearRect(0, 0, innerWidth, innerHeight)
    const at = Math.min(STEPS - 1e-6, t * STEPS)
    const i = Math.floor(at)
    const f = at - i
    const a = e[i] as Edge[number]
    const b = e[i + 1] as Edge[number]
    const p = a.map(([ax, ay], n) => {
      const [bx, by] = b[n] as readonly [number, number]
      return [ax + (bx - ax) * f, ay + (by - ay) * f] as const
    })
    const line = (w: number, c: string) => {
      g.beginPath()
      p.forEach(([px, py], n) => {
        if (n) g.lineTo(px, py)
        else g.moveTo(px, py)
      })
      g.closePath()
      g.lineWidth = w
      g.strokeStyle = c
      g.stroke()
    }
    const heat = 0.45 + t
    // The paper browns, chars, and only its very edge glows. What stands behind it stays clean.
    line(92 * heat, 'rgb(70 22 8 / 0.16)')
    line(56 * heat, 'rgb(50 14 8 / 0.3)')
    line(26 * heat, 'rgb(26 13 16 / 0.92)')
    g.globalCompositeOperation = 'destination-out'
    g.fill()
    g.globalCompositeOperation = 'source-over'
    line(9 * heat, 'rgb(244 69 42 / 0.9)')
    line(4.6 * heat, '#ff9a2e')
    line(1.8 * heat, '#fff0b8')
    if (t < 0.9)
      for (let s = 0; s < 4; s++) {
        const [sx, sy] = p[Math.floor(Math.random() * POINTS)] as readonly [number, number]
        sparks.push({
          x: sx,
          y: sy,
          vx: (Math.random() - 0.5) * 90,
          vy: -60 - Math.random() * 190,
          born: now,
          r: 1.4 + Math.random() * 2.6,
        })
      }
    for (const s of sparks) {
      const old = (now - s.born) / 620
      if (old > 1) continue
      const sec = (now - s.born) / 1000
      g.fillStyle = old < 0.4 ? '#ffd76a' : '#f4452a'
      g.globalAlpha = 1 - old
      g.fillRect(s.x + s.vx * sec, s.y + s.vy * sec, s.r, s.r)
    }
    g.globalAlpha = 1
    if (t < 1) requestAnimationFrame(draw)
  }
  draw()
}

let burning = false
export async function burn(to: string, at: { x: number; y: number }, load?: () => Promise<unknown>, replace = false) {
  const d = document as Moving
  if (burning) return
  const still = chosenStill() || matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!d.startViewTransition || still || d.visibilityState !== 'visible') return go(to, replace)
  burning = true
  const root = document.documentElement
  const cv = document.createElement('canvas')
  cv.className = 'fire'
  cv.setAttribute('aria-hidden', 'true')
  const spot = document.createElement('i')
  spot.className = 'smoulder'
  spot.style.left = `${at.x}px`
  spot.style.top = `${at.y}px`
  document.body.append(spot)
  try {
    await wait(60)
    // What comes next is fetched while the old picture still moves. On a slow line he goes there the plain way.
    if (load) await Promise.race([load(), wait(1200)])
    root.dataset.burn = ''
    const v = d.startViewTransition(async () => {
      spot.remove()
      go(to, replace)
      document.body.append(cv)
      await stands(to === '/')
    })
    await v.ready
    const e = edges(at.x, at.y)
    const W = innerWidth
    const H = innerHeight
    const frame = `-9px -9px, ${W + 9}px -9px, ${W + 9}px ${H + 9}px, -9px ${H + 9}px, -9px -9px`
    root.animate(
      {
        clipPath: e.map((p) => {
          const hole = [...p, p[0] as Edge[number][number]].map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')
          return `polygon(evenodd, ${frame}, ${hole}, -9px -9px)`
        }),
      },
      { duration: LONG, fill: 'both', pseudoElement: '::view-transition-old(root)' },
    )
    fire(cv, e, performance.now())
    await v.finished
  } catch {
    if (location.pathname !== to) go(to, replace)
  } finally {
    burning = false
    spot.remove()
    cv.remove()
    delete root.dataset.burn
  }
}

/** Like `link`, with fire. The key press of somebody without a finger on the glass burns from the middle of the button. */
export const burnLink = (to: string, load?: () => Promise<unknown>) => ({
  href: to,
  onClick: (e: MouseEvent<HTMLElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
    e.preventDefault()
    const b = e.currentTarget.getBoundingClientRect()
    burn(to, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: b.left + b.width / 2, y: b.top + b.height / 2 }, load)
  },
})
