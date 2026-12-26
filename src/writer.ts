import { Effect } from 'effect';
import { type ClairicAnswer, type ClairicError, extract } from './clairic.ts';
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

export type FallbackResult = WriterResult & { readonly fellBack: readonly string[] };

export function fallbackWriter(
  primary: Writer,
  backup: Writer,
  involved: FieldInvolvement,
): (request: WriterRequest) => Effect.Effect<FallbackResult, LlmError | ClefError> {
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

/** Where a field's text came from. null text: leave the field alone. */
export interface FieldText {
  readonly text: string | null;
  readonly from: 'copied' | 'written' | 'none';
  /** What Clairic found in the task, and how unsure it was which text is right. */
  readonly found: string | null;
  readonly unsure: boolean;
}

export interface FieldTextResult {
  readonly fields: Readonly<Record<string, FieldText>>;
  readonly newText: number;
  readonly answers: Readonly<Record<string, ClairicAnswer>>;
  readonly written: FallbackResult | null;
  readonly usd: { readonly clef: number; readonly clairic: number; readonly writer: number };
}

/** The instructions Clairic gets for one text field. */
export const copyInstructions = (label: string): string =>
  `The user's task may require typing into the field labelled "${label}". Return the exact final text to type, normalized to how it should appear (for example an email address, not a spelled-out description), or null if the task does not involve this field.`;

export function needsNewText(transport: Transport, task: string, model: ClefModel = 'clef-2'): Effect.Effect<{ p: number; costUsd: number }, ClefError> {
  return ask(transport, {
    model,
    state: { task },
    questions: {
      generate: {
        type: 'noul',
        instructions: NEEDS_NEW_TEXT,
      },
    },
  }).pipe(Effect.map((res) => ({ p: res.answers.generate?.type === 'noul' ? res.answers.generate.p : 0, costUsd: res.costUsd })));
}

/**
 * The text a task wants in each field. Clairic copies it from the task. The writer is asked when the task
 * needs new text, or when Clairic doubts what it found; if the writer then has nothing, the doubtful text is dropped.
 * Pass `newText` to reuse the answer of `needsNewText` for a later screen of the same task.
 */
export function textForFields(
  transport: Transport,
  writer: (request: WriterRequest) => Effect.Effect<FallbackResult, LlmError | ClefError>,
  request: WriterRequest,
  opts: { model?: ClefModel; tau?: number; newText?: number } = {},
): Effect.Effect<FieldTextResult, LlmError | ClefError | ClairicError> {
  return Effect.gen(function* () {
    const gate = opts.newText === undefined ? yield* needsNewText(transport, request.task, opts.model) : { p: opts.newText, costUsd: 0 };
    if (!request.fields.length) return { fields: {}, newText: gate.p, answers: {}, written: null, usd: { clef: gate.costUsd, clairic: 0, writer: 0 } };
    const copied = yield* extract(
      transport,
      `Task: ${request.task}`,
      Object.fromEntries(request.fields.map((f) => [f.key, { type: 'text' as const, instructions: copyInstructions(f.label || f.role) }])),
    );
    const found = request.fields.map((field) => {
      const answer = copied.answers[field.key];
      const text = typeof answer?.value === 'string' && answer.value.trim() ? answer.value.trim() : null;
      return { field, text, unsure: text !== null && answer !== undefined && unsureOfText(answer) };
    });
    const toWrite = found.filter((f) => gate.p >= (opts.tau ?? 0.5) || f.unsure).map((f) => f.field);
    const written = toWrite.length ? yield* writer({ task: request.task, fields: toWrite }) : null;
    const fields = Object.fromEntries(
      found.map(({ field, text, unsure }): [string, FieldText] => {
        const fromWriter = written?.values[field.key] ?? null;
        if (fromWriter) return [field.key, { text: fromWriter, from: 'written', found: text, unsure }];
        if (text === null || unsure) return [field.key, { text: null, from: 'none', found: text, unsure }];
        return [field.key, { text, from: 'copied', found: text, unsure }];
      }),
    );
    return { fields, newText: gate.p, answers: copied.answers, written, usd: { clef: gate.costUsd, clairic: copied.costUsd, writer: written?.costUsd ?? 0 } };
  });
}
