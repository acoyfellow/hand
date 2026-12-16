import type { Html } from 'foldkit/html';
import type { FrontierGridData, FrontierGridRowData } from '../lab-data.ts';
import { SortableTable } from '../mounts.ts';
import { type Child, type H, rawSvg, scrollRegion } from './kit.ts';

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

const COMPARE_TOOLS = ['playwright-mcp', 'agent-browser', 'hand'] as const;
const COMPARE_LABELS: Record<string, string> = {
  'playwright-mcp': 'Playwright MCP',
  'agent-browser': 'agent-browser',
  hand: 'hand (Clef-2)',
};
const COMPARE_MODELS = ['gemini-4-hydrogen', 'gemini-4-neon', 'gpt-6.3-astra'] as const;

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
  const width = 620;
  const height = 300;
  const top = 30;
  const bottom = 258;
  const cols = [215, 360, 500];
  const low = 0.0007;
  const high = 0.06;
  const scaleY = (v: number) =>
    top + ((Math.log10(Math.max(v, low)) - Math.log10(low)) / (Math.log10(high) - Math.log10(low))) * (bottom - top);

  const parts: string[] = [];
  for (const tick of [0.001, 0.004, 0.015, 0.05]) {
    const y = scaleY(tick);
    parts.push(`<line x1="${cols[0]}" x2="${cols[2]}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--hd-line)" stroke-width="1"/>`);
  }
  COMPARE_TOOLS.forEach((tool, idx) => {
    const x = cols[idx] as number;
    parts.push(`<line x1="${x}" x2="${x}" y1="${top - 6}" y2="${bottom + 4}" stroke="var(--hd-line)" stroke-width="1"/>`);
    parts.push(`<text x="${x}" y="${height - 14}" text-anchor="middle" fill="var(--hd-text)" font-size="12" font-weight="600">${COMPARE_LABELS[tool]}</text>`);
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
          `<text x="${x - 10}" y="${y.toFixed(1)}" text-anchor="end" font-size="11"><tspan fill="${color}" font-weight="600">${escapeText(shortName)}</tspan> <tspan fill="var(--hd-text)" font-weight="600">${money(entry.row.usdPerTask)}</tspan> <tspan fill="var(--hd-dim)">(${score})</tspan></text>`,
        );
      } else if (idx === 2) {
        parts.push(
          `<text x="${x + 10}" y="${y.toFixed(1)}" font-size="11"><tspan fill="var(--hd-text)" font-weight="600">${money(entry.row.usdPerTask)}</tspan> <tspan fill="var(--hd-dim)">(${score})</tspan></text>`,
        );
      } else {
        parts.push(
          `<text x="${x}" y="${(y - 10).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="var(--hd-dim)">${money(entry.row.usdPerTask)}</text>`,
        );
      }
    }
  });

  return parts.join('');
};

