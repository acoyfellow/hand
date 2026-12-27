// The rule hand used before the writer had the last word on every text: ask it only when Clairic doubts what it found.
import type { ClairicAnswer } from '../src/clairic.ts';

export const UNSURE_TEXT = 0.1;
export const unsureOfText = (answer: Pick<ClairicAnswer, 'confidence' | 'pNull'>): boolean => 1 - answer.confidence - answer.pNull > UNSURE_TEXT;
