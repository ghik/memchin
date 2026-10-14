/**
 * The one OpenAI client, so the account settings are stated once rather than in every service
 * that happens to make a call — and the one place the key is found.
 *
 * Importing this throws when no key can be had: that is the SDK's behaviour, not ours, and it is
 * why the pure parsers (sentence-verdict.ts, word-picks.ts) are kept in files of their own. They
 * can be tested without a key, since nothing on their import path reaches here.
 */
import { execFileSync } from 'child_process';
import OpenAI from 'openai';

/** Which project the calls are billed and logged to */
const PROJECT = 'proj_1N8GBLfBrsBL6Jg0ND2SC2ai';

/** Where the key lives when the environment is not already carrying one */
const KEY_REFERENCE = 'op://Private/3keyxxuqq6ei7kb5ywdly5l7gi/credential';

/**
 * Fetches the key from 1Password.
 *
 * Done here rather than by wrapping every entry point in `op run`, so that anything making an AI
 * call gets the key by importing this and no script has to remember a prefix. The cost is one
 * synchronous spawn at import — a few hundred milliseconds, once, at startup.
 *
 * The key never reaches disk, a dotfile or a shell history: it goes from `op` to this process.
 */
function keyFromOnePassword(): string | undefined {
  try {
    return execFileSync('op', ['read', KEY_REFERENCE], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    // Say what went wrong here, because the SDK's own complaint a line later only says the key
    // is missing, not that 1Password is where it failed to come from
    console.error(
      `Could not read the OpenAI key from 1Password (${KEY_REFERENCE}). ` +
        'Is the op CLI installed and signed in? Setting OPENAI_API_KEY bypasses this.'
    );
    return undefined;
  }
}

export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || keyFromOnePassword(),
  project: PROJECT,
});
