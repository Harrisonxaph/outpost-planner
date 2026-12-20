// Page logic: send work to the worker, draw the answer as a plain grid.
import { PAGE_SCENARIOS } from './scenarios';
import type { Plan } from '../solver/solve';

const $ = (id: string) => document.getElementById(id)!;
const scenarioSel = $('scenario') as HTMLSelectElement;
const daySel = $('day') as HTMLSelectElement;
PAGE_SCENARIOS.forEach((s, i) => scenarioSel.add(new Option(s.name, String(i))));

// One letter per task, so a day fits on a phone screen.
const CODES: Record<string, string> = {
  watch: 'W', life: 'L', maint: 'M', hydro: 'H', med: 'D', comms: 'C', brief: 'B', eva: 'E',
};
$('legend').textContent = 'W watch · L life support · M maintenance · H hydroponics · D medical · C comms · B briefing · E EVA · . off';

let last: { plan: Plan; crew: string[]; days: number } | undefined;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

worker.onmessage = (e) => {
  const m = e.data;
  if (m.kind === 'progress') { $('status').textContent = m.text; return; }
  const r = m.result;
  const words: Record<string, string> = {
    optimal: 'Best possible plan (proven).',
    feasible: 'Valid plan. The solver ran out of time before proving it is the best.',
    infeasible: 'No plan can keep every hard rule.',
    unknown: 'The solver ran out of time without finding a plan.',
  };
  $('status').textContent = `${words[r.status]} Solved in ${(r.solveMs / 1000).toFixed(1)} s (${r.variables} variables, ${r.rows} rows).`;
  $('clash').innerHTML = '';
  if (m.clash) {
    const c = m.clash;
    $('clash').innerHTML = c.demandAlone
      ? '<p><b>Clash:</b> the work list itself is impossible, even with every rule switched off.</p>'
      : `<p><b>Clash:</b> these rules cannot all hold. Switch off any one of them and a plan exists:</p><ul>${c.rules.map((x: any) => `<li>${x.id} ${x.name}</li>`).join('')}</ul>`;
  }
  $('score').innerHTML = m.score ? [...m.score.details, `Total: ${m.score.total} (S1 ${m.score.S1}, S2 ${m.score.S2}, S3 ${m.score.S3}, S4 ${m.score.S4})`].map((d: string) => `<li>${d}</li>`).join('') : '';
  $('check').innerHTML = m.violations
    ? (m.violations.length ? m.violations.map((v: any) => `<li>${v.rule}: ${v.message}</li>`).join('') : '<li>Every hard rule checked: no problems.</li>')
    : '';
  last = r.plan ? { plan: r.plan, crew: m.crew, days: m.days } : undefined;
  daySel.innerHTML = '';
  if (last) for (let d = 0; d < last.days; d++) daySel.add(new Option(`Day ${d + 1}`, String(d)));
  draw();
};

function draw() {
  const grid = $('grid') as HTMLTableElement;
  grid.innerHTML = '';
  if (!last) return;
  const d = Number(daySel.value || 0);
  const head = grid.insertRow();
  head.insertCell().textContent = 'Hour';
  for (let h = 0; h < 24; h++) head.insertCell().textContent = String(h).padStart(2, '0');
  for (const name of last.crew) {
    const row = grid.insertRow();
    row.insertCell().textContent = name;
    for (let h = 0; h < 24; h++) {
      const t = d * 24 + h;
      const a = last.plan.assignments.find((x) => x.people.includes(name) && x.start <= t && t < x.start + x.duration);
      const cell = row.insertCell();
      cell.textContent = a ? CODES[a.taskId] ?? '?' : '.';
      if (a) cell.title = `${a.taskName} (${a.jobId})`;
    }
  }
}

daySel.onchange = draw;
$('solve').onclick = () => {
  $('status').textContent = 'Loading solver…';
  worker.postMessage({ scenario: Number(scenarioSel.value), timeLimitSec: 8 });
};
