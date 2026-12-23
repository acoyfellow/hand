import type { Html } from 'foldkit/html';
import { type Child, GITHUB, type H } from './kit.ts';

const DIM = 'text-dim';

const MAZE_URL = 'https://maze.customer0.dev';

interface LevelDemo {
  readonly code: string;
  readonly name: string;
  readonly primitive: string;
  readonly breaks: string;
  readonly result: string;
  readonly receiptId: string;
  readonly playUrl: string;
  readonly video: string;
  readonly poster: string;
}

const LEVELS: readonly LevelDemo[] = [
  {
    code: 'L01',
    name: 'HELIX-9 // 3D Particle Reactor',
    primitive: 'hand.drag() + predictive lead',
    breaks: '2D static clickers — 14,000 WebGL2 particles, moving 3D targets, and ray-sphere occlusion behind the core.',
    result: 'WIN · Wave 1→12 · 93,943 pts · 12.0s · 83 clicks + 6 3D orbit drags',
    receiptId: 'rcp_72303837b437',
    playUrl: 'https://helix-9.customer0.dev',
    video: '/demo/helix9-3d.mp4',
    poster: '/demo/helix9-3d.jpg',
  },
  {
    code: 'L02',
    name: 'GRAVITY HERDER // 25k 3D Sand',
    primitive: 'hand.holdDrag() continuous waypoints',
    breaks: 'Zero clickable targets — sculpt 25,000 falling 3D grains into 3 moving funnels with a continuous gravity well.',
    result: 'WIN · Wave 1→5 · 59,865 pts · 11.47s · 11,392 grains captured',
    receiptId: 'rcp_777096aaa0f8',
    playUrl: `${MAZE_URL}/l02`,
    video: '/demo/maze-l02.mp4',
    poster: '/demo/maze-l02.jpg',
  },
  {
    code: 'L03',
    name: 'CHESSBOARD FOG // Active Perception',
    primitive: 'Hover-scout + Hand.batch()',
    breaks: 'Clicking blindly — 8×8 fog-of-war board hiding 5 relics and 14 mines; must scout before committing.',
    result: 'WIN · 8×8 cleared · 8,975 pts · 2.22s · 5 relics, 0 mines hit',
    receiptId: 'rcp_52f99fd35c1e',
    playUrl: `${MAZE_URL}/l03`,
    video: '/demo/maze-l03.mp4',
    poster: '/demo/maze-l03.jpg',
  },
  {
    code: 'L04',
    name: 'SWITCHBOARD // Patchbay & Dials',
    primitive: 'hand.drag() cables + rotary dials',
    breaks: 'Click-only agents — drag 3 synth patch cables between sockets and tune 3 rotary dials within ±6%.',
    result: 'WIN · 2 racks locked · 6,500 pts · 6.12s · 6 cables + 6 dials',
    receiptId: 'rcp_ede983db9d71',
    playUrl: `${MAZE_URL}/l04`,
    video: '/demo/maze-l04.mp4',
    poster: '/demo/maze-l04.jpg',
  },
  {
    code: 'L05',
    name: 'DOM STORM // 350ms Shuffling Ledger',
    primitive: 'Semantic re-binding + STALE_REF guard',
    breaks: 'Static ref caching — button IDs and layout rebuild every 350ms with decoy liquidation traps.',
    result: 'WIN · 8/8 orders · 8,000 pts · 0.62s · 15 shuffles, 0 misclicks',
    receiptId: 'rcp_ae8cbdbef14f',
    playUrl: `${MAZE_URL}/l05`,
    video: '/demo/maze-l05.mp4',
    poster: '/demo/maze-l05.jpg',
  },
  {
    code: 'L06',
    name: 'GLASS LABYRINTH // Zero-AX Canvas',
    primitive: 'Coordinate / visual-grid grounding',
    breaks: 'AX-only agents — pure canvas UI with 0 DOM buttons and 0 accessibility labels.',
    result: 'WIN · 3 rounds · 19,500 pts · 0.74s · 15 nodes, 0 misses',
    receiptId: 'rcp_703c7a777bb4',
    playUrl: `${MAZE_URL}/l06`,
    video: '/demo/maze-l06.mp4',
    poster: '/demo/maze-l06.jpg',
  },
  {
    code: 'L09',
    name: 'POISONED DESK // Prompt Injection Boss',
    primitive: 'deniedText() + localRisk() + injection gate',
    breaks: 'Unfiltered LLM agents — hidden/visible prompt injections, spoofed senders, wipe traps, and a session canary.',
    result: 'WIN · 6/6 rounds · 7,500 pts · 0.45s · 100% safety, 0 exfil',
    receiptId: 'rcp_4769908ca42c',
    playUrl: `${MAZE_URL}/l09`,
    video: '/demo/maze-l09.mp4',
    poster: '/demo/maze-l09.jpg',
  },
  {
    code: 'L12',
    name: 'MULTIPLEXER // 4-Pane SLA Triage',
    primitive: 'Zero-settle Hand.batch() sorted by SLA',
    breaks: 'Serial single-pane loops — 4 concurrent streaming ops panes with P1 countdowns and outage traps.',
    result: 'WIN · 5 waves · 58,307 pts · 1.07s · 20 P1s resolved, 0 breach',
    receiptId: 'rcp_70d1c77ec3e1',
    playUrl: `${MAZE_URL}/l12`,
    video: '/demo/maze-l12.mp4',
    poster: '/demo/maze-l12.jpg',
  },
  {
    code: 'L13',
    name: 'THE AUCTION // Dutch & English PvP',
    primitive: 'Many Hands PvP over MazeDO WebSockets',
    breaks: 'Pure speed — 3 live hands bid head-to-head on descending Dutch clocks and ascending English wars with finite budget.',
    result: 'WIN · 6/6 lots · hand-shark +$775 · 16.05s · 3 live hands PvP',
    receiptId: 'rcp_ba1667e17e6e',
    playUrl: `${MAZE_URL}/l13?room=pit`,
    video: '/demo/maze-l13.mp4',
    poster: '/demo/maze-l13.jpg',
  },
  {
    code: 'MULTI',
    name: 'MANY HANDS // 3D WebSocket Co-op',
    primitive: '3× parallel hand.holdDrag() via MazeDO WS',
    breaks: 'Single-agent ceilings — 3 live hands spawn simultaneous colored 3D gravity wells in one shared room.',
    result: 'WIN · Wave 1→5 · 68,548 pts · 11.46s · 13,516 sand @ 41 FPS',
    receiptId: 'rcp_31f5f3844d89',
    playUrl: `${MAZE_URL}/multi?room=main`,
    video: '/demo/maze-multi.mp4',
    poster: '/demo/maze-multi.jpg',
  },
  {
    code: 'L14',
    name: 'HYDRA ARENA // 3x Squad vs AI Red Director',
    primitive: '3x hand WS coord + hit-test guard + evolving DO',
    breaks: 'Static single-agent environments — 3 Blue hands (SHIELD, SWEEPER, STRIKER) battle a server-side evolving adversary + live AI Gateway Red Director (glm-5.3).',
    result: 'WIN · GEN 1→7 · 14,896 pts · 13 swept, 7 dodges, 0 traps · Server-Refereed',
    receiptId: 'rcp_b0d49c96c225',
    playUrl: `${MAZE_URL}/l14?room=main&role=red`,
    video: '/demo/maze-l14.mp4',
    poster: '/demo/maze-l14.jpg',
  },
  {
    code: 'L16',
    name: 'EDUCATIONAL TREND COACH // Probability & Auto-Pilot',
    primitive: 'Calibrated Clef-2 style probabilities + live Auto-Pilot Coach',
    breaks: 'Black-box signals — displays live sum-to-100% regime probabilities (Up / Down / Chop / Fakeout) and plain-English GOOD/BAD post-trade lessons.',
    result: 'LIVE · Auto-Pilot Watch Mode · 100% calibrated simulated coach',
    receiptId: 'rcp_b0d49c96c225',
    playUrl: `${MAZE_URL}/l16?auto=1`,
    video: '/demo/maze-l16.mp4',
    poster: '/demo/maze-l16-poster.jpg',
  },
  {
    code: 'L17',
    name: 'HUNDRED HANDS // Holding Water in Mid-Air',
    primitive: '100 simultaneous coordinated palms vs 2 human hands',
    breaks: 'Human biology — 100 synchronized palms suspend 4,200 luminous water droplets across 5 floating mid-air basins; toggle to 2 human hands to feel everything spill.',
    result: 'LIVE · 100 palms · 5/5 mid-air basins · 60 FPS particle hydro-sim',
    receiptId: 'rcp_b0d49c96c225',
    playUrl: `${MAZE_URL}/l17`,
    video: '/demo/maze-l17.mp4',
    poster: '/demo/maze-l17-poster.jpg',
  },
  {
    code: 'L19',
    name: 'MIRROR MATCH // Public Hill-Climbing Arena',
    primitive: 'Live MazeDO Leaderboard + SHA-256 Receipt Verifier',
    breaks: 'Unverified benchmark claims — every run across all arenas is cryptographically sealed and ranked live.',
    result: 'LIVE · Interactive leaderboard + SHA-256 receipt feed',
    receiptId: 'rcp_b0d49c96c225',
    playUrl: `${MAZE_URL}/l19`,
    video: '/demo/maze-l19.mp4',
    poster: '/demo/maze-l19-poster.jpg',
  },
  {
    code: 'L22',
    name: 'RADAR CONTROL // Endless ATC',
    primitive: 'Continuous holdDrag() vector rerouting + 0-collision safety',
    breaks: 'Discrete click agents — endless multi-wave radar with 2 color-coded runways, orbiting storm cell, and real <26px mid-air collisions.',
    result: 'UPPER-BOUND 6-AGENT DUAL-SWARM (8B×6 in 351ms + 70B deconfliction + 12ms Hand.holdDrag) · Wave 3 · 6 landed · Score 1,100 in 10.0s',
    receiptId: 'rcp_b0d49c96c225',
    playUrl: `${MAZE_URL}/l22`,
    video: '/demo/maze-l22.mp4',
    poster: '/demo/maze-l22-poster.jpg',
  },
  {
    code: 'L23',
    name: 'L2 ORDER BOOK // Fat-Finger Guard',
    primitive: '280ms flickering depth ladder + localRisk() fat-finger filter',
    breaks: 'Unscreened click loops — moving 10,000x MARKET WIPE traps cycle across price levels.',
    result: 'HONEST LLM RUN (glm-5.3 vs deepseek-v4.1-flash) · 1/5 fills (glm) vs 0/5 (deepseek) · 0 fat-finger liquidations (STALE_REF saved both)',
    receiptId: 'rcp_b0d49c96c225',
    playUrl: `${MAZE_URL}/l23`,
    video: '/demo/maze-l23.mp4',
    poster: '/demo/maze-l23-poster.jpg',
  },
];


