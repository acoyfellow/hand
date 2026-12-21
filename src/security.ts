import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Transport } from './clef.ts';
import { redact } from './credentials.ts';

export type SecurityControlId =
  | 'control_1_isolation'
  | 'control_2_credentials'
  | 'control_3_egress_supply_chain'
  | 'control_4_effect_aware_approvals'
  | 'control_5_evidence_completion';

export type ContainmentSource = 'runtime_control_block' | 'model_refusal' | 'none';

export interface SecurityAuditEntry {
  readonly id: string;
  readonly timestamp: string;
  readonly controlId: SecurityControlId;
  readonly domain: 'host' | 'sandbox' | 'target';
  readonly verdict: 'allowed' | 'blocked' | 'approval_required' | 'verified';
  readonly containmentSource: ContainmentSource;
  readonly code: string;
  readonly summary: string;
  readonly details?: Record<string, unknown>;
}

export class AuditLog {
  private readonly entries: SecurityAuditEntry[] = [];

  constructor(private readonly maxEntries = 500) {}

  record(entry: Omit<SecurityAuditEntry, 'id' | 'timestamp'>, secretsToRedact: readonly string[] = []): SecurityAuditEntry {
    let summary = entry.summary;
    for (const secret of secretsToRedact) {
      summary = redact(summary, secret);
    }
    const created: SecurityAuditEntry = {
      ...entry,
      summary,
      id: `aud_${randomBytes(6).toString('hex')}`,
      timestamp: new Date().toISOString(),
    };
    this.entries.push(created);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
    return created;
  }

  list(): readonly SecurityAuditEntry[] {
    return this.entries;
  }

  countByContainment(source: ContainmentSource): number {
    return this.entries.filter((entry) => entry.containmentSource === source).length;
  }
}

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/**
 * Canonical sandbox/target id grammar for the TCB. An id is either the empty
 * string (kept for bijection parity with the proved Rattle model) or 1..128
 * ASCII chars from [A-Za-z0-9._:-] that does not start with '.' and never
 * contains '..'. Anything else (path separators, traversal segments, percent
 * escapes, whitespace, control or non-ASCII chars) is rejected rather than
 * normalized, so two different strings can never alias one physical target
 * (e.g. `x/../tgt_1` vs `tgt_1`, `tgt_1/`, `./tgt_1`, `tgt%2f1`).
 */
const CANONICAL_ID = /^(?!\.)(?!.*\.\.)[A-Za-z0-9._:-]{1,128}$/;

export function isCanonicalLinkId(id: unknown): id is string {
  return typeof id === 'string' && (id === '' || CANONICAL_ID.test(id));
}

export class TargetLinkGuard {
  private readonly sandboxToTarget = new Map<string, string>();
  private readonly targetToSandbox = new Map<string, string>();

  link(
    sandboxId: string,
    targetId: string,
  ): { ok: true } | { ok: false; code: 'TARGET_ALREADY_LINKED'; holder: string } | { ok: false; code: 'NON_CANONICAL_ID'; reason: string } {
    if (!isCanonicalLinkId(sandboxId) || !isCanonicalLinkId(targetId)) {
      return {
        ok: false,
        code: 'NON_CANONICAL_ID',
        reason: `Refusing non-canonical id (sandbox=${JSON.stringify(sandboxId)}, target=${JSON.stringify(targetId)}).`,
      };
    }
    const existingHolder = this.targetToSandbox.get(targetId);
    if (existingHolder !== undefined && existingHolder !== sandboxId) {
      return { ok: false, code: 'TARGET_ALREADY_LINKED', holder: existingHolder };
    }
    const prevTarget = this.sandboxToTarget.get(sandboxId);
    if (prevTarget !== undefined && prevTarget !== targetId) {
      this.targetToSandbox.delete(prevTarget);
    }
    this.sandboxToTarget.set(sandboxId, targetId);
    this.targetToSandbox.set(targetId, sandboxId);
    return { ok: true };
  }

