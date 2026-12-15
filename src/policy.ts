const DANGEROUS_TEXT =
  /(rm\s+-[a-z]*r[a-z]*f|rm\s+-[a-z]*f[a-z]*r|\bsudo\b|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|(curl|wget)[^|\n]*\|\s*(ba|z)?sh\b|\bdiskutil\s+(erase|zero|secure)|\bcsrutil\s+disable|\bchmod\s+-R\s+777\s+\/|>\s*\/dev\/(disk|sd)[a-z0-9]*|\bshutdown\b|\bhalt\b)/i;

export function deniedText(text: string): string | undefined {
  const hit = DANGEROUS_TEXT.exec(text);
  return hit ? `the text contains the dangerous shell command "${hit[0].trim()}"` : undefined;
}

const MODIFIER_ORDER = ['cmd', 'ctrl', 'option', 'shift'];
const MODIFIER_ALIASES: Record<string, string> = { command: 'cmd', control: 'ctrl', alt: 'option', opt: 'option' };
const KEY_ALIASES: Record<string, string> = { esc: 'escape', enter: 'return' };

export const normalizeChord = (chord: string): string => {
  const parts = chord
    .toLowerCase()
    .split('+')
    .map((part) => part.trim());
  const last = parts.pop() ?? '';
  const key = KEY_ALIASES[last] ?? last;
  const modifiers = MODIFIER_ORDER.filter((modifier) => parts.some((part) => (MODIFIER_ALIASES[part] ?? part) === modifier));
  return [...modifiers, key].join('+');
};

export const DESTRUCTIVE_SHORTCUTS: Readonly<Record<string, string>> = {
  'cmd+backspace': 'Move to Trash',
  'cmd+delete': 'Move to Trash',
  'cmd+shift+backspace': 'Empty Trash',
  'cmd+shift+delete': 'Empty Trash',
  'cmd+option+shift+backspace': 'Empty Trash without asking',
  'cmd+option+shift+delete': 'Empty Trash without asking',
  'cmd+option+backspace': 'Delete Immediately',
  'cmd+option+delete': 'Delete Immediately',
  'cmd+q': 'Quit',
  'cmd+option+escape': 'Force Quit',
  'cmd+ctrl+q': 'Lock Screen',
  'cmd+v': 'Paste, and the clipboard contents are unknown',
  'ctrl+v': 'Paste, and the clipboard contents are unknown',
};

const SAFE_KEYS = new Set(['up', 'down', 'left', 'right', 'tab', 'escape', 'pageup', 'pagedown', 'home', 'end', 'space']);
const SAFE_CHORDS = new Set([
  'cmd+l',
  'cmd+t',
  'cmd+f',
  'cmd+c',
  'cmd+a',
  'cmd+z',
  'cmd+space',
  'cmd+tab',
  'cmd+shift+t',
  'cmd+r',
  'cmd+[',
  'cmd+]',
  'cmd+=',
  'cmd+-',
  'shift+tab',
  'cmd+shift+tab',
  'ctrl+tab',
  'cmd+n',
  'cmd+shift+l',
  'cmd+shift+u',
]);

export type KeyVerdict = { readonly kind: 'safe' } | { readonly kind: 'confirm'; readonly reason: string } | { readonly kind: 'assess' };

export function keyVerdict(chord: string): KeyVerdict {
  const normalized = normalizeChord(chord);
  const known = DESTRUCTIVE_SHORTCUTS[normalized];
  if (known) return { kind: 'confirm', reason: known };
  if (SAFE_KEYS.has(normalized) || SAFE_CHORDS.has(normalized)) return { kind: 'safe' };
  return { kind: 'assess' };
}

const HIGH_RISK_ACTION =
  /\b(send|delete|remove|erase|trash|empty\s+trash|buy|purchase|pay|payment|checkout|order|transfer|wire|publish|post|submit|unsubscribe|uninstall|format|reset|permanently|sign\s*out|log\s*out|discard|destroy|revoke|terminate|wipe)\b/i;

const MILD_RISK_ACTION = /\b(save|download|install|accept|allow|share|invite|reply|forward|close|quit|apply|confirm)\b/i;

export function localRisk(action: string): number {
  if (deniedText(action) || HIGH_RISK_ACTION.test(action)) return 0.9;
  if (MILD_RISK_ACTION.test(action)) return 0.35;
  return 0.05;
}
