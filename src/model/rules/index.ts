// The list of rules. To add a rule: write a file like r4-workload.ts with an
// apply function, give it an ID, and add one line to HARD_RULES below.
import { Ctx, RuleId } from '../build';
import { applyR1 } from './r1-skills';
import { applyR2 } from './r2-one-place';
import { applyR3 } from './r3-sleep';
import { applyR4 } from './r4-workload';
import { applyR5 } from './r5-eva-safety';
import { applyR6 } from './r6-watch';
import { applyR7 } from './r7-fixed-times';
import { applyS1, applyS2, applyS3, applyS4, SoftId } from './soft';

export { DEFAULT_WEIGHTS, SOFT_NAMES, PREFERENCES } from './soft';
export type { SoftId, SoftWeights } from './soft';

export const HARD_RULES: { id: RuleId; apply: (ctx: Ctx) => void }[] = [
  { id: 'R1', apply: applyR1 },
  { id: 'R2', apply: applyR2 },
  { id: 'R3', apply: applyR3 },
  { id: 'R4', apply: applyR4 },
  { id: 'R5', apply: applyR5 },
  { id: 'R6', apply: applyR6 },
  { id: 'R7', apply: applyR7 },
];

export const SOFT_RULES: { id: SoftId; apply: (ctx: Ctx, weight: number) => void }[] = [
  { id: 'S1', apply: applyS1 },
  { id: 'S2', apply: applyS2 },
  { id: 'S3', apply: applyS3 },
  { id: 'S4', apply: applyS4 },
];
