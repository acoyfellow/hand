import { describe, expect, test } from 'bun:test';
import type { Candidate } from '../src/perceive.ts';
import { matchCandidate, tokenize } from '../src/resolve.ts';

const cand = (id: string, role: string, name: string, x: number, y: number, w = 80, h = 30): Candidate => ({
  id,
  role,
  name,
  x,
  y,
  w,
  h,
  backendNodeId: Number(id.slice(1)),
});

describe('tokenize', () => {
  test('lowercases and stems simple plurals without breaking double-s words', () => {
    expect(tokenize('Settings buttons & Address')).toEqual(['setting', 'button', 'address']);
  });
});

describe('matchCandidate', () => {
  const screen: Candidate[] = [
    cand('e1', 'searchbox', 'Search mail', 100, 20),
    cand('e2', 'button', 'Compose', 20, 80),
    cand('e3', 'button', 'Archive', 200, 120),
    cand('e4', 'button', 'Archive', 200, 180),
    cand('e5', 'button', 'Archive', 200, 240),
    cand('e6', 'checkbox', 'Enable dark mode', 20, 320),
    cand('e7', 'button', 'Send', 500, 400),
  ];

  test('resolves unique role + name deterministically', () => {
    const match = matchCandidate('click the Compose button', screen);
    expect(match?.candidate.id).toBe('e2');
    expect(match?.score).toBeGreaterThanOrEqual(0.85);
  });

  test('resolves role synonyms like search field and checkbox', () => {
    expect(matchCandidate('search mail field', screen)?.candidate.id).toBe('e1');
    expect(matchCandidate('dark mode checkbox', screen)?.candidate.id).toBe('e6');
  });

  test('abstains on ambiguous duplicates so Clef decides', () => {
    expect(matchCandidate('click Archive', screen)).toBeUndefined();
  });

  test('resolves reading-order ordinals across repeated controls', () => {
    expect(matchCandidate('first Archive button', screen)?.candidate.id).toBe('e3');
    expect(matchCandidate('second Archive button', screen)?.candidate.id).toBe('e4');
    expect(matchCandidate('last Archive button', screen)?.candidate.id).toBe('e5');
  });

  test('abstains when ordinal exceeds matching group or intent is visual-only', () => {
    expect(matchCandidate('fourth Archive button', screen)).toBeUndefined();
    expect(matchCandidate('the blue icon on the top right', screen)).toBeUndefined();
  });
});

describe('matchCandidate distilled imperative & synonym normalization', () => {
  const safari = [
    { id: 'e1', backendNodeId: 1, role: 'button', name: 'Back', x: 120, y: 62, w: 18, h: 32 },
    { id: 'e2', backendNodeId: 2, role: 'link', name: 'Maps', x: 228, y: 508, w: 28, h: 16 },
    { id: 'e3', backendNodeId: 3, role: 'button', name: 'Downloads', x: 1414, y: 62, w: 18, h: 32 },
    { id: 'e4', backendNodeId: 4, role: 'button', name: 'Mail', x: 588, y: 856, w: 48, h: 48 },
  ];

  test('strips everyday imperatives (go, show me, check my) and normalizes email -> mail', () => {
    expect(matchCandidate('Go back', safari)?.candidate.name).toBe('Back');
    expect(matchCandidate('Show me a map', safari)?.candidate.name).toBe('Maps');
    expect(matchCandidate('Check my downloads', safari)?.candidate.name).toBe('Downloads');
    expect(matchCandidate('Open my email', safari)?.candidate.name).toBe('Mail');
  });
});
