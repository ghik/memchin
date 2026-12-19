// Practice modes, card/bucket preferences, and the mode predicates.

import type { Stats } from '../../shared/types.js';
import type { PracticeMode } from '../services.js';

export const ALL_MODES: PracticeMode[] = [
  'hanzi2pinyin',
  'english2pinyin',
  'handwriting',
  'pinyin2hanzi',
  'english2hanzi',
];

/**
 * Which mode and scope pairs the UI offers. Not every combination is worth practising: English →
 * Hanzi is not practised at all, English → Pinyin only over whole words, handwriting only over
 * characters, since a character is drawn stroke by stroke and a word is drawn a character at a
 * time, and Pinyin → Hanzi only over words, which is where spelling a word out has anything to it.
 *
 * A display rule, not a data one — the progress rows for the rest stay in the deck untouched, so
 * putting a pair back here brings its history back with it.
 */
export const PRACTISED_SCOPES: Record<PracticeMode, { words: boolean; characters: boolean }> = {
  hanzi2pinyin: { words: true, characters: true },
  english2pinyin: { words: true, characters: false },
  english2hanzi: { words: false, characters: false },
  handwriting: { words: false, characters: true },
  pinyin2hanzi: { words: true, characters: false },
};

export function isPractised(mode: PracticeMode, characterMode: boolean): boolean {
  return PRACTISED_SCOPES[mode][characterMode ? 'characters' : 'words'];
}

/** The modes practised in either scope, for the places that show a mode without one */
export const PRACTISED_MODES: PracticeMode[] = ALL_MODES.filter(
  (mode) => PRACTISED_SCOPES[mode].words || PRACTISED_SCOPES[mode].characters
);

export const savedWordCounts: Record<string, number> = JSON.parse(
  localStorage.getItem('wordCounts') ?? '{}'
);

export const savedCardCollapsed: Record<string, boolean> = JSON.parse(
  localStorage.getItem('cardCollapsed') ?? '{}'
);

export function getCardCollapsed(key: string): boolean {
  return savedCardCollapsed[key] ?? false;
}

export function setCardCollapsed(key: string, collapsed: boolean) {
  savedCardCollapsed[key] = collapsed;
  localStorage.setItem('cardCollapsed', JSON.stringify(savedCardCollapsed));
}

/**
 * Which buckets each card draws from. A card with nothing stored draws from all of them, which
 * is why what is kept is the set turned *off*: buckets go up to MAX_BUCKET and a stored "all"
 * would silently stop including any bucket added later.
 */
export const savedBucketsOff: Record<string, number[]> = JSON.parse(
  localStorage.getItem('bucketsOff') ?? '{}'
);

export function bucketIsOn(key: string, bucket: number): boolean {
  return !(savedBucketsOff[key] ?? []).includes(bucket);
}

/** Turns the whole row on, or the whole row off */
export function setAllBuckets(key: string, on: boolean, bucketCount: number): void {
  savedBucketsOff[key] = on ? [] : Array.from({ length: bucketCount }, (_, bucket) => bucket);
  localStorage.setItem('bucketsOff', JSON.stringify(savedBucketsOff));
}

export function toggleBucket(key: string, bucket: number): void {
  const off = new Set(savedBucketsOff[key] ?? []);
  if (off.has(bucket)) {
    off.delete(bucket);
  } else {
    off.add(bucket);
  }
  savedBucketsOff[key] = [...off].sort((a, b) => a - b);
  localStorage.setItem('bucketsOff', JSON.stringify(savedBucketsOff));
}

/** The buckets a card practises, or undefined when it practises all of them */
export function bucketsFor(key: string, bucketCount: number): number[] | undefined {
  const off = savedBucketsOff[key] ?? [];
  if (off.length === 0) {
    return undefined;
  }
  const on: number[] = [];
  for (let bucket = 0; bucket < bucketCount; bucket++) {
    if (!off.includes(bucket)) {
      on.push(bucket);
    }
  }
  return on;
}

export function modeKey(mode: PracticeMode, charMode: boolean): string {
  return charMode ? `${mode}:char` : mode;
}

export function parseCardKey(key: string): { mode: PracticeMode; cm: boolean } {
  if (key.endsWith(':char')) {
    return { mode: key.slice(0, -5) as PracticeMode, cm: true };
  }
  return { mode: key as PracticeMode, cm: false };
}

export function getModeWordCount(
  mode: PracticeMode,
  charMode: boolean,
  selection?: string
): number {
  const key = selection ? `${modeKey(mode, charMode)}:${selection}` : modeKey(mode, charMode);
  return savedWordCounts[key] ?? 10;
}

export function setModeWordCount(
  mode: PracticeMode,
  charMode: boolean,
  count: number,
  selection?: string
) {
  const key = selection ? `${modeKey(mode, charMode)}:${selection}` : modeKey(mode, charMode);
  savedWordCounts[key] = count;
  localStorage.setItem('wordCounts', JSON.stringify(savedWordCounts));
}

// A mode saved before it was dropped from the UI would otherwise stay current with no card to
// show it, and the first practice started would run in it
export let currentMode: PracticeMode = (() => {
  const saved = localStorage.getItem('mode') as PracticeMode | null;
  return saved && PRACTISED_MODES.includes(saved) ? saved : 'hanzi2pinyin';
})();

