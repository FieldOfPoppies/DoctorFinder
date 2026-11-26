import { describe, expect, it } from 'vitest';
import { progressAnnouncement, progressLabel, progressPercent } from '../../src/domain/searchProgress';

describe('searchProgress', () => {
  it('labels the current step for visual display', () => {
    expect(progressLabel({ phase: 'connect', variant: 'plain' })).toContain('Grundsuche');
    expect(progressLabel({ phase: 'list', variant: 'plain', current: 2, total: 3 })).toContain('2/3');
    expect(progressLabel({ phase: 'details', variant: 'pt', current: 12, total: 54 })).toContain('12/54');
    expect(progressLabel({ phase: 'merge' })).toContain('zusammengeführt');
  });

  it('announces only meaningful phase changes', () => {
    const first = progressAnnouncement({ phase: 'details', variant: 'plain', current: 1, total: 54 });
    const second = progressAnnouncement({ phase: 'details', variant: 'plain', current: 12, total: 54 });
    expect(first).toBe(second);
    expect(first).not.toContain('12/54');
  });

  it('calculates step progress only when a total is known', () => {
    expect(progressPercent({ phase: 'connect' })).toBeNull();
    expect(progressPercent({ phase: 'list', current: 2, total: 3 })).toBe(67);
    expect(progressPercent({ phase: 'details', current: 12, total: 54 })).toBe(22);
  });
});