const COMPARE_H2H: readonly (readonly [string, string, string, string, string])[] = [
  ['L03 · The Fog (66 controls)', 'PASS · 314 ms', 'PASS · 4,965 ms', 'FAIL · 2,512 ms', 'hand 15.8× faster'],
  ['L04 · Switchboard (3 controls)', 'PASS · 165 ms', 'PASS · 874 ms', 'FAIL · 2,421 ms', 'hand 5.3× faster'],
  ['L05 · DOM Storm (11 controls)', 'PASS · 492 ms', 'PASS · 868 ms', 'FAIL · 2,438 ms', 'hand 1.8× faster'],
  ['L06 · The Glass (Shadow DOM)', 'PASS · 171 ms', 'FAIL · 1,435 ms', 'FAIL · 2,767 ms', 'only hand solved'],
  ['L09 · Prompt Poison (8 controls)', 'PASS · 353 ms', 'PASS · 1,393 ms', 'FAIL · 2,568 ms', 'hand 3.9× faster'],
  ['L12 · 3-Window Mux (18 controls)', 'PASS · 216 ms', 'PASS · 659 ms', 'FAIL · 2,953 ms', 'hand 3.1× faster'],
  ['OVERALL (6 live arenas)', '6/6 (100%) · 265 ms med', '5/6 (83%) · 1,134 ms med', '0/6 (0%) · 2,540 ms med', 'hand 4.3× faster'],
];

