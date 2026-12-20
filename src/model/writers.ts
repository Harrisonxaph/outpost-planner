// Write the neutral model in each solver's text format.
import { Model, Term } from './build';

const fmt = (terms: Term[]) => {
  // Merge repeated variables and wrap long lines (LP readers dislike huge lines).
  const merged = new Map<string, number>();
  for (const [c, v] of terms) merged.set(v, (merged.get(v) ?? 0) + c);
  const parts: string[] = [];
  for (const [v, c] of merged) if (c !== 0) parts.push(`${c < 0 ? '-' : '+'} ${Math.abs(c)} ${v}`);
  if (parts.length === 0) parts.push('+ 0 nightMax');
  const lines: string[] = [];
  for (let i = 0; i < parts.length; i += 12) lines.push(parts.slice(i, i + 12).join(' '));
  return lines.join('\n  ');
};

// CPLEX LP format, read by HiGHS.
export function toLP(m: Model): string {
  const out = ['Minimize', ` obj: ${fmt(m.objective)}`, 'Subject To'];
  for (const r of m.rows) out.push(` ${r.name}: ${fmt(r.terms)} ${r.op} ${r.rhs}`);
  out.push('Bounds');
  for (const v of m.continuous) out.push(` 0 <= ${v} <= 1000`);
  out.push('Binary', ...m.binaries.map((v) => ` ${v}`), 'End');
  return out.join('\n');
}

// SMT-LIB2 with integer 0/1 variables, read by Z3's optimiser.
export function toSMT(m: Model): string {
  const sum = (terms: Term[]) => {
    const merged = new Map<string, number>();
    for (const [c, v] of terms) merged.set(v, (merged.get(v) ?? 0) + c);
    const parts = [...merged].filter(([, c]) => c !== 0).map(([v, c]) => (c === 1 ? v : `(* ${c < 0 ? `(- ${-c})` : c} ${v})`));
    return parts.length === 0 ? '0' : parts.length === 1 ? parts[0] : `(+ ${parts.join(' ')})`;
  };
  const out: string[] = [];
  for (const v of m.binaries) out.push(`(declare-const ${v} Int)(assert (and (>= ${v} 0) (<= ${v} 1)))`);
  for (const v of m.continuous) out.push(`(declare-const ${v} Int)(assert (>= ${v} 0))`);
  for (const r of m.rows) out.push(`(assert (${r.op} ${sum(r.terms)} ${r.rhs}))`);
  out.push(`(minimize ${sum(m.objective)})`);
  return out.join('\n');
}
