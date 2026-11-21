/**
 * Puts the whole schedule off by however long you are away.
 *
 * Nothing in the deck moves while it is not being practised, so a fortnight away turns into a
 * fortnight of reviews all waiting at once on the day you come back — the schedule's work for two
 * weeks, arriving as a wall. Carrying each of those dates forward by the length of the absence
 * keeps the spacing the words had earned: one due the day after you leave comes due the day after
 * you return, rather than the moment you open the deck.
 *
 * Only what falls inside the absence moves. A review already overdue is waiting now and will be
 * waiting then, and one due after you are back was never displaced — a fortnight away says
 * nothing about a word due in May. What was due during the fortnight is replayed over the
 * fortnight that follows your return, in the order and spacing it had.
 *
 *   npm run pause-reviews -- --days 14 --in 3 --dry-run    what would move, writing nothing
 *   npm run pause-reviews -- --days 14 --in 3
 *
 * `--in` is how many hours from now the absence starts, for a deck still being practised today.
 */
import { getDb, initDb, saveDb } from '../server/db.js';
import { shiftOutOfTheNight } from '../server/services/srs.js';
import { fromStamp, toStamp } from '../shared/time.js';
import { refuseWhileServerRunning } from './app-server.js';

interface Row {
  hanzi: string;
  mode: string;
  nextEligible: string;
}

/** The reviews falling due while you are away, which are the ones the absence displaces */
function duringAbsence(from: Date, until: Date): Row[] {
  const stmt = getDb().prepare(
    `SELECT hanzi, mode, next_eligible FROM progress
     WHERE next_eligible IS NOT NULL AND next_eligible >= ? AND next_eligible < ?
     ORDER BY next_eligible`
  );
  stmt.bind([toStamp(from), toStamp(until)]);
  const rows: Row[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject() as Record<string, string>;
    rows.push({ hanzi: row.hanzi, mode: row.mode, nextEligible: row.next_eligible });
  }
  stmt.free();
  return rows;
}

function parseNumber(args: string[], flag: string, fallback: number, most: number): number {
  const at = args.indexOf(flag);
  const value = at === -1 ? fallback : Number(args[at + 1]);
  if (!Number.isFinite(value) || value < 0 || value > most) {
    console.error(`${flag} must be a number between 0 and ${most}`);
    process.exit(1);
  }
  return value;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const days = parseNumber(args, '--days', 14, 365);
  const startsIn = parseNumber(args, '--in', 0, 24 * 7);
  if (days < 1) {
    console.error('--days must be at least 1');
    process.exit(1);
  }
  if (!dryRun) {
    await refuseWhileServerRunning();
  }
  await initDb();

  const leaving = new Date(Date.now() + startsIn * 60 * 60 * 1000);
  const returning = new Date(leaving.getTime() + days * 24 * 60 * 60 * 1000);
  console.log(`Away from ${toStamp(leaving)} to ${toStamp(returning)}, UTC as the deck keeps it.`);

  const rows = duringAbsence(leaving, returning);
  const moves = rows.map((row) => ({
    row,
    to: toStamp(
      shiftOutOfTheNight(
        new Date(fromStamp(row.nextEligible).getTime() + days * 24 * 60 * 60 * 1000)
      )
    ),
  }));

  const byMode = new Map<string, number>();
  for (const { row } of moves) {
    byMode.set(row.mode, (byMode.get(row.mode) ?? 0) + 1);
  }
  console.log(
    `${moves.length} reviews fall due while you are away, to be put off by ${days} days:`
  );
  for (const [mode, count] of [...byMode].sort()) {
    console.log(`  ${mode}: ${count}`);
  }
  if (moves.length > 0) {
    console.log(
      `  first ${moves[0].row.nextEligible} -> ${moves[0].to}` +
        `, last ${moves[moves.length - 1].row.nextEligible} -> ${moves[moves.length - 1].to}`
    );
  }
  const counted = (sql: string) => getDb().exec(sql)[0]?.values[0][0];
  const overdue = counted("SELECT COUNT(*) FROM progress WHERE next_eligible <= datetime('now')");
  const later = counted(
    `SELECT COUNT(*) FROM progress WHERE next_eligible >= '${toStamp(returning)}'`
  );
  console.log(`${overdue} already overdue and ${later} due after you are back: both left alone.`);

  if (moves.length === 0 || dryRun) {
    console.log(dryRun ? '\nDry run, nothing written.' : '');
    return;
  }

  const db = getDb();
  for (const { row, to } of moves) {
    db.run('UPDATE progress SET next_eligible = ? WHERE hanzi = ? AND mode = ?', [
      to,
      row.hanzi,
      row.mode,
    ]);
  }
  saveDb();
  console.log(`\nPut ${moves.length} review(s) off by ${days} days.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
