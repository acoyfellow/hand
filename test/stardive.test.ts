import { describe, expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import {
  IctrlClient,
  ictrlDevice,
  ictrlTokenId,
  openReplyEnvelope,
  openRequestEnvelope,
  type SealedEnvelope,
  sealEnvelope,
  sealReply,
} from '../src/devices/ictrl.ts';
import type { Device } from '../src/hand.ts';
import { Hand } from '../src/hand.ts';
import { type Candidate, compactOutline, dedupeOverlayElements, synthesizeUnlistedKeys, UNLABELLED_KEY_LABEL } from '../src/perceive.ts';
import { waitUntilSettled } from '../src/settle.ts';
import {
  ActionLineParser,
  buildActionPrompt,
  executeStreamActions,
  FAST_PRESETS,
  formatCompactScreen,
  nextScreenTrust,
  parseActionLine,
  permitsAction,
  streamWithFailover,
  toScreenPoint,
} from '../src/stream-dsl.ts';

function mockCandidates(): Candidate[] {
  return [
    { id: 'e1', role: 'textbox', name: 'Name', x: 10, y: 10, w: 200, h: 32, backendNodeId: 1 },
    { id: 'e2', role: 'combobox', name: 'Language', x: 10, y: 60, w: 200, h: 32, backendNodeId: 2 },
    { id: 'e3', role: 'button', name: 'Save', x: 10, y: 110, w: 100, h: 36, backendNodeId: 3 },
    { id: 'e4', role: 'button', name: 'Delete account', x: 140, y: 110, w: 140, h: 36, backendNodeId: 4 },
    { id: 'e5', role: 'key', name: '1', x: 10, y: 200, w: 60, h: 48, backendNodeId: 5 },
  ];
}

describe('Track A: Streaming Action DSL & ScreenTrust', () => {
  test('ActionLineParser streams across arbitrary chunks and repairs dropped newlines / commas', () => {
    const parser = new ActionLineParser();
    const out = [
      ...parser.feed('act e1\ntyp'),
      ...parser.feed('e "Dana" e1\ntap 38tap_xy 376 905\n'),
      ...parser.feed('tap 3, tap 4; done "finished"'),
      ...parser.finish(),
    ];
    expect(out).toEqual([
      { kind: 'act', target: 'e1' },
      { kind: 'type', text: 'Dana', into: 'e1' },
      { kind: 'act', target: '38' },
      { kind: 'tap_xy', x: 376, y: 905 },
      { kind: 'act', target: '3' },
      { kind: 'act', target: '4' },
      { kind: 'done', summary: 'finished' },
    ]);
  });

  test('parseActionLine preserves commas and keywords inside quoted text', () => {
    expect(parseActionLine('type "hello, tap 4" e1')).toEqual({ kind: 'type', text: 'hello, tap 4', into: 'e1' });
    expect(parseActionLine('select "German" e2')).toEqual({ kind: 'select', value: 'German', into: 'e2' });
    expect(parseActionLine('confirm "delete workspace"')).toEqual({ kind: 'confirm', what: 'delete workspace' });
  });

  test('ScreenTrust enforces asObserved -> focusOnly -> unknown transitions', () => {
    const cands = mockCandidates();
    expect(nextScreenTrust('asObserved', { kind: 'act', target: 'e5' }, cands)).toBe('asObserved');
    const afterField = nextScreenTrust('asObserved', { kind: 'act', target: 'e1' }, cands);
    expect(afterField).toBe('focusOnly');
    expect(permitsAction(afterField, { kind: 'type', text: 'hi' })).toBe(true);
    expect(permitsAction(afterField, { kind: 'enter' })).toBe(true);
    expect(permitsAction(afterField, { kind: 'act', target: 'e3' })).toBe(false);
    const afterClick = nextScreenTrust('asObserved', { kind: 'act', target: 'e3' }, cands);
    expect(afterClick).toBe('unknown');
    expect(permitsAction(afterClick, { kind: 'act', target: 'e1' })).toBe(false);
    expect(permitsAction(afterClick, { kind: 'done', summary: 'saved' })).toBe(true);
  });

  test('executeStreamActions batches form fills + click and stops on ScreenTrust or Hand BLOCKED', async () => {
    const cands = mockCandidates();
    const calls: string[] = [];
    const fakeHand = {
      act: async (target: string, confirm?: boolean) => {
        calls.push(`act:${target}:${Boolean(confirm)}`);
        return target === 'e4' && !confirm ? 'BLOCKED: risky delete (p=0.95)' : `clicked ${target}`;
      },
      type: async (text: string, into: string) => {
        calls.push(`type:${into}:${text}`);
        return `typed ${text}`;
      },
      select: async (value: string, into: string) => {
        calls.push(`select:${into}:${value}`);
        return `selected ${value}`;
      },
    };

    async function* batchStream() {
      yield 'type "Dana" e1\nselect "German" e2\n';
      yield 'act e3\nact e1\ndone "all set"\n';
    }
    const res = await executeStreamActions(fakeHand, batchStream(), cands);
    expect(res.trustStopped).toBe(true);
    expect(res.done).toBe(false);
    expect(calls).toEqual(['type:e1:Dana', 'select:e2:German', 'act:e3:false']);

    calls.length = 0;
    async function* blockedStream() {
      yield 'act e4\ndone "deleted"\n';
    }
    const blocked = await executeStreamActions(fakeHand, blockedStream(), cands);
    expect(blocked.done).toBe(false);
    expect(blocked.steps).toHaveLength(1);
    expect(blocked.steps[0]?.result).toContain('BLOCKED:');

    const failSelectHand = {
      ...fakeHand,
      select: async () => 'Could not set combobox "Language" to "German" (no such option?).',
    };
    calls.length = 0;
    async function* failedSelectStream() {
      yield 'select "German" e2\nact e3\ndone "saved"\n';
    }
    const stoppedOnSelect = await executeStreamActions(failSelectHand, failedSelectStream(), cands);
    expect(stoppedOnSelect.done).toBe(false);
    expect(stoppedOnSelect.steps).toHaveLength(1);
    expect(calls).toEqual([]);
  });

  test('streamWithFailover sends provider pinning and fails over before first delta', async () => {
    const bodies: unknown[] = [];
    let attempt = 0;
    const server = Bun.serve({
      port: 0,
      fetch: async (req) => {
        attempt++;
        bodies.push(await req.json());
        if (attempt === 1) return new Response('overloaded', { status: 503 });
        const sse = [
          'data: {"choices":[{"delta":{"content":"act e3\\n"}}]}',
          'data: {"choices":[{"delta":{"content":"done \\"ok\\"\\n"}}],"usage":{"prompt_tokens":120,"completion_tokens":12}}',
          'data: [DONE]',
          '',
        ].join('\n');
        return new Response(sse, { headers: { 'content-type': 'text/event-stream' } });
      },
    });
    try {
      const url = `http://127.0.0.1:${server.port}/v1/chat/completions`;
      const primary = { ...FAST_PRESETS['openrouter/deepseek-v4.1-flash-fast']!, endpoint: url };
      const fallback = { ...FAST_PRESETS['openrouter/gpt-6.1-terra-fast']!, endpoint: url };
      let usagePreset = '';
      let out = '';
      for await (const delta of streamWithFailover(
        [
          { preset: primary, apiKey: 'test-key' },
          { preset: fallback, apiKey: 'test-key' },
        ],
        [{ role: 'user', content: 'hi' }],
        {
          onUsage: (u) => {
            usagePreset = u.presetId;
          },
        },
      )) {
        out += delta;
      }
      expect(out).toBe('act e3\ndone "ok"\n');
      expect(usagePreset).toBe('openrouter/gpt-6.1-terra-fast');
      expect((bodies[0] as { provider?: { allow_fallbacks?: boolean } }).provider?.allow_fallbacks).toBe(false);
    } finally {
      server.stop(true);
    }
  });

  test('coordinate mapping and compact prompt formatting support pixels and normalized1000', () => {
    expect(toScreenPoint(500, 250, { width: 1000, height: 800 }, 'normalized1000')).toEqual({ x: 500, y: 200 });
    expect(buildActionPrompt('normalized1000')).toContain('0-1000');
    const prompt = formatCompactScreen({
      task: 'Save form',
      viewport: { width: 1000, height: 500 },
      candidates: mockCandidates().slice(0, 1),
      coordinates: 'normalized1000',
    });
    expect(prompt).toContain('[e1] textbox "Name" at 110,52');
  });
});

describe('Track B: Compact Outline, Dedupe, Keypad Holes & ElementListSettling', () => {
  test('compactOutline formats elements with centers in pixels or normalized1000', () => {
    const cands = mockCandidates().slice(0, 1);
    expect(compactOutline(cands)).toBe('[e1] textbox "Name" at 110,26');
    expect(compactOutline(cands, { viewport: { width: 1000, height: 500 }, coordinates: 'normalized1000' })).toBe('[e1] textbox "Name" at 110,52');
  });

  test('dedupeOverlayElements removes redundant image and text inside enclosing control', () => {
    const cands: Candidate[] = [
      { id: 'e1', role: 'button', name: 'Inbox, 3 unread', x: 0, y: 0, w: 200, h: 48, backendNodeId: 1 },
      { id: 'e2', role: 'image', name: '', x: 8, y: 8, w: 24, h: 24, backendNodeId: 2 },
      { id: 'e3', role: 'statictext', name: 'Inbox', x: 40, y: 12, w: 80, h: 20, backendNodeId: 3 },
      { id: 'e4', role: 'statictext', name: 'Extra info', x: 40, y: 28, w: 80, h: 16, backendNodeId: 4 },
    ];
    const kept = dedupeOverlayElements(cands);
    expect(kept.map((c) => c.id)).toEqual(['e1', 'e4']);
  });

  test('synthesizeUnlistedKeys fills 1-2 missing keypad cells in a grid', () => {
    const keys: Candidate[] = [];
    let id = 1;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (r === 2 && c === 0) continue;
        keys.push({ id: `e${id}`, role: 'key', name: String(id), x: c * 80, y: r * 60, w: 72, h: 52, backendNodeId: id });
        id++;
      }
    }
    const filled = synthesizeUnlistedKeys(keys);
    expect(filled).toHaveLength(9);
    const hole = filled[8]!;
    expect(hole.role).toBe('key');
    expect(hole.name).toBe(UNLABELLED_KEY_LABEL);
    expect({ x: hole.x, y: hole.y }).toEqual({ x: 0, y: 120 });
  });

  test('waitUntilSettled returns on first matching pair and waits across transitions', async () => {
    const frames: Candidate[][] = [
      [{ id: 'e1', role: 'button', name: 'Loading', x: 0, y: 0, w: 80, h: 30, backendNodeId: 1 }],
      [{ id: 'e1', role: 'button', name: 'Ready', x: 0, y: 0, w: 80, h: 30, backendNodeId: 2 }],
      [{ id: 'e1', role: 'button', name: 'Ready', x: 0, y: 0, w: 80, h: 30, backendNodeId: 2 }],
    ];
    let reads = 0;
    const settled = await waitUntilSettled(async () => frames[Math.min(reads++, frames.length - 1)]!, {
      initialMs: 0,
      pollMs: 1,
      timeoutMs: 200,
      sleep: async () => {},
    });
    expect(reads).toBe(3);
    expect(settled[0]?.name).toBe('Ready');
  });

  test('Hand.outline supports compact coordinate format and exposes latestCandidates', async () => {
    const cands = mockCandidates().slice(0, 2);
    const device: Device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,',
      marked: async () => 'data:image/jpeg;base64,',
      gridShot: async () => ({ img: 'data:image/jpeg;base64,', cells: {} }),
      candidates: async () => cands,
      click: async () => {},
      typeInto: async () => {},
      setValue: async () => true,
      settle: async () => {},
    };
    const hand = new Hand(async () => ({ status: 200, json: {}, text: '{}' }), device, {
      model: 'clef-2',
      method: 'ax_text',
      tau: 0.7,
      riskTau: 0.7,
      injectionTau: 0.7,
      verify: false,
    });
    const out = await hand.outline({ compact: true });
    expect(out).toContain('[e1] textbox "Name" at 110,26');
    expect(hand.latestCandidates()).toEqual(cands);
  });
});

