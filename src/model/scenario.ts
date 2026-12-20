// The scenario: who lives on Outpost Meridian and what work must be done.
// Everything here is plain data, so it is easy to read and change.

export type Skill =
  | 'Command' | 'Flight' | 'Engineering' | 'LifeSupport'
  | 'Medical' | 'Geology' | 'Hydroponics' | 'Comms';

export interface Person {
  name: string;
  skills: Skill[];
  eva: boolean; // certified for surface EVA (spacewalk on the moon's surface)
}

export interface TaskDef {
  id: string;
  name: string;
  skillsAny: Skill[];      // a worker needs at least one of these skills
  duration: number;        // hours
  headcount: number;       // people needed at the same time
  perDay?: number;         // how many times each day...
  perWeek?: number;        // ...or how many times per week
  startHours: number[];    // hours of the day it may start at
  fixedStarts?: number[];  // R7: if set, one job per listed hour, pinned there
  mustInclude?: string[];  // named people who must take part (e.g. Vale at briefing)
  needOneOf?: Skill[];     // at least one worker must have one of these
  isEva?: boolean;
  isWatch?: boolean;
  window?: [number, number]; // one-off jobs: may only start in slots [from, to)
}

// A stretch of time when someone cannot work (illness, for example).
// Slots are hours of the week: day 2 at 06:00 is slot 2 * 24 + 6 = 54.
export interface Unavailable {
  person: string;
  from: number; // first slot off
  to: number;   // first slot back (not included)
  reason: string;
}

// A stretch of time when no EVA may happen (a solar storm, for example).
export interface NoEva { from: number; to: number; reason: string }

export interface Scenario {
  days: number;
  crew: Person[];
  tasks: TaskDef[];
  unavailable?: Unavailable[];
  noEva?: NoEva[];
  customRules?: import('./custom').CustomRule[]; // rules added from templates (2d)
  maxDailyHours?: number; // R4 limit for this week; LIMITS.maxDailyHours if not set
}

// Hours 0..23 helper: range(a, b) = a, a+1, ..., b
export const range = (a: number, b: number) =>
  Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Flexible tasks start on even hours only (00, 02, ... 22). This halves the
// number of choices and speeds the solver up (see README, choice 5).
const even = (hours: number[]) => hours.filter((h) => h % 2 === 0);
// Daylight is 06:00 to 18:00, so a job of length d must start by 18 - d.
const daylightStarts = (d: number) => even(range(6, 18 - d));
// Any time of day, but finishing by midnight (jobs never cross midnight).
const anyStarts = (d: number) => even(range(0, 24 - d));
// Every hour: used by fixed-time tasks, so they can move if R7 is switched off.
const everyHour = (d: number) => range(0, 24 - d);

export const CREW: Person[] = [
  { name: 'Vale', skills: ['Command'], eva: true },
  { name: 'Okoro', skills: ['Flight'], eva: true },
  { name: 'Brandt', skills: ['Engineering'], eva: true },
  { name: 'Singh', skills: ['Engineering', 'LifeSupport'], eva: false },
  { name: 'Duarte', skills: ['Medical', 'LifeSupport'], eva: false },
  { name: 'Lindqvist', skills: ['Geology', 'Engineering'], eva: true }, // Engineering added in tuning (README note 4)
  { name: 'Mbeki', skills: ['Hydroponics', 'LifeSupport'], eva: false },
  { name: 'Tanaka', skills: ['Comms', 'Command'], eva: false },
];

export const TASKS: TaskDef[] = [
  { id: 'watch', name: 'Base watch', skillsAny: ['Command', 'Flight', 'Engineering'],
    duration: 8, headcount: 1, startHours: [0, 8, 16], fixedStarts: [0, 8, 16], isWatch: true },
  { id: 'life', name: 'Life support check', skillsAny: ['LifeSupport'],
    duration: 2, headcount: 1, perDay: 2, startHours: anyStarts(2) },
  { id: 'maint', name: 'Equipment maintenance', skillsAny: ['Engineering'],
    duration: 3, headcount: 1, perDay: 2, startHours: anyStarts(3) },
  { id: 'hydro', name: 'Hydroponics', skillsAny: ['Hydroponics'],
    duration: 3, headcount: 1, perDay: 1, startHours: daylightStarts(3) },
  { id: 'med', name: 'Medical check', skillsAny: ['Medical'],
    duration: 2, headcount: 1, perDay: 1, startHours: anyStarts(2) },
  { id: 'comms', name: 'Comms window', skillsAny: ['Comms'],
    duration: 2, headcount: 1, startHours: everyHour(2), fixedStarts: [9, 21] },
  { id: 'brief', name: 'Morning briefing', skillsAny: [],
    duration: 1, headcount: 4, startHours: everyHour(1), fixedStarts: [8], mustInclude: ['Vale'] },
  { id: 'eva', name: 'Surface EVA', skillsAny: [], needOneOf: ['Geology', 'Engineering'],
    duration: 5, headcount: 2, perWeek: 4, startHours: daylightStarts(5), isEva: true },
];

export const FULL_WEEK: Scenario = { days: 7, crew: CREW, tasks: TASKS };

// Is this person qualified for this task? (The meaning of rule R1.)
// Used by both the solver model and the independent plan checker.
export function qualified(person: Person, task: TaskDef): boolean {
  if (task.isEva && !person.eva) return false;
  if (task.skillsAny.length === 0) return true;
  return task.skillsAny.some((s) => person.skills.includes(s));
}

// The rules' fixed numbers, in one place.
export const LIMITS = {
  sleepHours: 8,       // R3
  maxDailyHours: 10,   // R4
  evaRestHours: 3,     // R5
};

// Short names used in clash reports and the README.
export const RULE_NAMES = {
  R1: 'Skills: tasks are done by people with the needed skills',
  R2: 'One place: nobody does two tasks in the same hour',
  R3: 'Sleep: 8 unbroken off-duty hours every day',
  R4: 'Workload: at most 10 working hours per person per day',
  R5: 'EVA safety: one EVA per person per day, then 3 hours off',
  R6: 'Watch: one person per shift, nobody on two shifts in a row',
  R7: 'Fixed times: briefings at 08:00, comms windows at 09:00 and 21:00',
} as const;

// R4's daily limit for a scenario (Training mode can change it).
export const dailyLimit = (sc: Scenario) => sc.maxDailyHours ?? LIMITS.maxDailyHours;
