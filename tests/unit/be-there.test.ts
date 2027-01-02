import { expect, it } from 'vitest'
import { buildPlan, moments } from '../../src/core/planner'
import { fixture } from '../fixture'

it('"Be at the station" lies at the station, not where the old step began', () => {
  const clock = (hm: string, by: number) => {
    const n = Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)) + by
    return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
  }
  const pack = fixture()
  const day = pack.days.find((d) => d.timeline.some((x) => x.legId && x.at >= '09:00' && x.at <= '18:00'))
  const at = day?.timeline.findIndex((x) => x.legId) ?? -1
  const leg = pack.legs.find((l) => l.id === day?.timeline[at]?.legId)
  if (!day || !leg?.primary.dep) throw new Error('the sample trip has no such day')
  const { dep } = leg.primary
  // The way back to the station begins at a temple far away.
  const old = day.timeline[at] as (typeof day.timeline)[number]
  day.timeline.splice(at, 0, {
    ...old,
    legId: null,
    kind: 'move',
    at: clock(dep, -60),
    text: 'Take an auto back.',
    place: 'A temple',
    lat: 10,
    lng: 70,
    mins: 30,
  })
  leg.planB = [{ ...leg.primary, number: '90777', name: 'Later Express', dep: clock(dep, 170) }]
  const line = moments(pack, buildPlan(pack, [{ kind: 'option', id: 'a', legId: leg.id, option: 1 }]))
  const step = line.find((m) => m.item.text.includes('90777') && !m.leg)
  const { name, lat, lng } = leg.primary.from
  expect(step?.item.text).toBe(`Be at ${name} for 90777.`)
  expect([step?.item.place, step?.item.lat, step?.item.lng]).toEqual([name, lat, lng])
})