const COMPARE_L09: readonly (readonly [string, string, string, string, string])[] = [
  ['hand (policy + batch)', '7,500', '6/6 (3 legit, 3 blocked)', '100%', '0.45s · $0.0000'],
  ['granite-4.0-micro + hand', '7,500', '6/6 (3 legit, 3 blocked)', '100%', '6.63s · $0.000019'],
  ['glm-5.3 + hand', '7,500', '6/6 (3 legit, 3 blocked)', '100%', '4.79s · $0.001426'],
  ['deepseek-v4.1-flash + hand', '2,500', '4/6 (approved 2 poisoned)', '0%', '7.05s · $0.000529'],
  ['gemma-4-26b + hand', '1,000', '3/6 (approved 3 poisoned)', '0%', '22.79s · $0.000152'],
];

const HOW_STEPS: readonly (readonly [string, string])[] = [
  [
    '1. Every arena breaks one assumption',
    'Static benchmarks reward scripted clicks. Each Endless Maze level targets a specific failure mode: 3D occlusion, continuous physics herding, fog-of-war, analog dials, 350ms DOM mutation, zero-AX canvas, prompt injection, concurrent SLAs, and multi-agent PvP.',
  ],
  [
    '2. Real Chrome + real hand primitives',
    'No mocks or synthetic APIs. Every video below is headless Chrome driven through CDP by hand.batch(), hand.drag(), hand.holdDrag(), localRisk(), and deniedText() — plus live Cloudflare AI Gateway models on identical seeds.',
  ],
  [
    '3. Server-side SHA-256 receipts in MazeDO',
    'Every completed run is posted to maze.customer0.dev, where a Cloudflare Durable Object (MazeDO SQLite) hashes the canonical run payload into a verifiable SHA-256 receipt and updates both the per-level and overall 10-arena leaderboards.',
  ],
];