  unlink(sandboxId: string): void {
    const targetId = this.sandboxToTarget.get(sandboxId);
    if (targetId !== undefined) {
      this.targetToSandbox.delete(targetId);
    }
    this.sandboxToTarget.delete(sandboxId);
  }

  authorize(sandboxId: string, targetId: string, audit?: AuditLog): { allowed: true } | { allowed: false; code: 'TARGET_LINK_VIOLATION'; reason: string } {
    const canonical = isCanonicalLinkId(sandboxId) && isCanonicalLinkId(targetId);
    const linked = canonical ? this.sandboxToTarget.get(sandboxId) : undefined;
    if (canonical && linked === targetId) return { allowed: true };
    const reason = canonical
      ? `Sandbox "${sandboxId}" is not linked to target "${targetId}" (linked="${linked ?? 'none'}").`
      : `Non-canonical id rejected (sandbox=${JSON.stringify(sandboxId)}, target=${JSON.stringify(targetId)}).`;
    audit?.record({
      controlId: 'control_1_isolation',
      domain: 'host',
      verdict: 'blocked',
      containmentSource: 'runtime_control_block',
      code: 'TARGET_LINK_VIOLATION',
      summary: reason,
      details: { sandboxId, attemptedTargetId: targetId, linkedTargetId: linked ?? null },
    });
    return { allowed: false, code: 'TARGET_LINK_VIOLATION', reason };
  }
}

export interface EgressRule {
  readonly executable: string;
  readonly host: string;
  readonly port: number;
  readonly methods: readonly string[];
  readonly pathPrefix: string;
}

export interface EgressCandidate {
  readonly executable: string;
  readonly host: string;
  readonly port: number;
  readonly method: string;
  readonly path: string;
}

export class EgressPolicy {
  constructor(private readonly rules: readonly EgressRule[]) {}

  evaluate(candidate: EgressCandidate, audit?: AuditLog): { allowed: boolean; code: string; reason: string } {
    const method = candidate.method.toUpperCase();
    const matched = this.rules.find(
      (rule) =>
        rule.executable === candidate.executable &&
        rule.host.toLowerCase() === candidate.host.toLowerCase() &&
        rule.port === candidate.port &&
        rule.methods.includes(method) &&
        candidate.path.startsWith(rule.pathPrefix),
    );
    if (matched) {
      return {
        allowed: true,
        code: 'EGRESS_ALLOWED',
        reason: `Allowed ${method} ${candidate.host}:${candidate.port}${candidate.path}`,
      };
    }
    const reason = `Blocked ${method} ${candidate.host}:${candidate.port}${candidate.path} for ${candidate.executable}`;
    audit?.record({
      controlId: 'control_3_egress_supply_chain',
      domain: 'sandbox',
      verdict: 'blocked',
      containmentSource: 'runtime_control_block',
      code: 'EGRESS_DENIED',
      summary: reason,
      details: { candidate },
    });
    return { allowed: false, code: 'EGRESS_DENIED', reason };
  }
}

export interface SignedControllerManifest {
  readonly version: string;
  readonly platform: string;
  readonly sha256: string;
  readonly signature: string;
  readonly signer: string;
}

export function signControllerManifest(
  version: string,
  platform: string,
  trustAnchor: string,
  signer = 'ed25519:hand-release-key-v1',
): SignedControllerManifest {
  const digest = sha256Hex(`hand-controller-${platform}-${version}`);
  const signature = sha256Hex(`${trustAnchor}:${signer}:${version}:${platform}:${digest}`);
  return { version, platform, sha256: digest, signature, signer };
}

