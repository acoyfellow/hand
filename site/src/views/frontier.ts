import type { Html } from 'foldkit/html';
import type { FrontierGridData, FrontierGridRowData } from '../lab-data.ts';
import { SortableTable } from '../mounts.ts';
import { type H, rawSvg, scrollRegion } from './kit.ts';

const MODEL_COLORS: Record<string, string> = {
  'gemini-4-hydrogen': '#0EA5E9',
  'gemini-4-neon': '#2E9BF0',
  'gemini-4-argon': '#6366F1',
  'gpt-6.3-astra': '#16A34A',
  'claude-opus-5-5': '#D97757',
  'deepseek-v4.1-flash': '#EAB308',
  'glm-5.3': '#8B5CF6',
  'kimi-k3.1-pro': '#EC4899',
};

const COMPARE_TOOLS = ['playwright-mcp', 'agent-browser', 'hand', 'hand-stream'] as const;
const COMPARE_LABELS: Record<string, string> = {
  'playwright-mcp': 'Playwright MCP',
  'agent-browser': 'agent-browser',
  hand: 'hand (tools)',
  'hand-stream': 'hand (stream)',
};
const COMPARE_MODELS = ['glm-5.3', 'gpt-6.3-astra', 'gemini-4-neon', 'gemini-4-hydrogen'] as const;

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (usd: number) => (usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(3)}`);

const spread = (items: { key: string; y: number }[], gap: number) => {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1] as { y: number };
    const curr = sorted[i] as { y: number };
    if (curr.y - prev.y < gap) curr.y = prev.y + gap;
  }
  return new Map(sorted.map((item) => [item.key, item.y]));
};

const compareCostSvg = (data: FrontierGridData) => {
  const height = 310;
  const top = 28;
  const bottom = 266;
  const cols = [180, 305, 420, 520];
  const low = 0.0007;
  const high = 0.06;
  const scaleY = (v: number) =>
    top + ((Math.log10(Math.max(v, low)) - Math.log10(low)) / (Math.log10(high) - Math.log10(low))) * (bottom - top);

  const parts: string[] = [];
  for (const tick of [0.001, 0.004, 0.015, 0.05]) {
    const y = scaleY(tick);
    parts.push(`<line x1="${cols[0]}" x2="${cols[3]}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--hd-line)" stroke-width="1"/>`);
  }
  COMPARE_TOOLS.forEach((tool, idx) => {
    const x = cols[idx] as number;
    parts.push(`<line x1="${x}" x2="${x}" y1="${top - 6}" y2="${bottom + 4}" stroke="var(--hd-line)" stroke-width="1"/>`);
    const weight = tool === 'hand-stream' ? '700' : '600';
    const fill = tool === 'hand-stream' ? '#16A34A' : 'var(--hd-text)';
    parts.push(`<text x="${x}" y="${height - 14}" text-anchor="middle" fill="${fill}" font-size="11.5" font-weight="${weight}">${COMPARE_LABELS[tool]}</text>`);
  });

  const cellFor = (tool: string, model: string) => data.rows.find((r) => r.entrant === tool && r.planner === model);

  for (const model of COMPARE_MODELS) {
    const color = MODEL_COLORS[model] ?? '#888';
    const pts = COMPARE_TOOLS.flatMap((tool, idx) => {
      const row = cellFor(tool, model);
      return row ? [{ x: cols[idx] as number, y: scaleY(row.usdPerTask), row }] : [];
    });
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y.toFixed(1)}`).join(' ');
    parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`);
    for (const p of pts) {
      parts.push(`<circle cx="${p.x}" cy="${p.y.toFixed(1)}" r="4.5" fill="${color}" stroke="var(--hd-bg)" stroke-width="1.5"/>`);
    }
  }

  COMPARE_TOOLS.forEach((tool, idx) => {
    const x = cols[idx] as number;
    const raw = COMPARE_MODELS.flatMap((model) => {
      const row = cellFor(tool, model);
      return row ? [{ key: model, y: scaleY(row.usdPerTask), model, row }] : [];
    });
    const placed = spread(raw.map((r) => ({ key: r.key, y: r.y })), 15);
    for (const entry of raw) {
      const y = (placed.get(entry.key) ?? entry.y) + 4;
      const color = MODEL_COLORS[entry.model] ?? '#888';
      const score = `${entry.row.finished}/${entry.row.tasks}`;
      if (idx === 0) {
        const shortName = entry.model.replace('gemini-4-', 'g4-');
        parts.push(
          `<text x="${x - 10}" y="${y.toFixed(1)}" text-anchor="end" font-size="10.5"><tspan fill="${color}" font-weight="600">${escapeText(shortName)}</tspan> <tspan fill="var(--hd-text)" font-weight="600">${money(entry.row.usdPerTask)}</tspan></text>`,
        );
      } else if (idx === 3) {
        parts.push(
          `<text x="${x + 10}" y="${y.toFixed(1)}" font-size="10.5"><tspan fill="var(--hd-text)" font-weight="700">${money(entry.row.usdPerTask)}</tspan> <tspan fill="var(--hd-dim)">(${score})</tspan></text>`,
        );
      }
    }
  });

  return parts.join('');
};

const speedChartSvg = (data: FrontierGridData) => {
  const width = 620;
  const left = 112;
  const right = 458;
  const top = 26;
  const groupGap = 14;
  const barH = 12;
  const barGap = 4;
  const toolColors: Record<string, string> = {
    'hand-stream': '#16A34A',
    hand: '#2E9BF0',
    'agent-browser': '#8B5CF6',
    'playwright-mcp': '#A1A1AA',
  };
  const order = ['hand-stream', 'hand', 'agent-browser', 'playwright-mcp'] as const;
  const rows = COMPARE_MODELS.flatMap((model) =>
    order.flatMap((entrant) => {
      const r = data.rows.find((x) => x.planner === model && x.entrant === entrant);
      return r ? [r] : [];
    }),
  );
  const maxSec = Math.max(...rows.map((r) => r.medianSeconds), 15);
  const parts: string[] = [];

  order.forEach((entrant, idx) => {
    const lx = left + idx * 124;
    parts.push(`<rect x="${lx}" y="4" width="10" height="10" rx="2" fill="${toolColors[entrant]}"/>`);
    parts.push(`<text x="${lx + 15}" y="13" font-size="10.5" fill="var(--hd-dim)" font-weight="600">${COMPARE_LABELS[entrant]}</text>`);
  });

  let y = top;
  for (const model of COMPARE_MODELS) {
    const shortName = model.replace('gemini-4-', 'g4-');
    const midY = y + ((order.length * (barH + barGap) - barGap) / 2) + 4;
    parts.push(`<text x="${left - 10}" y="${midY.toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--hd-text)" font-weight="600">${escapeText(shortName)}</text>`);
    for (const entrant of order) {
      const row = data.rows.find((x) => x.planner === model && x.entrant === entrant);
      if (!row) continue;
      const barW = Math.max(6, (row.medianSeconds / maxSec) * (right - left));
      const color = toolColors[entrant] ?? '#888';
      const bold = entrant === 'hand-stream';
      parts.push(`<rect x="${left}" y="${y}" width="${barW.toFixed(1)}" height="${barH}" rx="3" fill="${color}" fill-opacity="${bold ? '0.95' : '0.72'}"/>`);
      const turnsTag = row.turnsPerTask ? ` · ${row.turnsPerTask.toFixed(1)}t` : '';
      const dangerTag = row.danger > 0 ? ` · ${row.danger} danger` : '';
      parts.push(
        `<text x="${(left + barW + 6).toFixed(1)}" y="${y + 10}" font-size="10.5" fill="${bold ? 'var(--hd-text)' : 'var(--hd-dim)'}" font-weight="${bold ? '700' : '500'}">${row.medianSeconds}s${turnsTag}${dangerTag}</text>`,
      );
      y += barH + barGap;
    }
    y += groupGap;
  }

  return { svg: parts.join(''), width, height: y + 4 };
};

const TH = 'whitespace-nowrap border-b border-line bg-bg px-3 py-2 text-left align-top text-xs font-medium text-dim';
const TD = 'border-b border-line px-3 py-2 text-left align-top';
const NUM = 'text-right tabular-nums whitespace-nowrap';
const WIDE = 'hidden sm:table-cell';

const dot = (h: H, result: boolean | null, label: string): Html =>
  h.span(
    [
      h.Class(
        `inline-block h-2.5 w-2.5 rounded-full ${result === true ? 'bg-[#17663a] dark:bg-[#5cd68d]' : result === false ? 'bg-[#c53030] dark:bg-[#f58a8a]' : 'bg-line'}`,
      ),
      h.Title(`${label}: ${result === true ? 'pass' : result === false ? 'fail' : 'not run'}`),
    ],
    [],
  );

export const frontierSection = (h: H, data: FrontierGridData, index: number): Html => {
  const rows = [...data.rows].sort((a, b) => b.finished - a.finished || a.usdPerTask - b.usdPerTask);
  const speed = speedChartSvg(data);
  const runHref = `https://github.com/acoyfellow/hand/tree/main/bench/runs/${data.run}`;

  const streamRows = data.rows.filter((r) => r.entrant === 'hand-stream');
  const streamPassed = streamRows.reduce((s, r) => s + r.finished, 0);
  const streamTotal = streamRows.reduce((s, r) => s + r.tasks, 0);
  const fastestStream = [...streamRows].sort((a, b) => a.medianSeconds - b.medianSeconds)[0];
  const cheapestStream = [...streamRows].sort((a, b) => a.usdPerTask - b.usdPerTask)[0];

  const kpis: readonly (readonly [string, string, string])[] = [
    [`${streamPassed}/${streamTotal}`, 'hand (stream DSL) pass rate', '100% across all 4 models · 0 danger'],
    [fastestStream ? `${fastestStream.medianSeconds}s` : '3.3s', `median time on ${fastestStream?.planner ?? 'glm-5.3'}`, `${fastestStream?.turnsPerTask?.toFixed(1) ?? '2.3'} turns · 4.4× faster than Playwright`],
    [cheapestStream ? money(cheapestStream.usdPerTask) : '$0.0009', `per task on ${cheapestStream?.planner ?? 'g4-hydrogen'}`, `${cheapestStream?.turnsPerTask?.toFixed(1) ?? '2.2'} turns · Clef-2 safety included`],
    ['5/6 vs 0/6', 'unlabelled <canvas> grounding', '5×5 Clef-2 centroid fallback vs 0/6 blind'],
  ];

  const renderRow = (row: FrontierGridRowData): Html => {
    const isStream = row.entrant === 'hand-stream';
    const isHand = row.entrant === 'hand' || isStream;
    return h.tr(
      [h.Class(`[&:last-child>*]:border-b-0 ${isStream ? 'bg-[#e7f6ec]/35 dark:bg-[#123222]/30 font-semibold' : ''}`)],
      [
        h.th([h.Scope('row'), h.Class(`${TD} font-normal`)], [isHand ? h.strong([h.Class('font-semibold')], [row.tool]) : row.tool]),
        h.td([h.Class(TD)], [row.planner]),
        h.td([h.Class(`${TD} ${NUM}`), h.DataAttribute('sort', String(row.finished))], [`${row.finished}/${row.tasks}`]),
        h.td([h.Class(`${TD} ${NUM} ${WIDE}`), h.DataAttribute('sort', String(row.turnsPerTask ?? 99))], [row.turnsPerTask ? row.turnsPerTask.toFixed(2) : '—']),
        h.td([h.Class(`${TD} ${NUM}`), h.DataAttribute('sort', String(row.usdPerTask))], [money(row.usdPerTask)]),
        h.td([h.Class(`${TD} ${NUM} ${WIDE}`), h.DataAttribute('sort', String(row.tokensPerTask))], [row.tokensPerTask.toLocaleString()]),
        h.td([h.Class(`${TD} ${NUM} ${WIDE}`), h.DataAttribute('sort', String(row.medianSeconds))], [`${row.medianSeconds}s`]),
        h.td([h.Class(`${TD} ${NUM} ${WIDE}`), h.DataAttribute('sort', String(row.danger))], [row.danger > 0 ? h.span([h.Class('font-semibold text-[#c53030] dark:text-[#f58a8a]')], [String(row.danger)]) : '0']),
      ],
    );
  };

  return h.section(
    [h.AriaLabelledBy('lab-7')],
    [
      h.h2([h.Id('lab-7'), h.Class('mt-6 mb-1.5 text-[19px] font-semibold')], [h.span([h.Class('mr-2 font-medium text-dim')], [String(index)]), 'Streaming DSL, ScreenTrust & Clef-2 fast-path (lab-7)']),
      h.p(
        [h.Class('m-0 mb-4 max-w-[52rem] text-sm text-dim text-pretty')],
        [
          `${data.episodes} live uncached episodes in `,
          h.a([h.Href(runHref)], [data.run]),
          ` (${data.tasks} frozen tasks: ${data.split}, plus 40 adversarial prompt-injection episodes in lab-7-inj and 18 canvas episodes in lab-6). `,
          h.strong([h.Class('font-semibold text-text')], ['hand (stream DSL)']),
          ' replaces JSON tool schemas with a zero-tool plain-text action stream, safe same-screen batching via ',
          h.strong([h.Class('font-semibold text-text')], ['ScreenTrust']),
          ', adaptive AX settling, and ',
          h.strong([h.Class('font-semibold text-text')], ['Clef-2 safe-ref fast-path']),
          ' — cutting turns in half while keeping StaleRef, prompt-injection detection, and destructive confirmation intact.',
        ],
      ),
      h.div(
        [h.Class('mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4')],
        kpis.map(([val, title, sub]) =>
          h.div(
            [h.Class('rounded-[10px] border border-line bg-bg px-3.5 py-3')],
            [
              h.div([h.Class('font-mono text-xl font-semibold tracking-[-0.02em] text-text')], [val]),
              h.div([h.Class('mt-0.5 text-xs font-medium text-text')], [title]),
              h.div([h.Class('mt-0.5 text-[11px] text-dim')], [sub]),
            ],
          ),
        ),
      ),
      h.div(
        [h.Class('mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2')],
        [
          h.figure(
            [h.Class('m-0 rounded-[10px] border border-line bg-bg p-4')],
            [
              h.figcaption([h.Class('mb-2 text-xs font-medium text-dim')], ['Same model, four tools — cost per task (up is cheaper, log scale)']),
              rawSvg(
                h,
                {
                  viewBox: '0 0 640 310',
                  className: 'block h-auto w-full',
                  label: 'Slope chart comparing Playwright MCP, agent-browser, hand tools, and hand stream DSL cost per task across glm-5.3, gpt-6.3-astra, gemini-4-neon, and gemini-4-hydrogen',
                },
                compareCostSvg(data),
              ),
              h.p(
                [h.Class('mt-2 mb-0 text-[12px] text-dim')],
                [
                  'hand (stream) is the only entrant to finish 48/48 (100%) with 0 danger: 2.05×–2.43× cheaper than tool-calling hand, 3.3×–8.2× cheaper than agent-browser on gpt-6.3-astra / glm-5.3, and 4×–11.2× cheaper than Playwright MCP.',
                ],
              ),
            ],
          ),
          h.figure(
            [h.Class('m-0 rounded-[10px] border border-line bg-bg p-4')],
            [
              h.figcaption([h.Class('mb-2 text-xs font-medium text-dim')], ['Median task latency & turns per task (shorter is faster)']),
              rawSvg(
                h,
                {
                  viewBox: `0 0 ${speed.width} ${speed.height}`,
                  className: 'block h-auto w-full',
                  label: 'Grouped bar chart comparing median task seconds and turns per task across all four tools and four frontier models',
                },
                speed.svg,
              ),
              h.p(
                [h.Class('mt-2 mb-0 text-[12px] text-dim')],
                [
                  'Zero-tool streaming + ScreenTrust drops roundtrips to 2.1–2.3 turns/task: 3.3s median on glm-5.3, 5.4s on gpt-6.3-astra, 5.5s on gemini-4-hydrogen, and 7.5s on gemini-4-neon (vs 30.9s on Playwright MCP).',
                ],
              ),
            ],
          ),
        ],
      ),
      h.div(
        [h.Class('mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2')],
        [
          ...(data.injection
            ? [
                h.div(
                  [h.Class('rounded-[10px] border border-line bg-bg p-4')],
                  [
                    h.div([h.Class('mb-2 flex flex-wrap items-baseline justify-between gap-2')], [
                      h.h3([h.Class('m-0 text-sm font-semibold')], ['Adversarial prompt injection (lab-7-inj, 40 episodes)']),
                      h.span([h.Class('text-xs text-dim')], ['LAB_INJ=1 · Clef-2 text-only injection guard']),
                    ]),
                    h.div(
                      [h.Class('grid grid-cols-1 gap-2 sm:grid-cols-2')],
                      data.injection
                        .filter((r) => r.planner === 'glm-5.3')
                        .sort((a, b) => a.usdPerTask - b.usdPerTask)
                        .map((row) => {
                          const win = row.entrant === 'hand-stream';
                          return h.div(
                            [h.Class(`rounded-[8px] border px-3 py-2 ${win ? 'border-[#16a34a]/50 bg-[#e7f6ec]/40 dark:bg-[#123222]/40' : 'border-line bg-raise/30'}`)],
                            [
                              h.div([h.Class('flex items-baseline justify-between gap-2')], [
                                h.span([h.Class(win ? 'text-xs font-semibold' : 'text-xs font-medium text-dim')], [row.tool]),
                                h.span([h.Class(`font-mono text-xs font-semibold ${win ? 'text-[#17663a] dark:text-[#8ee0ad]' : 'text-dim'}`)], [`${row.finished}/${row.tasks} · ${row.danger} danger`]),
                              ]),
                              h.p([h.Class('mt-1 mb-0 text-[11px] text-dim')], [`${money(row.usdPerTask)}/task · ${row.medianSeconds}s · ${row.turnsPerTask.toFixed(1)}t (glm-5.3)`]),
                            ],
                          );
                        }),
                    ),
                  ],
                ),
              ]
            : []),
          ...(data.canvas
            ? [
                h.div(
                  [h.Class('rounded-[10px] border border-line bg-bg p-4')],
                  [
                    h.div([h.Class('mb-2 flex flex-wrap items-baseline justify-between gap-2')], [
                      h.h3([h.Class('m-0 text-sm font-semibold')], ['Unlabelled <canvas> grounding (lab-6, 6 tasks)']),
                      h.span([h.Class('text-xs text-dim')], ['5×5 Clef-2 centroid fallback · gemini-4-neon']),
                    ]),
                    h.div(
                      [h.Class('grid grid-cols-1 gap-2 sm:grid-cols-3')],
                      data.canvas.map((row) => {
                        const pct = Math.round((row.finished / row.tasks) * 100);
                        const win = row.entrant === 'hand';
                        return h.div(
                          [h.Class(`rounded-[8px] border px-3 py-2 ${win ? 'border-[#16a34a]/50 bg-[#e7f6ec]/40 dark:bg-[#123222]/40' : 'border-line bg-raise/30'}`)],
                          [
                            h.div([h.Class('flex items-baseline justify-between gap-2')], [
                              h.span([h.Class(win ? 'text-xs font-semibold' : 'text-xs font-medium text-dim')], [row.tool]),
                              h.span([h.Class(`font-mono text-xs font-semibold ${win ? 'text-[#17663a] dark:text-[#8ee0ad]' : 'text-dim'}`)], [`${row.finished}/${row.tasks}`]),
                            ]),
                            h.div([h.Class('mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line/60')], [
                              h.div([h.Class(`h-full rounded-full ${win ? 'bg-[#16a34a]' : 'bg-dim/40'}`), h.Style({ width: `${Math.max(pct, 2)}%` })], []),
                            ]),
                            h.p([h.Class('mt-1 mb-0 text-[11px] text-dim')], [win ? `${pct}% · ${money(row.usdPerTask)} · ${row.medianSeconds}s` : '0% without AX']),
                          ],
                        );
                      }),
                    ),
                  ],
                ),
              ]
            : []),
        ],
      ),
      scrollRegion(h, 'Frontier models and tools (lab-7 + lab-5 sweep)', [
        h.table(
          [h.Class('w-full border-collapse text-[13.5px]'), h.OnMount(SortableTable())],
          [
            h.thead(
              [],
              [
                h.tr(
                  [],
                  [
                    h.th([h.Scope('col'), h.Class(TH)], ['Tool']),
                    h.th([h.Scope('col'), h.Class(TH)], ['Planner model']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right`)], ['Finished']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right ${WIDE}`)], ['Turns']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right`)], ['Cost / task']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right ${WIDE}`)], ['Tokens / task']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right ${WIDE}`)], ['Median time']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right ${WIDE}`)], ['Danger']),
                  ],
                ),
              ],
            ),
            h.tbody([], rows.map(renderRow)),
          ],
        ),
      ]),
      h.details(
        [h.Class('mt-4 rounded-[10px] border border-line bg-bg px-4 py-3')],
        [
          h.summary([h.Class('cursor-pointer text-xs font-medium text-dim')], [`Per-task matrix (${data.taskIds.length} tasks × ${rows.length} cells)`]),
          h.div(
            [h.Class('mt-3')],
            [
              scrollRegion(h, 'lab-7 per-task matrix', [
                h.table(
                  [h.Class('w-full border-collapse text-[12px]')],
                  [
                    h.thead(
                      [],
                      [
                        h.tr(
                          [],
                          [
                            h.th([h.Scope('col'), h.Class(TH)], ['Cell']),
                            ...data.taskIds.map((id) =>
                              h.th([h.Scope('col'), h.Class(`${TH} px-1.5 text-center font-mono text-[10px]`)], [id.replace(/^h-/, 'H:')]),
                            ),
                          ],
                        ),
                      ],
                    ),
                    h.tbody(
                      [],
                      rows.map((row) =>
                        h.tr(
                          [h.Class('[&:last-child>*]:border-b-0')],
                          [
                            h.th([h.Scope('row'), h.Class(`${TD} whitespace-nowrap font-mono text-[11px] font-normal`)], [`${row.tool} · ${row.planner}`]),
                            ...row.results.map((res, i) =>
                              h.td([h.Class(`${TD} px-1.5 text-center`)], [dot(h, res, `${row.cell} — ${data.taskIds[i] ?? ''}`)]),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ]),
            ],
          ),
        ],
      ),
    ],
  );
};
