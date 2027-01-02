/**
 * A second opinion for Ask: what a sentence most likely wants, learnt from a few thousand written examples. It works offline and asks nobody.
 * It knows nothing about the trip and answers nothing. The ids are in tests/data/guess/intents.json; scripts/train-guess.mjs makes the weights.
 */
import { chances, type Model, scores, unpack } from './grams'
import { IDS, TO, WEIGHTS } from './guess-weights'

export type Guess = { id: string; p: number }
let model: Model | undefined

/** All ids, best first. `p` is honest: of all guesses with p near 0.8, about eight in ten are right. `other` means "none of these". */
export function guess(q: string): Guess[] {
  // Nothing to go by: no letter, no number.
  if (!/[\p{L}\p{N}]/u.test(q)) return [{ id: 'other', p: 1 }]
  model ??= unpack(WEIGHTS)
  const p = chances(scores(model, q), model.heat)
  return IDS.map((id, i) => ({ id, p: p[i] as number })).sort((a, b) => b.p - a.p)
}

/** The topics of answer.ts that fit an id. Empty: answer.ts has none (a wish, or something else). */
export const topicsOf = (id: string): readonly string[] => TO[id] ?? []

/** How likely it is that he is in danger, whatever the kind. */
export const danger = (all: readonly Guess[]): number => all.reduce((sum, g) => (g.id.startsWith('danger') ? sum + g.p : sum), 0)
