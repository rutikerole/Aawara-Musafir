import { isOn, json } from './_lib.js'

export const GET = () => json({ sync: isOn(), publish: isOn() })
