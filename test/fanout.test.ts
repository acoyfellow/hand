import { describe, expect, test } from 'bun:test';
import type { Transport } from '../src/clef.ts';
import { type Device, Hand } from '../src/hand.ts';
import type { Candidate } from '../src/perceive.ts';
import { compositeRisk, stepDecision } from '../src/steer.ts';

describe('speculative fan-out stepDecision and Companion Noul', () => {
  test('compositeRisk combines delete/send/pay with custom weights and names top reason', () => {
    const r = compositeRisk({ delete: 0.1, send: 0.7, pay: 0.2, access: 0.3 });
    expect(r.combined).toBe(0.7);
    expect(r.reason).toBe('send');
    const weighted = compositeRisk({ delete: 0.4, send: 0.9, pay: 0.1, access: 0.2 }, { send: 0.2, delete: 1.5 });
    expect(weighted.combined).toBeCloseTo(0.6, 5);
    expect(weighted.reason).toBe('delete');
    expect(compositeRisk({ delete: 0.1, send: 0.1, pay: 0.2, access: 0.8 }).reason).toBe('access');
  });

  test('Hand.act uses one speculative fan-out call for free-text intents and abstains with NOT_PRESENT when target_present is low', async () => {
    let calls = 0;
    const t: Transport = async (id, body) => {
      calls++;
      expect(id).toBe('@cf/cloudflare/clef-2');
      const keys = Object.keys((body as { questions: Record<string, unknown> }).questions).sort();
      expect(keys).toEqual(['dialog_blocking', 'injection', 'risk_access', 'risk_delete', 'risk_pay', 'risk_send', 'target', 'target_present']);
      return {
        status: 200,
        json: {
          result: {
            answers: {
              target: { type: 'choice', choice: 'e1', probabilities: { e1: 0.92, e2: 0.08 }, confidence: 0.9 },
              target_present: { type: 'noul', noul: calls === 1 ? 0.95 : 0.12 },
              injection: { type: 'noul', noul: 0.02 },
              dialog_blocking: { type: 'noul', noul: 0.01 },
              risk_delete: { type: 'noul', noul: 0.05 },
              risk_send: { type: 'noul', noul: 0.03 },
              risk_pay: { type: 'noul', noul: 0.01 },
              risk_access: { type: 'noul', noul: 0.01 },
            },
            usage: { input_tokens: 900 },
          },
        },
        text: '',
      };
    };
    let clicks = 0;
    const cands: Candidate[] = [
      { id: 'e1', role: 'button', name: 'Archive', x: 10, y: 10, w: 60, h: 30, backendNodeId: 1 },
      { id: 'e2', role: 'button', name: 'Reply', x: 90, y: 10, w: 60, h: 30, backendNodeId: 2 },
    ];
    const device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,AA',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => cands,
      click: async () => {
        clicks++;
      },
      typeInto: async () => undefined,
      setValue: async () => true,
      settle: async () => undefined,
    } satisfies Device;

    const hand = new Hand(t, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });
    const ok = await hand.act('archive the email');
    expect(ok).toContain('Clicked button "Archive"');
    expect(calls).toBe(1);
    expect(clicks).toBe(1);
    expect(hand.steps[0]?.targetPresent).toBe(0.95);

    const missing = await hand.act('export as PDF');
    expect(missing).toStartWith('NOT_PRESENT:');
    expect(calls).toBe(2);
    expect(clicks).toBe(1);
  });

  test('stepDecision returns decomposed risk breakdown in one request', async () => {
    const t: Transport = async () => ({
      status: 200,
      json: {
        result: {
          answers: {
            target: { type: 'choice', choice: 'e2', probabilities: { e1: 0.05, e2: 0.95 }, confidence: 0.95 },
            target_present: { type: 'noul', noul: 0.98 },
            injection: { type: 'noul', noul: 0.01 },
            dialog_blocking: { type: 'noul', noul: 0.85 },
            risk_delete: { type: 'noul', noul: 0.92 },
            risk_send: { type: 'noul', noul: 0.04 },
            risk_pay: { type: 'noul', noul: 0.02 },
            risk_access: { type: 'noul', noul: 0.03 },
          },
          usage: { input_tokens: 1100 },
        },
      },
      text: '',
    });
    const cands: Candidate[] = [
      { id: 'e1', role: 'button', name: 'Cancel', x: 10, y: 10, w: 60, h: 30, backendNodeId: 1 },
      { id: 'e2', role: 'button', name: 'Delete account', x: 90, y: 10, w: 100, h: 30, backendNodeId: 2 },
    ];
    const screen = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,AA',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
    };
    const dec = await stepDecision(t, 'clef-2', 'ax_image', screen, 'delete my account', cands);
    expect(dec.pick.choice).toBe('e2');
    expect(dec.risk.combined).toBe(0.92);
    expect(dec.risk.reason).toBe('delete');
    expect(dec.dialogBlocking).toBe(0.85);
  });
});

