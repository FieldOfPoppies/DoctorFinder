export const OUTCOMES = ['none', 'otherDone', 'declined', 'followup'] as const;

export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_LABELS: Record<Outcome, string> = {
  none: 'Offen',
  otherDone: 'Sonstige erledigt',
  declined: 'Abgelehnt',
  followup: 'Follow-up',
};

const OUTCOME_CSV_VALUES: Record<Outcome, string> = {
  none: 'offen',
  otherDone: 'sonstige erledigt',
  declined: 'abgelehnt',
  followup: 'Follow-up',
};

export function isOutcome(value: unknown): value is Outcome {
  return typeof value === 'string' && (OUTCOMES as readonly string[]).includes(value);
}

export function doneForOutcome(outcome: Outcome): boolean {
  return outcome !== 'none';
}

export function outcomeFromDone(done: boolean, previous?: Outcome): Outcome {
  if (!done) return 'none';
  if (previous && previous !== 'none') return previous;
  return 'otherDone';
}

export function outcomeCsvValue(outcome: Outcome): string {
  return OUTCOME_CSV_VALUES[outcome];
}

export function parseOutcome(raw: string | undefined, done: boolean): Outcome {
  const value = raw?.trim().toLocaleLowerCase('de-DE') ?? '';

  switch (value) {
    case 'none':
    case 'offen':
    case 'open':
      return 'none';
    case 'otherdone':
    case 'sonstige erledigt':
    case 'sonstig':
      return 'otherDone';
    case 'declined':
    case 'abgelehnt':
      return 'declined';
    case 'followup':
    case 'follow-up':
    case 'termin':
    case 'zusage':
      return 'followup';
    default:
      return done ? 'otherDone' : 'none';
  }
}