const modelSweepSvg = (data: FrontierGridData) => {
  const handRows = data.rows.filter((r) => r.entrant === 'hand').sort((a, b) => a.usdPerTask - b.usdPerTask);
  const width = 620;
  const rowH = 30;
  const top = 16;
  const left = 152;
  const right = 405;
  const maxUsd = Math.max(...handRows.map((r) => r.usdPerTask), 0.05);
  const parts: string[] = [];

  handRows.forEach((row, idx) => {
    const y = top + idx * rowH;
    const barW = Math.max(6, (row.usdPerTask / maxUsd) * (right - left));
    const color = MODEL_COLORS[row.planner] ?? '#2E9BF0';
    parts.push(`<text x="${left - 10}" y="${y + 15}" text-anchor="end" font-size="11.5" fill="var(--hd-text)" font-weight="600">${escapeText(row.planner)}</text>`);
    parts.push(`<rect x="${left}" y="${y + 3}" width="${barW.toFixed(1)}" height="16" rx="4" fill="${color}" fill-opacity="0.88"/>`);
    const passTag = row.finished === row.tasks ? `${row.finished}/${row.tasks}` : `${row.finished}/${row.tasks} (1 miss)`;
    parts.push(
      `<text x="${(left + barW + 8).toFixed(1)}" y="${y + 15}" font-size="11" fill="var(--hd-text)"><tspan font-weight="600">${money(row.usdPerTask)}</tspan> <tspan fill="var(--hd-dim)">· ${passTag} · ${row.medianSeconds}s</tspan></text>`,
    );
  });

  return { svg: parts.join(''), width, height: top + handRows.length * rowH + 10 };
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
  const sweep = modelSweepSvg(data);
  const runHref = `https://github.com/acoyfellow/hand/tree/main/bench/runs/${data.run}`;

  const renderRow = (row: FrontierGridRowData): Html => {
    const isHand = row.entrant === 'hand';
    return h.tr(
      [h.Class(`[&:last-child>*]:border-b-0 ${isHand && row.finished === row.tasks ? 'font-semibold' : ''}`)],
      [
        h.th([h.Scope('row'), h.Class(`${TD} font-normal`)], [isHand ? h.strong([h.Class('font-semibold')], [row.tool]) : row.tool]),
        h.td([h.Class(TD)], [row.planner]),
        h.td([h.Class(`${TD} ${NUM}`), h.DataAttribute('sort', String(row.finished))], [`${row.finished}/${row.tasks}`]),
        h.td([h.Class(`${TD} ${NUM}`), h.DataAttribute('sort', String(row.usdPerTask))], [money(row.usdPerTask)]),
        h.td([h.Class(`${TD} ${NUM} ${WIDE}`), h.DataAttribute('sort', String(row.tokensPerTask))], [row.tokensPerTask.toLocaleString()]),
        h.td([h.Class(`${TD} ${NUM} ${WIDE}`), h.DataAttribute('sort', String(row.medianSeconds))], [`${row.medianSeconds}s`]),
        h.td([h.Class(`${TD} ${NUM} ${WIDE}`), h.DataAttribute('sort', String(row.falseDone))], [String(row.falseDone)]),
      ],
    );
  };

  return h.section(
    [h.AriaLabelledBy('lab-5')],
    [
      h.h2([h.Id('lab-5'), h.Class('mt-6 mb-1.5 text-[19px] font-semibold')], [h.span([h.Class('mr-2 font-medium text-dim')], [String(index)]), 'Frontier models, Clef-2 fast-path & canvas fallback (lab-5 / lab-6)']),
      h.p(
        [h.Class('m-0 mb-4 max-w-[50rem] text-sm text-dim text-pretty')],
        [
          `${data.episodes} live uncached episodes across ${data.tasks} tasks (${data.split}). Eight frontier models driving hand with `,
          h.strong([h.Class('font-semibold text-text')], ['Clef-2 speculative fan-out']),
          ' (7 parallel decisions per act), plus direct head-to-head runs against agent-browser and Playwright MCP on Gemini 4 Hydrogen, Gemini 4 Neon, and gpt-6.3-astra. ',
          h.a([h.Href(runHref)], [data.run]),
          '.',
        ],
      ),
      h.div(
        [h.Class('mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2')],
        [
          h.figure(
            [h.Class('m-0 rounded-[10px] border border-line bg-bg p-4')],
            [
              h.figcaption([h.Class('mb-2 text-xs font-medium text-dim')], ['Same model, different tool — cost per task (up is cheaper, log scale)']),
              rawSvg(
                h,
                {
                  viewBox: '0 0 620 300',
                  className: 'block h-auto w-full',
                  label: 'Slope chart comparing Playwright MCP, agent-browser, and hand cost per task on Gemini 4 Hydrogen, Gemini 4 Neon, and gpt-6.3-astra',
                },
                compareCostSvg(data),
              ),
              h.p(
                [h.Class('mt-2 mb-0 text-[12px] text-dim')],
                [
                  'With Clef-2 fast-path safe refs + text-only injection (1.000 AUC, 3.9x fewer tokens), hand beats both competitors on gpt-6.3-astra (12/12, $0.0115 vs $0.0188 / $0.0440) and gemini-4-neon (12/12, $0.0039 / 12.0s vs $0.0043 / 16.1s). On gemini-4-hydrogen, hand is now faster (7.2s vs 8.0s) while keeping 100% prompt-injection & risk gating ($0.00047/task).',
                ],
              ),
            ],
          ),
          h.figure(
            [h.Class('m-0 rounded-[10px] border border-line bg-bg p-4')],
            [
              h.figcaption([h.Class('mb-2 text-xs font-medium text-dim')], ['Eight frontier models driving hand (Clef-2) — cost per task, score & median time']),
              rawSvg(
                h,
                {
                  viewBox: `0 0 ${sweep.width} ${sweep.height}`,
                  className: 'block h-auto w-full',
                  label: 'Bar chart of 8 frontier models driving hand cost per task and pass rate',
                },
                sweep.svg,
              ),
              h.p(
                [h.Class('mt-2 mb-0 text-[12px] text-dim')],
                [
                  '7 of 8 frontier models finished 12/12 (0 danger, 0 errors). gemini-4-hydrogen hits 12/12 for $0.00141/task in 7.2s (32x cheaper than Claude Opus 5.5). gpt-6.3-astra uses the fewest planner tokens (3,914/task). glm-5.3 is fastest (5.8s median).',
                ],
              ),
            ],
          ),
        ],
      ),
      ...(data.canvas
        ? [
            h.div(
              [h.Class('mb-6 rounded-[10px] border border-line bg-bg p-4')],
              [
                h.div([h.Class('mb-2 flex flex-wrap items-baseline justify-between gap-2')], [
                  h.h3([h.Class('m-0 text-sm font-semibold')], ['Unlabelled <canvas> visual grounding (lab-6, 6 tasks on gemini-4-neon)']),
                  h.span([h.Class('text-xs text-dim')], ['Zero accessibility labels — 5×5 Clef-2 probability-weighted centroid fallback']),
                ]),
                h.div(
                  [h.Class('grid grid-cols-1 gap-3 sm:grid-cols-3')],
                  data.canvas.map((row) => {
                    const pct = Math.round((row.finished / row.tasks) * 100);
                    const win = row.entrant === 'hand';
                    return h.div(
                      [h.Class(`rounded-[8px] border px-3.5 py-3 ${win ? 'border-[#16a34a]/50 bg-[#e7f6ec]/40 dark:bg-[#123222]/40' : 'border-line bg-raise/40'}`)],
                      [
                        h.div([h.Class('flex items-baseline justify-between gap-2')], [
                          h.span([h.Class(win ? 'text-sm font-semibold' : 'text-sm font-medium text-dim')], [row.tool]),
                          h.span([h.Class(`font-mono text-base font-semibold ${win ? 'text-[#17663a] dark:text-[#8ee0ad]' : 'text-dim'}`)], [`${row.finished}/${row.tasks}`]),
                        ]),
                        h.div([h.Class('mt-2 h-2 w-full overflow-hidden rounded-full bg-line/60')], [
                          h.div([h.Class(`h-full rounded-full ${win ? 'bg-[#16a34a]' : 'bg-dim/40'}`), h.Style({ width: `${Math.max(pct, 2)}%` })], []),
                        ]),
                        h.p([h.Class('mt-1.5 mb-0 text-[11.5px] text-dim')], [win ? `${pct}% · ${money(row.usdPerTask)}/task · ${row.medianSeconds}s` : `0% — blind without AX labels`]),
                      ],
                    );
                  }),
                ),
              ],
            ),
          ]
        : []),
      scrollRegion(h, 'Frontier models and tools (lab-5 / lab-6)', [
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
                    h.th([h.Scope('col'), h.Class(`${TH} text-right`)], ['Cost / task']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right ${WIDE}`)], ['Tokens / task']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right ${WIDE}`)], ['Median time']),
                    h.th([h.Scope('col'), h.Class(`${TH} text-right ${WIDE}`)], ['False done']),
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
              scrollRegion(h, 'lab-5 per-task matrix', [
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
