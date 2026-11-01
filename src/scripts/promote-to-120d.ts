/**
 * Moves the words that have outgrown the old top bucket into the new one.
 *
 * 60 days used to be the ceiling, so a word answered right at 60 days was put back for another
 * 60 and could never go further: the schedule had nothing left to say about it. Those are the
 * words this promotes — the ones with a correct answer on record while they were already in the
 * 60-day bucket — and their next review is counted from when they were last asked rather than
 * from now, so a word asked a month ago is not given a fresh 120 days.
 *
 * One-off. The answer history only goes back as far as it is kept, so a word that earned its
 * place before that will be promoted the next time it comes up instead.
 *
 *   npm run promote-to-120d -- --dry-run    list what would move, write nothing
 *   npm run promote-to-120d
 */
import { getDb, initDb, saveDb } from '../server/db.js';
import { MAX_BUCKET, shiftOutOfTheNight } from '../server/services/srs.js';
import { fromStamp, toStamp } from '../shared/time.js';
import { refuseWhileServerRunning } from './app-server.js';

/** The bucket being left behind, and the one being moved into */
const FROM_BUCKET = 9;
const TO_BUCKET = 10;

interface Row {
  hanzi: string;
  mode: string;
  lastPracticed: string;
  nextEligible: string;
}

/**
 * The rows that have earned the move: in the old top bucket, and answered correctly while in it.
 *
 * A synonym handed back and an answer taken back are neither right nor wrong, so they are not
 * what is looked for; nothing else needs excluding, since a wrong answer puts a word back to the
 * first bucket and it would not be sitting here.
 */
function earned(): Row[] {
  const stmt = getDb().prepare(`
    SELECT p.hanzi, p.mode, p.last_practiced, p.next_eligible
    FROM progress p
    WHERE p.bucket = ?
      AND p.last_practiced IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM practice_attempts a
        WHERE a.hanzi = p.hanzi AND a.mode = p.mode AND a.bucket = ? AND a.outcome = 'correct'
      )
    ORDER BY p.last_practiced
  `);
  stmt.bind([FROM_BUCKET, FROM_BUCKET]);
  const rows: Row[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject() as Record<string, string>;
    rows.push({
      hanzi: row.hanzi,
      mode: row.mode,
      lastPracticed: row.last_practiced,
      nextEligible: row.next_eligible,
    });
  }
  stmt.free();
  return rows;
}

/** Where the new bucket puts a word, counted from when it was last asked */
function dueFromLastAsked(lastPracticed: string, delayDays: number): string {
  const asked = fromStamp(lastPracticed);
  const due = new Date(asked.getTime() + delayDays * 24 * 60 * 60 * 1000);
  return toStamp(shiftOutOfTheNight(due));
}

async function main() {
  const dryRun = process.argv.slice(2).includes('--dry-run');
  if (!dryRun) {
    await refuseWhileServerRunning();
  }

  await initDb();

  if (TO_BUCKET > MAX_BUCKET) {
    console.error(
      `Bucket ${TO_BUCKET} does not exist yet — the top one is ${MAX_BUCKET}. Add its delay first.`
    );
    process.exit(1);
  }

  const rows = earned();
  const now = new Date();
  const moves = rows.map((row) => ({ row, to: dueFromLastAsked(row.lastPracticed, 120) }));
  const overdue = moves.filter(({ to }) => fromStamp(to) <= now).length;

  const byMode = new Map<string, number>();
  for (const { row } of moves) {
    byMode.set(row.mode, (byMode.get(row.mode) ?? 0) + 1);
  }

  console.log(`${moves.length} rows have earned bucket ${TO_BUCKET}:`);
  for (const [mode, count] of [...byMode].sort()) {
    console.log(`  ${mode}: ${count}`);
  }
  console.log(`${overdue} of them come due at once, having been asked over 120 days ago.\n`);
  for (const { row, to } of moves) {
    console.log(
      `  ${row.hanzi} (${row.mode}): asked ${row.lastPracticed}, ${row.nextEligible} -> ${to}`
    );
  }

  if (moves.length === 0 || dryRun) {
    console.log(dryRun ? '\nDry run, nothing written.' : '');
    return;
  }

  const db = getDb();
  for (const { row, to } of moves) {
    db.run('UPDATE progress SET bucket = ?, next_eligible = ? WHERE hanzi = ? AND mode = ?', [
      TO_BUCKET,
      to,
      row.hanzi,
      row.mode,
    ]);
  }
  saveDb();
  console.log(`\nMoved ${moves.length} row(s) into bucket ${TO_BUCKET}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
