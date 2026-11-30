export const OUTCOMES = ['none', 'declined', 'otherDone', 'waitlist', 'appointment', 'retry'] as const;

export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_LABELS: Record<Outcome, string> = {
  none: 'Offen',
  otherDone: 'Erledigt',
  declined: 'Abgelehnt',
  waitlist: 'Warteliste',
  appointment: 'Termin vereinbart',
  retry: 'Nicht Erreicht',
};

const OUTCOME_CSV_VALUES: Record<Outcome, string> = {
  none: 'offen',
  otherDone: OUTCOME_LABELS.otherDone,
  declined: 'abgelehnt',
  waitlist: OUTCOME_LABELS.waitlist,
  appointment: OUTCOME_LABELS.appointment,
  retry: OUTCOME_LABELS.retry,
};

const WAITLIST_CALL_CSV_VALUE = 'Warteliste (selbst anrufen)';

export function isOutcome(value: unknown): value is Outcome {
  return typeof value === 'string' && (OUTCOMES as readonly string[]).includes(value);
}

export function storedOutcome(value: unknown): Outcome | undefined {
  return isOutcome(value) ? value : value === 'followup' ? 'none' : undefined;
}

export function doneForOutcome(outcome: Outcome): boolean {
  return outcome === 'otherDone' || outcome === 'declined';
}

export function supportsWeekdayFilter(outcome: Outcome): boolean {
  return outcome === 'none' || outcome === 'retry';
}

export function outcomeFromDone(done: boolean, previous?: Outcome): Outcome {
  if (!done) return 'none';
  if (previous && doneForOutcome(previous)) return previous;
  return 'otherDone';
}

export function outcomeCsvValue(outcome: Outcome, waitlistCall = false): string {
  return outcome === 'waitlist' && waitlistCall ? WAITLIST_CALL_CSV_VALUE : OUTCOME_CSV_VALUES[outcome];
}

export function parseWaitlistCall(raw: string | undefined): boolean {
  return raw?.trim().toLocaleLowerCase('de-DE') === WAITLIST_CALL_CSV_VALUE.toLocaleLowerCase('de-DE');
}

export function parseOutcome(raw: string | undefined, done: boolean): Outcome {
  const value = raw?.trim().toLocaleLowerCase('de-DE') ?? '';

  switch (value) {
    case 'none':
    case 'offen':
    case 'open':
      return 'none';
    case 'otherdone':
    case 'erledigt':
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
      return 'none';
    case 'waitlist':
    case 'warteliste':
    case 'warteliste (selbst anrufen)':
      return 'waitlist';
    case 'appointment':
    case 'termin vereinbart':
      return 'appointment';
    case 'retry':
    case 'nicht erreicht':
    case 'erneut anrufen':
      return 'retry';
    default:
      return done ? 'otherDone' : 'none';
  }
}
