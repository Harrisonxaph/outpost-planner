// Test scenarios: variations on the full week. Each is plain data.
import { FULL_WEEK, Scenario, Unavailable } from '../src/model/scenario';

export const ill = (person: string, fromDay: number, toDay: number): Unavailable =>
  ({ person, from: fromDay * 24, to: (toDay + 1) * 24, reason: 'ill' });
export const withIll = (sc: Scenario, ...u: Unavailable[]): Scenario => ({ ...sc, unavailable: [...(sc.unavailable ?? []), ...u] });
export const withTask = (sc: Scenario, id: string, change: object): Scenario =>
  ({ ...sc, tasks: sc.tasks.map((t) => (t.id === id ? { ...t, ...change } : t)) });

// Days are counted from 0 here (day 0 = the README's "day 1").
export const INFEASIBLE: { name: string; sc: Scenario; why: string }[] = [
  { name: 'Tanaka ill all week', sc: withIll(FULL_WEEK, ill('Tanaka', 0, 6)), why: 'nobody else has Comms' },
  { name: 'Duarte ill on day 4', sc: withIll(FULL_WEEK, ill('Duarte', 3, 3)), why: 'nobody else has Medical' },
  { name: 'Mbeki ill on day 5', sc: withIll(FULL_WEEK, ill('Mbeki', 4, 4)), why: 'nobody else has Hydroponics' },
  { name: 'Vale ill on day 2', sc: withIll(FULL_WEEK, ill('Vale', 1, 1)), why: 'the briefing must include Vale' },
  { name: 'Four comms windows a day', sc: withTask(FULL_WEEK, 'comms', { fixedStarts: [3, 9, 15, 21] }), why: 'Tanaka can never sleep 8 hours' },
  { name: 'Briefing needs 9 people', sc: withTask(FULL_WEEK, 'brief', { headcount: 9 }), why: 'only 8 crew' },
  { name: 'Only Vale and Tanaka can watch on day 3', sc: withIll(FULL_WEEK, ill('Okoro', 2, 2), ill('Brandt', 2, 2), ill('Singh', 2, 2), ill('Lindqvist', 2, 2)), why: 'only 4 crew left: 47 hours of work, R4 allows 4 x 10 = 40' },
  { name: 'Watch shifts of 12 hours', sc: withTask(FULL_WEEK, 'watch', { duration: 12, fixedStarts: [0, 12], startHours: [0, 12] }), why: 'a 12 h shift breaks the 10 h limit' },
];

// Expected smallest clash for each impossible scenario, by name.
export const EXPECTED_CLASH: Record<string, string> = {
  'Tanaka ill all week': 'R1',
  'Duarte ill on day 4': 'R1',
  'Mbeki ill on day 5': 'R1',
  'Vale ill on day 2': 'R1',
  'Four comms windows a day': 'R1+R3+R7',
  'Briefing needs 9 people': 'DEMAND',
  'Only Vale and Tanaka can watch on day 3': 'R4',
  'Watch shifts of 12 hours': 'R4',
};

// Scenarios that must have a valid plan.
export const FEASIBLE: { name: string; sc: Scenario; rulesOff?: ('R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7')[] }[] = [
  { name: 'Full week', sc: FULL_WEEK },
  { name: 'Three days', sc: { ...FULL_WEEK, days: 3, tasks: FULL_WEEK.tasks.map((t) => (t.id === 'eva' ? { ...t, perWeek: 2 } : t)) } },
  { name: 'Okoro ill on day 3', sc: withIll(FULL_WEEK, ill('Okoro', 2, 2)) },
  { name: 'Lindqvist ill on days 1-2', sc: withIll(FULL_WEEK, ill('Lindqvist', 0, 1)) },
  { name: 'Brandt ill on day 6', sc: withIll(FULL_WEEK, ill('Brandt', 5, 5)) },
  { name: 'Tanaka off 12:00-18:00 on day 2', sc: withIll(FULL_WEEK, { person: 'Tanaka', from: 24 + 12, to: 24 + 18, reason: 'rest' }) },
  { name: 'Only 2 EVAs this week', sc: withTask(FULL_WEEK, 'eva', { perWeek: 2 }) },
  { name: 'R7 switched off', sc: FULL_WEEK, rulesOff: ['R7'] },
  { name: 'R6 switched off', sc: FULL_WEEK, rulesOff: ['R6'] },
  { name: 'R3 switched off', sc: FULL_WEEK, rulesOff: ['R3'] },
];
