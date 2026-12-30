import type { Cdp } from './browser.ts';

/** A frame in view. Without cdp, it runs apart from the page, as frames of another site do, and only its picture can be seen. */
export interface Frame {
  /** The frame's element in the page around it. */
  readonly owner: number;
  readonly from: string;
  /** Speaks to the frame as if it were the page. */
  readonly cdp?: Cdp;
}

/** Frames of a size somebody could read or press something in. Pages also carry many tiny and hidden ones. */
export const FRAMES_IN_VIEW = `[...document.querySelectorAll('iframe,frame')].filter((el) => {
  const r = el.getBoundingClientRect();
  return r.width >= 20 && r.height >= 14 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
}).slice(0, 20)`;

const speakTo = (cdp: Cdp, documentId: string, frameId: string): Cdp => ({
  send: async (method, params = {}) => {
    if (method === 'Runtime.evaluate') {
      const { expression, returnByValue, awaitPromise } = params;
      return cdp.send('Runtime.callFunctionOn', {
        objectId: documentId,
        functionDeclaration: `function(){ return ${expression}; }`,
        returnByValue,
        awaitPromise,
      });
    }
    // A search covers the page and its frames together, so its count says nothing about one frame.
    if (method === 'DOM.performSearch') return { searchId: '', resultCount: -1 };
    if (method === 'DOM.discardSearchResults') return {};
    return cdp.send(method, method === 'Accessibility.getFullAXTree' ? { frameId, ...params } : params);
  },
});

const siteOf = (url: string): string => {
  try {
    return new URL(url).hostname || 'another site';
  } catch {
    return 'another site';
  }
};

/** The frames in view in the page or frame that cdp speaks to. One that goes away meanwhile is left out. */
export async function framesOf(cdp: Cdp): Promise<Frame[]> {
  const listed = await cdp.send('Runtime.evaluate', { expression: FRAMES_IN_VIEW, returnByValue: false });
  if (!listed.result?.objectId) return [];
  const { result } = await cdp.send('Runtime.getProperties', { objectId: listed.result.objectId, ownProperties: true });
  const owners = (result as { name: string; value?: { objectId?: string } }[]).flatMap(({ name, value }) =>
    /^\d+$/.test(name) && value?.objectId ? [value.objectId] : [],
  );
  const frames = await Promise.all(
    owners.map(async (objectId): Promise<Frame | undefined> => {
      try {
        const { node } = await cdp.send('DOM.describeNode', { objectId, pierce: true });
        const at = (node.attributes as string[] | undefined) ?? [];
        const from = siteOf(at[at.indexOf('src') + 1] ?? '');
        if (!node.contentDocument) return { owner: node.backendNodeId, from };
        const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: node.contentDocument.backendNodeId });
        return { owner: node.backendNodeId, from, cdp: speakTo(cdp, object.objectId, node.frameId) };
      } catch {
        return undefined;
      }
    }),
  );
  return frames.filter((frame) => frame !== undefined);
}
