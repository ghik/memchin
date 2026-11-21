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

/**
 * How far either side of its interval a review may land, as a fraction of it.
 *
 * A session puts a whole round of words to bed at once, and without the spread they all come back
 * at once too, however far ahead that is. At half the interval the days either side of a heavy
 * session are reached as readily as the day itself, which is what keeps a forecast flat.
 */
export const REVIEW_SPREAD = 0.5;

/** Nothing should come due between these hours, local time */
const NIGHT_START_HOUR = 1;
const NIGHT_END_HOUR = 6;

/**
 * How far a review inside the window is carried.
 *
 * The width of the window, which is the least that clears it — and not a figure of its own, which
 * would be a third number to keep in step with the two above. Carried rather than clamped to the
 * hour the window ends on: that would bring every review the night touches due on the same minute,
 * where this keeps the minutes they had and lands them across the morning in the same order.
 */
const NIGHT_SHIFT_HOURS = NIGHT_END_HOUR - NIGHT_START_HOUR;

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
 * One pass clears it: the window ends on the hour it names, so a time at its start lands exactly
 * outside. The loop is for the clocks going back, where the elapsed hours advance the local clock
 * by one fewer and can leave a time still inside. Each pass moves absolute time forward, so it
 * always terminates.
 */
export function shiftOutOfTheNight(date: Date): Date {
  const shifted = new Date(date);
  while (isNight(shifted)) {
    shifted.setTime(shifted.getTime() + NIGHT_SHIFT_HOURS * 60 * 60 * 1000);
  }
  return shifted;
}

/**
 * Where an answer leaves a word that was in `bucket`.
 *
 * Right moves it up one, and the top bucket is as far as up goes. Wrong sends it back to the
 * first interval rather than to no interval at all: a word that had got somewhere is not a word
 * never seen before, and being asked again this instant is the schedule for one that is. Only a
 * word that had got nowhere — the first bucket or none — starts again from the beginning.
 */
export function nextBucket(bucket: number, correct: boolean): number {
  if (correct) {
    return Math.min(bucket + 1, MAX_BUCKET);
  }
  return bucket > 1 ? 1 : 0;
}

/** `stamp` carried forward by `days`, kept out of the quiet window as any new date is */
export function putOffBy(stamp: string, days: number): string {
  const due = new Date(fromStamp(stamp).getTime() + days * 24 * 60 * 60 * 1000);
  return toStamp(shiftOutOfTheNight(due));
}

export function calculateNextEligible(bucket: number): string {
  const delayMinutes = BUCKET_DELAYS_MINUTES[Math.min(bucket, MAX_BUCKET)];
  return toStamp(shiftOutOfTheNight(new Date(Date.now() + spreadDelay(delayMinutes) * 60 * 1000)));
}

/** `delay` with the spread applied, so two words retired together are not asked together */
export function spreadDelay(delay: number): number {
  return delay * (1 - REVIEW_SPREAD + Math.random() * 2 * REVIEW_SPREAD);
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

  const bucket = nextBucket(currentBucket, correct);
  upsertProgress(hanzi, mode, bucket, calculateNextEligible(bucket), characterMode);
}