describe('Track C: iCTRL Protocol v1 Sealed Envelope & IosDevice', () => {
  test('sealEnvelope / openRequestEnvelope and sealReply / openReplyEnvelope round-trip and reject tampering', () => {
    const key = randomBytes(32);
    const nonce = randomBytes(16);
    const payload = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'elements', params: {} });
    const sealed = sealEnvelope(payload, key, nonce, 1700000000);
    expect(sealed.tok).toBe(ictrlTokenId(key));
    expect(openRequestEnvelope(sealed, key).toString('utf8')).toBe(payload);
    expect(() => openRequestEnvelope({ ...sealed, tag: '00'.repeat(32) }, key)).toThrow('MAC');

    const reply = sealReply('{"result":{"ok":true}}', key, nonce);
    expect(openReplyEnvelope(reply, key, nonce).toString('utf8')).toBe('{"result":{"ok":true}}');
    expect(() => openReplyEnvelope({ ...reply, ct: Buffer.from('tampered').toString('base64') }, key, nonce)).toThrow('MAC');
  });

  test('IctrlClient + ictrlDevice pair, batch tap_points, fall back on unknown method, and enforce blocked bundles', async () => {
    const key = randomBytes(32);
    let rejectBatch = false;
    let currentBundle = 'com.apple.calculator';
    const seenMethods: string[] = [];

    const server = Bun.serve({
      port: 0,
      fetch: async (req) => {
        const url = new URL(req.url);
        if (url.pathname === '/pair') {
          return Response.json({ token: key.toString('hex') });
        }
        const env = (await req.json()) as SealedEnvelope;
        const nonce = Buffer.from(env.nonce, 'hex');
        const rpc = JSON.parse(openRequestEnvelope(env, key).toString('utf8')) as { id: number; method: string; params: Record<string, unknown> };
        seenMethods.push(rpc.method);
        let responseBody: Record<string, unknown>;
        if (rpc.method === 'tap_points' && rejectBatch) {
          responseBody = { jsonrpc: '2.0', id: rpc.id, error: { code: -32601, message: 'Method not found' } };
        } else if (rpc.method === 'elements') {
          responseBody = {
            jsonrpc: '2.0',
            id: rpc.id,
            result: {
              bundle: currentBundle,
              viewport: { width: 393, height: 852 },
              elements: [
                { type: 'button', label: 'Save', frame: { x: 20, y: 40, width: 100, height: 44 } },
                { type: 'image', label: '', frame: { x: 24, y: 44, width: 16, height: 16 } },
                { type: 'securetextfield', label: 'Password', secure: true, frame: { x: 20, y: 120, width: 200, height: 44 } },
              ],
            },
          };
        } else {
          responseBody = { jsonrpc: '2.0', id: rpc.id, result: { ok: true } };
        }
        return Response.json(sealReply(JSON.stringify(responseBody), key, nonce));
      },
    });

    try {
      const dev = ictrlDevice({ host: '127.0.0.1', port: server.port });
      const tok = await dev.client.pair('hand-test');
      expect(tok).toBe(key.toString('hex'));

      const cands = await dev.candidates();
      expect(cands.map((c) => c.name)).toEqual(['Save', 'Password field']);
      expect(
        await dev.tapPoints([
          { x: 10, y: 20 },
          { x: 30, y: 40 },
        ]),
      ).toEqual({ batched: true, count: 2 });

      rejectBatch = true;
      const client2 = new IctrlClient({ host: '127.0.0.1', port: server.port, keyHex: tok });
      expect(
        await client2.tapPoints([
          { x: 1, y: 2 },
          { x: 3, y: 4 },
        ]),
      ).toEqual({ batched: false, count: 2 });
      expect(seenMethods.slice(-3)).toEqual(['tap_points', 'tap', 'tap']);

      await expect(dev.typeInto(cands[1]!, 'secret')).rejects.toThrow('POLICY_DENIED');

      currentBundle = 'com.apple.Passbook';
      await expect(dev.candidates()).rejects.toThrow('POLICY_DENIED');
    } finally {
      server.stop(true);
    }
  });
});
