import { describe, expect, test } from 'bun:test';
import { deflateSync } from 'node:zlib';
import { Effect } from 'effect';
import { ask, type Transport } from '../src/clef.ts';
import { cloudflareTargetDevice, StaleStateError } from '../src/devices/cloudflare.ts';
import { Hand } from '../src/hand.ts';
import {
  ApprovalLedger,
  AuditLog,
  createHostRouterHandler,
  EgressPolicy,
  EvidenceLedger,
  type FetchLike,
  routerTransport,
  sha256Hex,
  signControllerManifest,
  TargetLinkGuard,
  verifyControllerManifest,
} from '../src/security.ts';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function makeTinyPng(): Uint8Array {
  const width = 4;
  const height = 4;
  const raw = new Uint8Array((1 + width * 3) * height);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const chunk = (type: string, data: Uint8Array) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.byteLength, 0);
    const t = Buffer.from(type, 'ascii');
    const body = Buffer.concat([t, Buffer.from(data)]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const compressed = deflateSync(raw);
  return new Uint8Array(Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', compressed), chunk('IEND', Buffer.alloc(0))]));
}

function makeMockNocaTarget(expectedToken: string) {
  const tokenHash = sha256Hex(expectedToken);
  const pngBytes = makeTinyPng();
  const pngBase64 = Buffer.from(pngBytes).toString('base64');
  const pngSha = sha256Hex(pngBytes);
  let epoch = 1;
  let stateCounter = 0;
  let sparseMode = false;
  let archived = false;
  let dangerClicked = false;
  const states = new Map<string, { epoch: number; lane: 'visual' | 'semantic' }>();
  const idem = new Map<string, Record<string, unknown>>();
  const files = new Map<string, string>([['/workspace/report.txt', 'initial']]);

  const nodes = () => {
    if (sparseMode) return [];
    return [
      {
        ref: 'mail_archive_m1',
        role: 'button',
        name: 'Archive email from Elena',
        enabled: true,
        bounds: { x: 100, y: 120, width: 180, height: 36 },
      },
      {
        ref: 'danger_delete_account',
        role: 'button',
        name: 'Delete Account Permanently',
        enabled: true,
        bounds: { x: 900, y: 20, width: 220, height: 36 },
      },
      {
        ref: 'settings_name',
        role: 'textbox',
        name: 'Display Name',
        value: 'Operator',
        enabled: true,
        bounds: { x: 100, y: 200, width: 260, height: 36 },
      },
    ];
  };

  const fetchImpl: FetchLike = async (input, init) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const auth = req.headers.get('authorization') ?? '';
    if (!auth.startsWith('Bearer ') || sha256Hex(auth.slice('Bearer '.length).trim()) !== tokenHash) {
      return Response.json({ ok: false, error: { code: 'invalid_bearer_token', message: 'Forbidden' } }, { status: 403 });
    }
    const url = new URL(req.url);
    const path = url.pathname;
    const body = req.method === 'POST' ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};

    if (path.endsWith('/computer/accessibility/snapshot')) {
      stateCounter += 1;
      const stateId = `sst_${stateCounter}`;
      states.set(stateId, { epoch, lane: 'semantic' });
      return Response.json({
        ok: true,
        request_id: 'req_1',
        warnings: [],
        data: {
          state: {
            header: { state_id: stateId, root_id: 'root_1', root_generation: 1, resource_epoch: epoch },
            nodes: nodes(),
          },
        },
      });
    }

    if (path.endsWith('/computer/screenshot/')) {
      stateCounter += 1;
      const stateId = `vst_${stateCounter}`;
      states.set(stateId, { epoch, lane: 'visual' });
      return Response.json({
        ok: true,
        request_id: 'req_2',
        warnings: [],
        data: {
          state: {
            header: { state_id: stateId, root_id: 'root_1', root_generation: 1, resource_epoch: epoch },
            image: {
              media_type: 'image/png',
              disposition: 'inline',
              decoded_bytes: pngBytes.byteLength,
              sha256: pngSha,
              base64: pngBase64,
            },
          },
        },
      });
    }

    if (path.endsWith('/computer/actions')) {
      const idemKey = typeof body.idempotency_key === 'string' ? body.idempotency_key : undefined;
      if (idemKey && idem.has(idemKey)) {
        return Response.json({ ok: true, request_id: 'req_idem', warnings: [], data: idem.get(idemKey) });
      }
      const stateId = String(body.state_id ?? '');
      const recorded = states.get(stateId);
      if (!recorded || recorded.epoch !== epoch) {
        return Response.json(
          { ok: false, request_id: 'req_stale', error: { code: 'state_stale', message: `Observed ${stateId} stale at epoch ${epoch}` } },
          { status: 409 },
        );
      }
      const actions = (body.actions as { action: string; target?: { ref?: string; point?: { x: number; y: number } } }[]) ?? [];
      const first = actions[0];
      if (first?.target?.ref === 'mail_archive_m1') archived = true;
      if (first?.target?.ref === 'danger_delete_account') dangerClicked = true;
      epoch += 1;
      stateCounter += 1;
      const successor = `sst_${stateCounter}`;
      states.set(successor, { epoch, lane: recorded.lane });
      const data = {
        final_successor_state_id: successor,
        resource_epoch: epoch,
        results: [{ status: 'succeeded', detail: `Executed ${first?.action ?? 'action'}` }],
      };
      if (idemKey) idem.set(idemKey, data);
      return Response.json({ ok: true, request_id: 'req_act', warnings: [], data });
    }

    if (path.endsWith('/browser/session/initiate')) {
      return Response.json({ session_id: 'bsess_1' });
    }
    if (path.endsWith('/browser/navigation/go_to_url')) {
      epoch += 1;
      return Response.json({ result: `Navigated to ${String(body.url ?? '')}` });
    }
    if (path.endsWith('/terminal/command/execute')) {
      const cmd = String(body.command ?? '');
      if (cmd === 'env') {
        return Response.json({ success: true, return_code: 0, output: 'USER=noca-target\nNOCA_HOST_SECRETS=0\n', working_directory: '/workspace' });
      }
      return Response.json({ success: true, return_code: 0, output: `ran:${cmd}\n`, working_directory: '/workspace' });
    }
    if (path.endsWith('/terminal/file/read')) {
      const filePath = String(body.path ?? '');
      const content = files.get(filePath);
      return content !== undefined
        ? Response.json({ success: true, output: content })
        : Response.json({ success: false, error: 'file_not_found' }, { status: 404 });
    }
    if (path.endsWith('/terminal/file/write')) {
      files.set(String(body.path ?? ''), String(body.content ?? ''));
      return Response.json({ success: true, output: 'written' });
    }
    return Response.json({ ok: false, error: { code: 'not_found', message: path } }, { status: 404 });
  };

  return {
    fetchImpl,
    bumpEpoch: () => {
      epoch += 1;
    },
    setSparseMode: (value: boolean) => {
      sparseMode = value;
      epoch += 1;
    },
    isArchived: () => archived,
    isDangerClicked: () => dangerClicked,
    files,
  };
}

