/**
 * Speaks whatever has no recording yet. It used to fill in missing example sentences as well,
 * which is not a thing a script does any more: examples come with the AI inference of a word.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getAllWords, initDb, saveDb } from '../server/db.js';
import { generateSpeech } from '../server/services/tts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const audioDir = path.join(__dirname, '../../data/audio');

function audioExists(hanzi: string): boolean {
  return fs.existsSync(path.join(audioDir, `${hanzi}.mp3`));
}

async function main() {
  await initDb();
  const allWords = getAllWords();

  // Examples are not missing in the sense this script was written for: they come with the
  // inference now, and the refresh job writes them as it goes
  const needAudio = new Map<string, string>(); // hanzi -> pinyin

  for (const [, word] of allWords) {
    if (!audioExists(word.hanzi)) {
      needAudio.set(word.hanzi, word.pinyin);
    }
  }

  console.log(`${needAudio.size} words missing audio.`);

  if (needAudio.size > 0) {
    console.log(`\nGenerating audio for ${needAudio.size} items...`);
    for (const [hanzi, pinyin] of needAudio) {
      try {
        await generateSpeech(hanzi, pinyin);
        console.log(`  ${hanzi}`);
      } catch (error) {
        console.error(`  Failed to generate audio for ${hanzi}:`, error);
      }
    }
  }

  console.log('\nDone.');
}

main().catch(console.error);
