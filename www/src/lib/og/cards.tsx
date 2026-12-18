/**
 * The share cards (Open Graph images), one per page, in the site's EVA-UI look. They are plain JSX
 * with inline styles, drawn by Takumi in ./render.ts. Every number comes from data/full.json.
 */
import type { CSSProperties, ReactNode } from 'react';
import { entries, isFinal, repos, results, runsOf, tasks, verdict, type EntryRow, type TaskRow } from '@/lib/data';
import { date, duration, percent, plural, usd } from '@/lib/format';
import { CARD_SIZE, absolute, site } from '@/lib/site';
import { STANDING_TEXT, standing } from '@/lib/verdict';

/** EVA-UI's "original" palette and this site's additions, as in src/styles/global.css. */
const C = {
  bg: '#060405',
  surface: '#0b0607',
  accent: '#f08724',
  border: 'rgba(240, 135, 36, 0.5)',
  soft: 'rgba(240, 135, 36, 0.24)',
  ink: '#f4e8dc',
  title: '#f7f3ec',
  muted: '#b5aaa1',
  mint: '#5ee39b',
  blue: '#4c96ff',
  fail: '#ff6152',
  paper: '#f4f1ea',
};
const F = {
  prose: 'Archivo',
  telop: 'Barlow Condensed',
  serif: 'Newsreader',
  display: 'League Gothic',
  mono: 'Share Tech Mono',
  mincho: 'Shippori Mincho B1',
};
const PAD = 48;
const WIDTH = CARD_SIZE.width - 2 * PAD;
const GAP = 44;
/** Width of the episode card, and of the text column beside it. */
const EPISODE = 214;
const BESIDE = WIDTH - GAP - EPISODE;

const row: CSSProperties = { display: 'flex', alignItems: 'center' };
const column: CSSProperties = { display: 'flex', flexDirection: 'column' };
const label: CSSProperties = { color: C.accent, font: `700 22px/1.1 '${F.telop}'`, letterSpacing: '0.04em', textTransform: 'uppercase' };

