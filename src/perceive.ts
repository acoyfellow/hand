export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Candidate extends Box {
  id: string; // e1, e2... stable within one perception pass
  role: string;
  name: string;
  backendNodeId: number;
}

export const UNLABELLED_KEY_LABEL = 'unlabelled key';

export const describe = (c: Candidate) => `${c.role} "${c.name}"`;
export const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export const inside = (p: { x: number; y: number }, b: Box, pad = 0) =>
  p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad;

function containsBox(outer: Box, inner: Box): boolean {
  return inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1;
}

function saysWithin(text: string, label: string): boolean {
  return text === label || label.startsWith(`${text}, `) || label.endsWith(`, ${text}`) || label.includes(`, ${text}, `);
}

export function dedupeOverlayElements(cands: readonly Candidate[]): Candidate[] {
  const listed: Candidate[] = [];
  for (const c of cands) {
    const role = c.role.toLowerCase();
    const enclosing = listed.filter((outer) => outer.name && containsBox(outer, c));
    if (role === 'image' && enclosing.length > 0) continue;
    if ((role === 'text' || role === 'statictext') && c.name && enclosing.some((outer) => saysWithin(c.name, outer.name))) continue;
    listed.push(c);
  }
  return listed;
}

export function synthesizeUnlistedKeys(cands: readonly Candidate[]): Candidate[] {
  const keys = cands.filter((c) => c.role.toLowerCase() === 'key');
  const groups = new Map<string, Candidate[]>();
  for (const k of keys) {
    const sizeKey = `${Math.round(k.w)}x${Math.round(k.h)}`;
    const list = groups.get(sizeKey) ?? [];
    list.push(k);
    groups.set(sizeKey, list);
  }
  const result = [...cands];
  let nextBackend = Math.max(0, ...cands.map((c) => c.backendNodeId)) + 1;
  for (const group of groups.values()) {
    if (group.length < 5) continue;
    const cols = [...new Set(group.map((k) => Math.round(k.x)))].sort((a, b) => a - b);
    const rows = [...new Set(group.map((k) => Math.round(k.y)))].sort((a, b) => a - b);
    if (cols.length < 2 || rows.length < 2) continue;
    const w = Math.round((group[0] as Candidate).w);
    const h = Math.round((group[0] as Candidate).h);
    const missing: Box[] = [];
    for (const y of rows) {
      for (const x of cols) {
        const pt = { x: x + w / 2, y: y + h / 2 };
        if (!result.some((el) => inside(pt, el))) missing.push({ x, y, w, h });
      }
    }
    if (missing.length === 0 || missing.length > 2) continue;
    for (const cell of missing) {
      result.push({
        id: `e${result.length + 1}`,
        role: 'key',
        name: UNLABELLED_KEY_LABEL,
        x: cell.x,
        y: cell.y,
        w: cell.w,
        h: cell.h,
        backendNodeId: nextBackend++,
      });
    }
  }
  return result;
}

export function compactOutline(
  cands: readonly Candidate[],
  opts: { viewport?: { width: number; height: number }; coordinates?: 'pixels' | 'normalized1000' } = {},
): string {
  const coords = opts.coordinates ?? 'pixels';
  const vp = opts.viewport;
  return cands
    .map((c) => {
      const pt = center(c);
      const x = coords === 'normalized1000' && vp ? Math.round((pt.x / Math.max(1, vp.width)) * 1000) : Math.round(pt.x);
      const y = coords === 'normalized1000' && vp ? Math.round((pt.y / Math.max(1, vp.height)) * 1000) : Math.round(pt.y);
      return `[${c.id}] ${describe(c)} at ${x},${y}`;
    })
    .join('\n');
}
