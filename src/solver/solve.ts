// Runs HiGHS on the model and turns the answer back into a readable plan.
// Works the same in Node (tests) and in the browser worker: the caller passes
// in a loaded HiGHS instance.
import { buildModel, BuildOptions, Job, RuleId, assignmentKey } from '../model/build';
import { toLP } from '../model/writers';
import { Scenario, RULE_NAMES } from '../model/scenario';

export interface Highs { solve(lp: string, options?: Record<string, unknown>): any }

export interface Assignment {
  jobId: string;
  taskId: string;
  taskName: string;
  start: number;     // slot (hour of the week)
  duration: number;
  people: string[];
}
export interface Plan { assignments: Assignment[] }

export interface SolveResult {
  // optimal = proven best; feasible = a valid plan, maybe not the best;
  // infeasible = no plan can satisfy every hard rule; unknown = ran out of time.
  status: 'optimal' | 'feasible' | 'infeasible' | 'unknown';
  plan?: Plan;
  solveMs: number;
  variables: number;
  rows: number;
}

export interface SolveOptions extends BuildOptions {
  timeLimitSec?: number;
}

export function solve(highs: Highs, sc: Scenario, opts: SolveOptions = {}): SolveResult {
  const { model, jobs } = buildModel(sc, opts);
  const t0 = performance.now();
  const r = highs.solve(toLP(model), { time_limit: opts.timeLimitSec ?? 10, mip_rel_gap: 0.01 });
  const solveMs = Math.round(performance.now() - t0);
  const base = { solveMs, variables: model.binaries.length + model.continuous.length, rows: model.rows.length };
  const hasPlan = Number.isFinite(r.ObjectiveValue) && r.Columns && Object.keys(r.Columns).length > 0;
  if (r.Status === 'Optimal') return { ...base, status: 'optimal', plan: decode(r, jobs, sc) };
  if (r.Status === 'Infeasible') return { ...base, status: 'infeasible' };
  if (hasPlan) return { ...base, status: 'feasible', plan: decode(r, jobs, sc) };
  return { ...base, status: 'unknown' };
}

// Read the yes/no answers back into a list of assignments.
function decode(r: any, jobs: Job[], sc: Scenario): Plan {
  const on = (v: string) => (r.Columns[v]?.Primal ?? 0) > 0.5;
  const assignments: Assignment[] = [];
  for (const j of jobs) for (const s of j.starts) {
    if (!on(`z_${j.index}_${s}`)) continue;
    const people = sc.crew.filter((_, p) => on(`w_${j.index}_${s}_${p}`)).map((c) => c.name);
    assignments.push({ jobId: j.id, taskId: j.task.id, taskName: j.task.name, start: s, duration: j.task.duration, people });
  }
  return { assignments: assignments.sort((a, b) => a.start - b.start) };
}

// The plan's assignments as keys, to pass to the next solve for S4 stability.
export function planKeys(plan: Plan): Set<string> {
  return new Set(plan.assignments.flatMap((a) => a.people.map((p) => assignmentKey(a.jobId, a.start, p))));
}

// ---------------- Clash report ----------------
// When no plan exists, find a smallest group of hard rules that cannot all
// hold together. Method ("deletion filter"): start with every rule switched
// on. Try switching each rule off in turn. If the problem is STILL impossible
// without it, that rule is not needed for the clash, so leave it off.
// The rules left on at the end clash: drop any one of them and a plan exists.
export interface ClashReport {
  rules: { id: RuleId; name: string }[];
  // True if the work list itself is impossible even with every rule off
  // (for example a task nobody on the base can do).
  demandAlone: boolean;
  solves: number;
}

const ALL: RuleId[] = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'];
const NO_PENALTIES = { S1: 0, S2: 0, S3: 0, S4: 0 };

export function findClash(highs: Highs, sc: Scenario, opts: SolveOptions = {}): ClashReport {
  let solves = 0;
  // Only feasibility matters here, so penalties are switched off (much faster).
  const possible = (rulesOn: RuleId[]) => {
    solves++;
    const off = ALL.filter((r) => !rulesOn.includes(r));
    const res = solve(highs, sc, { ...opts, weights: NO_PENALTIES, rulesOff: off, timeLimitSec: opts.timeLimitSec ?? 20 });
    // If time runs out we can't tell; treat it as "possible" so the rule is kept (cautious).
    return res.status !== 'infeasible';
  };
  const startOn = ALL.filter((r) => !(opts.rulesOff ?? []).includes(r));
  if (!possible([])) return { rules: [], demandAlone: true, solves };
  let on = [...startOn];
  for (const r of startOn) {
    const without = on.filter((x) => x !== r);
    if (!possible(without)) on = without;
  }
  return { rules: on.map((id) => ({ id, name: RULE_NAMES[id] })), demandAlone: false, solves };
}
