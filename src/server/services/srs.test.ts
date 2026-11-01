import { describe, it, expect } from 'vitest';
import { MAX_BUCKET, calculateNextEligible, shiftOutOfTheNight } from './srs.js';
import { fromStamp, toStamp } from '../../shared/time.js';

/** Built from local-time parts, since the night window is expressed in local time */
function at(hour: number, minute = 0): Date {
  return new Date(2026, 7, 21, hour, minute, 0, 0);
}

describe('shiftOutOfTheNight', () => {
  it('leaves waking hours alone, the late evening included', () => {
    for (const hour of [4, 9, 12, 18, 22, 23]) {
      expect(shiftOutOfTheNight(at(hour)).getTime()).toBe(at(hour).getTime());
    }
  });

  it('moves midnight into the morning, keeping the minutes', () => {
    expect(shiftOutOfTheNight(at(0, 30)).getHours()).toBe(5);
    expect(shiftOutOfTheNight(at(0, 30)).getMinutes()).toBe(30);
  });

  it('moves the small hours into the morning', () => {
    expect(shiftOutOfTheNight(at(1)).getHours()).toBe(6);
    expect(shiftOutOfTheNight(at(3, 59)).getHours()).toBe(8);
  });

  it('never returns a time inside the window', () => {
    for (let hour = 0; hour < 24; hour++) {
      expect(shiftOutOfTheNight(at(hour)).getHours()).toBeGreaterThanOrEqual(4);
    }
  });

  it('does not move a time backwards', () => {
    for (let hour = 0; hour < 24; hour++) {
      expect(shiftOutOfTheNight(at(hour)).getTime()).toBeGreaterThanOrEqual(at(hour).getTime());
    }
  });
});

describe('stamps', () => {
  it('round-trip as UTC, not local time', () => {
    const date = new Date('2026-08-21T10:52:54.000Z');
    expect(toStamp(date)).toBe('2026-08-21 10:52:54');
    expect(fromStamp('2026-08-21 10:52:54').toISOString()).toBe(date.toISOString());
  });
});

describe('calculateNextEligible', () => {
  it('never schedules into the night, whichever bucket', () => {
    for (let bucket = 0; bucket <= MAX_BUCKET; bucket++) {
      for (let run = 0; run < 20; run++) {
        expect(fromStamp(calculateNextEligible(bucket)).getHours()).toBeGreaterThanOrEqual(4);
      }
    }
  });
});
