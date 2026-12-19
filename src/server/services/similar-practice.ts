/**
 * Which characters a round of mix-up practice asks about.
 *
 * The point of the round is the contrast, so it is drawn a group at a time: a character and the
 * characters it is mixed up with, kept together and in order, so the two shapes are read one
 * after the other rather than a week apart. Only direct pairs count as a group — the relation
 * chains (治 with 洽, 洽 with 浴, 浴 with 俗) and a chain is not a confusion, so the group of a
 * character is its own partners and no further.
 *
 * The schedule has no say here. This is practice aimed at a known weakness, not the next thing
 * due, and the answers still go through the SRS afterwards like any other.
 */
import { getHanziWithSimilar, getSimilarHanzi, getWordByHanzi, searchLearnedWords } from '../db.js';
import type { SimilarEntry, Word } from '../../shared/types.js';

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

/** How many characters are on the mix-up list at all, for the button that practises them */
export function countHanziWithSimilar(): number {
  return getHanziWithSimilar().length;
}

/**
 * Up to `count` characters, taken in whole groups from `order` and in that order.
 *
 * Pure, so the drawing can be tested without a database: `groupOf` says what a character is
 * practised against, which is the character itself and the ones it is taken for.
 *
 * Groups run from two characters to twelve, so a round asked for in tens cannot be filled by
 * taking them as they come: a group is taken whole or not at all, and one that would overflow
 * the count is passed over for the next that fits rather than ending the draw — stopping at the
 * first group too big left a round of ten asking four. The first group is taken whatever its
 * size, since a round of half a group teaches nothing. A character an earlier group has already
 * taken is left out of a later one: it is on the screen once, with the group it came in.
 */
export function drawGroups(
  count: number,
  order: string[],
  groupOf: (hanzi: string) => string[]
): string[] {
  const drawn: string[] = [];
  const taken = new Set<string>();
  for (const start of order) {
    if (taken.has(start)) {
      continue;
    }
    const members = groupOf(start).filter((member) => !taken.has(member));
    // A group is only a group while it still has the character it was drawn for and a partner
    if (members.length < 2) {
      continue;
    }
    if (drawn.length > 0 && drawn.length + members.length > count) {
      continue;
    }
    for (const member of members) {
      drawn.push(member);
      taken.add(member);
    }
    if (drawn.length >= count) {
      break;
    }
  }
  return drawn;
}

/** A character and its partners, as far as the deck has them as words */
function group(hanzi: string): string[] {
  return [hanzi, ...getSimilarHanzi(hanzi)].filter(
    (member) => getWordByHanzi(member) !== undefined
  );
}

/** A round's worth of mix-up groups, drawn from the whole list in no particular order */
export function getSimilarGroups(count: number): Word[] {
  const order = getHanziWithSimilar();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return drawGroups(count, order, group)
    .map((hanzi) => getWordByHanzi(hanzi))
    .filter((word): word is Word => word !== undefined);
}
