/**
 * Imports the characters that get mixed up from the sheet they were collected in.
 *
 * The sheet has a row per confusion — the characters on one row are the ones taken for each
 * other — and the deck stores the relation as pairs, so every row becomes a pair for each two
 * of its characters. Rows that overlap therefore merge into one another by the characters they
 * share, which is the point: what matters is which characters a character is confused with.
 *
 * Reading it needs the same service-account key the speech does, and the sheet shared with that
 * account. Re-running is harmless: a pair already recorded is left as it is.
 *
 * Usage: npm run import-similar -- [--sheet <id>] [--tab 'Visually Similar'] [--dry-run]
 */
import { GoogleAuth } from 'google-auth-library';
import path from 'path';
import { fileURLToPath } from 'url';
import { addSimilarHanzi, getSimilarHanzi, getWordByHanzi, initDb, saveDb } from '../server/db.js';
import { refuseWhileServerRunning } from './app-server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KEY_FILE = path.join(__dirname, '../../gcp-service-account-key.json');

/** The sheet the collection lives in, and the tab of it that lists the look-alikes */
const DEFAULT_SHEET = '1hRwpPSxoUopAv4CIrpLy4TX3M1OoQ_k2jeeWtcgeh-g';
const DEFAULT_TAB = 'Visually Similar';

interface Options {
  sheet: string;
  tab: string;
  dryRun: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { sheet: DEFAULT_SHEET, tab: DEFAULT_TAB, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--sheet') {
      options.sheet = argv[++i];
    } else if (arg === '--tab') {
      options.tab = argv[++i];
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

/** The rows of `tab`, each a list of the characters written across it */
async function readRows(options: Options): Promise<string[][]> {
  const auth = new GoogleAuth({
    keyFile: KEY_FILE,
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  const client = await auth.getClient();
  const range = encodeURIComponent(`'${options.tab}'!A1:Z1000`);
  const response = await client.request<{ values?: string[][] }>({
    url: `https://sheets.googleapis.com/v4/spreadsheets/${options.sheet}/values/${range}`,
  });
  return (response.data.values ?? [])
    .map((row) => row.map((cell) => cell.trim()).filter((cell) => cell !== ''))
    .filter((row) => row.length > 1);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (!options.dryRun) {
    await refuseWhileServerRunning();
  }
  await initDb();

  const rows = await readRows(options);
  console.log(`${rows.length} rows read from "${options.tab}"`);

  const missing = new Set<string>();
  // Rows repeat and overlap, so the same pair comes round more than once in a single run; the
  // dry run has to count that the way a real one would, which the database cannot tell it
  const seen = new Set<string>();
  let added = 0;
  let already = 0;
  for (const row of rows) {
    // A cell holding more than one character is a note to self rather than a character, and the
    // relation is between characters the deck can actually ask about
    const characters = [...new Set(row)].filter((cell) => {
      if ([...cell].length !== 1) {
        return false;
      }
      if (!getWordByHanzi(cell)) {
        missing.add(cell);
        return false;
      }
      return true;
    });
    for (let i = 0; i < characters.length; i++) {
      for (let j = i + 1; j < characters.length; j++) {
        const [a, b] =
          characters[i] < characters[j]
            ? [characters[i], characters[j]]
            : [characters[j], characters[i]];
        const pair = `${a}${b}`;
        const known = options.dryRun
          ? seen.has(pair) || getSimilarHanzi(a).includes(b)
          : !addSimilarHanzi(a, b, false);
        seen.add(pair);
        if (known) {
          already++;
        } else {
          added++;
        }
      }
    }
  }

  if (!options.dryRun) {
    saveDb();
  }
  console.log(
    `${added} pairs ${options.dryRun ? 'would be added' : 'added'}, ${already} already recorded`
  );
  if (missing.size > 0) {
    console.log(`not in the deck, so left out: ${[...missing].join(' ')}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
