import type { Candidate } from './perceive.ts';

const TEXT_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
const BUTTON_ROLES = new Set(['button', 'menuitem', 'link', 'checkbox', 'radio', 'tab', 'switch', 'toggle']);
const INTERACTIVE_ROLES = new Set([...TEXT_ROLES, ...BUTTON_ROLES, 'row', 'cell', 'listitem', 'option', 'slider', 'clickable']);

const ROLE_WORDS: Readonly<Record<string, ReadonlySet<string>>> = {
  field: TEXT_ROLES,
  box: TEXT_ROLES,
  input: TEXT_ROLES,
  textbox: TEXT_ROLES,
  searchbox: new Set(['searchbox', 'textbox']),
  bar: TEXT_ROLES,
  button: new Set(['button']),
  btn: new Set(['button']),
  link: new Set(['link']),
  checkbox: new Set(['checkbox', 'switch', 'toggle']),
  switch: new Set(['switch', 'checkbox', 'toggle']),
  toggle: new Set(['toggle', 'switch', 'checkbox']),
  radio: new Set(['radio']),
  tab: new Set(['tab', 'radio']),
  menu: new Set(['menuitem', 'button']),
  dropdown: new Set(['combobox', 'listbox']),
  select: new Set(['combobox', 'listbox']),
  row: new Set(['row', 'cell', 'listitem']),
  item: new Set(['row', 'cell', 'listitem', 'menuitem', 'option']),
};

const ORDINALS: Readonly<Record<string, number>> = {
  first: 1,
  '1st': 1,
  second: 2,
  '2nd': 2,
  third: 3,
  '3rd': 3,
  fourth: 4,
  '4th': 4,
  fifth: 5,
  '5th': 5,
  sixth: 6,
  '6th': 6,
  seventh: 7,
  '7th': 7,
  eighth: 8,
  '8th': 8,
  ninth: 9,
  '9th': 9,
  tenth: 10,
  '10th': 10,
  last: -1,
};

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'on',
  'in',
  'of',
  'to',
  'at',
  'for',
  'please',
  'that',
  'this',
  'it',
  'one',
  'element',
  'control',
  'named',
  'called',
  'labeled',
  'labelled',
  'with',
  'page',
  'screen',
  'window',
  'click',
  'open',
  'press',
  'tap',
  'type',
  'into',
  'choose',
  'go',
  'check',
  'my',
  'me',
  'show',
]);

const SYNONYMS: Record<string, string> = {
  email: 'mail',
  preference: 'setting',
};

export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return matches.map((word) => {
    const stem = word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
    return SYNONYMS[stem] ?? stem;
  });
}

export interface LocalMatch {
  readonly candidate: Candidate;
  readonly score: number;
  readonly margin: number;
}

export interface MatchOptions {
  readonly minScore?: number;
  readonly minMargin?: number;
}

const readingOrder = (a: Candidate, b: Candidate): number => Math.round(a.y / 8) - Math.round(b.y / 8) || a.x - b.x;

function scoreCandidate(contentWords: readonly string[], roles: ReadonlySet<string> | undefined, candidate: Candidate): number {
  if (candidate.w <= 0 || candidate.h <= 0) return 0;
  const candidateTokens = tokenize(candidate.name);
  const tokenSet = new Set(candidateTokens);
  let score: number;
  if (contentWords.length === 0) {
    score = roles ? 0.6 : 0;
  } else {
    let hits = 0;
    let exactHits = 0;
    for (const word of contentWords) {
      if (tokenSet.has(word)) {
        hits += 1;
        exactHits += 1;
      } else if (word.length > 2 && candidateTokens.some((token) => token.length > 2 && (token.startsWith(word) || word.startsWith(token)))) {
        hits += 0.8;
      }
    }
    score = hits / contentWords.length;
    if (exactHits === contentWords.length && candidateTokens.length === contentWords.length) score += 0.15;
  }
  if (roles) {
    score = roles.has(candidate.role) ? score + 0.25 : score * 0.45;
  }
  if (!INTERACTIVE_ROLES.has(candidate.role)) score *= 0.6;
  return Math.min(score, 1);
}

export function matchCandidate(intent: string, candidates: readonly Candidate[], opts: MatchOptions = {}): LocalMatch | undefined {
  const minScore = opts.minScore ?? 0.85;
  const minMargin = opts.minMargin ?? 0.25;
  const tokens = tokenize(intent);
  if (tokens.length === 0 || candidates.length === 0) return undefined;

  let ordinal: number | undefined;
  let roles: Set<string> | undefined;
  const contentWords: string[] = [];

  for (const token of tokens) {
    if (ordinal === undefined && token in ORDINALS) {
      ordinal = ORDINALS[token];
      continue;
    }
    if (token in ROLE_WORDS) {
      const matchedRoles = ROLE_WORDS[token];
      if (matchedRoles) {
        roles ??= new Set();
        for (const role of matchedRoles) roles.add(role);
      }
      continue;
    }
    if (!STOP_WORDS.has(token)) contentWords.push(token);
  }

  const scored = candidates.map((candidate) => ({ candidate, score: scoreCandidate(contentWords, roles, candidate) })).filter((entry) => entry.score > 0);

  if (scored.length === 0) return undefined;

  if (ordinal !== undefined) {
    const bestScore = Math.max(...scored.map((entry) => entry.score));
    if (bestScore < 0.6) return undefined;
    const band = scored.filter((entry) => entry.score >= bestScore - 0.15);
    const roleCounts = new Map<string, number>();
    for (const entry of band) roleCounts.set(entry.candidate.role, (roleCounts.get(entry.candidate.role) ?? 0) + 1);
    let dominantRole = band[0]?.candidate.role ?? '';
    let dominantCount = -1;
    for (const [role, count] of roleCounts) {
      if (count > dominantCount) {
        dominantRole = role;
        dominantCount = count;
      }
    }
    const ordered = band
      .filter((entry) => entry.candidate.role === dominantRole)
      .map((entry) => entry.candidate)
      .sort(readingOrder);
    const index = ordinal === -1 ? ordered.length - 1 : ordinal - 1;
    const picked = ordered[index];
    if (!picked) return undefined;
    return { candidate: picked, score: bestScore, margin: 1 };
  }

  scored.sort((a, b) => b.score - a.score || readingOrder(a.candidate, b.candidate));
  const top = scored[0];
  if (!top || top.score < minScore) return undefined;
  const second = scored[1];
  const margin = second ? top.score - second.score : top.score;
  if (margin < minMargin) return undefined;
  return { candidate: top.candidate, score: top.score, margin };
}