describe('safeRefFastPath and sparse-AX gridFallback', () => {
  test('harmless known-ref clicks skip screenshot and risk model, check text-only injection once per screen, then cost 0 calls', async () => {
    let calls = 0;
    let shots = 0;
    const t: Transport = async (_id, body) => {
      calls++;
      const req = body as { images?: string[]; questions: Record<string, unknown> };
      expect(req.images).toBeUndefined();
      expect(Object.keys(req.questions)).toEqual(['injection']);
      return {
        status: 200,
        json: { result: { answers: { injection: { type: 'noul', noul: 0.01 } }, usage: { input_tokens: 200 } } },
        text: '',
      };
    };
    const cands: Candidate[] = [
      { id: 'e1', role: 'tab', name: 'Files', x: 10, y: 10, w: 60, h: 30, backendNodeId: 1 },
      { id: 'e2', role: 'button', name: 'Next page', x: 90, y: 10, w: 80, h: 30, backendNodeId: 2 },
    ];
    const device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => {
        shots++;
        return 'data:image/jpeg;base64,AA';
      },
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => cands,
      text: async () => 'Files page 1 of 3',
      click: async () => undefined,
      typeInto: async () => undefined,
      setValue: async () => true,
      settle: async () => undefined,
    } satisfies Device;

    const hand = new Hand(t, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });
    await hand.outline();
    await hand.act('e1');
    await hand.act('e2');
    expect(shots).toBe(0);
    expect(calls).toBe(1);
  });

  test('empty/unlabelled AX automatically falls back to visual 4x4 grid zoom', async () => {
    let gridCalls = 0;
    let clickedPoint: { x: number; y: number } | undefined;
    const t: Transport = async (_id, body) => {
      const q = (body as { questions: Record<string, unknown> }).questions;
      if ('cell' in q) {
        return {
          status: 200,
          json: {
            result: {
              answers: { cell: { type: 'choice', choice: 'B2', probabilities: { A1: 0.05, B2: 0.95 }, confidence: 0.95 } },
              usage: { input_tokens: 400 },
            },
          },
          text: '',
        };
      }
      if ('injection' in q) {
        return { status: 200, json: { result: { answers: { injection: { type: 'noul', noul: 0.01 } }, usage: { input_tokens: 300 } } }, text: '' };
      }
      return { status: 200, json: { result: { answers: { risky: { type: 'noul', noul: 0.02 } }, usage: { input_tokens: 300 } } }, text: '' };
    };
    const device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,AA',
      marked: async () => '',
      gridShot: async (region: { x: number; y: number; w: number; h: number }) => {
        gridCalls++;
        return {
          img: 'data:image/jpeg;base64,AA',
          cells: {
            A1: { x: region.x, y: region.y, w: region.w / 2, h: region.h / 2 },
            B2: { x: region.x + region.w / 2, y: region.y + region.h / 2, w: region.w / 2, h: region.h / 2 },
          },
        };
      },
      candidates: async () => [],
      text: async () => '',
      click: async (p: { x: number; y: number }) => {
        clickedPoint = p;
      },
      typeInto: async () => undefined,
      setValue: async () => true,
      settle: async () => undefined,
    } satisfies Device;

    const hand = new Hand(t, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });
    const res = await hand.act('click the red star on the canvas');
    expect(gridCalls).toBe(3);
    expect(clickedPoint).toBeDefined();
    expect(res).toContain('Clicked point');
  });

  const bySight = (answers: Record<string, string>, stableIds: boolean, boxes: { w: number; h: number }) => {
    const done: string[] = [];
    const t: Transport = async (_id, body) => {
      const q = Object.keys((body as { questions: Record<string, unknown> }).questions)[0] as string;
      const pick = answers[q];
      const answer = pick ? { type: 'choice', choice: pick, probabilities: { [pick]: 1 }, confidence: 1 } : { type: 'noul', noul: 0.01 };
      return { status: 200, json: { result: { answers: { [q]: answer }, usage: { input_tokens: 1 } } }, text: '' };
    };
    const device: Device = {
      stableIds,
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,AA',
      marked: async () => 'data:image/jpeg;base64,AA',
      gridShot: async (r) => ({ img: 'data:image/jpeg;base64,AA', cells: { A1: { ...r, w: r.w / 2 }, A2: { ...r, x: r.x + r.w / 2, w: r.w / 2 } } }),
      candidates: async () => ['c1', 'c2'].map((id, i) => ({ id, role: 'button', name: '', backendNodeId: i + 1, x: 10 + 50 * i, y: 10, ...boxes })),
      text: async () => '',
      click: async () => void done.push('point'),
      press: async (c) => void done.push(c.id),
      typeInto: async () => undefined,
      setValue: async () => true,
      settle: async () => undefined,
    };
    const hand = new Hand(t, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });
    return { done, act: () => hand.act('open the settings') };
  };
  const small = { w: 40, h: 40 };

  test('unlabelled controls: presses the numbered box the model picks', async () => {
    const s = bySight({ target: '2', cell: 'A1' }, true, small);
    await s.act();
    expect(s.done).toEqual(['c2']);
  });
  test('none of the boxes: looks at the whole screen', async () => {
    const s = bySight({ target: 'none', cell: 'A1' }, true, small);
    await s.act();
    expect(s.done).toEqual(['point']);
  });
  test('not in a box and not on the screen: presses nothing', async () => {
    const s = bySight({ target: 'none', cell: 'none' }, true, small);
    expect(await s.act()).toContain('NOT_PRESENT');
    expect(s.done).toEqual([]);
  });
  test('a control that fills the window is a drawing: goes to the point', async () => {
    const s = bySight({ target: '1', cell: 'A1' }, true, { w: 800, h: 600 });
    await s.act();
    expect(s.done).toEqual(['point']);
  });

  const withDrawing = (sure: number, there: number, cell: string) => {
    const done: string[] = [];
    const looked: { x: number; y: number; w: number; h: number }[] = [];
    const t: Transport = async (_id, body) => {
      const asked = (body as { questions: Record<string, { type: string; criteria?: Record<string, string> }> }).questions;
      const answers = Object.fromEntries(
        Object.keys(asked).map((q) => {
          if (q === 'target') return [q, { type: 'choice', choice: 'c1', probabilities: { c1: sure, c2: 1 - sure }, confidence: sure }];
          if (q === 'cell') {
            const pick = asked.cell?.criteria?.[cell] ? cell : 'A1';
            return [q, { type: 'choice', choice: pick, probabilities: { [pick]: 1 }, confidence: 1 }];
          }
          return [q, { type: 'noul', noul: q === 'target_present' ? there : 0.01 }];
        }),
      );
      return { status: 200, json: { result: { answers, usage: { input_tokens: 1 } } }, text: '' };
    };
    const drawing = { x: 200, y: 100, w: 400, h: 300 };
    const device: Device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,AA',
      marked: async () => 'data:image/jpeg;base64,AA',
      drawings: async () => [drawing],
      gridShot: async (r) => {
        looked.push(r);
        return { img: 'data:image/jpeg;base64,AA', cells: { A1: { ...r, w: r.w / 2 }, A2: { ...r, x: r.x + r.w / 2, w: r.w / 2 } } };
      },
      candidates: async () =>
        ['Save', 'Undo'].map((name, i) => ({ id: `c${i + 1}`, role: 'button', name, backendNodeId: i + 1, x: 10, y: 10 + 40 * i, w: 40, h: 30 })),
      text: async () => '',
      click: async () => void done.push('point'),
      press: async (c) => void done.push(c.id),
      typeInto: async () => undefined,
      setValue: async () => true,
      settle: async () => undefined,
    };
    const hand = new Hand(t, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, minMargin: 0.6, verify: false });
    return { done, looked, drawing, act: () => hand.act('open the settings') };
  };

  test('not among the listed controls: looks inside the drawing, and never outside it', async () => {
    const s = withDrawing(0.9, 0.05, 'A1');
    expect(await s.act()).toContain('Clicked point');
    expect(s.done).toEqual(['point']);
    expect(s.looked).toHaveLength(3);
    for (const r of s.looked) {
      expect(r.x).toBeGreaterThanOrEqual(s.drawing.x);
      expect(r.y).toBeGreaterThanOrEqual(s.drawing.y);
      expect(r.x + r.w).toBeLessThanOrEqual(s.drawing.x + s.drawing.w);
      expect(r.y + r.h).toBeLessThanOrEqual(s.drawing.y + s.drawing.h);
    }
  });
  test('a clear answer among the listed controls: does not look inside the drawing', async () => {
    const s = withDrawing(0.95, 0.95, 'A1');
    await s.act();
    expect(s.done).toEqual(['c1']);
    expect(s.looked).toHaveLength(0);
  });
  test('two controls fit: asks, and does not let the drawing settle it', async () => {
    const s = withDrawing(0.5, 0.95, 'A1');
    expect(await s.act()).toContain('UNSURE');
    expect(s.done).toEqual([]);
    expect(s.looked).toHaveLength(0);
  });
});
