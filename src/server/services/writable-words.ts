/**
 * Pinyin → Hanzi asks for a whole word to be written out, so it has nothing to teach about a word
 * whose characters are all in hand already: the shapes come from handwriting practice and the word
 * itself from having been learned in some other mode. Learning to write one character can
 * therefore complete several words at once.
 *
 * Such words are marked known rather than queued as new, in the first bucket and due at once, so
 * the mode asks them straight away and the first answer to each gives it a bucket of its own.
 */
import { getLearnedHanzi, getLearnedInMode, upsertProgress } from '../db.js';
import { calculateNextEligible } from './srs.js';

/** The mode being filled, and the one whose practice says a character can be written */
const INTO_MODE = 'pinyin2hanzi';
const WRITTEN_IN_MODE = 'handwriting';

/**
 * Marks known every word that can now be written, and says which they were.
 *
 * A word qualifies on three counts: it is learned as a word somewhere — a character learned only
 * as a piece of other words is not a word anyone has been asked for — every one of its characters
 * has been written, and the mode does not know it yet. Nothing is saved here; the caller does
 * that, having its own reasons to.
 */
export function knowWritableWords(): string[] {
  const written = getLearnedInMode(WRITTEN_IN_MODE);
  const known = getLearnedInMode(INTO_MODE);
  const words = [...getLearnedHanzi()]
    .filter(
      (hanzi) =>
        !known.has(hanzi) && hanzi.length > 0 && [...hanzi].every((char) => written.has(char))
    )
    .sort();

  for (const hanzi of words) {
    upsertProgress(hanzi, INTO_MODE, 0, calculateNextEligible(0), false);
  }
  return words;
}
