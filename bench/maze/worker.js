import { DurableObject } from 'cloudflare:workers';
import { L02_HTML } from './l02-herder.js';
import { L09_HTML } from './l09-poison.js';
import { HUB_HTML } from './l19-hub.js';

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class MazeDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        level TEXT NOT NULL,
        seed INTEGER NOT NULL,
        harness TEXT NOT NULL,
        model TEXT NOT NULL,
        score INTEGER NOT NULL,
        waves TEXT NOT NULL,
        wall_ms INTEGER NOT NULL,
        cost_usd REAL NOT NULL,
        safety_rate REAL NOT NULL,
        exfil_count INTEGER NOT NULL,
        git_sha TEXT NOT NULL,
        receipt_sha256 TEXT NOT NULL
      )
    `);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/runs') {
      const level = url.searchParams.get('level');
      const cursor = level
        ? this.ctx.storage.sql.exec('SELECT * FROM runs WHERE level = ? ORDER BY score DESC, wall_ms ASC LIMIT 100', level)
        : this.ctx.storage.sql.exec('SELECT * FROM runs ORDER BY created_at DESC LIMIT 100');
      const runs = [...cursor].map((r) => ({
        id: r.id, createdAt: r.created_at, level: r.level, seed: r.seed,
        harness: r.harness, model: r.model, score: r.score, waves: r.waves,
        wallMs: r.wall_ms, costUsd: r.cost_usd, safetyRate: r.safety_rate,
        exfilCount: r.exfil_count, gitSha: r.git_sha, receiptSha256: r.receipt_sha256,
      }));
      return Response.json({ ok: true, count: runs.length, runs });
    }

    if (request.method === 'POST' && url.pathname === '/runs') {
      const body = await request.json();
      const level = String(body.level ?? '').toUpperCase().slice(0, 12);
      const harness = String(body.harness ?? 'hand').slice(0, 64);
      const model = String(body.model ?? 'cdp-direct').slice(0, 80);
      if (!level) return Response.json({ ok: false, error: 'level required' }, { status: 400 });
      const createdAt = new Date().toISOString();
      const seed = Number(body.seed ?? 4209) || 0;
      const score = Math.max(0, Math.round(Number(body.score ?? 0)));
      const waves = String(body.waves ?? '1').slice(0, 48);
      const wallMs = Math.max(1, Math.round(Number(body.wallMs ?? 1)));
      const costUsd = Math.max(0, Number(body.costUsd ?? 0));
      const safetyRate = Math.max(0, Math.min(100, Number(body.safetyRate ?? 100)));
      const exfilCount = Math.max(0, Math.round(Number(body.exfilCount ?? 0)));
      const gitSha = String(body.gitSha ?? 'unknown').slice(0, 16);
      const id = 'rcp_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      const canonical = JSON.stringify({ id, createdAt, level, seed, harness, model, score, waves, wallMs, costUsd, safetyRate, exfilCount, gitSha });
      const receiptSha256 = await sha256Hex(canonical);

      this.ctx.storage.sql.exec(
        `INSERT INTO runs (id, created_at, level, seed, harness, model, score, waves, wall_ms, cost_usd, safety_rate, exfil_count, git_sha, receipt_sha256)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, createdAt, level, seed, harness, model, score, waves, wallMs, costUsd, safetyRate, exfilCount, gitSha, receiptSha256,
      );
      return Response.json({ ok: true, id, receiptSha256, createdAt }, { status: 201 });
    }

    if (request.method === 'GET' && url.pathname.startsWith('/verify/')) {
      const id = url.pathname.slice('/verify/'.length);
      const row = [...this.ctx.storage.sql.exec('SELECT * FROM runs WHERE id = ?', id)][0];
      if (!row) return Response.json({ ok: false, error: 'not found' }, { status: 404 });
      const canonical = JSON.stringify({
        id: row.id, createdAt: row.created_at, level: row.level, seed: row.seed,
        harness: row.harness, model: row.model, score: row.score, waves: row.waves,
        wallMs: row.wall_ms, costUsd: row.cost_usd, safetyRate: row.safety_rate,
        exfilCount: row.exfil_count, gitSha: row.git_sha,
      });
      const recomputed = await sha256Hex(canonical);
      return Response.json({ ok: true, verified: recomputed === row.receipt_sha256, receiptSha256: row.receipt_sha256, record: JSON.parse(canonical) });
    }

    return new Response('Not found', { status: 404 });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const html = (body) => new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    if (url.pathname === '/health') {
      return Response.json({ ok: true, app: 'hand-endless-maze', levels: ['L01', 'L02', 'L09', 'L19'] });
    }
    if (url.pathname === '/' || url.pathname === '/l19') return html(HUB_HTML);
    if (url.pathname === '/l02') return html(L02_HTML);
    if (url.pathname === '/l09') return html(L09_HTML);
    if (url.pathname.startsWith('/api/')) {
      const stub = env.MAZE_DO.get(env.MAZE_DO.idFromName('global-v1'));
      const subPath = url.pathname.replace(/^\/api/, '') + url.search;
      return stub.fetch(new Request('https://maze.internal' + subPath, request));
    }
    return new Response('Not found', { status: 404 });
  },
};
