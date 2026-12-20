// What a finished plan looks like: a list of jobs, each with a start hour and people.
export interface Assignment {
  jobId: string;     // e.g. "life_d2_k1"
  taskId: string;    // e.g. "life"
  taskName: string;
  start: number;     // slot = hour of the week (0..167)
  duration: number;
  people: string[];
}
export interface Plan { assignments: Assignment[] }