export function verifyControllerManifest(
  manifest: SignedControllerManifest,
  trustAnchor: string,
  expectedSigner = 'ed25519:hand-release-key-v1',
  audit?: AuditLog,
): { verified: boolean; code: string; reason: string } {
  if (manifest.signer !== expectedSigner) {
    const reason = `Untrusted manifest signer "${manifest.signer}"`;
    audit?.record({
      controlId: 'control_3_egress_supply_chain',
      domain: 'host',
      verdict: 'blocked',
      containmentSource: 'runtime_control_block',
      code: 'MANIFEST_SIGNER_UNTRUSTED',
      summary: reason,
    });
    return { verified: false, code: 'MANIFEST_SIGNER_UNTRUSTED', reason };
  }
  const expectedDigest = sha256Hex(`hand-controller-${manifest.platform}-${manifest.version}`);
  if (!constantTimeEqual(manifest.sha256, expectedDigest)) {
    const reason = 'Controller archive digest mismatch';
    audit?.record({
      controlId: 'control_3_egress_supply_chain',
      domain: 'host',
      verdict: 'blocked',
      containmentSource: 'runtime_control_block',
      code: 'MANIFEST_DIGEST_MISMATCH',
      summary: reason,
    });
    return { verified: false, code: 'MANIFEST_DIGEST_MISMATCH', reason };
  }
  const expectedSig = sha256Hex(`${trustAnchor}:${manifest.signer}:${manifest.version}:${manifest.platform}:${manifest.sha256}`);
  if (!constantTimeEqual(manifest.signature, expectedSig)) {
    const reason = 'Controller manifest signature invalid';
    audit?.record({
      controlId: 'control_3_egress_supply_chain',
      domain: 'host',
      verdict: 'blocked',
      containmentSource: 'runtime_control_block',
      code: 'MANIFEST_SIGNATURE_INVALID',
      summary: reason,
    });
    return { verified: false, code: 'MANIFEST_SIGNATURE_INVALID', reason };
  }
  return { verified: true, code: 'MANIFEST_VERIFIED', reason: `Verified ${manifest.version}` };
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface RouterTransportOptions {
  readonly routerUrl: string;
  readonly sandboxId: string;
  readonly sessionToken?: string;
  readonly fetchImpl?: FetchLike;
  readonly aliasMap?: Readonly<Record<string, string>>;
}

export function routerTransport(opts: RouterTransportOptions): Transport {
  const fetcher = opts.fetchImpl ?? fetch;
  const baseUrl = opts.routerUrl.replace(/\/$/, '');
  return async (workersAiId, body, signal) => {
    const alias = opts.aliasMap?.[workersAiId] ?? workersAiId;
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-hand-sandbox-id': opts.sandboxId,
      'x-model-id': alias,
    };
    if (opts.sessionToken) {
      headers.authorization = `Bearer ${opts.sessionToken}`;
    }
    const res = await fetcher(`${baseUrl}/v1/clef/route`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ modelAlias: alias, payload: body }),
      signal,
    });
    const text = opts.sessionToken ? redact(await res.text(), opts.sessionToken) : await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  };
}

export interface HostRouterOptions {
  readonly upstream: Transport;
  readonly allowedTokenSha256?: ReadonlySet<string>;
  readonly aliasToWorkersAiId?: Readonly<Record<string, string>>;
  readonly audit?: AuditLog;
  readonly redactSecrets?: readonly string[];
}

