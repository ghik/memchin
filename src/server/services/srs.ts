import type { PracticeMode } from '../../shared/types.js';
import { fromStamp, toStamp } from '../../shared/time.js';
import { getProgress, upsertProgress } from '../db.js';

// Bucket delays in minutes
const BUCKET_DELAYS_MINUTES = [
  0, // Immediate
  5, // 5 minutes
  30, // 30 minutes
  4 * 60, // 4 hours
  24 * 60, // 1 day
  3 * 24 * 60, // 3 day
  7 * 24 * 60, // 7 days
  14 * 24 * 60, // 14 days
  30 * 24 * 60, // 30 days
  60 * 24 * 60, // 60 days
  120 * 24 * 60, // 120 days
];

export const MAX_BUCKET = BUCKET_DELAYS_MINUTES.length - 1;

/** Nothing should come due between these hours, local time */
const NIGHT_START_HOUR = 0;
const NIGHT_END_HOUR = 4;
const NIGHT_SHIFT_HOURS = 5;

/**
 * The window does not wrap midnight as it stands, but it used to and may again, so both shapes
 * are handled rather than leaving a `>= 0 ||` that silently matches every hour of the day.
 */
function isNight(date: Date): boolean {
  const hour = date.getHours();
  return NIGHT_START_HOUR < NIGHT_END_HOUR
    ? hour >= NIGHT_START_HOUR && hour < NIGHT_END_HOUR
    : hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR;
}

/**
 * Moves a time that lands in the night past it, so nothing falls due while the learner is
 * asleep and greets them as a backlog in the morning.
 *
 * The shift is wider than the window, so one pass clears it; the loop is for the clocks going
 * back, where the elapsed hours advance the local clock by one fewer and can leave a time still
 * inside. Each pass moves absolute time forward, so it always terminates.
 */
export function shiftOutOfTheNight(date: Date): Date {
  const shifted = new Date(date);
  while (isNight(shifted)) {
    shifted.setTime(shifted.getTime() + NIGHT_SHIFT_HOURS * 60 * 60 * 1000);
  }
  return shifted;
}

export function calculateNextEligible(bucket: number): string {
  const delayMinutes = BUCKET_DELAYS_MINUTES[Math.min(bucket, MAX_BUCKET)];
  // Add ±25% jitter so words from the same session don't all become due at the same time
  const jitter = delayMinutes * (0.75 + Math.random() * 0.5);
  return toStamp(shiftOutOfTheNight(new Date(Date.now() + jitter * 60 * 1000)));
}

export function updateProgress(
  hanzi: string,
  mode: PracticeMode,
  correct: boolean,
  characterMode: boolean
): void {
  const currentProgress = getProgress(hanzi, mode);
  const currentBucket = currentProgress?.bucket ?? 0;

  const isDue =
    !currentProgress?.nextEligible || fromStamp(currentProgress.nextEligible) <= new Date();

  if (!isDue && correct) {
    return;
  }

  let newBucket: number;
  if (correct) {
    newBucket = Math.min(currentBucket + 1, MAX_BUCKET);
  } else {
    newBucket = 0;
  }

  const nextEligible = calculateNextEligible(newBucket);
  upsertProgress(hanzi, mode, newBucket, nextEligible, characterMode);
}
