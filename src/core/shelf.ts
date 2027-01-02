import Dexie, { type Table } from 'dexie'
import type { StateCode } from './types'

/**
 * The shelf: his photographs and films of every state, and journeys he makes himself.
 * It is a box of its own. Nothing that happens here, not even a full phone, can touch the trip, the tickets or the journal.
 */
export interface ProofRow {
  id: string
  /** 'trip' for the journey of the trip file, otherwise the id of a JourneyRow. */
  journey: string
  code: StateCode
  kind: 'photo' | 'video'
  /** When it was put on the shelf. */
  at: number
  /** Where the phone said it was at that moment. Null when he did not allow it or it did not know. */
  spot: { lat: number; lng: number; acc: number } | null
  /** What he calls the place, for example "Jaipur Junction". */
  station: string
  name: string
  type: string
  size: number
  /** SHA-256 of the file, so that nobody can say it was changed later. Empty while it is being counted. */
  sha: string
  blob: Blob
  /** A small picture for the shelf, made once. */
  thumb: Blob | null
}
export interface JourneyStop {
  /** Name of the town, as people write it. */
  town: string
  code: StateCode
  /** A union territory, by name. It never counts among the 28. */
  ut?: string
  lat: number
  lng: number
  /** Ids or names of the things he wants to see there, ticked when seen. */
  see: { name: string; done?: boolean }[]
  /** He is on the way there all day, and set off from this town. */
  on?: string
  /** This is no place to see any more, but the way home. */
  home?: true
  /** His own words, or what the uploaded plan said about this stop. */
  note: string
}
export interface JourneyDay {
  /** YYYY-MM-DD */
  date: string
  stops: JourneyStop[]
}
export type By = 'bus' | 'train' | 'flight' | 'car' | 'bike'
export interface JourneyRow {
  id: string
  title: string
  from: string
  days: JourneyDay[]
  /** What he wished for when he made it. A journey from before 31 December 2026 has none of these. */
  by?: By
  /** Another way to one place, by the name of the town. */
  rides?: Record<string, By>
  /** He does not fly. */
  ground?: boolean
  budget?: number
  thrift?: boolean
  back?: boolean
  /** Places he does not want. */
  not?: string[]
  /** The day by which it has to be over. */
  end?: string
  /** What he said about setting off: not yet, on the way, or there already. Without it the first day is still at home. */
  out?: 'no' | 'left' | 'there'
  /** When he said of a ride that he has left, or that he is there. By the name of the ride. */
  told?: Record<string, { left?: number; there?: number }>
  /** He has said that he is home. This was the last day of the journey. */
  home?: string
  createdAt: number
  updatedAt: number
}

class Shelf extends Dexie {
  proof!: Table<ProofRow, string>
  journeys!: Table<JourneyRow, string>
  constructor() {
    super('aawara-shelf', { chromeTransactionDurability: 'strict' })
    this.version(1).stores({ proof: 'id, journey, [journey+code], at', journeys: 'id, updatedAt' })
  }
}
export const shelf = new Shelf()
