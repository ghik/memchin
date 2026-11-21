/**
 * Lays the backlog of an absence over the days to come, every mode at once.
 *
 * Nothing in the deck moves while it is not being practised, so a fortnight away is a fortnight
 * of reviews all waiting at once on the day you come back — the schedule's work for two weeks,
 * arriving as a wall. Carrying each of those dates forward by the length of the absence lays that
 * work over the fortnight to come, longest-waiting first: a word that came due the day after you
 * left is asked tomorrow, one that came due yesterday in a fortnight.
 *
 * Run on return, so there is nothing to remember on the way out. Anything already late before the
 * absence is left where it is, and so is anything not yet due: neither was displaced by being
 * away. The mode cards do the same thing one at a time, through the Pause button on each.
 *
 *   npm run pause-reviews -- --days 14 --dry-run    what would move, writing nothing
 *   npm run pause-reviews -- --days 14
 */
import { getDb, initDb, saveDb } from '../server/db.js';
import { putOffBy } from '../server/services/srs.js';
import { toStamp } from '../shared/time.js';
import { refuseWhileServerRunning } from './app-server.js';

interface Row {
  hanzi: string;
  mode: string;
  nextEligible: string;
}

/** The reviews that fell due while you were away, which are the ones the absence displaced */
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
  if (days < 1) {
    console.error('--days must be at least 1');
    process.exit(1);
  }
  if (!dryRun) {
    await refuseWhileServerRunning();
  }
  await initDb();

  const back = new Date();
  const left = new Date(back.getTime() - days * 24 * 60 * 60 * 1000);
  console.log(`Away from ${toStamp(left)} to ${toStamp(back)}, UTC as the deck keeps it.`);

  const rows = duringAbsence(left, back);
  const moves = rows.map((row) => ({ row, to: putOffBy(row.nextEligible, days) }));

  const byMode = new Map<string, number>();
  for (const { row } of moves) {
    byMode.set(row.mode, (byMode.get(row.mode) ?? 0) + 1);
  }
  console.log(
    `${moves.length} reviews fell due while you were away, to be put off by ${days} days:`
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
  const older = counted(`SELECT COUNT(*) FROM progress WHERE next_eligible < '${toStamp(left)}'`);
  const ahead = counted("SELECT COUNT(*) FROM progress WHERE next_eligible >= datetime('now')");
  console.log(`${older} late before you left and ${ahead} not yet due: both left alone.`);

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
