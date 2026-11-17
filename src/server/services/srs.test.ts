import { describe, it, expect } from 'vitest';
import { MAX_BUCKET, calculateNextEligible, nextBucket, shiftOutOfTheNight } from './srs.js';
import { fromStamp, toStamp } from '../../shared/time.js';

/** Built from local-time parts, since the night window is expressed in local time */
function at(hour: number, minute = 0): Date {
  return new Date(2026, 7, 21, hour, minute, 0, 0);
}

describe('shiftOutOfTheNight', () => {
  it('leaves waking hours alone, midnight and the late evening included', () => {
    for (const hour of [0, 4, 9, 12, 18, 22, 23]) {
      expect(shiftOutOfTheNight(at(hour)).getTime()).toBe(at(hour).getTime());
    }
  });

  it('moves the small hours into the morning, keeping the minutes', () => {
    expect(shiftOutOfTheNight(at(1, 30)).getHours()).toBe(6);
    expect(shiftOutOfTheNight(at(1, 30)).getMinutes()).toBe(30);
    expect(shiftOutOfTheNight(at(3, 59)).getHours()).toBe(8);
  });

  it('never returns a time inside the window', () => {
    for (let hour = 0; hour < 24; hour++) {
      const shifted = shiftOutOfTheNight(at(hour)).getHours();
      expect(shifted < 1 || shifted >= 4, `${hour} landed at ${shifted}`).toBe(true);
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

describe('nextBucket', () => {
  it('moves up one for a right answer, and no further than the top', () => {
    expect(nextBucket(0, true)).toBe(1);
    expect(nextBucket(5, true)).toBe(6);
    expect(nextBucket(MAX_BUCKET, true)).toBe(MAX_BUCKET);
  });

  it('sends a word that had got somewhere back to the first interval, not to none', () => {
    expect(nextBucket(2, false)).toBe(1);
    expect(nextBucket(9, false)).toBe(1);
    expect(nextBucket(MAX_BUCKET, false)).toBe(1);
  });

  it('starts a word that had got nowhere from the beginning', () => {
    expect(nextBucket(0, false)).toBe(0);
    expect(nextBucket(1, false)).toBe(0);
  });
});

describe('calculateNextEligible', () => {
  it('never schedules into the night, whichever bucket', () => {
    for (let bucket = 0; bucket <= MAX_BUCKET; bucket++) {
      for (let run = 0; run < 20; run++) {
        const hour = fromStamp(calculateNextEligible(bucket)).getHours();
        expect(hour < 1 || hour >= 4, `bucket ${bucket} landed at ${hour}`).toBe(true);
      }
    }
  });
});
