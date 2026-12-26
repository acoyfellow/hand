import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { transport } from '../../bench/lib.ts';
import { toAnthropicMessages } from '../../src/anthropic.ts';
import type { Msg, Tool, ToolCall } from '../../src/llm.ts';

export type Route = 'anthropic' | 'openai' | 'google' | 'workers-ai';

export interface GridModel {
  readonly id: string;
  readonly route: Route;
  readonly upstreamId: string;
  readonly usdIn: number;
  readonly usdOut: number;
  readonly thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
}

export const GRID_MODELS: Record<string, GridModel> = {
  'claude-opus-5-6': { id: 'claude-opus-5-6', route: 'anthropic', upstreamId: 'claude-opus-5-6', usdIn: 5, usdOut: 25 },
  'claude-opus-5-5': { id: 'claude-opus-5-5', route: 'anthropic', upstreamId: 'claude-opus-5-5', usdIn: 5, usdOut: 25 },
  'claude-sonnet-5-5': { id: 'claude-sonnet-5-5', route: 'anthropic', upstreamId: 'claude-sonnet-5-5', usdIn: 3, usdOut: 15 },
  'claude-sonnet-4-6': { id: 'claude-sonnet-4-6', route: 'anthropic', upstreamId: 'claude-sonnet-4-6', usdIn: 3, usdOut: 15 },
  'gpt-6.3-astra': { id: 'gpt-6.3-astra', route: 'openai', upstreamId: 'gpt-6.3-astra', usdIn: 2.5, usdOut: 15 },
  'gpt-6.2-astra': { id: 'gpt-6.2-astra', route: 'openai', upstreamId: 'gpt-6.2-astra', usdIn: 2.5, usdOut: 15 },
  'gpt-6.2-sol': { id: 'gpt-6.2-sol', route: 'openai', upstreamId: 'gpt-6.2-sol', usdIn: 1.5, usdOut: 10 },
  'gpt-6.1-sol': { id: 'gpt-6.1-sol', route: 'openai', upstreamId: 'gpt-6.1-sol', usdIn: 1.25, usdOut: 10 },
  'gpt-6-luna': { id: 'gpt-6-luna', route: 'openai', upstreamId: 'gpt-6-luna', usdIn: 0.4, usdOut: 2 },
  'gemini-4-hydrogen': { id: 'gemini-4-hydrogen', route: 'google', upstreamId: 'gemini-4-hydrogen', usdIn: 0.15, usdOut: 0.6, thinkingLevel: 'LOW' },
  'gemini-4-neon': { id: 'gemini-4-neon', route: 'google', upstreamId: 'gemini-4-neon', usdIn: 0.5, usdOut: 3, thinkingLevel: 'LOW' },
  'gemini-4-argon': { id: 'gemini-4-argon', route: 'google', upstreamId: 'gemini-4-argon', usdIn: 1.25, usdOut: 10, thinkingLevel: 'LOW' },
  'gemini-4-carbon': { id: 'gemini-4-carbon', route: 'google', upstreamId: 'gemini-4-carbon', usdIn: 2.5, usdOut: 15, thinkingLevel: 'LOW' },
  'glm-5.3': { id: 'glm-5.3', route: 'workers-ai', upstreamId: '@cf/zai-org/glm-5.3', usdIn: 1.4, usdOut: 4.4 },
  'glm-5.3-flash': { id: 'glm-5.3-flash', route: 'workers-ai', upstreamId: '@cf/zai-org/glm-5.3-flash', usdIn: 0.15, usdOut: 0.5 },
  'deepseek-v4.1-flash': { id: 'deepseek-v4.1-flash', route: 'workers-ai', upstreamId: '@cf/deepseek-ai/deepseek-v4.1-flash-1214', usdIn: 0.3, usdOut: 1.2 },
  'deepseek-v4-pro': { id: 'deepseek-v4-pro', route: 'workers-ai', upstreamId: '@cf/deepseek-ai/deepseek-v4-pro', usdIn: 1.74, usdOut: 3.48 },
  'kimi-k3.1-pro': { id: 'kimi-k3.1-pro', route: 'workers-ai', upstreamId: '@cf/moonshotai/kimi-k3.1-pro', usdIn: 3, usdOut: 15 },
  'kimi-k3': { id: 'kimi-k3', route: 'workers-ai', upstreamId: '@cf/moonshotai/kimi-k3', usdIn: 3, usdOut: 15 },
  'gemma-4-26b': { id: 'gemma-4-26b', route: 'workers-ai', upstreamId: '@cf/google/gemma-4-26b-a4b-it', usdIn: 0.2, usdOut: 0.8 },
  'kimi-k2.6': { id: 'kimi-k2.6', route: 'workers-ai', upstreamId: '@cf/moonshotai/kimi-k2.6', usdIn: 0.95, usdOut: 4 },
};

