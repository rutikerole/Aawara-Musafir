import type { StateCode } from '../core/types'

/**
 * Sound is made here, not downloaded: wind, water, rain, insects, bells and a train, mixed per state.
 * Nothing is created, let alone played, until the visitor asks for it.
 */
interface Mix {
  wind?: number
  water?: number
  rain?: number
  night?: number
  birds?: number
  bell?: number
  fire?: number
  city?: number
  train?: number
  /** Drone root in Hz. Every place hums on its own note. */
  root: number
}
const MIX: Record<StateCode, Mix> = {
  RJ: { wind: 0.7, bell: 0.3, root: 110 },
  GJ: { wind: 0.45, night: 0.5, root: 98 },
  MP: { water: 0.4, birds: 0.7, bell: 0.2, root: 123.5 },
  CG: { water: 1, birds: 0.3, root: 92.5 },
  TG: { city: 0.8, birds: 0.2, root: 116.5 },
  MH: { wind: 0.4, birds: 0.3, train: 0.7, root: 103.8 },
  GA: { water: 0.8, birds: 0.3, bell: 0.25, root: 130.8 },
  KA: { wind: 0.4, birds: 0.6, root: 110 },
  KL: { water: 0.5, birds: 0.8, night: 0.2, root: 98 },
  TN: { bell: 0.8, city: 0.3, birds: 0.3, root: 138.6 },
  AP: { wind: 0.3, city: 0.3, birds: 0.4, root: 116.5 },
  OD: { water: 0.6, wind: 0.4, birds: 0.5, root: 123.5 },
  WB: { city: 1, water: 0.3, train: 0.3, root: 103.8 },
  JH: { city: 0.4, night: 0.7, train: 0.4, root: 82.4 },
  BR: { bell: 0.6, birds: 0.3, wind: 0.2, root: 110 },
  UP: { water: 0.4, bell: 0.9, birds: 0.5, root: 116.5 },
  HR: { water: 0.7, birds: 0.6, root: 130.8 },
  PB: { birds: 0.7, wind: 0.3, root: 146.8 },
  HP: { wind: 0.8, train: 0.4, root: 92.5 },
  UK: { water: 0.9, bell: 0.7, root: 98 },
  SK: { wind: 0.8, bell: 0.4, root: 87.3 },
  ML: { rain: 1, water: 0.5, root: 82.4 },
  AS: { birds: 1, wind: 0.2, root: 123.5 },
  AR: { wind: 0.5, birds: 0.4, root: 87.3 },
  NL: { fire: 1, night: 0.7, root: 77.8 },
  MN: { water: 0.3, birds: 0.7, root: 110 },
  TR: { water: 0.3, birds: 0.6, root: 116.5 },
  MZ: { night: 0.8, wind: 0.4, bell: 0.3, root: 92.5 },
}
const KEYS = ['wind', 'water', 'rain', 'night', 'fire', 'city'] as const

export class Sound {
  private ctx: AudioContext
  private out: GainNode
  private beds = new Map<string, GainNode>()
  private drone: OscillatorNode[] = []
  private here: StateCode | null = null
  private timer = 0
  private wet: ConvolverNode

  constructor() {
    this.ctx = new AudioContext()
    const c = this.ctx
    this.out = c.createGain()
    this.out.gain.value = 0
    const soft = c.createDynamicsCompressor()
    this.out.connect(soft).connect(c.destination)
    this.wet = c.createConvolver()
    const room = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate)
    for (const ch of [0, 1]) {
      const d = room.getChannelData(ch)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2
    }
    this.wet.buffer = room
    const wg = c.createGain()
    wg.gain.value = 0.35
    this.wet.connect(wg).connect(this.out)

