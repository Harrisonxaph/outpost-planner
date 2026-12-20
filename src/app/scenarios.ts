// Scenarios offered on the page: the full week, plus the test scenarios
// (some impossible on purpose, to show the clash report).
import { FULL_WEEK, Scenario } from '../model/scenario';
import { FEASIBLE, INFEASIBLE } from '../../test/scenarios';

export const PAGE_SCENARIOS: { name: string; sc: Scenario }[] = [
  { name: 'Full week', sc: FULL_WEEK },
  ...FEASIBLE.filter((f) => !f.rulesOff && f.name !== 'Full week').map((f) => ({ name: f.name, sc: f.sc })),
  ...INFEASIBLE.map((s) => ({ name: `${s.name} (impossible)`, sc: s.sc })),
];
