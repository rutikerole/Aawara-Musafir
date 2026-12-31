import { STATES } from '../atlas/states'
import { istDate, prettyDate } from '../core/clock'
import type { StateCode } from '../core/types'
import type { Proof } from './book'
import { cover, dots, INK, letters, load, matches, PAPER, squeeze, stamp, walker } from './draw'
import { openFilm } from './thumb'

const TYPES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
const FADE = 0.55

interface Scene {
  secs: number
  code: StateCode
  say: string
  /** Fetches what it needs. Called while the scene before it is still on the screen. */
  open: () => Promise<{ draw: (t: number) => void; close: () => void }>
}
export interface Film {
  canvas: HTMLCanvasElement
  done: Promise<{ name: string; blob: Blob } | null>
  stop: () => void
}

/** His road as a film, drawn and recorded on the phone itself. It takes as long to make as it takes to watch. */
export function makeFilm(
  rows: Proof[],
  codes: StateCode[],
  placeOf: (c: StateCode) => string,
  count: string,
  say: (left: number, text: string) => void,
): Film {
  const weak = (navigator.hardwareConcurrency ?? 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4
  const canvas = document.createElement('canvas')
  // Everything is drawn for 720 by 1280. A strong phone gets half as many dots again.
  // A long road stays at 720 by 1280 too: nobody can send a film of two hundred megabytes.
  const long = new Set(rows.map((r) => r.code)).size > 9
  const K = weak || long ? 1 : 1.5
  const W = 720
  const H = 1280
  canvas.width = W * K
  canvas.height = H * K
  const g = canvas.getContext('2d') as CanvasRenderingContext2D
  let stopped = false
  let time = 0
  const mine = codes.filter((c) => rows.some((r) => r.code === c))
  const own = (px: number) => `800 ${px}px Own, Anek, system-ui`

  const ground = (c: StateCode) => {
    const i = STATES[c].inks
    g.fillStyle = i.sky
    g.fillRect(0, 0, W, H)
    dots(g, 0, 760, W, 370, i.land, 22, 0, 0.7)
    g.fillStyle = i.deep
    g.fillRect(0, 1130, W, 150)
  }
  const him = (c: StateCode) => {
    // He walks through the whole film, from the first state to the last.
    walker(g, 300, 1212, 130, PAPER, time)
    g.fillStyle = STATES[c].inks.hot
    const step = 46
    for (let x = -((time * 90) % step); x < W; x += step) g.fillRect(x, 1222, 22, 6)
  }
  const name = (c: StateCode, y: number, max: number) => {
    const s = STATES[c]
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    squeeze(g, s.own, W - 90, max, 34, own)
    g.lineJoin = 'round'
    g.lineWidth = max * 0.12
    g.strokeStyle = s.inks.sky
    g.strokeText(s.own, 44, y)
    g.fillStyle = s.inks.key
    g.fillText(s.own, 44, y)
  }
  const slip = (a: string, b: string, y: number) => {
    const px = squeeze(g, a, 520, 44, 24, (n) => `800 ${n}px Anek, system-ui`)
    const w = Math.max(g.measureText(a).width, 180) + 48
    g.save()
    g.translate(44, y)
    g.rotate(-0.02)
    g.fillStyle = PAPER
    g.fillRect(0, 0, w, 100)
    g.fillStyle = INK
    g.font = `800 ${px}px Anek, system-ui`
    g.fillText(a, 24, 48)
    g.font = '600 28px Anek, system-ui'
    g.fillText(b, 24, 82, w - 40)
    g.restore()
  }
  /** His picture as a print that lands on the pile. */
  const print = (src: CanvasImageSource, iw: number, ih: number, t: number, secs: number, n: number) => {
    const box = Math.min((W - 88) / iw, 760 / ih)
    const wide = iw / ih > 0.75
    const w = wide ? W - 88 : iw * box
    const h = wide ? Math.min(760, Math.max((W - 88) / (iw / ih), 520)) : ih * box
    const land = 1 - (1 - Math.min(1, t / 0.4)) ** 3
    g.save()
    g.translate(W / 2 + (1 - land) * W * (n % 2 ? -1 : 1), 620)
    g.rotate((n % 2 ? 0.022 : -0.026) * (2 - land))
    g.fillStyle = 'rgb(20 10 25 / 0.28)'
    g.fillRect(-w / 2 - 2, -h / 2 + 6, w + 26, h + 28)
    g.fillStyle = PAPER
    g.fillRect(-w / 2 - 14, -h / 2 - 14, w + 28, h + 28)
    cover(g, src, iw, ih, -w / 2, -h / 2, w, h, 1 + 0.07 * (t / secs), 0.45)
    g.restore()
  }

  const scenes: Scene[] = [
    {
      secs: 2,
      code: mine[0] ?? 'MH',
      say: 'The box opens',
      open: async () => ({
        draw: (t) => {
          g.fillStyle = '#ffc21a'
          g.fillRect(0, 0, W, H)
          g.fillStyle = '#ee3a24'
          g.beginPath()
          g.arc(W / 2 - 20, 520, 250 * Math.min(1, 0.6 + t), 0, 7)
          g.fill()
          g.fillStyle = '#16122e'
          g.fillRect(0, 980, W, 300)
          walker(g, W / 2 - 200 + t * 12, 990, 520, '#16122e', time)
          g.fillStyle = '#ffc21a'
          g.textAlign = 'center'
          g.font = '104px Yatra, Anek, system-ui'
          g.fillText('Aawara', W / 2, 1120)
          g.font = '700 42px Anek, system-ui'
          g.fillText(`${count} states`, W / 2, 1190)
          g.textAlign = 'left'
        },
        close: () => {},
      }),
    },
  ]
  const many = mine.length > 12 ? 1 : 2
  mine.forEach((c) => {
    const got = rows.filter((r) => r.code === c)
    const when = (r: Proof) => prettyDate(istDate(r.at)).slice(4)
    const place = placeOf(c) || STATES[c].name
    scenes.push({
      secs: 1.5,
      code: c,
      say: STATES[c].name,
      open: async () => {
        const img = await load(`/prints/${c}.webp`).catch(() => load(`/prints/${c}-s.webp`).catch(() => null))
        return {
          draw: (t) => {
            ground(c)
            if (img) cover(g, img, img.width, img.height, 0, 0, W, 1130, 1.03 + t * 0.02, 0.7)
            him(c)
            name(c, 210, 150)
            slip(STATES[c].name, got[0] ? when(got[0]) : '', 240)
          },
          close: () => {},
        }
      },
    })
    const pick = [...got.filter((r) => r.kind === 'photo').slice(-many), ...got.filter((r) => r.kind === 'video').slice(-1)]
    pick.forEach((r, k) => {
      const secs = r.kind === 'photo' ? 2.3 : 2.8
      scenes.push({
        secs,
        code: c,
        say: STATES[c].name,
        open: async () => {
          let src: CanvasImageSource
          let w: number
          let h: number
          let close = () => {}
          const film = r.kind === 'video' ? await openFilm(r.blob, 0.05, 4000) : null
          if (film) {
            src = film.v
            w = film.v.videoWidth
            h = film.v.videoHeight
            close = film.close
            film.v.loop = true
            await film.v.play().catch(() => {})
          } else {
            const from = r.kind === 'photo' ? r.blob : r.thumb
            if (!from) throw new Error('nothing to show')
            const all = await createImageBitmap(from, { imageOrientation: 'from-image' })
            // Large photographs are cut to size once, not sixty times a second.
            const q = Math.min(1, 1500 / Math.max(all.width, all.height))
            w = Math.round(all.width * q)
            h = Math.round(all.height * q)
            const cut = document.createElement('canvas')
            cut.width = w
            cut.height = h
            cut.getContext('2d')?.drawImage(all, 0, 0, w, h)
            all.close()
            src = cut
          }
          const last = k === pick.length - 1 && got.some((x) => x.kind === 'photo') && got.some((x) => x.kind === 'video')
          return {
            draw: (t) => {
              ground(c)
              print(src, w, h, t, secs, k + codes.indexOf(c))
              him(c)
              name(c, 140, 96)
              slip(place, `${STATES[c].name}, ${when(r)}`, 1040)
              if (last && t > 0.8) stamp(g, 540, 1000, c, when(r), 300, 1 + 1.6 * Math.max(0, 1 - (t - 0.8) / 0.16) ** 2)
            },
            close,
          }
        },
      })
    })
  })
  const full = Number(count.split(' ')[0]) || 0
  scenes.push({
    secs: 2.6,
    code: mine.at(-1) ?? 'MH',
    say: 'The end',
    open: async () => ({
      draw: (t) => {
        g.fillStyle = '#0b1026'
        g.fillRect(0, 0, W, H)
        g.fillStyle = '#fdf0d0'
        g.textAlign = 'center'
        g.font = '800 250px Anek, system-ui'
        g.fillText(String(Math.round(full * Math.min(1, t / 1))), W / 2, 400)
        g.font = '700 48px Anek, system-ui'
        g.fillText(`of ${codes.length} states`, W / 2, 470)
        const row = Math.ceil(codes.length / 2)
        const lit = Math.round(full * Math.min(1, t / 1))
        matches(g, 60, 560, W - 120, 200, row, Math.min(row, lit), '#ff8a1f')
        matches(g, 60, 800, W - 120, 200, codes.length - row, Math.max(0, lit - row), '#ff8a1f')
        g.font = '62px Yatra, Anek, system-ui'
        g.fillText('Aawara Musafir', W / 2, 1130)
        g.textAlign = 'left'
        walker(g, 40 + t * 130, 1250, 90, '#fdf0d0', time)
      },
      close: () => {},
    }),
  })
  const total = scenes.reduce((n, s) => n + s.secs, 0)

  /** The next picture comes through the one before it in growing dots, like everything here. */
  const holes = (k: number) => {
    const step = 60
    g.beginPath()
    let odd = 0
    for (let y = 0; y <= H + step; y += step * 0.87, odd ^= 1)
      for (let x = odd ? step / 2 : 0; x <= W + step; x += step) {
        const r = step * 0.62 * Math.min(1, Math.max(0, k * 2 - y / H))
        if (r <= 0) continue
        g.moveTo(x + r, y)
        g.arc(x, y, r, 0, 7)
      }
    g.clip()
  }

  const run = async (): Promise<{ name: string; blob: Blob } | null> => {
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t))
    if (!type) throw new Error('no recorder')
    await letters(mine)
    const stream = canvas.captureStream(30)
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: long ? 3_500_000 : weak ? 5_000_000 : 8_000_000 })
    const bits: Blob[] = []
    rec.ondataavailable = (e) => e.data.size && bits.push(e.data)
    const over = new Promise<void>((ok, no) => {
      rec.onstop = () => ok()
      rec.onerror = () => no(new Error('recorder'))
    })
    over.catch(() => {})
    // Another app on top: the film waits, so that no half minute of standing still gets into it.
    const hide = () => {
      if (document.hidden && rec.state === 'recording') rec.pause()
      else if (!document.hidden && rec.state === 'paused') rec.resume()
    }
    document.addEventListener('visibilitychange', hide)
    let now: Awaited<ReturnType<Scene['open']>> | null = null
    let passed = 0
    const keep = document.createElement('canvas')
    keep.width = canvas.width
    keep.height = canvas.height
    try {
      for (const [n, s] of scenes.entries()) {
        if (stopped) break
        // A picture that cannot be opened is left out. The film goes on.
        const next = await s.open().catch(() => null)
        passed += s.secs
        if (!next) continue
        if (stopped) {
          next.close()
          break
        }
        keep.getContext('2d')?.drawImage(canvas, 0, 0)
        const first = !now
        const before = now
        now = next
        if (first) {
          g.setTransform(K, 0, 0, K, 0, 0)
          next.draw(0)
          rec.start(1000)
        }
        await new Promise<void>((ok) => {
          let t = 0
          let last = performance.now()
          const frame = (at: number) => {
            const dt = Math.min(0.1, (at - last) / 1000)
            last = at
            if (!document.hidden) {
              t += dt
              time += dt
              g.setTransform(K, 0, 0, K, 0, 0)
              if (!first && t < FADE) {
                g.save()
                g.setTransform(1, 0, 0, 1, 0, 0)
                g.drawImage(keep, 0, 0)
                g.restore()
                g.save()
                holes(t / FADE)
                next.draw(t)
                g.restore()
              } else next.draw(Math.min(t, s.secs))
              say(Math.max(0, 1 - (passed - s.secs + t) / total), `${s.say}. Leave this open, it takes ${Math.ceil(total)} seconds in all.`)
            }
            if (t >= s.secs || stopped) ok()
            else requestAnimationFrame(frame)
          }
          requestAnimationFrame(frame)
        })
        before?.close()
        if (n === scenes.length - 1) await new Promise((r) => setTimeout(r, 200))
      }
    } finally {
      now?.close()
      document.removeEventListener('visibilitychange', hide)
      if (rec.state !== 'inactive') rec.stop()
      for (const x of stream.getTracks()) x.stop()
    }
    await over
    if (stopped || !bits.length) return null
    const kind = type.split(';')[0] ?? 'video/webm'
    return { name: `aawara-film-${istDate(Date.now())}.${kind.endsWith('mp4') ? 'mp4' : 'webm'}`, blob: new Blob(bits, { type: kind }) }
  }
  const film: Film = {
    canvas,
    done: Promise.resolve(null),
    stop: () => {
      stopped = true
    },
  }
  // One breath later, so that whoever called has the film in hand when the first word about it comes.
  film.done = Promise.resolve().then(run)
  return film
}
