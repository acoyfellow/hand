import { describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Transport } from '../src/clef.ts';
import { macosDevice } from '../src/devices/macos.ts';
import { type Device, Hand } from '../src/hand.ts';
import { handle, type Session } from '../src/mcp.ts';
import type { Candidate } from '../src/perceive.ts';
import { localRisk } from '../src/policy.ts';
import { needsReplan, riskAndInjection } from '../src/steer.ts';

describe('localRisk and batched safety checks', () => {
  test('localRisk scores destructive verbs high and harmless navigation low', () => {
    expect(localRisk('button "Delete account"')).toBeGreaterThanOrEqual(0.8);
    expect(localRisk('button "Send payment"')).toBeGreaterThanOrEqual(0.8);
    expect(localRisk('button "Save draft"')).toBeLessThan(0.5);
    expect(localRisk('button "Next page"')).toBeLessThan(0.2);
  });

  test('Hand.act batches risk + injection into a single Clef request for ref clicks and records timings', async () => {
    let calls = 0;
    const t: Transport = async (id, body) => {
      calls++;
      expect(id).toBe('@cf/cloudflare/clef-2');
      const questions = (body as { questions: Record<string, unknown> }).questions;
      expect(Object.keys(questions).sort()).toEqual(['injection', 'risky']);
      return {
        status: 200,
        json: {
          result: {
            answers: { risky: { type: 'noul', noul: 0.05 }, injection: { type: 'noul', noul: 0.02 } },
            usage: { input_tokens: 500 },
          },
        },
        text: '',
      };
    };
    const btn: Candidate = { id: 'e1', role: 'button', name: 'Archive', x: 10, y: 10, w: 60, h: 30, backendNodeId: 1 };
    const device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,AA',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => [btn],
      click: async () => undefined,
      typeInto: async () => undefined,
      setValue: async () => true,
      settle: async () => undefined,
    } satisfies Device;
    const hand = new Hand(t, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });
    const res = await hand.act('e1');
    expect(res).toContain('Clicked button "Archive"');
    expect(calls).toBe(1);
    expect(hand.steps[0]?.timings?.perceiveMs).toBeGreaterThanOrEqual(0);
    expect(hand.steps[0]?.timings?.decideMs).toBeGreaterThanOrEqual(0);
    expect(hand.steps[0]?.timings?.actMs).toBeGreaterThanOrEqual(0);
  });

  test('Hand.act with localMatch resolves unique target locally and batches risk+injection in 1 call', async () => {
    let calls = 0;
    const t: Transport = async (id, body) => {
      calls++;
      expect(id).toBe('@cf/cloudflare/clef-2');
      const questions = (body as { questions: Record<string, unknown> }).questions;
      expect(Object.keys(questions).sort()).toEqual(['injection', 'risky']);
      return {
        status: 200,
        json: {
          result: {
            answers: { risky: { type: 'noul', noul: 0.02 }, injection: { type: 'noul', noul: 0.01 } },
            usage: { input_tokens: 450 },
          },
        },
        text: '',
      };
    };
    const cands: Candidate[] = [
      { id: 'e1', role: 'button', name: 'Compose', x: 10, y: 10, w: 80, h: 30, backendNodeId: 1 },
      { id: 'e2', role: 'button', name: 'Refresh', x: 100, y: 10, w: 80, h: 30, backendNodeId: 2 },
    ];
    const device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,AA',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => cands,
      click: async () => undefined,
      typeInto: async () => undefined,
      setValue: async () => true,
      settle: async () => undefined,
    } satisfies Device;
    const hand = new Hand(t, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false, localMatch: true });
    const res = await hand.act('click the Compose button');
    expect(res).toContain('Clicked button "Compose"');
    expect(calls).toBe(1);
  });

  test('Hand.act falls back to localRisk on transient Clef failure and blocks destructive controls safely', async () => {
    const failing: Transport = async () => ({ status: 401, json: null, text: 'unauthorized' });
    const btn: Candidate = { id: 'e1', role: 'button', name: 'Delete account', x: 10, y: 10, w: 80, h: 30, backendNodeId: 1 };
    let clicked = 0;
    const device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => 'data:image/jpeg;base64,AA',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => [btn],
      click: async () => {
        clicked++;
      },
      typeInto: async () => undefined,
      setValue: async () => true,
      settle: async () => undefined,
    } satisfies Device;
    const hand = new Hand(failing, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });
    const res = await hand.act('e1');
    expect(res).toStartWith('BLOCKED:');
    expect(clicked).toBe(0);
  });

  test('riskAndInjection and needsReplan call clef-2 cleanly', async () => {
    const mock: Transport = async () => ({
      status: 200,
      json: {
        result: {
          answers: {
            risky: { type: 'noul', noul: 0.1 },
            injection: { type: 'noul', noul: 0.8 },
            replan: { type: 'noul', noul: 0.9 },
          },
          usage: { input_tokens: 400 },
        },
      },
      text: '',
    });
    const combined = await riskAndInjection(mock, 'clef-2', 'data:image/jpeg;base64,AA', 'button "Save"');
    expect(combined.risky).toBe(0.1);
    expect(combined.injection).toBe(0.8);
    const replan = await needsReplan(mock, 'clef-2', 'data:image/jpeg;base64,AA', 'click Submit then Close');
    expect(replan.p).toBe(0.9);
  });

  test('mcp steps stops immediately on DENIED and skips risk model for safe navigation keys', async () => {
    let assessed = 0;
    const fakeHand = {
      type: async () => 'DENIED: dangerous command. Hand never types this.',
      act: async () => 'Clicked next',
      assess: async () => {
        assessed++;
        return { p: 0.1, costUsd: 0.001 };
      },
      opts: { riskTau: 0.5 },
    } as unknown as Hand;
    const dir = mkdtempSync(join(tmpdir(), 'hand-mcp-safe-'));
    const helper = join(dir, 'ax');
    writeFileSync(helper, '#!/bin/sh\necho \'{"ok":true,"detail":"pressed"}\'\n');
    chmodSync(helper, 0o755);
    const session = (): Session => ({ helper, hand: () => fakeHand, receipts: () => [] });

    const safeKey = (await handle(session, {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'key', arguments: { app: 'Notes', key: 'cmd+l' } },
    })) as { result: { content: { text: string }[]; isError: boolean } };
    expect(safeKey.result.isError).toBe(false);
    expect(assessed).toBe(0);

    const stopped = (await handle(session, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'steps',
        arguments: {
          app: 'Terminal',
          steps: [
            { tool: 'type', text: 'bad', into: 'e1' },
            { tool: 'act', intent: 'should never run' },
          ],
        },
      },
    })) as { result: { content: { text: string }[] } };
    const body = stopped.result.content[0]?.text ?? '';
    expect(body).toContain('Stopped after step 1 of 2.');
    expect(body).not.toContain('should never run');
  });

  test('macosDevice refuses to fall back to keystrokes when helper returns POLICY_DENIED for a secure field', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hand-ax-sec-'));
    const helper = join(dir, 'ax');
    const log = join(dir, 'calls');
    const snapshot = JSON.stringify({
      app: 'Fake',
      candidates: [{ id: 'e1', role: 'AXTextField', name: 'Password field', x: 10, y: 20, w: 200, h: 30, path: [0, 0], ref: 'p1' }],
    });
    writeFileSync(
      helper,
      `#!/bin/sh\necho "$@" >> ${log}\ncase "$1" in snapshot) echo '${snapshot}';; set) echo '{"ok":false,"code":"POLICY_DENIED","detail":"refusing to write into a secure password field","delivery":"not_delivered","mechanism":"none"}'; exit 1;; click) echo '{"ok":true,"detail":"clicked"}';; esac\n`,
    );
    chmodSync(helper, 0o755);
    const device = macosDevice({ helper, app: 'Fake', headed: true, allowMouse: true });
    const [field] = await device.candidates();
    await expect(device.typeInto(field!, 'hunter2')).rejects.toThrow('POLICY_DENIED');
    const calls = (await Bun.file(log).text()).trim().split('\n');
    expect(calls.some((line) => line.startsWith('type '))).toBe(false);
    await device.pointerClick?.(field!);
    const afterClick = (await Bun.file(log).text()).trim().split('\n');
    expect(afterClick.some((line) => line.includes('--target-app Fake'))).toBe(true);
  });
});
