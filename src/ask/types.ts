import type { Change } from '../journey/route'
import type { Tag } from '../journey/talk'

/** What a button under an answer can do. Nothing of it happens before his tap, and every one of them only opens the place where he says yes. */
export type Act =
  /** Lays the change on the map. He looks at it there and saves it, or not. */
  | { do: 'change'; change: Change[] }
  /** A page of this app, written like in the address bar: "/tickets", "/tickets/L12", "/money", "/help/lost-phone". */
  | { do: 'open'; to: string }
  | { do: 'call'; number: string }
  /** Opens the money sheet, filled in. */
  | { do: 'money'; amount: number; tag: Tag; note: string; cash?: boolean }
  /** Another app shows the way: to a point, or to words. */
  | { do: 'way'; lat?: number; lng?: number; words: string }
  | { do: 'copy'; text: string }
  /** An outside page. Only official pages we already link to, or a source of this answer. */
  | { do: 'web'; url: string }
  /** Looks it up online: the same question, sent to the server after he has allowed it. */
  | { do: 'online' }
  /** He has said how late this ride is. The plan counts with it from now on, and one tap takes it back. */
  | { do: 'late'; leg: string; mins: number; from: 'start' | 'way' }
  /** On a journey of his own: he is off this ride, and in the town it goes to. */
  | { do: 'there'; leg: string; town: string }

/** Where an answer comes from. He sees it under every answer. */
export type From =
  /** From the plan, the tickets, the money or the rules saved on this phone. `what` names it: "your plan", "your ticket", "the rules, checked on 30 Dec". */
  | { kind: 'phone'; what: string }
  | { kind: 'web'; what: string; url: string; at: number }
  /** Made online, out of the lines that were sent. No page stands behind it. */
  | { kind: 'net'; at: number }
  /** Nobody knows. Then `say` admits it, and a button shows how to find out. */
  | { kind: 'none' }

export interface Answer {
  /** One or two short sentences. The first one is the answer itself. */
  say: string
  /** At most four short lines, if a list is the answer. */
  more?: string[]
  from: From[]
  acts: { label: string; act: Act }[]
  /** false: a guess, or only half of what he asked. The screen then says so. */
  sure: boolean
}

/* ---------- pictures ---------- */
/** One word or line as the reading programme saw it, in pixels of the picture. */
export interface Box {
  text: string
  x: number
  y: number
  w: number
  h: number
  /** 0 to 100. */
  sure: number
}
export interface Line {
  text: string
  box: Omit<Box, 'text' | 'sure'>
  sure: number
  words: Box[]
}
export type Kind = 'ticket' | 'hotel' | 'timetable' | 'notice' | 'menu' | 'sign' | 'bill' | 'other'
/** One thing it understood. `sure: false` is shown with a mark, so that he looks at it. */
export interface Field<T = string> {
  value: T
  sure: boolean
}
export interface Picture {
  kind: Kind
  /** How sure it is about the kind, 0 to 1. Below 0.5 he is asked what this is. */
  kindSure: number
  ticket?: {
    mode: 'train' | 'bus' | 'flight' | ''
    /** Train number, flight number, or the name of the bus company. */
    number?: Field
    name?: Field
    from?: Field
    to?: Field
    /** YYYY-MM-DD */
    date?: Field
    /** HH:MM */
    dep?: Field
    arr?: Field
    /** The day he arrives, if the ticket names it. A bus can be on the road for longer than a day. */
    arrDate?: Field
    pnr?: Field
    /** "S4 23", "B2 41 LB" */
    seat?: Field
    status?: Field<'booked' | 'waitlisted' | 'cancelled'>
    /** Where he gets on, if the ticket names a corner or a stop. */
    board?: Field
    price?: Field<number>
    /** Other flights on the same paper, and every day that stands on it. */
    also?: { numbers: string[]; days: string[] }
  }
  hotel?: { name?: Field; town?: Field; phone?: Field; in?: Field; out?: Field; ref?: Field; price?: Field<number>; address?: Field }
  /** A table of rides, or of opening hours. */
  timetable?: {
    place?: Field
    rows: { to: string; name?: string; time: string /** "cancelled", "late 01:20", "expected 10:35" */; note?: string; sure: boolean }[]
  }
  /** "Train 12345 is running 3 hours late", "The ghat road is closed until 5 January". */
  notice?: {
    what: 'late' | 'cancelled' | 'closed' | 'platform' | 'strike' | 'weather' | 'rule' | 'other'
    train?: Field
    /** Minutes late. */
    mins?: Field<number>
    platform?: Field
    until?: Field
    place?: Field
    line: string
  }
  menu?: { items: { name: string; means?: string; price?: number; sure: boolean }[] }
  bill?: { total?: Field<number>; tag: Tag; where?: Field }
  /** Signs and everything else: what stands there, how it is spoken, what it means. */
  sign?: { lines: { text: string; spoken?: string; means?: string }[] }
  /** Every line that was read, top to bottom, with the secret parts blotted out: "PNR ••••••4321". */
  text: string[]
}

/* ---------- the server ---------- */
/** What leaves the phone, and nothing else. Built on the phone from `facts`, never from whole tickets. */
export interface OnlineQuestion {
  v: 1
  want: 'answer' | 'picture'
  q: string
  /** Indian time on his phone, "2027-01-02T11:20". */
  now: string
  /** Short lines from the plan that matter for the question: "He is in Kohima until 9 Jan." No number of a ticket, no name, no phone. */
  facts: string[]
  /** What the phone itself read on the picture, blotted. */
  read?: string[]
  /** A picture he allowed to send, already blotted, at most 1600 pixels. */
  photo?: { type: 'image/jpeg'; data: string }
}
export interface OnlineAnswer {
  say: string
  more?: string[]
  /** false when it does not know. `say` then says that, and never a guess. */
  known: boolean
  sources: { title: string; url: string }[]
  /** When it was looked up, in milliseconds. */
  at: number
  /** At most one thing to do. `change` is a plain English sentence the phone reads by itself: "1 more day in Hampi". */
  act?:
    | { do: 'change'; say: string }
    | { do: 'open'; page: 'tickets' | 'money' | 'lists' | 'map' | 'help' | 'permits' | 'journal' }
    | { do: 'money'; amount: number; tag: Tag; note: string }
  /** For `want: 'picture'`: the same shape the phone makes by itself. */
  picture?: Omit<Picture, 'text'>
}
/** Every refusal has a word of its own, so that the phone can say what is going on. */
export type OnlineNo =
  | { error: 'off' }
  | { error: 'not yours' }
  | { error: 'slow down'; wait: number }
  | { error: 'spent'; until: string }
  | { error: 'too big' }
  | { error: 'busy' }
  | { error: 'bad question' }
