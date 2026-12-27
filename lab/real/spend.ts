import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { CLEF_MODELS } from '../../src/clef.ts';
import { LLM_MODELS } from '../../src/llm.ts';
import { GRID_MODELS } from '../desk/models.ts';

/**
 * A hard stop on model spend. It wraps fetch, so it sees every paid request: the planner, hand's own
 * small models, and each retry of either. Before a request leaves, the most it could cost is set
 * aside; if that would pass the cap, the request is not sent and the run is stopped for good.
 * Costs go to a ledger file, so starting the run again carries on from the money already spent.
 */
export class BudgetStop extends Error {}

type Price = { usdIn: number; usdOut: number };
const PRICES = new Map<string, Price>([
  ...Object.values(CLEF_MODELS).map((m): [string, Price] => [m.workersAiId, { usdIn: m.usdPerMillionIn, usdOut: 0 }]),
  ...Object.values(LLM_MODELS).flatMap((m): [string, Price][] => ('workersAiId' in m ? [[m.workersAiId, { usdIn: m.usdIn, usdOut: m.usdOut }]] : [])),
  ...Object.values(GRID_MODELS).map((m): [string, Price] => [m.upstreamId, { usdIn: m.usdIn, usdOut: m.usdOut }]),
]);
const IMAGE = /data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g;
const IMAGE_TOKENS = 5000;
/** English and JSON run at three to four characters a token, so two is an upper bound on tokens. */
const CHARS_PER_TOKEN = 2;
const DEFAULT_MAX_OUTPUT = 8192;

const modelIn = (url: string, body: Record<string, any>): string | undefined =>
  url.match(/\/workers-ai\/(@cf\/[^?]+)$/)?.[1] ?? url.match(/\/ai\/run\/(@cf\/[^?]+)$/)?.[1] ?? url.match(/\/models\/([^:/?]+):generateContent/)?.[1] ?? (typeof body.model === 'string' ? body.model : undefined);

const usageIn = (json: any): { input: number; output: number } | undefined => {
  const root = json?.result ?? json;
  const google = root?.usageMetadata;
  if (google) return { input: google.promptTokenCount ?? 0, output: (google.candidatesTokenCount ?? 0) + (google.thoughtsTokenCount ?? 0) };
  const u = root?.usage;
  if (!u) return undefined;
  const input = u.prompt_tokens ?? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  return { input, output: u.completion_tokens ?? u.output_tokens ?? 0 };
};

/**
 * Read a results file that a restart may have cut off mid-line. The broken line is returned as undefined,
 * and the file is ended with a newline so the next record does not run into it.
 */
export function readLines<A>(path: string): (A | undefined)[] {
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8');
  if (text && !text.endsWith('\n')) appendFileSync(path, '\n');
  return text.split('\n').filter(Boolean).map((line) => {
    try {
      return JSON.parse(line) as A;
    } catch {
      return undefined;
    }
  });
}
/** What an unreadable ledger line is counted as: more than any single call has cost. */
const LOST_LINE_USD = 0.1;

export interface Meter {
  readonly fetch: typeof fetch;
  readonly spent: () => number;
  readonly stopped: () => boolean;
  readonly calls: () => number;
}

export function meter(inner: typeof fetch, capUsd: number, ledger: string): Meter {
  if (!(capUsd > 0)) throw new Error('a spend cap in dollars is required');
  let spent = readLines<{ usd: number }>(ledger).reduce((sum, line) => sum + (line?.usd ?? LOST_LINE_USD), 0);
  let held = 0;
  let calls = 0;
  let stopped = false;
  const metered = async (input: any, init?: any): Promise<Response> => {
    const url = String(input?.url ?? input);
    if ((init?.method ?? input?.method ?? 'GET').toUpperCase() !== 'POST') return inner(input, init);
    const raw = typeof init?.body === 'string' ? init.body : '';
    let body: Record<string, any> = {};
    try {
      body = JSON.parse(raw);
    } catch {
      // Not JSON, so no model is named below and the request is refused.
    }
    const model = modelIn(url, body);
    const price = model ? PRICES.get(model) : undefined;
    if (!price) throw new BudgetStop(`no known price for ${model ?? url.slice(0, 120)}, so it was not sent`);
    const images = raw.match(IMAGE)?.length ?? 0;
    const maxIn = raw.replace(IMAGE, '').length / CHARS_PER_TOKEN + images * IMAGE_TOKENS;
    const maxOut = body.max_tokens ?? body.max_output_tokens ?? body.generationConfig?.maxOutputTokens ?? DEFAULT_MAX_OUTPUT;
    const most = (maxIn * price.usdIn + maxOut * price.usdOut) / 1e6;
    if (stopped || spent + held + most > capUsd) {
      stopped = true;
      throw new BudgetStop(`spend stop: $${spent.toFixed(4)} spent, $${held.toFixed(4)} in flight, next call up to $${most.toFixed(4)}, cap $${capUsd}`);
    }
    held += most;
    // A request that dies without a usage report may still have been billed: count it in full.
    let usd = most;
    let status = 0;
    try {
      const res = await inner(input, init);
      status = res.status;
      const text = await res.text();
      let usage: ReturnType<typeof usageIn>;
      try {
        usage = usageIn(JSON.parse(text));
      } catch {
        usage = undefined;
      }
      if (usage) usd = (usage.input * price.usdIn + usage.output * price.usdOut) / 1e6;
      else if (status >= 400 && status < 500) usd = 0;
      return new Response(text, { status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } });
    } finally {
      held -= most;
      spent += usd;
      calls++;
      appendFileSync(ledger, `${JSON.stringify({ at: new Date().toISOString(), model, status, usd })}\n`);
    }
  };
  return { fetch: metered as typeof fetch, spent: () => spent, stopped: () => stopped, calls: () => calls };
}
