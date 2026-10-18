/**
 * Tags the characters HSK 3.0 expects to be written by hand, one category per level, so the
 * handwriting card can be narrowed to a level. The lists are the standard's own (GF 0025-2021):
 * 300 elementary, 400 intermediate and 500 advanced characters, none in more than one list.
 *
 * A character not yet in the deck is added and queued for character practice. It gets audio
 * but no examples — use the regenerate button in the edit view for those.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getWordByHanzi,
  initDb,
  insertWords,
  invalidateWordCache,
  saveDb,
  setCharQueuedAt,
  updateWord,
  WordToInsert,
} from '../server/db.js';
import { loadCedict } from '../server/services/cedict.js';
import { describeCharacter } from '../server/services/character-entry.js';
import { loadWordFrequencyData } from '../server/services/hanzi-freq.js';
import { generateSpeech } from '../server/services/tts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const listsDir = path.join(__dirname, '../../sources/hsk3-handwriting');

const LEVELS: { file: string; category: string }[] = [
  { file: 'Elementary.txt', category: 'hsk3-write-1' },
  { file: 'Medium.txt', category: 'hsk3-write-2' },
  { file: 'Advanced.txt', category: 'hsk3-write-3' },
];

async function main(): Promise<void> {
  await initDb();
  loadCedict();
  const freq = loadWordFrequencyData();
  const added: WordToInsert[] = [];

  for (const { file, category } of LEVELS) {
    const chars = fs
      .readFileSync(path.join(listsDir, file), 'utf-8')
      .split(/\s+/)
      .filter((c) => c.length > 0);
    let tagged = 0;
    let alreadyTagged = 0;

    for (const char of chars) {
      const existing = getWordByHanzi(char);
      if (existing) {
        const categories = new Set(existing.categories);
        if (categories.has(category)) {
          alreadyTagged++;
          continue;
        }
        categories.add(category);
        updateWord(
          char,
          {
            pinyin: existing.pinyin,
            english: existing.english,
            polish: existing.polish ?? [],
            categories: [...categories],
          },
          false
        );
        tagged++;
        continue;
      }
      const entry = describeCharacter(char);
      if (!entry) {
        console.warn(`  ${char}: nothing known about it, skipped`);
        continue;
      }
      added.push({
        hanzi: char,
        pinyin: entry.pinyin,
        english: entry.english,
        hskLevel: 0,
        wordFrequencyRank: freq.get(char),
        hanziFrequencyRank: entry.rank,
        examples: [],
        translatable: entry.english.length > 0,
        categories: [category],
        manual: true,
      });
    }
    console.log(
      `${category}: ${chars.length} characters, ${tagged} tagged, ${alreadyTagged} already tagged`
    );
  }

  if (added.length > 0) {
    insertWords(added);
    invalidateWordCache();
    for (const word of added) {
      setCharQueuedAt(word.hanzi);
    }
  }
  saveDb();

  for (const word of added) {
    console.log(`Added ${word.hanzi} (${word.pinyin}) — ${word.english.join('; ')}`);
    try {
      await generateSpeech(word.hanzi, word.pinyin);
    } catch (error) {
      console.error(`  No audio for ${word.hanzi}:`, error);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
