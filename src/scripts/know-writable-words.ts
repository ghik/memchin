/**
 * Marks as known, in Pinyin → Hanzi, every word you can already write.
 *
 * The mode asks for a word to be written out, so there is nothing to teach about a word already
 * learned whose every character has been practised in handwriting: the characters are in the hand
 * and the word is in the head. Those words start in the first bucket, due at once, and the first
 * answer to each gives it a bucket of its own.
 *
 * Finishing a handwriting round does this by itself — see services/writable-words.ts, which this
 * calls. What the script is for is looking before it happens (--dry-run) and catching up a deck
 * that was learning characters before the rule existed.
 *
 *   npm run know-writable-words -- --dry-run    list what would be marked, write nothing
 *   npm run know-writable-words
 */
import { initDb, saveDb, getLearnedHanzi, getLearnedInMode } from '../server/db.js';
import { knowWritableWords } from '../server/services/writable-words.js';
import { refuseWhileServerRunning } from './app-server.js';

/** What the routine would take, worked out the same way but writing nothing */
function wouldTake(): string[] {
  const written = getLearnedInMode('handwriting');
  const known = getLearnedInMode('pinyin2hanzi');
  return [...getLearnedHanzi()]
    .filter(
      (hanzi) =>
        !known.has(hanzi) && hanzi.length > 0 && [...hanzi].every((char) => written.has(char))
    )
    .sort();
}

async function main() {
  const dryRun = process.argv.slice(2).includes('--dry-run');
  if (!dryRun) {
    await refuseWhileServerRunning();
  }
  await initDb();

  const words = dryRun ? wouldTake() : knowWritableWords();
  console.log(words.map((word) => `  ${word}`).join('\n'));
  const byLength = new Map<number, number>();
  for (const word of words) {
    const length = [...word].length;
    byLength.set(length, (byLength.get(length) ?? 0) + 1);
  }
  console.log(`\n${words.length} word(s) ${dryRun ? 'would be' : ''} marked known.`);
  for (const [length, count] of [...byLength].sort()) {
    console.log(`  ${length} character${length === 1 ? '' : 's'}: ${count}`);
  }

  if (dryRun) {
    console.log('Dry run, nothing written.');
    return;
  }
  if (words.length > 0) {
    saveDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