export type TaggedToolCall = ToolCall & { readonly thoughtSignature?: string };

export interface PlannerReply {
  readonly text: string;
  readonly toolCalls: TaggedToolCall[];
  readonly usd: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export class ModelUnavailable extends Error {}

const PROXY_KEY = 'harness-proxy-local';
const MAX_TOKENS = 1500;

interface GatewayAuth {
  readonly baseUrl: string;
  readonly token?: string;
  readonly isLocalProxy: boolean;
}

function readPiAuthToken(provider: string): string | undefined {
  try {
    const auth = JSON.parse(readFileSync(join(homedir(), '.pi', 'agent', 'auth.json'), 'utf8')) as Record<string, { access?: string; key?: string }>;
    return auth[provider]?.access ?? auth[provider]?.key;
  } catch {
    return undefined;
  }
}

function gatewayAuth(): GatewayAuth {
  const gateway = process.env.HAND_MODEL_GATEWAY;
  if (gateway) {
    const provider = process.env.HAND_PI_AUTH_PROVIDER;
    const token = process.env.HAND_MODEL_GATEWAY_TOKEN ?? (provider ? readPiAuthToken(provider) : undefined);
    return { baseUrl: gateway.replace(/\/+$/, ''), token, isLocalProxy: false };
  }
  const proxy = (process.env.DESK_MODEL_PROXY ?? 'http://127.0.0.1:49449').replace(/\/+$/, '');
  return { baseUrl: proxy, isLocalProxy: true };
}

function gatewayHeaders(auth: GatewayAuth, extra: Record<string, string> = {}): Record<string, string> {
  if (auth.isLocalProxy) return extra;
  return {
    ...(auth.token ? { 'cf-access-token': auth.token } : {}),
    'X-Requested-With': 'xmlhttprequest',
    ...extra,
  };
}

const price = (model: GridModel, input: number, output: number) => (input * model.usdIn + output * model.usdOut) / 1_000_000;

const postJson = async (url: string, headers: Record<string, string>, body: unknown) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  if (res.status === 403 || res.status === 404) throw new ModelUnavailable(`${res.status}: ${text.slice(0, 200)}`);
  if (res.status !== 200) throw new Error(`${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as Record<string, any>;
};

const withRetry = async <A>(attempt: () => Promise<A>): Promise<A> => {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (error) {
      if (error instanceof ModelUnavailable || tries >= 4) throw error;
      await Bun.sleep(1000 * 2 ** tries);
    }
  }
};

const anthropic = async (model: GridModel, messages: Msg[], tools: Tool[]): Promise<PlannerReply> => {
  const auth = gatewayAuth();
  const converted = toAnthropicMessages(messages);
  const headers = auth.isLocalProxy
    ? { 'x-api-key': PROXY_KEY, 'anthropic-version': '2023-06-01', 'cf-aig-skip-cache': 'true' }
    : gatewayHeaders(auth, { 'anthropic-version': '2023-06-01', 'cf-aig-skip-cache': 'true' });
  const json = await postJson(`${auth.baseUrl}/anthropic/v1/messages`, headers, {
    model: model.upstreamId,
    max_tokens: MAX_TOKENS,
    system: converted.system,
    messages: converted.messages,
    ...(tools.length ? { tools: tools.map((tool) => ({ name: tool.function.name, description: tool.function.description, input_schema: tool.function.parameters })) } : {}),
  });
  const blocks = (json.content ?? []) as { type: string; text?: string; id?: string; name?: string; input?: unknown }[];
  const usage = json.usage ?? {};
  const inputTokens = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
  const outputTokens = usage.output_tokens ?? 0;
  return {
    text: blocks
      .filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('\n'),
    toolCalls: blocks
      .filter((block) => block.type === 'tool_use')
      .map((block) => ({ id: block.id ?? '', type: 'function', function: { name: block.name ?? '', arguments: JSON.stringify(block.input ?? {}) } })),
    usd: price(model, inputTokens, outputTokens),
    inputTokens,
    outputTokens,
  };
};

type ResponsesItem = Record<string, string>;

const responsesInput = (messages: Msg[]): ResponsesItem[] =>
  messages.flatMap((message): ResponsesItem[] => {
    const text = typeof message.content === 'string' ? message.content : message.content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
    if (message.role === 'system') return [];
    if (message.role === 'tool') return [{ type: 'function_call_output', call_id: message.tool_call_id ?? '', output: text }];
    if (message.role === 'assistant')
      return [
        ...(text ? [{ role: 'assistant', content: text }] : []),
        ...(message.tool_calls ?? []).map((call) => ({ type: 'function_call', call_id: call.id, name: call.function.name, arguments: call.function.arguments })),
      ];
    return [{ role: 'user', content: text }];
  });

const openai = async (model: GridModel, messages: Msg[], tools: Tool[]): Promise<PlannerReply> => {
  const auth = gatewayAuth();
  const instructions = messages
    .filter((message) => message.role === 'system')
    .map((message) => String(message.content))
    .join('\n\n');
  const url = auth.isLocalProxy ? `${auth.baseUrl}/v1/responses` : `${auth.baseUrl}/openai/responses`;
  const headers = auth.isLocalProxy ? { authorization: `Bearer ${PROXY_KEY}` } : gatewayHeaders(auth);
  const json = await postJson(url, headers, {
    model: model.upstreamId,
    reasoning: { effort: 'low' },
    max_output_tokens: MAX_TOKENS * 4,
    instructions,
    input: responsesInput(messages),
    ...(tools.length
      ? { tools: tools.map((tool) => ({ type: 'function', name: tool.function.name, description: tool.function.description, parameters: tool.function.parameters })) }
      : {}),
  });
  const output = (json.output ?? []) as { type: string; content?: { type: string; text?: string }[]; call_id?: string; name?: string; arguments?: string }[];
  const usage = json.usage ?? {};
  const inputTokens = usage.input_tokens ?? 0;
  const outputTokens = usage.output_tokens ?? 0;
  return {
    text: output
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? [])
      .map((part) => part.text ?? '')
      .join('\n'),
    toolCalls: output
      .filter((item) => item.type === 'function_call')
      .map((item) => ({ id: item.call_id ?? '', type: 'function', function: { name: item.name ?? '', arguments: item.arguments ?? '{}' } })),
    usd: price(model, inputTokens, outputTokens),
    inputTokens,
    outputTokens,
  };
};

const GEMINI_SCHEMA_KEYS = new Set(['type', 'description', 'properties', 'required', 'items', 'enum', 'nullable']);

function toGeminiSchema(schema: unknown): unknown {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  const src = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(src)) {
    if (!GEMINI_SCHEMA_KEYS.has(key)) continue;
    if (key === 'type' && typeof value === 'string') out[key] = value.toUpperCase();
    else if (key === 'properties' && value && typeof value === 'object') {
      out.properties = Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, toGeminiSchema(v)]));
    } else if (key === 'items') out.items = toGeminiSchema(value);
    else out[key] = value;
  }
  return out;
}

const google = async (model: GridModel, messages: Msg[], tools: Tool[]): Promise<PlannerReply> => {
  const auth = gatewayAuth();
  const systemText = messages
    .filter((message) => message.role === 'system')
    .map((message) => String(message.content))
    .join('\n\n');

  const callNameById = new Map<string, string>();
  const contents: { role: 'user' | 'model'; parts: Record<string, unknown>[] }[] = [];

  for (const message of messages) {
    if (message.role === 'system') continue;
    const text = typeof message.content === 'string' ? message.content : message.content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
    if (message.role === 'user') {
      contents.push({ role: 'user', parts: [{ text }] });
      continue;
    }
    if (message.role === 'assistant') {
      const parts: Record<string, unknown>[] = [];
      if (text) parts.push({ text });
      for (const call of (message.tool_calls ?? []) as TaggedToolCall[]) {
        callNameById.set(call.id, call.function.name);
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
        } catch {
          parsedArgs = {};
        }
        parts.push({
          functionCall: { name: call.function.name, args: parsedArgs },
          ...(call.thoughtSignature ? { thoughtSignature: call.thoughtSignature } : {}),
        });
      }
      if (parts.length) contents.push({ role: 'model', parts });
      continue;
    }
    if (message.role === 'tool') {
      const name = callNameById.get(message.tool_call_id ?? '') ?? 'tool';
      const part = { functionResponse: { name, response: { result: text } } };
      const prev = contents[contents.length - 1];
      if (prev && prev.role === 'user' && prev.parts.every((p) => 'functionResponse' in p)) prev.parts.push(part);
      else contents.push({ role: 'user', parts: [part] });
    }
  }

  const url = `${auth.baseUrl}/google-ai-studio/v1beta/models/${model.upstreamId}:generateContent`;
  const headers = gatewayHeaders(auth, auth.isLocalProxy ? { 'x-goog-api-key': PROXY_KEY } : {});
  const json = await postJson(url, headers, {
    ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
    contents,
    ...(tools.length
      ? {
          tools: [
            {
              functionDeclarations: tools.map((tool) => ({
                name: tool.function.name,
                description: tool.function.description,
                parameters: toGeminiSchema(tool.function.parameters),
              })),
            },
          ],
        }
      : {}),
    generationConfig: {
      temperature: 0,
      maxOutputTokens: MAX_TOKENS * 2,
      ...(model.thinkingLevel ? { thinkingConfig: { thinkingLevel: model.thinkingLevel } } : {}),
    },
  });

  const parts = (json.candidates?.[0]?.content?.parts ?? []) as {
    text?: string;
    thought?: boolean;
    thoughtSignature?: string;
    functionCall?: { name?: string; args?: Record<string, unknown>; id?: string };
  }[];
  const usage = json.usageMetadata ?? {};
  const inputTokens = usage.promptTokenCount ?? 0;
  const outputTokens = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  const textParts = parts.filter((part) => typeof part.text === 'string' && !part.thought).map((part) => part.text as string);
  const toolCalls: TaggedToolCall[] = parts
    .filter((part) => Boolean(part.functionCall?.name))
    .map((part, index) => ({
      id: part.functionCall?.id ?? `gcall_${Date.now()}_${index}`,
      type: 'function',
      function: {
        name: part.functionCall?.name ?? '',
        arguments: JSON.stringify(part.functionCall?.args ?? {}),
      },
      ...(part.thoughtSignature ? { thoughtSignature: part.thoughtSignature } : {}),
    }));

  return {
    text: textParts.join('\n'),
    toolCalls,
    usd: price(model, inputTokens, outputTokens),
    inputTokens,
    outputTokens,
  };
};

const workersAi = async (model: GridModel, messages: Msg[], tools: Tool[]): Promise<PlannerReply> => {
  const auth = gatewayAuth();
  if (!auth.isLocalProxy) {
    const json = await postJson(`${auth.baseUrl}/workers-ai/v1/chat/completions`, gatewayHeaders(auth), {
      model: model.upstreamId,
      messages,
      ...(tools.length ? { tools } : {}),
      ...(model.id === 'glm-5.3' ? { reasoning_effort: 'low' } : {}),
      max_tokens: MAX_TOKENS * 2,
      temperature: 0,
    });
    const message = json.choices?.[0]?.message ?? {};
    const rawCalls = (message.tool_calls ?? []) as { id?: string; name?: string; arguments?: unknown; function?: { name?: string; arguments?: unknown } }[];
    const usage = json.usage ?? {};
    const inputTokens = usage.prompt_tokens ?? 0;
    const outputTokens = usage.completion_tokens ?? 0;
    return {
      text: message.content ?? '',
      toolCalls: rawCalls.map((call, index) => {
        const args = call.function?.arguments ?? call.arguments ?? {};
        return {
          id: call.id ?? `call_${index}`,
          type: 'function',
          function: { name: call.function?.name ?? call.name ?? '', arguments: typeof args === 'string' ? args : JSON.stringify(args) },
        };
      }),
      usd: price(model, inputTokens, outputTokens),
      inputTokens,
      outputTokens,
    };
  }
  const res = await transport()(model.upstreamId, { messages, tools, max_tokens: MAX_TOKENS, temperature: 0 });
  if (res.status === 403 || res.status === 404) throw new ModelUnavailable(`${res.status}: ${res.text.slice(0, 200)}`);
  if (res.status !== 200) throw new Error(`${res.status}: ${res.text.slice(0, 300)}`);
  const root = ((res.json as { result?: unknown })?.result ?? res.json) as Record<string, any>;
  const message = root.choices?.[0]?.message ?? {};
  const rawCalls = (message.tool_calls ?? root.tool_calls ?? []) as { id?: string; name?: string; arguments?: unknown; function?: { name?: string; arguments?: unknown } }[];
  const usage = root.usage ?? {};
  const inputTokens = usage.prompt_tokens ?? 0;
  const outputTokens = usage.completion_tokens ?? 0;
  return {
    text: message.content ?? (typeof root.response === 'string' ? root.response : ''),
    toolCalls: rawCalls.map((call, index) => {
      const args = call.function?.arguments ?? call.arguments ?? {};
      return {
        id: call.id ?? `call_${index}`,
        type: 'function',
        function: { name: call.function?.name ?? call.name ?? '', arguments: typeof args === 'string' ? args : JSON.stringify(args) },
      };
    }),
    usd: price(model, inputTokens, outputTokens),
    inputTokens,
    outputTokens,
  };
};

const ROUTES: Record<Route, (model: GridModel, messages: Msg[], tools: Tool[]) => Promise<PlannerReply>> = {
  anthropic,
  openai,
  google,
  'workers-ai': workersAi,
};

export const plannerChat = (modelId: string, messages: Msg[], tools: Tool[]): Promise<PlannerReply> => {
  const model = GRID_MODELS[modelId];
  if (!model) throw new ModelUnavailable(`unknown grid model ${modelId}`);
  return withRetry(() => ROUTES[model.route](model, messages, tools));
};

export const probeModel = async (modelId: string): Promise<{ ok: true } | { ok: false; reason: string }> => {
  const ping: Tool = { type: 'function', function: { name: 'ping', description: 'Reply by calling this.', parameters: { type: 'object', properties: {}, required: [] } } };
  try {
    const reply = await plannerChat(modelId, [{ role: 'user', content: 'Call the ping tool.' }], [ping]);
    return reply.toolCalls.length ? { ok: true } : { ok: false, reason: `${modelId} answered without calling a tool: ${reply.text.slice(0, 120)}` };
  } catch (error) {
    return { ok: false, reason: `${modelId} unavailable: ${(error as Error).message.slice(0, 240)}` };
  }
};