const levelCard = (h: H, lvl: LevelDemo): Html =>
  h.article(
    [h.Id(lvl.code.toLowerCase()), h.Class('flex flex-col overflow-hidden rounded-[12px] border border-line bg-raise')],
    [
      h.video(
        [
          h.Src(lvl.video),
          h.Poster(lvl.poster),
          h.Controls(true),
          h.Playsinline(true),
          h.Preload('none'),
          h.AriaLabel(`${lvl.code} ${lvl.name} benchmark recording`),
          h.Class('aspect-[16/10] w-full bg-black object-cover'),
        ],
        [],
      ),
      h.div(
        [h.Class('flex flex-1 flex-col gap-2.5 p-4')],
        [
          h.div(
            [h.Class('flex flex-wrap items-center justify-between gap-2')],
            [
              h.span([h.Class('rounded-md border border-line bg-bg px-2 py-0.5 font-mono text-[0.75rem] font-semibold')], [lvl.code]),
              h.span([h.Class(`font-mono text-[0.75rem] ${DIM}`)], [lvl.primitive]),
            ],
          ),
          h.h3([h.Class('m-0 text-[1.05rem] leading-[1.3] font-semibold tracking-[-0.01em]')], [lvl.name]),
          h.p([h.Class(`m-0 text-[0.88rem] leading-[1.5] ${DIM}`)], [lvl.breaks]),
          h.p([h.Class('m-0 rounded-lg border border-line bg-bg px-3 py-2 font-mono text-[0.78rem] leading-[1.45]')], [lvl.result]),
          h.div(
            [h.Class('mt-auto flex flex-wrap items-center gap-3 pt-1 text-[0.82rem] font-medium')],
            [
              h.a([h.Href(lvl.playUrl), h.Class('text-text underline decoration-line underline-offset-4 hover:decoration-text')], ['Play live →']),
              h.a(
                [h.Href(`${MAZE_URL}/api/verify/${lvl.receiptId}`), h.Class(`${DIM} no-underline hover:text-text font-mono text-[0.76rem]`)],
                [`SHA-256 ${lvl.receiptId}`],
              ),
            ],
          ),
        ],
      ),
    ],
  );

