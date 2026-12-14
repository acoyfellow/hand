import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_BLOCKED_BUNDLES, iosDevice, keepUsefulIos, toIosCandidate } from '../src/devices/ios.ts';

let dir: string;
let mockHelper: string;

const MOCK_SCRIPT = `#!/usr/bin/env bun
const args = process.argv.slice(2);
const cmd = args[0];

if (cmd === 'doctor') {
  console.log(JSON.stringify({ ok: true, udid: '00008130-MOCK', iosVersion: '27.2.1', transport: 'usbmuxd', displayService: true, detail: 'ready' }));
  process.exit(0);
}

if (cmd === 'snapshot') {
  const mode = process.env.MOCK_IOS_MODE || 'normal';
  if (mode === 'blocked') {
    console.log(JSON.stringify({ bundle: 'com.apple.Passbook', app: 'Wallet', viewport: { width: 393, height: 852 }, candidates: [] }));
    process.exit(0);
  }
  console.log(JSON.stringify({
    bundle: 'com.apple.MobileSMS',
    app: 'Messages',
    viewport: { width: 393, height: 852 },
    candidates: [
      { id: 'e1', role: 'XCUIElementTypeButton', name: 'Compose', x: 340, y: 56, w: 36, h: 36, path: [0, 1], ref: 'ref-compose' },
      { id: 'e2', role: 'XCUIElementTypeTextField', name: 'iMessage', x: 40, y: 780, w: 280, h: 36, path: [0, 2], ref: 'ref-msg' },
      { id: 'e3', role: 'XCUIElementTypeSecureTextField', name: 'super-secret-value', x: 40, y: 400, w: 280, h: 36, path: [0, 3], ref: 'ref-sec' },
      { id: 'e4', role: 'XCUIElementTypeButton', name: '', x: 0, y: 0, w: 0, h: 0, path: [0, 4], ref: 'ref-empty' },
    ],
  }));
  process.exit(0);
}

if (cmd === 'press') {
  const path = args[1];
  if (process.env.MOCK_IOS_FAIL === 'STALE_REF') {
    console.log(JSON.stringify({ ok: false, detail: 'element moved', code: 'STALE_REF', delivery: 'not_delivered', mechanism: 'none' }));
    process.exit(1);
  }
  if (process.env.MOCK_IOS_FAIL === 'FOCUS_LOST') {
    console.log(JSON.stringify({ ok: false, detail: 'notification banner active', code: 'FOCUS_LOST', delivery: 'not_delivered', mechanism: 'none' }));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, detail: 'pressed ' + path, delivery: 'delivered_verified', mechanism: 'semantic_api', retrySafe: false }));
  process.exit(0);
}

if (cmd === 'type') {
  console.log(JSON.stringify({ ok: true, detail: 'typed ' + args[2], delivery: 'delivered_verified', mechanism: 'semantic_api', retrySafe: false }));
  process.exit(0);
}

if (cmd === 'activate' || cmd === 'home' || cmd === 'swipe' || cmd === 'tap') {
  console.log(JSON.stringify({ ok: true, detail: cmd + ' ok', delivery: 'delivered_verified', mechanism: 'semantic_api', retrySafe: true }));
  process.exit(0);
}

console.log(JSON.stringify({ ok: false, detail: 'unexpected ' + cmd, code: 'UNKNOWN', delivery: 'not_delivered', mechanism: 'none' }));
process.exit(1);
`;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'hand-ios-test-'));
  mockHelper = join(dir, 'mock-ios-ax');
  writeFileSync(mockHelper, MOCK_SCRIPT, 'utf8');
  chmodSync(mockHelper, 0o755);
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('iosDevice', () => {
  test('redacts secure text fields and drops empty/zero-size nodes', async () => {
    const dev = iosDevice({ helper: mockHelper });
    const cands = await dev.candidates();
    expect(cands.map((c) => c.id)).toEqual(['e1', 'e2', 'e3']);
    expect(cands[0]).toMatchObject({ role: 'button', name: 'Compose' });
    expect(cands[2]).toMatchObject({ role: 'textbox', name: 'Password field', secure: true });
    expect(dev.foregroundBundle()).toBe('com.apple.MobileSMS');
    expect(dev.viewport()).toEqual({ width: 393, height: 852 });
  });

  test('blocks sensitive bundles at Layer 0 by default', async () => {
    expect(DEFAULT_BLOCKED_BUNDLES).toContain('com.apple.Passbook');
    const dev = iosDevice({ helper: mockHelper });
    await expect(dev.openApp('com.apple.Passbook')).rejects.toThrow('POLICY_DENIED');

    process.env.MOCK_IOS_MODE = 'blocked';
    try {
      await expect(dev.candidates()).rejects.toThrow('POLICY_DENIED');
    } finally {
      delete process.env.MOCK_IOS_MODE;
    }
  });

  test('records receipts on press and refuses typing into secure fields', async () => {
    const dev = iosDevice({ helper: mockHelper });
    const cands = await dev.candidates();
    await dev.press?.(cands[0]!);
    expect(dev.receipts).toHaveLength(1);
    expect(dev.receipts[0]?.outcome.delivery).toBe('delivered_verified');

    await dev.typeInto(cands[1]!, 'omw');
    expect(dev.receipts).toHaveLength(2);

    await expect(dev.typeInto(cands[2]!, 'hunter2')).rejects.toThrow('POLICY_DENIED');
  });

  test('surfaces STALE_REF and FOCUS_LOST errors cleanly', async () => {
    const dev = iosDevice({ helper: mockHelper, bundle: 'com.apple.MobileSMS' });
    const cands = await dev.candidates();

    process.env.MOCK_IOS_FAIL = 'STALE_REF';
    try {
      await expect(dev.press?.(cands[0]!)).rejects.toThrow('STALE_REF');
    } finally {
      delete process.env.MOCK_IOS_FAIL;
    }

    process.env.MOCK_IOS_FAIL = 'FOCUS_LOST';
    try {
      await expect(dev.press?.(cands[0]!)).rejects.toThrow('FOCUS_LOST');
    } finally {
      delete process.env.MOCK_IOS_FAIL;
    }
  });

  test('supports mobile primitives: openApp, home, swipe, doctor', async () => {
    const dev = iosDevice({ helper: mockHelper });
    const doc = await dev.doctor();
    expect(doc.ok).toBe(true);
    expect(doc.iosVersion).toBe('27.2.1');
    expect(doc.displayService).toBe(true);

    await dev.openApp('com.apple.mobilenotes');
    expect(dev.foregroundBundle()).toBe('com.apple.mobilenotes');

    await dev.swipe('up');
    await dev.home();
    expect(dev.foregroundBundle()).toBe('com.apple.springboard');
  });

  test('toIosCandidate and keepUsefulIos normalize and deduplicate', () => {
    const a = toIosCandidate({ id: '1', role: 'XCUIElementTypeSwitch', name: 'Wi-Fi', x: 10, y: 20, w: 50, h: 30, path: [0, 1], ref: 'r1' }, 0);
    const b = toIosCandidate({ id: '2', role: 'XCUIElementTypeSwitch', name: 'Wi-Fi', x: 10, y: 20, w: 50, h: 30, path: [0, 2], ref: 'r2' }, 1);
    expect(keepUsefulIos([a, b])).toHaveLength(1);
  });
});
