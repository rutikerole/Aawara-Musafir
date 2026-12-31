import { useEffect } from 'react'
import type { StateCode } from '../core/types'

/** What the living print behind the app shows. Any page may ask for a place while it is open. */
export interface Scene {
  code: StateCode
  /** How far through the place he is, 0..1. The scene itself knows where its best moment lies. */
  gone: number
  walking: boolean
}
let asked: Partial<Scene> | null = null
const subs = new Set<() => void>()
export const onStage = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}
export const askedScene = () => asked
export function useScene(s: Partial<Scene> | null) {
  const key = s ? `${s.code}|${s.gone}|${s.walking}` : ''
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is the scene
  useEffect(() => {
    if (!s) return
    asked = s
    for (const f of subs) f()
    return () => {
      asked = null
      for (const f of subs) f()
    }
  }, [key])
}
