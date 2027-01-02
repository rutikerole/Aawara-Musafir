import { useEffect, useRef, useState } from 'react'
import { toast } from '../ui/kit'

interface Heard {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
}
interface Ear {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: Heard) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
const make = (): (new () => Ear) | undefined => {
  const w = window as unknown as Record<string, new () => Ear>
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}
export const canHear = () => typeof window !== 'undefined' && Boolean(make())
export const TONGUES = [
  ['en-IN', 'English'],
  ['hi-IN', 'हिन्दी'],
  ['mr-IN', 'मराठी'],
] as const
const TONGUE = 'aw.tongue'
const OK = 'aw.hear'
const read = (k: string) => {
  try {
    return localStorage.getItem(k) ?? ''
  } catch {
    return ''
  }
}
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* it is asked again the next time */
  }
}

/** Listens until he stops talking. The words appear while he speaks and are never sent off by themselves. */
export function useVoice(onWords: (text: string, done: boolean) => void) {
  const [on, set] = useState(false)
  const [asked, ask] = useState(false)
  const [lang, setLang] = useState(() => read(TONGUE) || 'en-IN')
  const ear = useRef<Ear | null>(null)
  const say = useRef(onWords)
  say.current = onWords
  useEffect(() => () => ear.current?.abort(), [])
  const listen = (l = lang) => {
    const E = make()
    if (!E) return
    ear.current?.abort()
    const e = new E()
    ear.current = e
    e.lang = l
    e.interimResults = true
    e.continuous = false
    e.onresult = (r) => {
      const all = Array.from(r.results)
      say.current(
        all
          .map((x) => x[0]?.transcript ?? '')
          .join(' ')
          .trim(),
        all.every((x) => x.isFinal),
      )
    }
    e.onerror = (x) => {
      if (x.error === 'aborted' || x.error === 'no-speech') return
      toast(
        x.error === 'not-allowed' || x.error === 'service-not-allowed'
          ? 'The microphone is not allowed here. Allow it in the settings of the browser, or type.'
          : 'Listening needs signal on this phone. The microphone on your keyboard may work without it.',
      )
    }
    e.onend = () => {
      if (ear.current === e) set(false)
    }
    try {
      e.start()
      set(true)
      navigator.vibrate?.(12)
    } catch {
      set(false)
    }
  }
  return {
    can: canHear(),
    on,
    lang,
    /** He has to be told once where his voice goes. */
    asked,
    toggle: () => {
      if (on) return ear.current?.stop()
      if (!read(OK)) return ask(true)
      listen()
    },
    allow: (l: string) => {
      write(OK, '1')
      write(TONGUE, l)
      setLang(l)
      ask(false)
      listen(l)
    },
    no: () => ask(false),
    pick: (l: string) => {
      write(TONGUE, l)
      setLang(l)
    },
  }
}
