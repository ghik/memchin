/**
 * Moves the words that have outgrown the old top bucket into the new one, and dates them as the
 * schedule would have dated them itself.
 *
 * 60 days used to be the ceiling, so a word answered right at 60 days was put back for another 60
 * and could never go further: the schedule had nothing left to say about it. Those are the words
 * this promotes — the ones with a correct answer on record while they were already in the 60-day
 * bucket — and the date each one gets is the date it would have been given had the 120-day bucket
 * existed when that answer was given: 120 days from then, spread by the same quarter either way
 * that every other interval is spread, and kept out of the night.
 *
 * The spread is not decoration. A session puts hundreds of words to bed on the same minute, and
 * dating them all strictly 120 days on brings them all back on the same minute too: the first run
 * of this left 321 words falling due on one day.
 *
 * One-off. The answer history only reaches back as far as it is kept, so a word that earned its
 * place before that will be promoted the next time it comes up instead.
 *
 *   npm run promote-to-120d -- --dry-run     list what would move, write nothing
 *   npm run promote-to-120d
 *   npm run promote-to-120d -- --respread    re-date what is already in the bucket, nothing moves
 */
import { getDb, initDb, saveDb } from '../server/db.js';
import { MAX_BUCKET, shiftOutOfTheNight } from '../server/services/srs.js';
import { fromStamp, toStamp } from '../shared/time.js';
import { refuseWhileServerRunning } from './app-server.js';

/** The bucket being left behind, and the one being moved into */
const FROM_BUCKET = 9;
const TO_BUCKET = 10;

/** What the new bucket is worth, and the spread the schedule gives every interval */
const DELAY_DAYS = 120;
const SPREAD = 0.25;

interface Row {
  hanzi: string;
  mode: string;
  /** When the last correct answer at 60 days was given: the moment being replayed */
  answeredAt: string;
  nextEligible: string;
}

/**
 * Rows in `bucket` that have a correct answer on record from while they were in the 60-day one,
 * each with the time of the last such answer.
 *
 * A synonym handed back and an answer taken back are neither right nor wrong, so neither is what
 * is looked for; nothing else needs excluding, since a wrong answer puts a word back to the first
 * bucket and it would not be sitting here.
 */
function earned(bucket: number): Row[] {
  const stmt = getDb().prepare(`
    SELECT p.hanzi, p.mode, p.next_eligible, MAX(a.at) AS answered_at
    FROM progress p
    JOIN practice_attempts a
      ON a.hanzi = p.hanzi AND a.mode = p.mode AND a.bucket = ? AND a.outcome = 'correct'
    WHERE p.bucket = ?
    GROUP BY p.hanzi, p.mode
    ORDER BY answered_at
  `);
  stmt.bind([FROM_BUCKET, bucket]);
  const rows: Row[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject() as Record<string, string>;
    rows.push({
      hanzi: row.hanzi,
      mode: row.mode,
      answeredAt: row.answered_at,
      nextEligible: row.next_eligible,
    });
  }
  stmt.free();
  return rows;
}

/** The date the schedule would have set, had this bucket existed when the answer was given */
function dueAsIfPromoted(answeredAt: string): string {
  const delay = DELAY_DAYS * (1 - SPREAD + Math.random() * 2 * SPREAD);
  const due = new Date(fromStamp(answeredAt).getTime() + delay * 24 * 60 * 60 * 1000);
  return toStamp(shiftOutOfTheNight(due));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const respread = args.includes('--respread');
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

  const rows = earned(respread ? TO_BUCKET : FROM_BUCKET);
  const now = new Date();
  const moves = rows.map((row) => ({ row, to: dueAsIfPromoted(row.answeredAt) }));
  const overdue = moves.filter(({ to }) => fromStamp(to) <= now).length;

  const byMode = new Map<string, number>();
  const byDay = new Map<string, number>();
  for (const { row, to } of moves) {
    byMode.set(row.mode, (byMode.get(row.mode) ?? 0) + 1);
    const day = to.slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
  }
  const heaviest = [...byDay.values()].reduce((worst, count) => Math.max(worst, count), 0);

  console.log(
    respread
      ? `${moves.length} rows already in bucket ${TO_BUCKET}, to be re-dated:`
      : `${moves.length} rows have earned bucket ${TO_BUCKET}:`
  );
  for (const [mode, count] of [...byMode].sort()) {
    console.log(`  ${mode}: ${count}`);
  }
  console.log(
    `Over ${byDay.size} days, ${heaviest} on the heaviest. ` +
      `${overdue} come due at once, having been answered over ${DELAY_DAYS} days ago.\n`
  );
  for (const { row, to } of moves) {
    console.log(
      `  ${row.hanzi} (${row.mode}): answered ${row.answeredAt}, ${row.nextEligible} -> ${to}`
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
  console.log(
    respread
      ? `\nRe-dated ${moves.length} row(s) in bucket ${TO_BUCKET}.`
      : `\nMoved ${moves.length} row(s) into bucket ${TO_BUCKET}.`
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
