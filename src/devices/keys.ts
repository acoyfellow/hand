/** A key or shortcut as Chrome's Input.dispatchKeyEvent takes it. US keyboard layout. */
export interface KeyPress {
  readonly key: string;
  readonly code: string;
  readonly keyCode: number;
  readonly modifiers: number;
  readonly text?: string;
  /** Editing commands that macOS, not the page, ties to a shortcut. */
  readonly commands?: readonly string[];
}

const ALT = 1;
const CTRL = 2;
const META = 4;
const SHIFT = 8;
const MODIFIERS: Record<string, number> = { alt: ALT, option: ALT, opt: ALT, ctrl: CTRL, control: CTRL, cmd: META, command: META, meta: META, shift: SHIFT };

type Plain = readonly [key: string, code: string, keyCode: number, text?: string];
const NAMED: Record<string, Plain> = {
  tab: ['Tab', 'Tab', 9],
  enter: ['Enter', 'Enter', 13, '\r'],
  escape: ['Escape', 'Escape', 27],
  backspace: ['Backspace', 'Backspace', 8],
  delete: ['Delete', 'Delete', 46],
  insert: ['Insert', 'Insert', 45],
  space: [' ', 'Space', 32, ' '],
  arrowup: ['ArrowUp', 'ArrowUp', 38],
  arrowdown: ['ArrowDown', 'ArrowDown', 40],
  arrowleft: ['ArrowLeft', 'ArrowLeft', 37],
  arrowright: ['ArrowRight', 'ArrowRight', 39],
  pageup: ['PageUp', 'PageUp', 33],
  pagedown: ['PageDown', 'PageDown', 34],
  home: ['Home', 'Home', 36],
  end: ['End', 'End', 35],
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i + 1}`, [`F${i + 1}`, `F${i + 1}`, 112 + i] as Plain])),
};
const ALIASES: Record<string, string> = {
  return: 'enter',
  esc: 'escape',
  del: 'delete',
  spacebar: 'space',
  ' ': 'space',
  '\n': 'enter',
  '\r': 'enter',
  up: 'arrowup',
  down: 'arrowdown',
  left: 'arrowleft',
  right: 'arrowright',
  page_up: 'pageup',
  page_down: 'pagedown',
  pgup: 'pageup',
  pgdn: 'pagedown',
};

// Unshifted character, shifted character, code, key code.
const SYMBOLS: readonly (readonly [string, string, string, number])[] = [
  ['`', '~', 'Backquote', 192],
  ['-', '_', 'Minus', 189],
  ['=', '+', 'Equal', 187],
  ['[', '{', 'BracketLeft', 219],
  [']', '}', 'BracketRight', 221],
  ['\\', '|', 'Backslash', 220],
  [';', ':', 'Semicolon', 186],
  ["'", '"', 'Quote', 222],
  [',', '<', 'Comma', 188],
  ['.', '>', 'Period', 190],
  ['/', '?', 'Slash', 191],
  ...[...')!@#$%^&*('].map((shifted, digit) => [String(digit), shifted, `Digit${digit}`, 48 + digit] as const),
];

const MAC_COMMANDS: Record<string, readonly string[]> = {
  a: ['selectAll'],
  c: ['copy'],
  x: ['cut'],
  v: ['paste'],
  z: ['undo'],
  'shift+z': ['redo'],
};

/** Splits "cmd+shift+p" into its modifiers and its last key. The last key may itself be "+" or a space. */
export function splitChord(chord: string): { modifiers: string[]; key: string } {
  const at = chord.length > 1 ? chord.lastIndexOf('+', chord.length - 2) : -1;
  const last = chord.slice(at + 1);
  const key = last.trim() || last;
  const modifiers = at > 0 ? chord.slice(0, at).split('+') : [];
  return { modifiers: modifiers.map((name) => name.trim().toLowerCase()), key };
}

const nameOf = (key: string) => ALIASES[key.toLowerCase()] ?? key.toLowerCase();

/** Enter and Space press whatever has focus, with or without modifiers. */
export function pressesFocused(chord: string): boolean {
  return ['enter', 'space'].includes(nameOf(splitChord(chord).key));
}

/** Undefined for a key hand does not know. */
export function parseKey(chord: string): KeyPress | undefined {
  const { modifiers: names, key } = splitChord(chord.trim().toLowerCase() === 'shift_tab' ? 'shift+tab' : chord);
  let modifiers = 0;
  for (const name of names) {
    const bit = MODIFIERS[name];
    if (!bit) return undefined;
    modifiers |= bit;
  }
  const shortcut = (modifiers & (CTRL | META | ALT)) !== 0;
  const named = NAMED[nameOf(key)];
  if (named) {
    const [name, code, keyCode, text] = named;
    return { key: name, code, keyCode, modifiers, ...(text && !shortcut ? { text } : {}) };
  }
  if (key.length !== 1) return undefined;
  let press: Omit<KeyPress, 'modifiers' | 'text'> | undefined;
  if (/[a-z]/i.test(key)) {
    // "A" alone means shift+a, but "cmd+A" is how people write cmd+a.
    if (key !== key.toLowerCase() && !shortcut) modifiers |= SHIFT;
    const upper = key.toUpperCase();
    // With cmd held, Chrome reports the small letter even when shift is down.
    press = { key: modifiers & SHIFT && !(modifiers & META) ? upper : key.toLowerCase(), code: `Key${upper}`, keyCode: upper.charCodeAt(0) };
  } else {
    const symbol = SYMBOLS.find(([plain, shifted]) => key === plain || key === shifted);
    if (!symbol) return undefined;
    if (key === symbol[1]) modifiers |= SHIFT;
    press = { key: modifiers & SHIFT ? symbol[1] : symbol[0], code: symbol[2], keyCode: symbol[3] };
  }
  const commands = (modifiers & ~SHIFT) === META ? MAC_COMMANDS[`${modifiers & SHIFT ? 'shift+' : ''}${key.toLowerCase()}`] : undefined;
  return { ...press, modifiers, ...(shortcut ? {} : { text: press.key }), ...(commands ? { commands } : {}) };
}

export class UnknownKeyError extends Error {
  constructor(readonly chord: string) {
    super(`hand does not know the key "${chord}"`);
  }
}