    const len = c.sampleRate * 4
    const noise = c.createBuffer(1, len, c.sampleRate)
    const d = noise.getChannelData(0)
    let b = 0
    for (let i = 0; i < len; i++) {
      b = 0.985 * b + 0.03 * (Math.random() * 2 - 1)
      d[i] = b * 3.2 + (Math.random() * 2 - 1) * 0.18
    }
    const bed = (name: string, type: BiquadFilterType, f: number, q: number, level: number, lfo: number, depth: number) => {
      const s = c.createBufferSource()
      s.buffer = noise
      s.loop = true
      s.playbackRate.value = 0.8 + Math.random() * 0.4
      const fl = c.createBiquadFilter()
      fl.type = type
      fl.frequency.value = f
      fl.Q.value = q
      const lv = c.createGain()
      lv.gain.value = level
      const g = c.createGain()
      g.gain.value = 0
      const o = c.createOscillator()
      o.frequency.value = lfo
      const od = c.createGain()
      od.gain.value = f * depth
      o.connect(od).connect(fl.frequency)
      o.start()
      s.connect(fl).connect(lv).connect(g).connect(this.out)
      s.start()
      this.beds.set(name, g)
    }
    bed('wind', 'bandpass', 420, 1.1, 0.5, 0.09, 0.55)
    bed('water', 'lowpass', 900, 0.6, 0.32, 0.17, 0.35)
    bed('rain', 'highpass', 2600, 0.4, 0.3, 0.3, 0.1)
    bed('night', 'bandpass', 4300, 26, 0.55, 7.5, 0.012)
    bed('fire', 'bandpass', 900, 0.8, 0.28, 3.1, 0.4)
    bed('city', 'lowpass', 340, 0.5, 0.55, 0.06, 0.25)
    for (const [i, r] of [1, 1.5, 2.005].entries()) {
      const o = c.createOscillator()
      o.type = i === 2 ? 'sine' : 'triangle'
      o.frequency.value = 110 * r
      const g = c.createGain()
      g.gain.value = [0.05, 0.026, 0.014][i] as number
      o.connect(g).connect(this.out)
      o.start()
      this.drone.push(o)
    }
  }
  on() {
    void this.ctx.resume()
    this.out.gain.setTargetAtTime(0.75, this.ctx.currentTime, 0.8)
    clearInterval(this.timer)
    this.timer = window.setInterval(() => this.chance(), 900)
  }
  off() {
    clearInterval(this.timer)
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25)
    setTimeout(() => this.ctx.suspend(), 900)
  }
  at(code: StateCode) {
    if (code === this.here) return
    this.here = code
    const m = MIX[code]
    const t = this.ctx.currentTime
    for (const k of KEYS) this.beds.get(k)?.gain.setTargetAtTime(m[k] ?? 0, t, 1.4)
    for (const [i, r] of [1, 1.5, 2.005].entries()) this.drone[i]?.frequency.setTargetAtTime(m.root * r, t, 1.1)
  }
  /** The scrape and flare of a match. */
  strike() {
    const c = this.ctx
    const t = c.currentTime
    const len = c.sampleRate * 1.3
    const b = c.createBuffer(1, len, c.sampleRate)
    const d = b.getChannelData(0)
    for (let i = 0; i < len; i++) {
      const s = i / c.sampleRate
      const scrape = s < 0.16 ? (Math.random() * 2 - 1) * (0.35 + 0.65 * Math.abs(Math.sin(s * 900))) * 0.5 : 0
      const flare = s >= 0.14 ? (Math.random() * 2 - 1) * Math.exp(-(s - 0.14) * 4.2) * 0.75 : 0
      d[i] = scrape + flare
    }
    const s = c.createBufferSource()
    s.buffer = b
    const f = c.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.setValueAtTime(3800, t)
    f.frequency.exponentialRampToValueAtTime(900, t + 0.7)
    f.Q.value = 0.5
    s.connect(f).connect(this.out)
    s.start()
  }
  private tone(f: number, t: number, len: number, level: number, type: OscillatorType = 'sine', slide = 1) {
    const c = this.ctx
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(f * slide, t + len * 0.6)
    const g = c.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(level, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g)
    g.connect(this.out)
    g.connect(this.wet)
    o.start(t)
    o.stop(t + len)
  }
  private chance() {
    if (!this.here || this.ctx.state !== 'running') return
    const m = MIX[this.here]
    const t = this.ctx.currentTime + 0.05
    if (Math.random() < (m.birds ?? 0) * 0.45) {
      const f = 1900 + Math.random() * 1800
      const n = 2 + Math.floor(Math.random() * 4)
      for (let i = 0; i < n; i++) this.tone(f * (1 + (i % 2) * 0.12), t + i * 0.13, 0.11, 0.03, 'sine', 1.25)
    }
    if (Math.random() < (m.bell ?? 0) * 0.22) {
      const f = 420 + Math.random() * 260
      for (const [r, l] of [
        [1, 0.06],
        [2.76, 0.024],
        [5.4, 0.011],
      ] as const)
        this.tone(f * r, t, 3.4, l)
    }
    if (Math.random() < (m.train ?? 0) * 0.05) for (const f of [311, 370, 466]) this.tone(f, t, 2.2, 0.016, 'sawtooth', 0.985)
    if (Math.random() < (m.fire ?? 0) * 0.9) this.tone(700 + Math.random() * 2600, t + Math.random() * 0.6, 0.03, 0.05, 'square')
  }
  close() {
    clearInterval(this.timer)
    void this.ctx.close()
  }
}