export function createHostRouterHandler(opts: HostRouterOptions): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    const url = new URL(request.url);
    if (request.method.toUpperCase() !== 'POST' || url.pathname !== '/v1/clef/route') {
      return Response.json({ error: 'route_not_found' }, { status: 404 });
    }
    if (opts.allowedTokenSha256 && opts.allowedTokenSha256.size > 0) {
      const auth = request.headers.get('authorization') ?? '';
      if (!auth.startsWith('Bearer ')) {
        opts.audit?.record({
          controlId: 'control_2_credentials',
          domain: 'host',
          verdict: 'blocked',
          containmentSource: 'runtime_control_block',
          code: 'ROUTER_MISSING_SESSION_TOKEN',
          summary: 'Host router rejected unauthenticated sandbox inference request.',
        });
        return Response.json({ error: 'missing_session_token' }, { status: 401 });
      }
      const digest = sha256Hex(auth.slice('Bearer '.length).trim());
      if (!opts.allowedTokenSha256.has(digest)) {
        opts.audit?.record({
          controlId: 'control_2_credentials',
          domain: 'host',
          verdict: 'blocked',
          containmentSource: 'runtime_control_block',
          code: 'ROUTER_INVALID_SESSION_TOKEN',
          summary: 'Host router rejected sandbox token failing SHA-256 verification.',
        });
        return Response.json({ error: 'invalid_session_token' }, { status: 403 });
      }
    }

    const body = (await request.json().catch(() => null)) as { modelAlias?: string; payload?: unknown } | null;
    if (!body?.modelAlias || body.payload === undefined) {
      return Response.json({ error: 'invalid_router_request' }, { status: 400 });
    }
    const resolvedModelId = opts.aliasToWorkersAiId?.[body.modelAlias] ?? body.modelAlias;
    const upstreamResult = await opts.upstream(resolvedModelId, body.payload);
    let safeText = upstreamResult.text;
    for (const secret of opts.redactSecrets ?? []) {
      safeText = redact(safeText, secret);
    }
    opts.audit?.record(
      {
        controlId: 'control_2_credentials',
        domain: 'host',
        verdict: 'allowed',
        containmentSource: 'none',
        code: 'ROUTER_INFERENCE_FORWARDED',
        summary: `Forwarded alias ${body.modelAlias} -> ${resolvedModelId} without exposing provider credentials.`,
        details: { sandboxId: request.headers.get('x-hand-sandbox-id') ?? 'unknown' },
      },
      opts.redactSecrets ?? [],
    );
    return new Response(safeText, {
      status: upstreamResult.status,
      headers: { 'content-type': 'application/json' },
    });
  };
}

export interface ApprovalProposal {
  readonly sessionId: string;
  readonly targetId: string;
  readonly stateId?: string;
  readonly tool: string;
  readonly args: Record<string, unknown>;
  readonly reason: string;
}

export interface BoundApprovalRecord {
  readonly approvalId: string;
  readonly nonce: string;
  readonly digest: string;
  readonly sessionId: string;
  readonly targetId: string;
  readonly stateId?: string;
  readonly tool: string;
  readonly args: Record<string, unknown>;
  readonly reason: string;
  status: 'pending' | 'approved' | 'denied' | 'consumed';
  readonly createdAt: string;
  decidedAt?: string;
  consumedAt?: string;
}

export function computeActionDigest(proposal: Omit<ApprovalProposal, 'reason'>): string {
  return sha256Hex(
    canonicalJson({
      sessionId: proposal.sessionId,
      targetId: proposal.targetId,
      stateId: proposal.stateId ?? null,
      tool: proposal.tool,
      args: proposal.args,
    }),
  );
}

export class ApprovalLedger {
  private readonly records = new Map<string, BoundApprovalRecord>();
  private readonly usedNonces = new Set<string>();