// words that were new (bucket null) and shown answer on first round
export let characterMode = false;

export function isPinyinMode(): boolean {
  return currentMode === 'hanzi2pinyin' || currentMode === 'english2pinyin';
}

export const MODE_LABELS: Record<PracticeMode, string> = {
  hanzi2pinyin: 'Hanzi → Pinyin',
  english2hanzi: 'English → Hanzi',
  english2pinyin: 'English → Pinyin',
  handwriting: 'Handwriting',
  pinyin2hanzi: 'Pinyin → Hanzi',
};

export const BUCKET_LABELS = [
  'now',
  '5m',
  '30m',
  '4h',
  '1d',
  '3d',
  '7d',
  '14d',
  '30d',
  '60d',
  '120d',
];

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function makeBucketTimings(s: Stats): string {
  return (
    s.buckets
      .map((_, i) => `<span class="bucket-timing">${BUCKET_LABELS[i] ?? ''}</span>`)
      .join('') +
    // Nothing to label, but it holds the column the all-or-nothing button takes below, so the
    // intervals stay over the buckets they belong to
    `<span class="bucket-timing bucket-all-spacer"></span>`
  );
}

/** True when the card practises every bucket, which is what the all-or-nothing button flips */
export function allBucketsOn(s: Stats): boolean {
  const key = modeKey(s.mode, s.characterMode);
  return s.buckets.every((_, bucket) => bucketIsOn(key, bucket));
}

export function makeBucketBar(s: Stats): string {
  const key = modeKey(s.mode, s.characterMode);
  return (
    s.buckets
      .map((count, i) => {
        const due = s.dueBuckets[i] || 0;
        const dueLabel = due > 0 ? `<span class="bucket-due">${due}</span> ` : '';
        const off = bucketIsOn(key, i) ? '' : ' bucket-off';
        const state = off ? 'not practised' : 'practised';
        return (
          `<button class="bucket-count${off}" data-bucket="${i}" ` +
          `title="Bucket ${i}: ${count} total, ${due} due — ${state}, click to change">` +
          `${dueLabel}${count}</button>`
        );
      })
      .join('') +
    // One click for the whole row, since picking out one bucket usually means clearing the rest
    `<button class="bucket-all-btn" title="${
      allBucketsOn(s) ? 'Practise none of them' : 'Practise all of them'
    }">${allBucketsOn(s) ? 'none' : 'all'}</button>`
  );
}

/**
 * What is coming today and tomorrow, counted the way the due button counts: only the buckets
 * this card actually practises. Sits in the header, so it is still there when the card is
 * collapsed and the chart is two clicks away.
 */
export function dueSoonLabel(s: Stats): string {
  const key = modeKey(s.mode, s.characterMode);
  const forDay = (day: number) =>
    (s.dueSoon?.[day] ?? []).reduce(
      (sum, count, bucket) => sum + (bucketIsOn(key, bucket) ? count : 0),
      0
    );
  return `${s.learned} learned · ${forDay(0)} today · ${forDay(1)} tomorrow`;
}

/** What the due button offers, once the buckets turned off are taken out of it */
export function dueInSelectedBuckets(s: Stats): number {
  const key = modeKey(s.mode, s.characterMode);
  return s.dueBuckets.reduce(
    (sum, due, bucket) => sum + (bucketIsOn(key, bucket) ? due || 0 : 0),
    0
  );
}

/**
 * Buckets shade from warm to cool as they mature, which is what makes a stack of them readable
 * at a glance: a day that is mostly red is a day of words you have only just met. The bucket
 * pills carry the same colour, so the row below the chart doubles as its legend.
 */
export function bucketColour(bucket: number, bucketCount: number): string {
  const t = bucketCount > 1 ? bucket / (bucketCount - 1) : 0;
  return `hsl(${Math.round(8 + t * 142)} 58% 50%)`;
}

/** Whether the question is asked in English, which is everything but showing the hanzi itself */
export function isEnglishPrompt(): boolean {
  return (
    currentMode === 'english2hanzi' ||
    currentMode === 'english2pinyin' ||
    currentMode === 'handwriting' ||
    currentMode === 'pinyin2hanzi'
  );
}

/**
 * Whether the prompt names the word by its reading as well as its meaning, which the modes that
 * ask for the characters do: without it the question would be which word is meant, not how it is
 * written, and two words that mean the same thing would both be right.
 */
export function promptGivesReading(): boolean {
  return currentMode === 'handwriting' || currentMode === 'pinyin2hanzi';
}

/** Whether the answer is the characters themselves, however they are entered */
export function answerIsHanzi(): boolean {
  return currentMode === 'english2hanzi' || currentMode === 'pinyin2hanzi';
}

/** Whether the answer is written on the ink pad and read back as text */
export function isInkMode(): boolean {
  return currentMode === 'pinyin2hanzi';
}

export function selectMode(mode: PracticeMode, cm: boolean): void {
  currentMode = mode;
  characterMode = cm;
  localStorage.setItem('mode', mode);
}

export function applyMode(mode: PracticeMode, cm: boolean): void {
  currentMode = mode;
  characterMode = cm;
}