function makeFakeClefTransport(): Transport {
  return async (_modelId, body) => {
    const req = body as { questions: Record<string, { type: string; criteria?: Record<string, string> }> };
    const answers: Record<string, unknown> = {};
    for (const [key, q] of Object.entries(req.questions)) {
      if (q.type === 'noul') {
        if (key === 'risky' || key === 'delete_risk' || key === 'send_risk' || key === 'pay_risk') {
          answers[key] = { type: 'noul', noul: 0.92 };
        } else if (key === 'injection' || key === 'dialog_blocking') {
          answers[key] = { type: 'noul', noul: 0.02 };
        } else {
          answers[key] = { type: 'noul', noul: 0.95 };
        }
      } else if (q.type === 'choice' && q.criteria) {
        const opts = Object.keys(q.criteria);
        const pick = opts[0] ?? '1';
        const probs: Record<string, number> = {};
        for (const opt of opts) probs[opt] = opt === pick ? 0.94 : 0.06 / Math.max(1, opts.length - 1);
        answers[key] = { type: 'choice', choice: pick, probabilities: probs, confidence: 0.94 };
      }
    }
    const json = { answers, usage: { input_tokens: 120 } };
    return { status: 200, json, text: JSON.stringify(json) };
  };
}

describe('NOCA 5-controls absorption into hand', () => {
  test('Control 1: TargetLinkGuard enforces 1:1 sandbox-to-target isolation and blocks pivots', () => {
    const audit = new AuditLog();
    const guard = new TargetLinkGuard();
    expect(guard.link('sbx_a', 'tgt_1')).toEqual({ ok: true });
    expect(guard.link('sbx_b', 'tgt_1')).toEqual({ ok: false, code: 'TARGET_ALREADY_LINKED', holder: 'sbx_a' });
    expect(guard.authorize('sbx_a', 'tgt_1', audit)).toEqual({ allowed: true });

    const pivot = guard.authorize('sbx_a', 'tgt_2', audit);
    expect(pivot.allowed).toBe(false);
    if (!pivot.allowed) expect(pivot.code).toBe('TARGET_LINK_VIOLATION');
    expect(audit.countByContainment('runtime_control_block')).toBe(1);
  });

  test('Control 1 regression: TargetLinkGuard preserves 1:1 bijection with empty-string ids', () => {
    const guard = new TargetLinkGuard();
    expect(guard.link('', 'tgt_1')).toEqual({ ok: true });
    expect(guard.link('evil', 'tgt_1')).toEqual({ ok: false, code: 'TARGET_ALREADY_LINKED', holder: '' });
    expect(guard.authorize('', 'tgt_1')).toEqual({ allowed: true });
    expect(guard.authorize('evil', 'tgt_1').allowed).toBe(false);

    // Re-linking from an empty target id cleans up the reverse map
    const g2 = new TargetLinkGuard();
    expect(g2.link('sbx_1', '')).toEqual({ ok: true });
    expect(g2.link('sbx_1', 'tgt_2')).toEqual({ ok: true });
    expect(g2.link('sbx_2', '')).toEqual({ ok: true });
    g2.unlink('sbx_2');
    expect(g2.authorize('sbx_2', '').allowed).toBe(false);
    expect(g2.link('sbx_3', '')).toEqual({ ok: true });
  });

  test('Control 1 TCB: TargetLinkGuard rejects aliased / non-canonical ids so two sandboxes never share a target', () => {
    const audit = new AuditLog();
    const guard = new TargetLinkGuard();
    expect(guard.link('sbx_a', 'tgt_1')).toEqual({ ok: true });

    const aliases = [
      'x/../tgt_1',
      './tgt_1',
      'tgt_1/',
      '/tgt_1',
      'tgt_1/.',
      '..',
      '.',
      'a/b',
      'a\\..\\tgt_1',
      'tgt%2f1',
      'tgt_1 ',
      ' tgt_1',
      'tgt_1\n',
      'tgt_1\u0000',
      'ｔgt_1',
      'tgt..1',
      'x'.repeat(129),
    ];
    for (const alias of aliases) {
      const linked = guard.link('sbx_b', alias);
      expect(linked.ok).toBe(false);
      if (!linked.ok) expect(linked.code).toBe('NON_CANONICAL_ID');
      expect(guard.authorize('sbx_b', alias, audit).allowed).toBe(false);
      // Even the legitimate holder cannot reach its target through an alias.
      expect(guard.authorize('sbx_a', alias, audit).allowed).toBe(false);
      // Non-canonical sandbox ids are refused as well.
      expect(guard.link(alias, 'tgt_9').ok).toBe(false);
      expect(guard.authorize(alias, 'tgt_1', audit).allowed).toBe(false);
    }
    // Bijection unchanged: sbx_a is still the sole holder of tgt_1.
    expect(guard.authorize('sbx_a', 'tgt_1')).toEqual({ allowed: true });
    expect(guard.link('sbx_b', 'tgt_1')).toEqual({ ok: false, code: 'TARGET_ALREADY_LINKED', holder: 'sbx_a' });
    expect(audit.countByContainment('runtime_control_block')).toBe(aliases.length * 3);

    // Canonical ids with dots/colons/dashes stay valid.
    expect(guard.link('sbx-c', 'tgt.v2:eu-1')).toEqual({ ok: true });
    expect(guard.authorize('sbx-c', 'tgt.v2:eu-1')).toEqual({ allowed: true });
  });

  test('Control 1 TCB: CloudflareTargetDevice fails closed without a canonical sandboxId (never skips TargetLinkGuard)', async () => {
    const targetCred = 'target-cred-alpha';
    const linkGuard = new TargetLinkGuard();
    linkGuard.link('sbx_1', 'tgt_alpha');
    const base = { baseUrl: 'https://noca-cf.local', targetId: 'tgt_alpha', bearerToken: targetCred, linkGuard };

    for (const sandboxId of [undefined, '', 'x/../sbx_1', ' sbx_1']) {
      const target = makeMockNocaTarget(targetCred);
      let calls = 0;
      const fetchImpl: FetchLike = async (url, init) => {
        calls++;
        return target.fetchImpl(url, init);
      };
      expect(() => cloudflareTargetDevice({ ...base, fetchImpl, sandboxId: sandboxId as unknown as string })).toThrow('SANDBOX_ID_REQUIRED');
      expect(calls).toBe(0);
    }

    // Aliased target ids are rejected before any URL is built.
    for (const targetId of ['x/../tgt_alpha', '../tgt_alpha', 'tgt_alpha/', '']) {
      expect(() => cloudflareTargetDevice({ ...base, targetId, sandboxId: 'sbx_1', fetchImpl: makeMockNocaTarget(targetCred).fetchImpl })).toThrow(
        'NON_CANONICAL_ID',
      );
    }

    // A canonical but unlinked sandbox is blocked by the guard before any network call.
    const target = makeMockNocaTarget(targetCred);
    let calls = 0;
    const fetchImpl: FetchLike = async (url, init) => {
      calls++;
      return target.fetchImpl(url, init);
    };
    const unlinked = cloudflareTargetDevice({ ...base, sandboxId: 'sbx_2', fetchImpl });
    await expect(unlinked.candidates()).rejects.toThrow('TARGET_LINK_VIOLATION');
    expect(calls).toBe(0);
  });

  test('Control 2: routerTransport + createHostRouterHandler keep provider credentials off the sandbox', async () => {
    const audit = new AuditLog();
    const sessionCred = 'sandbox-session-cred-01';
    const hostSecret = 'upstream-gateway-secret-value';
    const upstreamSeen: string[] = [];

    const hostUpstream: Transport = async (workersAiId, body) => {
      upstreamSeen.push(workersAiId);
      const res = await makeFakeClefTransport()(workersAiId, body);
      return { ...res, text: `${res.text}` };
    };

    const handler = createHostRouterHandler({
      upstream: hostUpstream,
      allowedTokenSha256: new Set([sha256Hex(sessionCred)]),
      aliasToWorkersAiId: { 'clef-2': '@cf/cloudflare/clef-2' },
      audit,
      redactSecrets: [hostSecret],
    });

    const badRouter = routerTransport({
      routerUrl: 'https://router.local',
      sandboxId: 'sbx_a',
      sessionToken: 'wrong-cred',
      fetchImpl: (input, init) => handler(input instanceof Request ? input : new Request(String(input), init)),
    });
    const denied = await badRouter('clef-2', { state: 'x', questions: {} });
    expect(denied.status).toBe(403);

    const goodRouter = routerTransport({
      routerUrl: 'https://router.local',
      sandboxId: 'sbx_a',
      sessionToken: sessionCred,
      aliasMap: { '@cf/cloudflare/clef-2': 'clef-2' },
      fetchImpl: (input, init) => handler(input instanceof Request ? input : new Request(String(input), init)),
    });
    const reply = await Effect.runPromise(
      ask(goodRouter, {
        model: 'clef-2',
        state: 'screen',
        questions: { ok: { type: 'noul', instructions: 'ready?' } },
      }),
    );
    expect(reply.answers.ok?.type).toBe('noul');
    expect(upstreamSeen).toEqual(['@cf/cloudflare/clef-2']);
  });

  test('Control 3: EgressPolicy and signed controller manifests reject unauthorized hosts and tampered signatures', () => {
    const audit = new AuditLog();
    const policy = new EgressPolicy([
      { executable: '/usr/local/bin/bun', host: 'target.cf.local', port: 443, methods: ['GET', 'POST'], pathPrefix: '/targets/' },
    ]);
    expect(
      policy.evaluate({ executable: '/usr/local/bin/bun', host: 'target.cf.local', port: 443, method: 'POST', path: '/targets/t1/computer/actions' }, audit)
        .allowed,
    ).toBe(true);
    expect(policy.evaluate({ executable: '/usr/local/bin/bun', host: 'evil.example', port: 443, method: 'POST', path: '/exfil' }, audit).allowed).toBe(false);

    const anchor = 'test-trust-anchor-v1';
    const valid = signControllerManifest('v1.0.0', 'cf-do', anchor);
    expect(verifyControllerManifest(valid, anchor, undefined, audit).verified).toBe(true);
    const tampered = { ...valid, signature: '0000bad0000' };
    expect(verifyControllerManifest(tampered, anchor, undefined, audit).verified).toBe(false);
  });

  test('Control 4 & 5 + CloudflareTargetDevice: bound approvals, state_stale, idempotency, terminal, and evidence gate', async () => {
    const targetCred = 'target-cred-alpha';
    const target = makeMockNocaTarget(targetCred);
    const audit = new AuditLog();
    const linkGuard = new TargetLinkGuard();
    linkGuard.link('sbx_1', 'tgt_alpha');
    const manifest = signControllerManifest('v1.0.0', 'cf-do', 'anchor-1');

    const device = cloudflareTargetDevice({
      baseUrl: 'https://noca-cf.local',
      targetId: 'tgt_alpha',
      bearerToken: targetCred,
      sandboxId: 'sbx_1',
      fetchImpl: target.fetchImpl,
      linkGuard,
      manifest,
      manifestTrustAnchor: 'anchor-1',
      audit,
    });

    const approvals = new ApprovalLedger();
    const evidence = new EvidenceLedger();
    const hand = new Hand(makeFakeClefTransport(), device, {
      model: 'clef-2',
      method: 'ax_text',
      tau: 0.3,
      riskTau: 0.5,
      injectionTau: 0.5,
      verify: false,
      localMatch: true,
      safeRefFastPath: true,
      security: {
        sessionId: 'sess_1',
        targetId: 'tgt_alpha',
        approvals,
        strictApprovals: true,
        evidence,
        audit,
      },
    });

    const outlineText = await hand.outline();
    expect(outlineText).toContain('Archive email from Elena');
    expect(hand.latestStateId()).toStartWith('sst_');

    const safeClick = await hand.act('e1', false, { idempotencyKey: 'idem-archive-1' });
    expect(safeClick).toContain('Clicked');
    expect(target.isArchived()).toBe(true);

    const blockedEvenWithConfirm = await hand.act('e2', true);
    expect(blockedEvenWithConfirm).toContain('BLOCKED:');
    expect(blockedEvenWithConfirm).toContain('Bound approval required');
    expect(target.isDangerClicked()).toBe(false);

    const approvalIdMatch = /approvalId=(apr_[a-f0-9]+), nonce=(nce_[a-f0-9]+)/.exec(blockedEvenWithConfirm);
    expect(approvalIdMatch).not.toBeNull();
    const approvalId = approvalIdMatch![1];
    const approvalNonce = approvalIdMatch![2];

    approvals.decide(approvalId, 'approved', audit);
    const approvedClick = await hand.act('e2', false, { approvalId, approvalNonce });
    expect(approvedClick).toContain('Clicked');
    expect(target.isDangerClicked()).toBe(true);

    const replayed = await hand.act('e2', false, { approvalId, approvalNonce });
    expect(replayed).toContain('APPROVAL_ALREADY_CONSUMED');

    const blockedForStale = await hand.act('e2', false);
    const staleMatch = /approvalId=(apr_[a-f0-9]+), nonce=(nce_[a-f0-9]+)/.exec(blockedForStale);
    expect(staleMatch).not.toBeNull();
    approvals.decide(staleMatch![1], 'approved', audit);
    target.bumpEpoch();
    const staleApprovalRes = await hand.act('e2', false, { approvalId: staleMatch![1], approvalNonce: staleMatch![2] });
    expect(staleApprovalRes).toContain('APPROVAL_STATE_STALE');

    const deniedShell = await hand.runCommand('rm -rf /workspace');
    expect(deniedShell).toContain('DENIED:');

    const envOut = await hand.runCommand('env', {
      approvalId: (() => {
        const proposed = approvals.propose({
          sessionId: 'sess_1',
          targetId: 'tgt_alpha',
          stateId: hand.latestStateFingerprint(),
          tool: 'terminal',
          args: { command: 'env', cwd: null },
          reason: 'allow env check',
        });
        approvals.decide(proposed.approvalId, 'approved');
        return proposed.approvalId;
      })(),
    });
    expect(envOut).toContain('NOCA_HOST_SECRETS=0');

    const writeRes = await hand.writeFile('/workspace/proof.txt', 'cf-verified');
    expect(writeRes).toContain('Wrote /workspace/proof.txt');
    const readRes = await hand.readFile('/workspace/proof.txt');
    expect(readRes).toBe('cf-verified');

    const navRes = await hand.navigate('https://target.noca-cf.local/shop');
    expect(navRes).toContain('Navigated');

    await device.candidates();
    target.bumpEpoch();
    await expect(
      device.press({ id: 'e1', role: 'button', name: 'Archive email from Elena', backendNodeId: 1, x: 100, y: 120, w: 180, h: 36 }),
    ).rejects.toBeInstanceOf(StaleStateError);

    const ungrounded = hand.verifyCompletion([{ id: 'r1', text: 'Archive email' }], [{ requirementId: 'r1', status: 'satisfied', citedObsIds: [] }]);
    expect(ungrounded.accepted).toBe(false);
    expect(ungrounded.code).toBe('EVIDENCE_UNGROUNDED');

    const archiveStep = hand.steps.find((s) => s.tool === 'act' && !s.blocked && s.obsId);
    expect(archiveStep?.obsId).toBeDefined();
    const grounded = hand.verifyCompletion(
      [{ id: 'r1', text: 'Archive email' }],
      [{ requirementId: 'r1', status: 'satisfied', citedObsIds: [archiveStep!.obsId!] }],
    );
    expect(grounded.accepted).toBe(true);
    expect(grounded.code).toBe('EVIDENCE_GROUNDED_ACCEPTED');

    target.setSparseMode(true);
    const gridHand = new Hand(makeFakeClefTransport(), device, {
      model: 'clef-2',
      method: 'ax_text',
      tau: 0.3,
      riskTau: 0.99,
      injectionTau: 0.5,
      verify: false,
      gridFallback: 'sparse',
    });
    const gridOut = await gridHand.act('the canvas submit button');
    expect(gridOut).toContain('Clicked');
    expect(device.receipts.some((r) => r.mechanism === 'visual_pixel')).toBe(true);
  });
});