/** Where the site is served, or the repo when the build doesn't know. */
const address = (absolute('/') ?? site.repoUrl ?? site.name).replace(/^https?:\/\//, '').replace(/\/$/, '');
const exported = date(results.exported);
const totals = `${plural(tasks.length, 'task')} · ${plural(results.runs.length, 'run')} · ${plural(entries.length, 'model')}`;

function Frame({ kicker, foot = totals, children }: { kicker: string; foot?: string; children: ReactNode }) {
  return (
    <div style={{ ...column, width: '100%', height: '100%', background: C.bg, color: C.ink, fontFamily: F.prose }}>
      <div style={{ ...row, justifyContent: 'space-between', flex: 'none', height: 80, padding: `0 ${PAD}px`, borderBottom: `3px solid ${C.accent}` }}>
        <div style={{ ...row, gap: 14, color: C.title, font: `700 36px/1 '${F.telop}'`, letterSpacing: '0.02em' }}>
          <svg viewBox="0 0 10 11.55" width="28" height="32"><polygon points="5,0 10,2.89 10,8.66 5,11.55 0,8.66 0,2.89" fill={C.accent} /></svg>
          <span>{site.name}</span>
        </div>
        <div style={{ color: C.accent, font: `400 24px/1 '${F.mono}'`, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{kicker}</div>
      </div>
      <div style={{ ...column, flex: 1, minHeight: 0, padding: `0 ${PAD}px` }}>{children}</div>
      <div style={{ ...row, justifyContent: 'space-between', flex: 'none', height: 56, padding: `0 ${PAD}px`, borderTop: `2px solid ${C.border}`, color: C.muted, font: `400 22px/1 '${F.mono}'` }}>
        <span>{foot}</span>
        <span>{address}</span>
      </div>
    </div>
  );
}

/** The site's title style: heavy serif squeezed to 80%, in a box widened by the same factor so lines still fill it. */
function Title({ size, width, children }: { size: number; width: number; children: string }) {
  return (
    <div style={{ flex: 'none', width: width / 0.8, transform: 'scaleX(0.8)', transformOrigin: 'left top', color: C.title, font: `700 ${size}px/0.96 '${F.serif}'`, letterSpacing: '-0.02em', textWrap: 'balance' }}>
      {children}
    </div>
  );
}

/** EVA-UI's episode card: a file number, two kanji and the section name. */
function Episode({ file, kanji, section, height = 300 }: { file: string; kanji: string; section: string; height?: number }) {
  return (
    <div style={{ ...column, justifyContent: 'space-between', flex: 'none', width: EPISODE, height, padding: '20px 20px', background: '#050505', border: `3px solid ${C.paper}`, color: C.paper }}>
      <div style={{ font: `700 24px/1 '${F.serif}'`, transform: 'scaleX(0.84)', transformOrigin: 'left center' }}>{file}</div>
      <div style={{ ...column, font: `800 ${Math.round(height * 0.32)}px/0.95 '${F.mincho}'`, transform: 'scaleX(0.76)', transformOrigin: 'left center' }}>
        {[...kanji].map((c) => <span key={c}>{c}</span>)}
      </div>
      <div style={{ font: `700 19px/1 '${F.telop}'`, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{section}</div>
    </div>
  );
}

/** One cell per run, as on the site's meters: green for solved, red for failed. */
function Cells({ solved, runs, height, gap = 2, style }: { solved: number; runs: number; height: number; gap?: number; style?: CSSProperties }) {
  return (
    <div style={{ display: 'flex', gap, height, ...style }}>
      {Array.from({ length: runs }, (_, i) => <div key={i} style={{ flex: 1, background: i < solved ? C.mint : C.fail }} />)}
    </div>
  );
}

const two = (n: number) => String(n).padStart(2, '0');

/** The site's default card, and the home page's: the question and the answer. */
export function homeCard() {
  const { pick } = verdict;
  return (
    <Frame kicker={`Data ${results.status} · ${exported}`}>
      <div style={{ ...row, flex: 1, gap: GAP }}>
        <div style={{ ...column, flex: 1, minWidth: 0, gap: 26 }}>
          <Title size={88} width={WIDTH - GAP - 400}>{site.question}</Title>
          <div style={{ font: `400 27px/1.35 '${F.prose}'`, textWrap: 'pretty' }}>
            {plural(tasks.length, 'fix', 'fixes')} I had already merged, replayed through the real claude command with only the model changed. Hidden tests decided.
          </div>
        </div>
        <div style={{ ...column, flex: 'none', width: 400, gap: 14, padding: '26px 28px 28px', border: `3px solid ${C.accent}`, borderRadius: 10, outline: `1px solid ${C.accent}`, outlineOffset: -10, background: C.surface }}>
          <div style={label}>{isFinal ? 'The answer, for my work' : 'The answer so far, for my work'}</div>
          <div style={{ color: C.accent, font: `700 58px/0.98 '${F.telop}'`, textWrap: 'balance' }}>{pick.label}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, marginTop: 6 }}>
            <span style={{ color: C.title, font: `400 92px/0.9 '${F.display}'`, letterSpacing: '0.01em' }}>{pick.solved}/{pick.runs}</span>
            <span style={{ font: `700 28px/1 '${F.telop}'`, letterSpacing: '0.02em' }}>runs solved</span>
          </div>
          <Cells solved={pick.solved} runs={pick.runs} height={20} />
          <div style={{ color: C.ink, font: `400 21px/1.3 '${F.mono}'` }}>{usd(pick.cost_per_solved_usd)} per solved task</div>
        </div>
      </div>
    </Frame>
  );
}

const STANDING_COLOUR = { pick: C.mint, undecided: C.accent, behind: C.fail };
/** Column widths of the results card. The last column, median time, takes what is left. */
const COL = { name: 384, score: 118, cells: 236, cost: 236, gap: 40 };

function ResultRow({ e, last }: { e: EntryRow; last: boolean }) {
  const place = e.reference ? null : standing(e.id);
  const cell: CSSProperties = { color: C.title, font: `400 50px/1 '${F.display}'`, letterSpacing: '0.01em' };
  return (
    <div style={{ ...row, flex: 1, borderTop: `${e.reference ? 2 : 1}px solid ${e.reference ? C.border : C.soft}`, borderBottom: last ? 'none' : undefined }}>
      <div style={{ ...column, width: COL.name, gap: 7 }}>
        <div style={{ color: C.title, font: `700 37px/1 '${F.telop}'` }}>{e.label}</div>
        <div style={{ color: place ? STANDING_COLOUR[place] : C.blue, font: `700 20px/1 '${F.telop}'`, letterSpacing: '0.03em' }}>
          {place ? STANDING_TEXT[place] : 'Reference, not ranked'}
        </div>
      </div>
      <div style={{ ...cell, width: COL.score }}>{e.solved}/{e.runs}</div>
      <div style={{ ...column, width: COL.cells, gap: 6 }}>
        <Cells solved={e.solved} runs={e.runs} height={20} />
        <div style={{ color: C.muted, font: `400 20px/1 '${F.mono}'` }}>{percent(e.pass_rate)} of runs</div>
      </div>
      <div style={{ ...cell, width: COL.cost, paddingLeft: COL.gap, ...(e.cost_per_solved_usd === null && { color: C.muted, font: `700 30px/1 '${F.telop}'` }) }}>{usd(e.cost_per_solved_usd)}</div>
      <div style={{ ...cell, flex: 1, textAlign: 'right' }}>{duration(e.median_seconds)}</div>
    </div>
  );
}

/** The results page: every model's score, cost per solved task and median time. */
export function resultsCard() {
  const head: CSSProperties = { ...label, fontSize: 20 };
  return (
    <Frame kicker={`Results · ${exported}`} foot={`${totals} · Claude Code ${results.claude_code_versions.join(', ')}`}>
      <div style={{ ...row, flex: 'none', height: 46, paddingTop: 8 }}>
        <div style={{ ...head, width: COL.name }}>Model</div>
        <div style={{ ...head, width: COL.score + COL.cells }}>Runs solved</div>
        <div style={{ ...head, width: COL.cost, paddingLeft: COL.gap }}>Cost per solved task</div>
        <div style={{ ...head, flex: 1, textAlign: 'right' }}>Median time</div>
      </div>
      {entries.map((e, i) => <ResultRow key={e.id} e={e} last={i === entries.length - 1} />)}
    </Frame>
  );
}

/** The tasks page: one column of cells per task, hardest first. */
export function tasksCard() {
  return (
    <Frame kicker="Tasks · hardest first">
      <div style={{ ...row, flex: 1, gap: GAP }}>
        <div style={{ ...column, flex: 1, minWidth: 0, gap: 20 }}>
          <Title size={100} width={BESIDE}>Tasks</Title>
          <div style={{ font: `400 27px/1.35 '${F.prose}'`, textWrap: 'pretty' }}>
            The {tasks.length} merged fixes and features the models were asked to redo, from {repos.length} of my public repos.
          </div>
          <div style={{ ...column, gap: 8, marginTop: 8 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              {tasks.map((t) => {
                const runs = runsOf(t.id);
                const solved = runs.filter((r) => r.pass).length;
                return (
                  <div key={t.id} style={{ display: 'flex', flexDirection: 'column-reverse', flex: 1, gap: 3 }}>
                    {runs.map((_, i) => <div key={i} style={{ height: 9, background: i < solved ? C.mint : C.fail }} />)}
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 10, color: C.muted, font: `400 20px/1 '${F.mono}'` }}>
              {tasks.map((t, i) => <div key={t.id} style={{ flex: 1, textAlign: 'center' }}>{two(i + 1)}</div>)}
            </div>
          </div>
        </div>
        <Episode file="FILE:02" kanji="課題" section="Tasks" />
      </div>
    </Frame>
  );
}

/** A task page: where the fix came from, and how many runs of each model solved it. */
export function taskCard(task: TaskRow, no: number) {
  const runs = runsOf(task.id);
  const solved = runs.filter((r) => r.pass).length;
  return (
    <Frame kicker={`Task ${two(no)} of ${tasks.length}`} foot={`${solved} of ${plural(runs.length, 'run')} solved`}>
      <div style={{ ...row, flex: 1, gap: GAP }}>
        <div style={{ ...column, flex: 1, minWidth: 0, gap: 20 }}>
          <div style={{ color: C.accent, font: `400 26px/1 '${F.mono}'` }}>{task.repo}</div>
          <Title size={task.title.length > 40 ? 68 : 76} width={BESIDE}>{task.title}</Title>
        </div>
        <Episode file={`TASK:${two(no)}`} kanji="課題" section="Hardest first" height={264} />
      </div>
      <div style={{ display: 'flex', flex: 'none', gap: 14, paddingBottom: 28 }}>
        {entries.map((e) => {
          const [ok, n] = task.solved[e.id] ?? [0, 0];
          const tone = !n ? C.muted : ok === n ? C.mint : ok ? C.accent : C.fail;
          return (
            <div key={e.id} style={{ ...column, flex: 1, gap: 12, padding: '16px 18px 18px', border: `2px solid ${tone}`, background: C.surface }}>
              <div style={{ color: C.title, font: `700 28px/1 '${F.telop}'`, whiteSpace: 'nowrap' }}>{e.label}</div>
              <div style={{ ...row, gap: 16 }}>
                <Cells solved={ok} runs={n} height={22} gap={5} style={{ width: n * 39 - 5 }} />
                <div style={{ color: tone, font: `400 23px/1 '${F.mono}'` }}>{ok} of {n}</div>
              </div>
            </div>
          );
        })}
      </div>
    </Frame>
  );
}

/** A docs page: its title and the sentence under it. */
export function docCard(doc: { title: string; description: string }, no: number, total: number) {
  return (
    <Frame kicker={`Docs ${two(no)} of ${two(total)}`}>
      <div style={{ ...row, flex: 1, gap: GAP }}>
        <div style={{ ...column, flex: 1, minWidth: 0, gap: 26 }}>
          <Title size={104} width={BESIDE}>{doc.title}</Title>
          <div style={{ font: `400 30px/1.35 '${F.prose}'`, textWrap: 'pretty' }}>{doc.description}</div>
        </div>
        <Episode file={`FILE:03-${no}`} kanji="手引" section="Docs" />
      </div>
    </Frame>
  );
}
