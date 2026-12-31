import { type CSSProperties, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { STATES } from '../atlas/states'
import { whyNot } from '../core/db'
import type { StateCode } from '../core/types'
import { saveAs, toast } from '../ui/kit'
import { NotOnShelf, putProof } from './book'
import { onInk } from './ink'
import './record.css'

export const inksOf = (c: StateCode) => {
  const i = STATES[c].inks
  return { ...Object.fromEntries(Object.entries(i).map(([k, v]) => [`--r-${k}`, v])), '--r-on': onInk(i.hot, i.key) } as CSSProperties
}

/** A match on its side: whole, burning, or burnt down. */
export function Match({ has }: { has: 0 | 1 | 2 }) {
  return (
    <svg className={`r-match m${has}`} viewBox="0 0 120 26" aria-hidden="true">
      {has === 2 ? (
        <>
          <path d="M2 11h64v6H2z" fill="#e3bd7c" />
          <path d="M64 11h22q16 0 22-7l4 4q-8 9-26 9H64z" fill="#17110f" />
          <circle className="r-ember" cx="66" cy="14" r="3.4" fill="#ff5a1f" />
        </>
      ) : (
        <>
          <path d="M2 11h100v6H2z" fill="#e3bd7c" />
          <path d="M2 15h100v2H2z" fill="#b98f4c" />
          <ellipse cx="106" cy="14" rx="10" ry="6.4" fill="#e5341f" />
          {has === 1 && <path className="r-fire" d="M98 17c-3-9 5-9 8-17 4 8 12 9 9 17-2 6-14 6-17 0z" fill="#ffb31a" />}
        </>
      )}
    </svg>
  )
}

/** The name of the state in its own letters, as large as the box allows. No name is ever cut. */
export function Own({ code }: { code: StateCode }) {
  const s = STATES[code]
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const squeeze = () => {
      el.style.fontSize = ''
      if (el.clientWidth && el.scrollWidth > el.clientWidth)
        el.style.fontSize = `${Math.floor(Number.parseFloat(getComputedStyle(el).fontSize) * (el.clientWidth / el.scrollWidth) * 97) / 100}px`
    }
    squeeze()
    document.fonts?.load('800 20px Own', s.own).then(squeeze, () => {})
    const ro = new ResizeObserver(squeeze)
    ro.observe(el)
    return () => ro.disconnect()
  }, [s.own])
  return (
    <b ref={ref} lang={s.lang} className="own">
      {s.own}
    </b>
  )
}

/** The rubber stamp, in the letters people there write. */
export function Stamp({ code, small }: { code: StateCode; small?: string }) {
  const s = STATES[code]
  return (
    <span className="r-stamp" aria-hidden="true">
      <b lang={s.lang} className={s.own.length > 9 ? 'own long' : 'own'}>
        {s.own}
      </b>
      {small && <small>{small}</small>}
    </span>
  )
}

export function usePicture(blob: Blob | null | undefined): string | undefined {
  const [url, set] = useState<string>()
  // The shelf hands out a new Blob for the same picture each time it is read. Its size and type say if it is another one.
  const key = blob ? `${blob.size}${blob.type}` : ''
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (!blob) return set(undefined)
    const u = URL.createObjectURL(blob)
    set(u)
    return () => URL.revokeObjectURL(u)
  }, [key])
  return url
}

// ---------- what was not kept ----------
interface Lost {
  file: File
  why: string
}
let lost: Lost[] = []
let keeping = 0
const subs = new Set<() => void>()
const tell = () => {
  for (const f of subs) f()
}
const useShared = <T,>(get: () => T) =>
  useSyncExternalStore((f) => {
    subs.add(f)
    return () => subs.delete(f)
  }, get)
export const useKeeping = () => useShared(() => keeping)

/** Nothing he took may vanish without a word. The file is still in his hand: he can put it somewhere else. */
export function NotKept() {
  const list = useShared(() => lost)
  if (!list.length) return null
  return (
    <section className="r-lost" role="alert">
      <b>{list[0]?.why}</b>
      <p>Save it to the phone now, before you close this. Then make room and put it here from the gallery.</p>
      {list.map((l) => (
        <button
          key={l.file.name + l.file.size}
          type="button"
          className="btn wide"
          onClick={() => {
            saveAs(l.file, l.file.name || 'aawara')
            lost = lost.filter((x) => x !== l)
            tell()
          }}
        >
          Save {l.file.type.startsWith('video') ? 'the reel' : 'the photo'} to the phone
        </button>
      ))}
    </section>
  )
}

/** One tap opens the camera itself. Nothing is asked before, and "Kept" is said only when it is on the disk. */
export function Shoot({
  journey,
  code,
  town,
  kind,
  gallery,
  className,
  label,
  children,
}: {
  journey: string
  code: StateCode
  town?: string
  kind: 'photo' | 'video' | 'any'
  gallery?: boolean
  className: string
  label?: string
  children: ReactNode
}) {
  const accept = kind === 'photo' ? 'image/*' : kind === 'video' ? 'video/*' : 'image/*,video/*'
  const take = async (files: File[]) => {
    keeping++
    tell()
    let kept = 0
    let last: 'photo' | 'video' = 'photo'
    let bad = ''
    for (const file of files) {
      try {
        const r = await putProof({ journey, code, file, town, from: gallery ? 'gallery' : 'camera' })
        r.rest.catch(() => {})
        last = r.kind
        kept++
      } catch (e) {
        if (e instanceof NotOnShelf) lost = [...lost, { file: e.file, why: e.message }]
        else bad = whyNot(e)
      }
    }
    keeping--
    tell()
    if (bad) toast(bad, undefined, true)
    else if (kept > 1) toast(`${kept} kept.`)
    else if (kept) toast(last === 'photo' ? 'Photo kept.' : 'Reel kept.')
  }
  return (
    <label className={`r-shoot ${className}`}>
      <input
        type="file"
        accept={accept}
        aria-label={label}
        multiple={gallery}
        {...(gallery ? {} : { capture: 'environment' as const })}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          // The same picture can be chosen twice, and the camera opens again.
          e.target.value = ''
          if (files.length) void take(files)
        }}
      />
      {children}
    </label>
  )
}

export const Eye = ({ film }: { film?: boolean }) => (
  <svg viewBox="0 0 32 32" aria-hidden="true" className="r-eye">
    {film ? (
      <path d="M3 9h18v14H3zM21 14l8-5v14l-8-5z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
    ) : (
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
        <path d="M3 10h6l3-4h8l3 4h6v16H3z" />
        <circle cx="16" cy="17.5" r="5" />
      </g>
    )}
  </svg>
)