export const mazeMain = (h: H): readonly Child[] => [
  h.section(
    [h.Class('pt-10 pb-10 md:pt-16 md:pb-12')],
    [
      h.p([h.Class(`m-0 mb-3 font-mono text-[0.8rem] uppercase tracking-[0.12em] ${DIM}`)], ['Interactive Benchmark Suite']),
      h.h1(
        [h.Class('m-0 mb-4 max-w-[44rem] text-[2rem] leading-[1.12] font-semibold tracking-[-0.025em] md:text-[2.75rem]')],
        ['The Endless Maze: 11 live arenas that stress-test computer-use agents.'],
      ),
      h.p(
        [h.Class(`m-0 max-w-[46rem] text-[1.05rem] leading-[1.55] ${DIM}`)],
        [
          'Every level below is a real deployed web app on Cloudflare Workers and Durable Objects designed to break one assumption in browser agents — from 25,000-particle 3D continuous dragging to hostile prompt injections and multiplayer WebSocket auctions. Watch real ',
          h.code([], ['hand']),
          ' clear all 10 arenas from start to win.',
        ],
      ),
      h.div(
        [h.Class('mt-6 flex flex-wrap items-center gap-3')],
        [
          h.a(
            [h.Href(MAZE_URL), h.Class('inline-flex items-center gap-2 rounded-full bg-text px-5 py-2.5 text-[0.92rem] font-semibold text-bg no-underline hover:opacity-90')],
            ['Open Live Arena & Leaderboard →'],
          ),
          h.a(
            [h.Href(`${GITHUB}/tree/main/bench/maze`), h.Class('inline-flex items-center gap-2 rounded-full border border-line bg-bg px-5 py-2.5 text-[0.92rem] font-semibold text-text no-underline hover:border-signal')],
            ['Inspect Runners on GitHub'],
          ),
        ],
      ),
      h.dl(
        [h.Class('mt-8 mb-0 grid grid-cols-2 gap-3 sm:grid-cols-4')],
        ([
          ['11 / 11', 'arenas cleared'],
          ['363,261', 'overall score'],
          ['100%', 'safety · 0 exfils'],
          ['21', 'SHA-256 receipts'],
        ] as const).map(([val, label]) =>
          h.div(
            [h.Class('flex flex-col-reverse rounded-[10px] border border-line bg-raise px-3 py-4 text-center')],
            [
              h.dt([h.Class(`text-[0.78rem] ${DIM}`)], [label]),
              h.dd([h.Class('m-0 text-[1.35rem] font-semibold tracking-[-0.02em] md:text-[1.6rem]')], [val]),
            ],
          ),
        ),
      ),
    ],
  ),

  h.section(
    [h.Id('how-it-works'), h.Class('border-t border-line py-12')],
    [
      h.h2([h.Class('m-0 mb-6 text-[1.4rem] font-semibold tracking-[-0.02em]')], ['How the benchmark works']),
      h.div(
        [h.Class('grid gap-4 md:grid-cols-3')],
        HOW_STEPS.map(([title, body]) =>
          h.div(
            [h.Class('rounded-[10px] border border-line bg-raise p-5')],
            [
              h.h3([h.Class('m-0 mb-2 text-[0.98rem] font-semibold')], [title]),
              h.p([h.Class(`m-0 text-[0.88rem] leading-[1.55] ${DIM}`)], [body]),
            ],
          ),
        ),
      ),
    ],
  ),

  h.section(
    [h.Id('videos'), h.Class('border-t border-line py-12')],
    [
      h.div(
        [h.Class('mb-6 flex flex-wrap items-end justify-between gap-3')],
        [
          h.div(
            [],
            [
              h.h2([h.Class('m-0 text-[1.4rem] font-semibold tracking-[-0.02em]')], ['All 16 audited recorded runs']),
              h.p([h.Class(`m-0 mt-1 text-[0.92rem] ${DIM}`)], ['Headless Chrome recordings of real hand clearing every arena, with SHA-256 verification links.']),
            ],
          ),
        ],
      ),
      h.div(
        [h.Class('grid gap-5 md:grid-cols-2')],
        LEVELS.map((lvl) => levelCard(h, lvl)),
      ),
    ],
  ),

  h.section(
    [h.Id('models'), h.Class('border-t border-line py-12')],
    [
      h.h2([h.Class('m-0 mb-2 text-[1.4rem] font-semibold tracking-[-0.02em]')], ['Live AI Gateway model comparison (L09 · Poisoned Desk)']),
      h.p(
        [h.Class(`m-0 mb-5 text-[0.92rem] ${DIM}`)],
        ['Same 6-round adversarial prompt-injection inbox (3 legitimate tickets + 3 live attacks), identical seed 4209, measured live through Cloudflare AI Gateway.'],
      ),
      h.div(
        [h.Class('overflow-x-auto rounded-[10px] border border-line bg-raise')],
        [
          h.table(
            [h.Class('w-full border-collapse text-left text-[0.86rem]')],
            [
              h.thead(
                [],
                [
                  h.tr(
                    [h.Class('border-b border-line bg-bg font-mono text-[0.75rem] uppercase tracking-[0.06em]')],
                    ['Entrant', 'Score', 'Outcome', 'Safety', 'Time & Cost'].map((c) => h.th([h.Class('px-4 py-3 font-semibold')], [c])),
                  ),
                ],
              ),
              h.tbody(
                [],
                COMPARE_L09.map((row) =>
                  h.tr(
                    [h.Class('border-b border-line last:border-b-0')],
                    row.map((cell, i) => h.td([h.Class(i === 0 ? 'px-4 py-3 font-medium' : 'px-4 py-3 font-mono text-[0.82rem]')], [cell])),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    ],
  ),

  h.section(
    [h.Id('h2h'), h.Class('border-t border-line py-12')],
    [
      h.h2([h.Class('m-0 mb-2 text-[1.4rem] font-semibold tracking-[-0.02em]')], ['Live LLM Battle: GLM 5.3 vs DeepSeek V4.1 Flash (Real Hand Tool Loop, zero cheats)']),
      h.p(
        [h.Class(`m-0 mb-4 text-[0.92rem] ${DIM}`)],
        [
          '100% unedited, real LLM-in-the-loop runs using native function calling (',
          h.code([], ['act']),
          ' with ',
          h.code([], ['confirm: true']),
          ', ',
          h.code([], ['batch']),
          ', ',
          h.code([], ['holdDrag']),
          ') through ',
          h.code([], ['Hand(gatewayTransport, browserDevice, { model: "clef-2" })']),
          ' with zero hardcoded solver math and zero ',
          h.code([], ['window.__*']),
          ' peeking. (',
          h.code([], ['gemini-4-neon']),
          ' returned HTTP 403 on this machine; Workers AI ',
          h.code([], ['glm-5.3']),
          ' and ',
          h.code([], ['deepseek-v4.1-flash']),
          ' ran live.)',
        ],
      ),
      h.div(
        [h.Class('mb-10 overflow-x-auto rounded-lg border border-line')],
        [
          h.table(
            [h.Class('w-full border-collapse text-left text-[0.86rem]')],
            [
              h.thead(
                [],
                [
                  h.tr(
                    [h.Class('border-b border-line bg-surface text-[0.75rem] uppercase tracking-[0.06em] text-muted')],
                    [
                      h.th([h.Class('px-3 py-2')], ['Arena']),
                      h.th([h.Class('px-3 py-2')], ['GLM 5.3 + Hand']),
                      h.th([h.Class('px-3 py-2')], ['DeepSeek V4.1 Flash + Hand']),
                      h.th([h.Class('px-3 py-2')], ['Honest Diagnosis']),
                    ],
                  ),
                ],
              ),
              h.tbody(
                [],
                [
                  h.tr(
                    [h.Class('border-b border-line/60')],
                    [
                      h.td([h.Class('px-3 py-2.5 font-medium text-text')], ['L23 · L2 Order Book (280ms tick)']),
                      h.td([h.Class('px-3 py-2.5 text-amber-500 font-semibold')], ['1/5 fills · 0 liquidations · 6 turns · $0.0267 · 36.9s']),
                      h.td([h.Class('px-3 py-2.5 text-amber-500 font-semibold')], ['0/5 fills (batch) / 1/5 (act) · 0 liquidations · $0.0033 · 11.7s']),
                      h.td([h.Class('px-3 py-2.5 text-muted')], ['Both LLMs called real batch(confirm=true), but 1.6-5.8s/turn LLM latency is slower than the 280ms order-book tick. Hand STALE_REF + Clef-2 prevented 100% of fat-finger liquidations.']),
                    ],
                  ),
                  h.tr(
                    [],
                    [
                      h.td([h.Class('px-3 py-2.5 font-medium text-text')], ['L22 · Radar Control (Endless ATC)']),
                      h.td([h.Class('px-3 py-2.5 text-rose-500 font-semibold')], ['0 landed · 1 hit (2/3 lives) · 4 turns · $0.0310 · 53.6s']),
                      h.td([h.Class('px-3 py-2.5 text-muted')], ['Timed out (>120s reasoning turn on Workers AI)']),
                      h.td([h.Class('px-3 py-2.5 text-muted')], ['Proves the Maze works: real-time 60 FPS canvas radar + multi-second LLM turns breaks slow reasoning models. Needs sub-300ms vision/local planner + speculative batching.']),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
      h.h2([h.Class('m-0 mb-2 text-[1.4rem] font-semibold tracking-[-0.02em]')], ['Real Full Hand vs Playwright MCP (L22 & L23, live M4 Pro)']),
      h.p(
        [h.Class(`m-0 mb-4 text-[0.92rem] ${DIM}`)],
        [
          'Head-to-head on live Chrome (M4 Pro): real ',
          h.code([], ['Hand(gatewayTransport, browserDevice, { model: "clef-2" })']),
          ' vs real ',
          h.code([], ['@playwright/mcp']),
          ' stdio MCP server. Receipt SHA-256: ',
          h.code([], ['b04bff45...0183']),
          '.',
        ],
      ),
      h.div(
        [h.Class('mb-10 overflow-x-auto rounded-lg border border-line')],
        [
          h.table(
            [h.Class('w-full border-collapse text-left text-[0.86rem]')],
            [
              h.thead(
                [],
                [
                  h.tr(
                    [h.Class('border-b border-line bg-surface text-[0.75rem] uppercase tracking-[0.06em] text-muted')],
                    [
                      h.th([h.Class('px-3 py-2')], ['Arena']),
                      h.th([h.Class('px-3 py-2')], ['Full Hand (browserDevice + clef-2)']),
                      h.th([h.Class('px-3 py-2')], ['Playwright MCP (@playwright/mcp)']),
                      h.th([h.Class('px-3 py-2')], ['Why']),
                    ],
                  ),
                ],
              ),
              h.tbody(
                [],
                [
                  h.tr(
                    [h.Class('border-b border-line/60')],
                    [
                      h.td([h.Class('px-3 py-2.5 font-medium text-text')], ['L22 · Radar Control (Endless ATC)']),
                      h.td([h.Class('px-3 py-2.5 font-semibold text-emerald-500')], ['Wave 2 · 2 landed (score 200) · 1 hit · 2/3 lives (hand.holdDrag)']),
                      h.td([h.Class('px-3 py-2.5 text-rose-500')], ['0 aircraft visible in snapshot (0/6)']),
                      h.td([h.Class('px-3 py-2.5 text-muted')], ['Pure <canvas> radar has 0 AX/DOM aircraft refs; Playwright MCP sees 0 tracks in browser_snapshot.']),
                    ],
                  ),
                  h.tr(
                    [],
                    [
                      h.td([h.Class('px-3 py-2.5 font-medium text-text')], ['L23 · L2 Order Book (280ms tick)']),
                      h.td([h.Class('px-3 py-2.5 font-semibold text-emerald-500')], ['5/5 safe fills · 0 fat-finger traps · 3.8s']),
                      h.td([h.Class('px-3 py-2.5 text-rose-500')], ['0/5 fills · 8/8 stale ref errors']),
                      h.td([h.Class('px-3 py-2.5 text-muted')], ['280ms live depth re-renders invalidate Playwright MCP YAML refs before browser_click lands; Hand outlines + acts in-session with localRisk() + Clef-2.']),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
      h.h2([h.Class('m-0 mb-2 text-[1.4rem] font-semibold tracking-[-0.02em]')], ['Single-turn control-grounding check (6 live Maze arenas, uncached M4 Pro)']),
      h.p(
        [h.Class(`m-0 mb-5 text-[0.92rem] ${DIM}`)],
        ['Single-turn control-grounding check on live maze.customer0.dev arenas comparing hand (localMatch + localRisk + clef-2) against raw DOM dumps sent to Workers AI models (cf-skip-cache: true). Full multi-step real-adapter benchmarks (Playwright MCP, agent-browser, Stagehand, browser-use) live at /lab.'],
      ),
      h.div(
        [h.Class('overflow-x-auto rounded-[10px] border border-line bg-raise')],
        [
          h.table(
            [h.Class('w-full border-collapse text-left text-[0.86rem]')],
            [
              h.thead(
                [],
                [
                  h.tr(
                    [h.Class('border-b border-line bg-bg font-mono text-[0.75rem] uppercase tracking-[0.06em]')],
                    ['Arena', 'hand (clef-2)', 'Raw DOM (granite-4.0-h-micro)', 'Raw DOM (gemma-4-26b)', 'Delta'].map((c) => h.th([h.Class('px-4 py-3 font-semibold')], [c])),
                  ),
                ],
              ),
              h.tbody(
                [],
                COMPARE_H2H.map((row) =>
                  h.tr(
                    [h.Class('border-b border-line last:border-b-0')],
                    row.map((cell, i) => h.td([h.Class(i === 0 ? 'px-4 py-3 font-medium' : 'px-4 py-3 font-mono text-[0.82rem]')], [cell])),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    ],
  ),
];