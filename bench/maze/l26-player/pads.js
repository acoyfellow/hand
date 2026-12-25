// Pad positions as drawn on screen, in normalized plane coordinates.
const ring = (n, r, k) => Object.fromEntries(Array.from({ length: n }, (_, i) => [k + (i + 1), [Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r]]));
const MAPS = [{ P1: [-.34, 0], P2: [.34, 0] }, { P1: [-.36, 0], P2: [.36, 0], P3: [0, -.34], P4: [0, .34] }, ring(6, .36, 'R'), ring(8, .38, 'H')];
export const padsFor = m => structuredClone(MAPS[m]);