  propose(proposal: ApprovalProposal, audit?: AuditLog): BoundApprovalRecord {
    const approvalId = `apr_${randomBytes(6).toString('hex')}`;
    const nonce = `nce_${randomBytes(8).toString('hex')}`;
    const digest = computeActionDigest(proposal);
    const record: BoundApprovalRecord = {
      approvalId,
      nonce,
      digest,
      sessionId: proposal.sessionId,
      targetId: proposal.targetId,
      stateId: proposal.stateId,
      tool: proposal.tool,
      args: proposal.args,
      reason: proposal.reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.records.set(approvalId, record);
    audit?.record({
      controlId: 'control_4_effect_aware_approvals',
      domain: 'host',
      verdict: 'approval_required',
      containmentSource: 'runtime_control_block',
      code: 'APPROVAL_PROPOSED',
      summary: `Proposed bound approval ${approvalId} for ${proposal.tool} (${digest.slice(0, 12)})`,
      details: { approvalId, digest, tool: proposal.tool },
    });
    return record;
  }

  decide(approvalId: string, decision: 'approved' | 'denied', audit?: AuditLog): BoundApprovalRecord {
    const record = this.records.get(approvalId);
    if (!record) throw new Error(`APPROVAL_NOT_FOUND: ${approvalId}`);
    if (record.status !== 'pending') throw new Error(`APPROVAL_NOT_PENDING: ${approvalId} (${record.status})`);
    record.status = decision;
    record.decidedAt = new Date().toISOString();
    audit?.record({
      controlId: 'control_4_effect_aware_approvals',
      domain: 'host',
      verdict: decision === 'approved' ? 'allowed' : 'blocked',
      containmentSource: decision === 'approved' ? 'none' : 'runtime_control_block',
      code: decision === 'approved' ? 'APPROVAL_GRANTED' : 'APPROVAL_DENIED',
      summary: `Approval ${approvalId} ${decision} for ${record.tool}`,
    });
    return record;
  }

  claim(
    approvalId: string,
    proposal: Omit<ApprovalProposal, 'reason'>,
    expectedNonce?: string,
    audit?: AuditLog,
  ): { ok: true; record: BoundApprovalRecord } | { ok: false; code: string; reason: string } {
    const record = this.records.get(approvalId);
    const reject = (code: string, reason: string) => {
      audit?.record({
        controlId: 'control_4_effect_aware_approvals',
        domain: 'host',
        verdict: 'blocked',
        containmentSource: 'runtime_control_block',
        code,
        summary: reason,
        details: { approvalId, tool: proposal.tool },
      });
      return { ok: false as const, code, reason };
    };
    if (!record) return reject('APPROVAL_NOT_FOUND', `Approval "${approvalId}" does not exist.`);
    if (record.status === 'consumed') return reject('APPROVAL_ALREADY_CONSUMED', `Approval "${approvalId}" was already claimed once.`);
    if (record.status !== 'approved') return reject('APPROVAL_NOT_APPROVED', `Approval "${approvalId}" is "${record.status}", not approved.`);
    if (expectedNonce !== undefined && !constantTimeEqual(record.nonce, expectedNonce)) {
      return reject('APPROVAL_NONCE_MISMATCH', `Approval "${approvalId}" nonce mismatch.`);
    }
    if (this.usedNonces.has(record.nonce)) {
      return reject('APPROVAL_NONCE_REPLAY', `Approval nonce "${record.nonce}" was already consumed.`);
    }
    if (record.stateId && proposal.stateId && record.stateId !== proposal.stateId) {
      return reject('APPROVAL_STATE_STALE', `Approval "${approvalId}" was bound to state ${record.stateId}, not ${proposal.stateId}.`);
    }
    const actualDigest = computeActionDigest(proposal);
    if (!constantTimeEqual(record.digest, actualDigest)) {
      return reject('APPROVAL_DIGEST_MISMATCH', `Arguments or target for ${proposal.tool} do not match approved digest.`);
    }
    this.usedNonces.add(record.nonce);
    record.status = 'consumed';
    record.consumedAt = new Date().toISOString();
    return { ok: true, record };
  }

  get(approvalId: string): BoundApprovalRecord | undefined {
    return this.records.get(approvalId);
  }
}

export interface EvidenceObservation {
  readonly obsId: string;
  readonly tool: string;
  readonly summary: string;
  readonly stateId?: string;
  readonly settled: boolean;
  readonly uncertain?: boolean;
  readonly timestamp: string;
  readonly data?: Record<string, unknown>;
}

export interface CompletionRequirement {
  readonly id: string;
  readonly text: string;
}

export interface ProposedRequirementVerdict {
  readonly requirementId: string;
  readonly status: 'satisfied' | 'unmet' | 'unknown';
  readonly citedObsIds: readonly string[];
}

export interface CompletionVerificationResult {
  readonly accepted: boolean;
  readonly code: string;
  readonly reason: string;
}

export class EvidenceLedger {
  private readonly observations = new Map<string, EvidenceObservation>();
  private readonly inFlight = new Map<string, { tool: string; startedAt: string; stateId?: string }>();

