/**
 * Which characters a round of mix-up practice asks about.
 *
 * The point of the round is the contrast, so it asks whole groups: every character it puts up is
 * accompanied by everything that character is taken for. Partners of partners come along with
 * them — 伯 is confused with 旦 and with 怕, so a round holding 伯 holds both — which makes a group
 * everything joined by the pairs, however long the chain. It is the only way a round can promise
 * that nothing is asked without what it is confused with, and the chains the sheet produces are
 * mostly short: of 154 groups, three quarters are a pair or a triple.
 *
 * The schedule has no say here. This is practice aimed at a known weakness, not the next thing
 * due, and the answers still go through the SRS afterwards like any other.
 */
import { getSimilarPairs, getWordByHanzi } from '../db.js';
import type { SimilarEntry, Word } from '../../shared/types.js';
import { searchLearnedWords, getSimilarHanzi } from '../db.js';

/** How many characters to put forward as the one that was probably seen instead */
const MAX_SUGGESTIONS = 4;

/**
 * The characters a wrong reading actually belongs to.
 *
 * A reading typed for the wrong character is the confusion itself showing: 日 answered yuē is 曰
 * being read instead of 日, and that is worth offering to record rather than making the learner
 * work out what they mixed it up with. Characters only, since a reading of one syllable cannot
 * be a word of two, and the ones already paired with it are left out — they are on the list.
 */
export function charactersReadAs(reading: string, asked: string): SimilarEntry[] {
  const known = new Set([asked, ...getSimilarHanzi(asked)]);
  return searchLearnedWords({ pinyin: reading, pinyinMode: 'exact' }, 50)
    .map(({ word }) => word)
    .filter((word) => [...word.hanzi].length === 1 && !known.has(word.hanzi))
    .slice(0, MAX_SUGGESTIONS)
    .map((word) => ({ hanzi: word.hanzi, pinyin: word.pinyin, english: word.english }));
}

/**
 * The groups the pairs make: each one everything joined to everything else, directly or through
 * another character, so no member's partner is left outside it.
 *
 * Members come out in the order they were reached from the first of them, which keeps the
 * characters that are actually paired with each other next to each other — a group found by
 * following 治 to 洽 to 浴 reads in that order rather than alphabetically.
 */
export function similarGroups(pairs: [string, string][]): string[][] {
  const partners = new Map<string, string[]>();
  for (const [a, b] of pairs) {
    partners.set(a, [...(partners.get(a) ?? []), b]);
    partners.set(b, [...(partners.get(b) ?? []), a]);
  }

  const groups: string[][] = [];
  const grouped = new Set<string>();
  for (const start of partners.keys()) {
    if (grouped.has(start)) {
      continue;
    }
    const group: string[] = [];
    const queue = [start];
    grouped.add(start);
    while (queue.length > 0) {
      const member = queue.shift()!;
      group.push(member);
      for (const partner of partners.get(member) ?? []) {
        if (!grouped.has(partner)) {
          grouped.add(partner);
          queue.push(partner);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

/**
 * Up to `count` characters, taken from `groups` in the order given, a whole group at a time.
 *
 * Groups run from a pair to twenty-one characters, so they cannot simply be taken as they come:
 * one that would overflow the count is passed over for the next that fits, rather than ending
 * the draw. The first group is taken whatever its size, since half a group teaches nothing — a
 * round asked for in tens may therefore come back with twenty-one, which is the group that was
 * drawn and not a round gone wrong.
 */
export function drawGroups(count: number, groups: string[][]): string[] {
  const drawn: string[] = [];
  for (const group of groups) {
    if (drawn.length > 0 && drawn.length + group.length > count) {
      continue;
    }
    drawn.push(...group);
    if (drawn.length >= count) {
      break;
    }
  }
  return drawn;
}

/** How many characters are on the mix-up list at all, for the button that practises them */
export function countHanziWithSimilar(): number {
  return new Set(getSimilarPairs().flat()).size;
}

/** A round's worth of mix-up groups, drawn from the whole list in no particular order */
export function getSimilarGroups(count: number): Word[] {
  const groups = similarGroups(getSimilarPairs());
  for (let i = groups.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [groups[i], groups[j]] = [groups[j], groups[i]];
  }
  return drawGroups(count, groups)
    .map((hanzi) => getWordByHanzi(hanzi))
    .filter((word): word is Word => word !== undefined);
}
