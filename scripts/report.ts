/**
 * Write the tables of docs/VALIDATION.md and the figure silencing.svg from the
 * result files in docs/validation, so that none of those numbers is typed by hand.
 *   node scripts/report.ts            write them
 *   node scripts/report.ts --check    fail if they are out of date
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { POPULATIONS } from '../src/sim/cells.ts';
import { PAIRS, STUDIES, type Comparison, type Verdict } from '../src/sim/published.ts';

const FOLDER = 'docs/validation';
const PAGE = 'docs/VALIDATION.md';
const read = <T>(name: string): T => JSON.parse(readFileSync(`${FOLDER}/${name}`, 'utf8')) as T;

const recordings = read<{ circuit: number; seeds: number; rows: Comparison[] }>('recordings.json');
const { ownInhibition } = read<{ ownInhibition: Record<string, number> }>('measurements.json');
const handed = read<{ rows: Comparison[] }>('background-handed-over/recordings.json');
type Counts = { alone: number; random: number; plausible: number };
const sensitivity = read<Counts & { findings: (Counts & { finding: string; exceptions: string[] })[] }>('sensitivity.json');
const engine = read<{
  brian2: string;
  fineStep: number;
  seeds: number;
  seconds: number;
  single: { type: string; pA: number; engine: number; brian2: number }[];
  unconnected: Record<string, { engine: number; brian2: number; matched: number; offset: number; spread: number }>;
  rates: Record<string, { engine: number; brian2: number; difference: number; ci: number }>;
  cellCorrelation: number;
  volley: Record<string, { engine: number; brian2: number }>;
  silencing: Record<string, { engine: [number, number]; brian2: [number, number] }>;
}>('engine.json');

const fixed = (x: number, d: number): string => {
  const s = Math.abs(x).toFixed(d);
  return x < 0 && Number(s) !== 0 ? `−${s}` : s;
};
const signed = (x: number, d: number): string => (x > 0 && Number(x.toFixed(d)) !== 0 ? `+${fixed(x, d)}` : fixed(x, d));
const table = (head: string[], rows: string[][]): string => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const list = (x: string[]): string => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);

// The comparison with recordings ------------------------------------------------

const percent = (unit: string): boolean => unit === 'change' || unit === 'share';
const show = (x: number | string, unit: string): string => {
  if (typeof x === 'string') return x;
  if (unit === 'change') return `${signed(100 * x, 0)}%`;
  if (unit === 'share') return `${fixed(100 * x, x < 0.2 ? 1 : 0)}%`;
  return fixed(x, Math.abs(x) >= 10 ? 1 : 2);
};
const range = ({ range: r, unit }: Comparison): string => {
  if (!r) return '';
  const [lo, hi] = r;
  if (lo === null) return `below ${show(hi!, unit)}`;
  return hi === null ? `above ${show(lo, unit)}` : `${show(lo, unit)} to ${show(hi, unit)}`;
};
const MARK: Record<Verdict, string> = { agrees: '**agrees**', 'right direction': 'right direction', differs: 'differs' };
const cite = (r: Comparison): string => (r.link ? `[${r.source}](${r.link})` : r.source);
const { rows: all } = recordings;
const groups = [...new Set(all.map((r) => r.group))];
const tally = (rows: Comparison[], v: Verdict): number => rows.filter((r) => r.verdict === v).length;

const blind = all.filter((r) => r.blind);
const headline = `**${tally(all, 'agrees')} of ${all.length} measurements agree**, and ${tally(all, 'right direction')} more go in the right direction. Of the ${blind.length} tests whose answer was not known beforehand, in which interneurons are silenced or driven, ${tally(blind, 'agrees')} agrees, ${tally(blind, 'right direction')} go in the right direction but fall short, and ${tally(blind, 'differs')} go the wrong way.`;

const summary = table(
  ['Test', 'Agree', 'Right direction', 'Differ'],
  [
    ...groups.map((g) => {
      const rows = all.filter((r) => r.group === g);
      return [`${g}${rows[0].blind ? ', *blind*' : ''}`, `${tally(rows, 'agrees')} of ${rows.length}`, String(tally(rows, 'right direction') || '–'), String(tally(rows, 'differs') || '–')];
    }),
    ['**All**', `**${tally(all, 'agrees')} of ${all.length}**`, `**${tally(all, 'right direction')}**`, `**${tally(all, 'differs')}**`],
  ],
);

const every = table(
  ['Test', '', 'Recorded', 'Accepted range', 'Model', 'Verdict', 'Source'],
  all.map((r, i) => [
    i > 0 && all[i - 1].group === r.group ? '' : `${r.group}${percent(r.unit) || !r.unit ? '' : `, ${r.unit}`}`,
    r.test,
    show(r.published, r.unit),
    range(r),
    show(r.model, r.unit) + (r.ci === null ? '' : ` ± ${percent(r.unit) ? `${fixed(100 * r.ci, 0)}%` : fixed(r.ci, 3)}`),
    MARK[r.verdict],
    cite(r),
  ]),
);

// The same comparison in other circuits -------------------------------------------

const others = read<{ circuits: number[]; seeds: number; rows: { group: string; test: string; blind: boolean; model: (number | string)[]; verdict: Verdict[] }[] }>('circuits.json');
const agreeing = (rows: typeof others.rows): number[] => others.circuits.map((_, k) => rows.filter((r) => r.verdict[k] === 'agrees').length);
const span = (x: number[]): string => (Math.min(...x) === Math.max(...x) ? String(x[0]) : `${Math.min(...x)} to ${Math.max(...x)}`);
const circuits = [
  `Between ${span(agreeing(others.rows)).replace(' to ', ' and ')} of the ${others.rows.length} measurements agree, depending on the circuit, and ${span(agreeing(others.rows.filter((r) => r.blind)))} of the ${blind.length} blind tests.`,
  '',
  table(
    ['Blind test', 'Recorded', `Circuit ${recordings.circuit}`, `Circuits ${others.circuits[0]} to ${others.circuits.at(-1)}: lowest, middle, highest`, 'In range'],
    others.rows.flatMap((r, i) => {
      if (!r.blind) return [];
      const x = (r.model as number[]).toSorted((a, b) => a - b);
      const middle = (x[(x.length - 1) >> 1] + x[x.length >> 1]) / 2;
      const of = all[i];
      if (of.test !== r.test) throw new Error('circuits.json and recordings.json list different tests');
      const say = (q: number): string => (of.unit === 'change' ? show(q, of.unit) : signed(q, 2));
      return [[`${r.group}: ${r.test}`, `${show(of.published, of.unit)}${typeof of.published === 'string' ? ` ${of.unit}` : ` (${range(of)})`}`, say(of.model as number), `${say(x[0])}, ${say(middle)}, ${say(x.at(-1)!)}`, `${r.verdict.filter((v) => v === 'agrees').length} of ${x.length}`]];
    }),
  ),
].join('\n');

// What changes when the slice supplies its own inhibition ------------------------

const shares = ['L23E', 'L4E', 'L5E'].map((k) => 100 * ownInhibition[k]);
const own = `Only ${fixed(Math.min(...shares), 0)} to ${fixed(Math.max(...shares), 0)}% of the inhibition that excitatory cells receive at rest comes from cells of the slice. The rest is background. It stands for the tissue around the slice, and nobody can silence it.`;

const change = (r: Comparison): string => (typeof r.model === 'string' ? r.model : percent(r.unit) ? `${signed(100 * r.model, 0)}% ± ${fixed(100 * r.ci!, 0)}%` : `${signed(r.model, 2)} ± ${fixed(r.ci!, 2)} ${r.unit}`);
const pairs = all.flatMap((r) => (r.blind ? [[r, handed.rows.find((q) => q.group === r.group && q.test === r.test)!]] : []));
const explanation = table(
  ['Test', 'Recorded', 'Model', 'Model, inhibition from its own cells'],
  pairs.map(([r, h]) => [`${r.group}: ${r.test}`, `${show(r.published, r.unit)}${typeof r.published === 'string' ? '' : ` (${range(r)})`}`, change(r), `${change(h)}, ${MARK[h.verdict]}`]),
);

// Sensitivity ------------------------------------------------------------------

const robust = table(
  ['Finding', `One parameter changed (${sensitivity.alone} sets)`, `All changed at random (${sensitivity.random})`, `Of those, with 0.1 to 10 Hz at rest (${sensitivity.plausible})`],
  sensitivity.findings.map((f) => [f.finding, String(f.alone), String(f.random), String(f.plausible)]),
);

const undone = sensitivity.findings.filter((f) => f.exceptions.length > 0);
const exceptions = undone.map((f) => `Not with ${list(f.exceptions)}: *${f.finding.charAt(0).toLowerCase()}${f.finding.slice(1)}.*`).join('\n\n');

// The check against Brian2 -------------------------------------------------------

const TYPE: Record<string, string> = { RS: 'Regular spiking', IB: 'Intrinsically bursting', LTS: 'Low-threshold spiking', FS: 'Fast spiking' };
const cells = table(
  ['Cells without connections', 'Spikes here', 'In Brian2', 'Matched within 1 ms', 'Mean offset'],
  Object.entries(engine.unconnected).map(([k, q]) => [TYPE[k], String(q.engine), String(q.brian2), `${fixed(100 * q.matched, 1)}%`, `${signed(q.offset, 3)} ms`]),
);
const network = table(
  ['Whole network', 'Rate here, Hz', 'In Brian2', 'Difference', 'Spikes after the volley, here / Brian2', 'Change with all PV cells silenced, here / Brian2'],
  Object.entries(engine.rates).map(([k, q]) => {
    const s = engine.silencing[k];
    const v = engine.volley[k];
    return [POPULATIONS.find((p) => p.key === k)!.name, fixed(q.engine, 2), fixed(q.brian2, 2), `${signed(q.difference, 2)} ± ${fixed(q.ci, 2)}`, `${fixed(v.engine, 2)} / ${fixed(v.brian2, 2)}`, `${signed(100 * s.engine[0], 0)}% / ${signed(100 * s.brian2[0], 0)}%`];
  }),
);

// Sources ----------------------------------------------------------------------

const sources = [
  ...Object.values(STUDIES).map((s) => `- ${s.cite}. ${s.title}. *${s.where}*. [Link](${s.link}). ${s.tissue.charAt(0).toUpperCase()}${s.tissue.slice(1)}.`),
  '',
  `The numbers of connected and tested pairs of ${list([...new Set(PAIRS.map((p) => p.source))].filter((s) => !s.startsWith('Pala')))} are quoted from the table in Potjans and Diesmann 2014.`,
].join('\n');

// The page ----------------------------------------------------------------------

let page = readFileSync(PAGE, 'utf8');
for (const [name, text] of Object.entries({ headline, summary, circuits, every, own, explanation, robust, exceptions, cells, network, sources })) {
  const [open, close] = [`<!-- ${name} -->`, `<!-- /${name} -->`];
  const [a, b] = [page.indexOf(open), page.indexOf(close)];
  if (a < 0 || b < a) throw new Error(`${PAGE} has no place for "${name}"`);
  page = `${page.slice(0, a + open.length)}\n${text}\n${page.slice(b)}`;
}

// The figure --------------------------------------------------------------------

const C = { ground: '#0b1114', ink: '#ece8df', soft: '#a9b1af', line: '#2c3336', recorded: '#8d9896', model: '#d18a34' };
const shown = pairs.filter(([r]) => r.unit === 'change' && r.range![1] !== null) as [Comparison & { published: number; model: number }, Comparison & { model: number }][];
const [LEFT, RIGHT, TOP, ROW] = [270, 34, 96, 58];
const WIDTH = 900;
const BOTTOM = TOP + shown.length * ROW - 12;
const [FROM, TO] = [-0.6, 2.9];
const X = (x: number): number => Number((LEFT + ((WIDTH - LEFT - RIGHT) * (x - FROM)) / (TO - FROM)).toFixed(1));
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const label = (r: Comparison): [string, string] => {
  const [what, readout] = r.test.split(': ');
  return [/−|\+/.test(what) ? what.replace(/ ([−+])/, ', $1') : `${upper(what)}, −45%`, `${upper(readout)}, ${r.source}`];
};
const bar = (lo: number, hi: number, y: number, colour: string): string => `<path d="M${X(lo)},${y}H${X(hi)}" stroke="${colour}" stroke-width="2"/>`;
const dot = (x: number, y: number, colour: string): string => `<circle cx="${x}" cy="${y}" r="5" fill="${colour}" stroke="${C.ground}" stroke-width="2"/>`;
const ring = (x: number, y: number): string => `<circle cx="${x}" cy="${y}" r="4.2" fill="${C.ground}" stroke="${C.model}" stroke-width="1.6"/>`;
const figure = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${BOTTOM + 58}" width="${WIDTH}" height="${BOTTOM + 58}" font-family="Libre Franklin, Helvetica, Arial, sans-serif" font-size="14">
<title>Change in the firing of pyramidal cells when interneurons are silenced or driven, recorded and in the model</title>
<rect width="100%" height="100%" fill="${C.ground}"/>
<g fill="${C.soft}">
<text x="24" y="28" fill="${C.ink}">Interneurons, change of their firing</text>
<text x="24" y="47" font-size="13">Cells read out, study</text>
${dot(LEFT + 24, 23, C.recorded)}<text x="${LEFT + 36}" y="28">Recorded, with the range that counts as agreement</text>
${dot(LEFT + 24, 43, C.model)}<text x="${LEFT + 36}" y="48">Model, with the range over ${others.circuits.length} circuits</text>
${ring(LEFT + 24, 63)}<text x="${LEFT + 36}" y="68">Model, if all inhibition came from its own cells</text>
</g>
${[-0.5, 0, 0.5, 1, 1.5, 2, 2.5]
  .map((x) => `<path d="M${X(x)},${TOP - 10}V${BOTTOM}" stroke="${x === 0 ? C.soft : C.line}"/><text x="${X(x)}" y="${BOTTOM + 19}" text-anchor="middle" fill="${C.soft}" font-size="13">${x === 0 ? '0' : `${signed(100 * x, 0)}%`}</text>`)
  .join('\n')}
<text x="${X(1)}" y="${BOTTOM + 42}" text-anchor="middle" fill="${C.soft}">Change in the firing of the cells read out</text>
${shown
  .map(([r, h], i) => {
    const y = TOP + i * ROW + 8;
    const [what, whom] = label(r);
    const x = others.rows.find((q) => q.group === r.group && q.test === r.test)!.model as number[];
    return [
      `<text x="24" y="${y + 6}" fill="${C.ink}">${what}</text><text x="24" y="${y + 25}" fill="${C.soft}" font-size="13">${whom}</text>`,
      bar(r.range![0]!, r.range![1]!, y, C.recorded),
      dot(X(r.published), y, C.recorded),
      bar(Math.min(r.model, ...x), Math.max(r.model, ...x), y + 13, C.model),
      dot(X(r.model), y + 13, C.model),
      ring(X(h.model), y + 26),
    ].join('\n');
  })
  .join('\n')}
</svg>
`;

for (const [path, text] of [[PAGE, page], [`${FOLDER}/silencing.svg`, figure]]) {
  const current = existsSync(path) && readFileSync(path, 'utf8') === text;
  if (process.argv.includes('--check')) {
    if (!current) throw new Error(`${path} is out of date. Run: npm run report`);
  } else writeFileSync(path, text);
  console.log(`${path} ${current ? 'is up to date' : 'written'}`);
}