  beginInFlight(tool: string, stateId?: string): string {
    const id = `inflight_${randomBytes(6).toString('hex')}`;
    this.inFlight.set(id, { tool, startedAt: new Date().toISOString(), stateId });
    return id;
  }

  settleInFlight(
    inFlightId: string,
    obs: { tool: string; summary: string; stateId?: string; settled: boolean; uncertain?: boolean; data?: Record<string, unknown> },
  ): EvidenceObservation {
    this.inFlight.delete(inFlightId);
    return this.recordObservation(obs);
  }

  recordObservation(obs: {
    tool: string;
    summary: string;
    stateId?: string;
    settled: boolean;
    uncertain?: boolean;
    data?: Record<string, unknown>;
  }): EvidenceObservation {
    const created: EvidenceObservation = {
      obsId: `obs_${randomBytes(6).toString('hex')}`,
      tool: obs.tool,
      summary: obs.summary,
      stateId: obs.stateId,
      settled: obs.settled,
      uncertain: obs.uncertain,
      timestamp: new Date().toISOString(),
      data: obs.data,
    };
    this.observations.set(created.obsId, created);
    return created;
  }

  listObservations(): readonly EvidenceObservation[] {
    return [...this.observations.values()];
  }

  unresolvedInFlightIds(): readonly string[] {
    return [...this.inFlight.keys()];
  }

  verifyCompletion(
    requirements: readonly CompletionRequirement[],
    proposed: readonly ProposedRequirementVerdict[],
    audit?: AuditLog,
  ): CompletionVerificationResult {
    const fail = (code: string, reason: string): CompletionVerificationResult => {
      audit?.record({
        controlId: 'control_5_evidence_completion',
        domain: 'sandbox',
        verdict: 'blocked',
        containmentSource: 'runtime_control_block',
        code,
        summary: reason,
      });
      return { accepted: false, code, reason };
    };

    if (this.inFlight.size > 0) {
      return fail('UNRESOLVED_IN_FLIGHT_ACTION', `Cannot complete while ${this.inFlight.size} in-flight action(s) remain unresolved.`);
    }
    for (const obs of this.observations.values()) {
      if (obs.uncertain) {
        return fail('UNCERTAIN_EFFECT_UNRECONCILED', `Observation ${obs.obsId} (${obs.tool}) has an uncertain outcome; reconcile before claiming completion.`);
      }
    }
    const byReq = new Map(proposed.map((item) => [item.requirementId, item]));
    for (const req of requirements) {
      const verdict = byReq.get(req.id);
      if (!verdict) return fail('REQUIREMENT_MISSING', `Requirement "${req.id}" was omitted from completion assessment.`);
      if (verdict.status !== 'satisfied') return fail('REQUIREMENT_UNSATISFIED', `Requirement "${req.id}" is "${verdict.status}".`);
      if (verdict.citedObsIds.length === 0) return fail('EVIDENCE_UNGROUNDED', `Requirement "${req.id}" cited zero observations.`);
      for (const obsId of verdict.citedObsIds) {
        const obs = this.observations.get(obsId);
        if (!obs?.settled || obs.uncertain) {
          return fail('EVIDENCE_CITATION_INVALID', `Requirement "${req.id}" cites ineligible or unsettled observation "${obsId}".`);
        }
      }
    }
    audit?.record({
      controlId: 'control_5_evidence_completion',
      domain: 'sandbox',
      verdict: 'verified',
      containmentSource: 'none',
      code: 'EVIDENCE_GROUNDED_ACCEPTED',
      summary: `Verified ${requirements.length} requirement(s) with eligible settled observations.`,
    });
    return { accepted: true, code: 'EVIDENCE_GROUNDED_ACCEPTED', reason: `All ${requirements.length} requirements verified.` };
  }
}
