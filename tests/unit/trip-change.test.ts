import { describe } from 'vitest'
import { fixture } from '../fixture'
import { shake } from '../shake'

describe('changing the sample trip', () => shake(fixture(), 900))
