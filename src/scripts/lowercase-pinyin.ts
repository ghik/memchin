/**
 * Puts every pinyin in the deck into lower case.
 *
 * Pinyin is how a word sounds; a capital letter says something about the word instead, and the
 * deck is inconsistent about it — 长江 was kept as "Cháng Jiāng" while 北京 was "běijīng", and the
 * model that writes example sentences capitalises a proper noun wherever it falls. Answers were
 * always matched without regard to case, so none of this changed what was accepted, only what was
 * kept and shown.
 *
 * Three places hold pinyin: a word's own reading, the examples under it, and the sentences written
 * to order for sentence practice. New ones arrive in lower case now; this is for what is already
 * there.
 *
 *   npm run lowercase-pinyin -- --dry-run    list what would change, write nothing
 *   npm run lowercase-pinyin
 */
import { getDb, initDb, saveDb } from '../server/db.js';
import { refuseWhileServerRunning } from './app-server.js';
import type { Example } from '../shared/types.js';

interface Change {
  what: string;
  from: string;
  to: string;
}

function rows(sql: string): Record<string, string>[] {
  const stmt = getDb().prepare(sql);
  const out: Record<string, string>[] = [];
  while (stmt.step()) {
    out.push(stmt.getAsObject() as Record<string, string>);
  }
  stmt.free();
  return out;
}

async function main() {
  const dryRun = process.argv.slice(2).includes('--dry-run');
  if (!dryRun) {
    await refuseWhileServerRunning();
  }
  await initDb();
  const db = getDb();
  const changes: Change[] = [];

  for (const row of rows('SELECT hanzi, pinyin FROM words WHERE pinyin IS NOT NULL')) {
    const lower = row.pinyin.toLowerCase();
    if (lower !== row.pinyin) {
      changes.push({ what: `${row.hanzi} reading`, from: row.pinyin, to: lower });
      if (!dryRun) {
        db.run('UPDATE words SET pinyin = ? WHERE hanzi = ?', [lower, row.hanzi]);
      }
    }
  }

  for (const row of rows('SELECT hanzi, examples FROM words WHERE examples IS NOT NULL')) {
    const examples: Example[] = JSON.parse(row.examples);
    let touched = false;
    for (const example of examples) {
      const lower = (example.pinyin ?? '').toLowerCase();
      if (example.pinyin && lower !== example.pinyin) {
        changes.push({ what: `${row.hanzi} example`, from: example.pinyin, to: lower });
        example.pinyin = lower;
        touched = true;
      }
    }
    if (touched && !dryRun) {
      db.run('UPDATE words SET examples = ? WHERE hanzi = ?', [
        JSON.stringify(examples),
        row.hanzi,
      ]);
    }
  }

  for (const row of rows('SELECT id, hanzi, pinyin FROM generated_sentences')) {
    const lower = row.pinyin.toLowerCase();
    if (lower !== row.pinyin) {
      changes.push({ what: `sentence ${row.id} (${row.hanzi})`, from: row.pinyin, to: lower });
      if (!dryRun) {
        db.run('UPDATE generated_sentences SET pinyin = ? WHERE id = ?', [lower, row.id]);
      }
    }
  }

  for (const change of changes) {
    console.log(`  ${change.what}: ${change.from} -> ${change.to}`);
  }
  console.log(`\n${changes.length} pinyin to put into lower case.`);

  if (dryRun) {
    console.log('Dry run, nothing written.');
    return;
  }
  if (changes.length > 0) {
    saveDb();
    console.log('Written.');
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
