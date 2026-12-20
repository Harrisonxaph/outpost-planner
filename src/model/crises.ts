// Crises (Stage 2a). Each crisis is a change to the scenario, starting at a
// given hour of the week. Re-planning then solves again with:
//   - the past frozen (jobs that already started stay put), and
//   - S4 stability, so the rest of the week moves as little as possible.
import { Scenario, range } from './scenario';

export type Crisis =
  | { kind: 'illness'; at: number; person: string; hours: number }
  | { kind: 'solar_storm'; at: number }
  | { kind: 'equipment_failure'; at: number }
  | { kind: 'double'; at: number; person: string; hours: number };

export const STORM_HOURS = 12;
export const REPAIR = { hours: 6, engineers: 2, within: 24 };

export function describeCrisis(c: Crisis): string {
  const when = `day ${Math.floor(c.at / 24) + 1} ${String(c.at % 24).padStart(2, '0')}:00`;
  switch (c.kind) {
    case 'illness': return `${c.person} is ill for ${c.hours} h from ${when}.`;
    case 'solar_storm': return `Solar storm from ${when}: no EVA for ${STORM_HOURS} h.`;
    case 'equipment_failure': return `Equipment failure at ${when}: a ${REPAIR.hours} h repair by ${REPAIR.engineers} engineers within ${REPAIR.within} h.`;
    case 'double': return `Double crisis at ${when}: ${c.person} ill for ${c.hours} h AND an equipment failure.`;
  }
}

export function applyCrisis(sc: Scenario, c: Crisis): Scenario {
  const end = sc.days * 24;
  switch (c.kind) {
    case 'illness':
      return { ...sc, unavailable: [...(sc.unavailable ?? []), { person: c.person, from: c.at, to: Math.min(end, c.at + c.hours), reason: 'ill' }] };
    case 'solar_storm':
      return { ...sc, noEva: [...(sc.noEva ?? []), { from: c.at, to: Math.min(end, c.at + STORM_HOURS), reason: 'solar storm' }] };
    case 'equipment_failure': {
      const n = sc.tasks.filter((t) => t.id.startsWith('repair')).length;
      return {
        ...sc,
        tasks: [...sc.tasks, {
          id: n ? `repair${n + 1}` : 'repair', name: 'Emergency repair', skillsAny: ['Engineering'],
          duration: REPAIR.hours, headcount: REPAIR.engineers, perWeek: 1,
          startHours: range(0, 24 - REPAIR.hours), window: [c.at, Math.min(end, c.at + REPAIR.within)],
        }],
      };
    }
    case 'double':
      return applyCrisis(applyCrisis(sc, { kind: 'illness', at: c.at, person: c.person, hours: c.hours }), { kind: 'equipment_failure', at: c.at });
  }
}
