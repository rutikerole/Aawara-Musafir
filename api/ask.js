import { ask, isAskOn } from './_ask.js'
import { json } from './_lib.js'

/** Seconds. The model gets 50 of them, the counter the rest. Without this line Vercel would let it run for 300. */
export const config = { maxDuration: 75 }
/** Says only whether it is there. Not why not, not for whom, not what is left of the day's money. */
export const GET = () => json({ on: isAskOn() })
export const POST = (req) => ask(req)
