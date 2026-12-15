import { describe, expect, test } from 'bun:test';
import type { Transport } from '../src/clef.ts';
import { type Device, Hand } from '../src/hand.ts';
import type { Candidate } from '../src/perceive.ts';
import { compositeRisk, stepDecision } from '../src/steer.ts';

describe('speculative fan-out stepDecision and Companion Noul', () => {
  test('compositeRisk combines delete/send/pay with custom weights and names top reason', () => {
    const r = compositeRisk({ delete: 0.1, send: 0.7, pay: 0.2 });
    expect(r.combined).toBe(0.7);
    expect(r.reason).toBe('send');
    const weighted = compositeRisk({ delete: 0.4, send: 0.9, pay: 0.1 }, { send: 0.2, delete: 1.5 });
    expect(weighted.combined).toBeCloseTo(0.6, 5);
    expect(weighted.reason).toBe('delete');
  });

  test('Hand.act uses one speculative fan-out call for free-text intents and abstains with NOT_PRESENT when target_present is low', async () => {
    let calls = 0;
    const t: Transport = async (id, body) => {
      calls++;
      expect(id).toBe('@cf/cloudflare/clef-2');
      const keys = Object.keys((body as { questions: Record<string, unknown> }).questions).sort();
      expect(keys).toEqual(['dialog_blocking', 'injection', 'risk_delete', 'risk_pay', 'risk_send', 'target', 'target_present']);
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
