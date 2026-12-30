import { describe, expect, it } from 'vitest'
import { FORM, fitting, piece } from '../../src/ui/form-photo'

describe('the photo for the permit forms', () => {
  it('cuts the right shape out of any picture and never leaves it', () => {
    for (const [w, h] of [
      [3000, 4000],
      [4000, 3000],
      [300, 300],
    ] as const)
      for (const near of [1, 2.5, 4])
        for (const at of [0, 0.5, 1]) {
          const p = piece(w, h, { near, x: at, y: at })
          expect(p.w / p.h).toBeCloseTo(35 / 45, 2)
          expect(p.x).toBeGreaterThanOrEqual(0)
          expect(p.y).toBeGreaterThanOrEqual(0)
          expect(p.x + p.w).toBeLessThanOrEqual(w + 0.01)
          expect(p.y + p.h).toBeLessThanOrEqual(h + 0.01)
        }
  })
  it('is between 20 and 50 KB, for a busy picture and for a plain one, or says that it is not', async () => {
    const like = (full: number) => async (q: number, scale: number) => new Blob([new Uint8Array(Math.round(full * q * q * scale * scale))])
    for (const full of [400_000, 90_000, 30_000, 9_000, 4_000]) {
      const b = await fitting(like(full))
      expect(b?.size, String(full)).toBeGreaterThanOrEqual(20_000)
      expect(b?.size, String(full)).toBeLessThanOrEqual(50_000)
    }
    expect(await fitting(like(5_000_000))).toBeNull()
    expect(FORM.w / FORM.h).toBeCloseTo(35 / 45, 2)
  })
})
