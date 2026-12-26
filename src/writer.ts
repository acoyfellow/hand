import { Effect } from 'effect';
import type { ClairicAnswer } from './clairic.ts';
import { ask, type ClefError, type ClefModel, type Transport } from './clef.ts';
import { chat, firstJson, LlmError, type LlmModel, type Msg } from './llm.ts';

export interface WriterField {
  readonly key: string;
  readonly label: string;
  readonly role: string;
}

export interface WriterRequest {
  readonly task: string;
  readonly fields: readonly WriterField[];
}

export interface WriterResult {
  readonly values: Readonly<Record<string, string | null>>;
  readonly costUsd: number;
  readonly ms: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export type Writer = (request: WriterRequest) => Effect.Effect<WriterResult, LlmError>;

export const WRITER_PROMPTS = {
  plain:
    'You write the exact text to type into form fields so a user task gets done. Reply with only a JSON object mapping each field key to the final text, or null when the task does not involve that field.',
  normalize:
    'You write the exact text to type into form fields so a user task gets done. Reply with only a JSON object mapping each field key to the final text, or null when the task does not involve that field. Normalize values to how they should appear: an email address, not a spelled-out description; a composed message, not a description of one.',
} as const;
export type WriterPrompt = keyof typeof WRITER_PROMPTS;

const fieldLines = (fields: readonly WriterField[]) => fields.map((f) => `${f.key}: ${f.role} "${f.label}"`).join('\n');

export function parseWriterValues(text: string, fields: readonly WriterField[]): Record<string, string | null> {
  const answers = (firstJson(text) ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    fields.map((f) => {
      const value = answers[f.key];
      return [f.key, typeof value === 'string' && value.trim() ? value : null];
    }),
  );
}

// Some models think before they answer, even when asked not to, and thinking counts against the limit.
const WRITER_TOKENS = [400, 2000] as const;

/** Clairic is sure the field is needed but not sure which text it wants. A right value left at most 0.08 in our runs. */
export const UNSURE_TEXT = 0.1;
export const unsureOfText = (answer: Pick<ClairicAnswer, 'confidence' | 'pNull'>): boolean => 1 - answer.confidence - answer.pNull > UNSURE_TEXT;

export function llmWriter(transport: Transport, model: LlmModel, opts: { thinking?: boolean; prompt?: WriterPrompt } = {}): Writer {
  return (request) =>
    Effect.gen(function* () {
      const messages: Msg[] = [
        { role: 'system', content: WRITER_PROMPTS[opts.prompt ?? 'plain'] },
        { role: 'user', content: `Task: ${request.task}\nFields on screen:\n${fieldLines(request.fields)}` },
      ];
      const spent = { costUsd: 0, ms: 0, inputTokens: 0, outputTokens: 0 };
      for (const maxTokens of WRITER_TOKENS) {
        const res = yield* chat(transport, model, messages, { maxTokens, thinking: opts.thinking ?? false });
        spent.costUsd += res.costUsd;
        spent.ms += res.ms;
        spent.inputTokens += res.inputTokens;
        spent.outputTokens += res.outputTokens;
        // A reply cut off before its JSON is not "no text needed".
        if (firstJson(res.text) || !res.truncated) return { values: parseWriterValues(res.text, request.fields), ...spent };
      }
      return yield* Effect.fail(new LlmError({ status: 200, reason: `the writer ran out of tokens (${WRITER_TOKENS.at(-1)}) before it answered` }));
    });
}

export interface Involvement {
  readonly keys: ReadonlySet<string>;
  readonly costUsd: number;
  readonly ms: number;
}
export type FieldInvolvement = (request: WriterRequest) => Effect.Effect<Involvement, LlmError | ClefError>;

export const NEEDS_NEW_TEXT =
  'Does completing `task` require typing text that does not appear word for word in the task, such as a composed message, a reformatted address, or words combined from several parts?';

export function clefInvolvement(transport: Transport, model: ClefModel = 'clef', tau = 0.5): FieldInvolvement {
  return (request) =>
    ask(transport, { model, state: { task: request.task }, questions: { generate: { type: 'noul', instructions: NEEDS_NEW_TEXT } } }).pipe(
      Effect.map((res) => {
        const answer = res.answers.generate;
        const needsNewText = answer?.type === 'noul' && answer.p >= tau;
        return { keys: new Set(needsNewText ? request.fields.map((f) => f.key) : []), costUsd: res.costUsd, ms: res.ms };
      }),
    );
}

export function fallbackWriter(
  primary: Writer,
  backup: Writer,
  involved: FieldInvolvement,
): (request: WriterRequest) => Effect.Effect<WriterResult & { readonly fellBack: readonly string[] }, LlmError | ClefError> {
  return (request) =>
    Effect.gen(function* () {
      const first = yield* primary(request);
      const blanks = request.fields.filter((f) => first.values[f.key] === null);
      if (!blanks.length) return { ...first, fellBack: [] };
      const needed = yield* involved({ task: request.task, fields: blanks });
      const checked = { ...first, costUsd: first.costUsd + needed.costUsd, ms: first.ms + needed.ms };
      const missing = blanks.filter((f) => needed.keys.has(f.key));
      if (!missing.length) return { ...checked, fellBack: [] };
      const second = yield* backup({ task: request.task, fields: missing });
      return {
        values: { ...first.values, ...Object.fromEntries(missing.map((f) => [f.key, second.values[f.key] ?? null])) },
        costUsd: checked.costUsd + second.costUsd,
        ms: checked.ms + second.ms,
        inputTokens: first.inputTokens + second.inputTokens,
        outputTokens: first.outputTokens + second.outputTokens,
        fellBack: missing.map((f) => f.key),
      };
    });
}

export function writerFromSpec(transport: Transport, spec: string, opts: { thinking?: boolean; prompt?: WriterPrompt } = {}) {
  const [primary, backup] = spec.split('>') as [LlmModel, LlmModel | undefined];
  const first = llmWriter(transport, primary, opts);
  if (!backup) return (request: WriterRequest) => first(request).pipe(Effect.map((res) => ({ ...res, fellBack: [] as readonly string[] })));
  return fallbackWriter(first, llmWriter(transport, backup, opts), clefInvolvement(transport));
}
