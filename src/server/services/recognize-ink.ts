/**
 * Reads handwriting, by asking the recogniser behind Google's own handwriting input method.
 *
 * It is given ink rather than a picture — the points of each stroke, in the order they were
 * drawn — which is what makes it tolerant of the order the strokes came in and of a stroke too
 * many or too few. That is the whole point of using it: the stroke-by-stroke quiz already marks
 * a character by how it was formed, and this is here to mark one by what it says instead.
 *
 * The endpoint is the one Google's input tools page talks to. It is public and takes no key, but it
 * is not a documented API and nothing promises it will keep working, so a failure to read has to be
 * something the caller can offer to retry rather than an answer marked wrong.
 */
import type { Ink } from '../../shared/types.js';

/**
 * `zh-t-i0-handwrit` is Chinese handwriting. The locale is plain `zh`: there is no simplified or
 * traditional variant of it, and none is wanted — the reading follows the shape that was drawn.
 */
const ENDPOINT = 'https://inputtools.google.com/request?itc=zh-t-i0-handwrit&app=memchin';

/**
 * How many guesses to ask for. Only the ones written in characters are any use, and a hand that
 * is at all hesitant comes back with punctuation and letters ahead of them — a stroke read as "/"
 * before it is read as 一 — so there have to be enough to see past those. The caller wants a
 * choice of the rest, since a recogniser that has split one character in two will often have the
 * word itself a place or two down the list.
 */
const MAX_CANDIDATES = 12;

/** Long enough for a slow phone network, short enough not to hold up a round */
const TIMEOUT_MS = 8000;

/** Nothing but Han characters, since what the pad was asking for was a word written in them */
const ALL_CHARACTERS = /^\p{Script=Han}+$/u;

/**
 * What the ink says, best guess first. Ink with nothing in it reads as nothing, without a request:
 * there is no sense asking what an empty pad says.
 */
export async function recognizeInk(ink: Ink): Promise<string[]> {
  if (ink.strokes.length === 0) {
    return [];
  }

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      // The pad it was written on, so the ink can be read at the scale it was drawn
      requests: [
        {
          writing_guide: {
            writing_area_width: ink.width,
            writing_area_height: ink.height,
          },
          // No preceding text: a word the learner is being asked for must not be guessed from
          // context, only from what they wrote
          pre_context: '',
          max_num_results: MAX_CANDIDATES,
          ink: ink.strokes.map((stroke) => [stroke.x, stroke.y, stroke.t]),
        },
      ],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Handwriting recognition returned HTTP ${response.status}`);
  }

  // ["SUCCESS", [[ "<token>", ["你", "尔", …], [], {…} ]]] — positional, and undocumented,
  // so every step of the way in is checked rather than assumed
  const body: unknown = await response.json();
  if (!Array.isArray(body) || body[0] !== 'SUCCESS') {
    throw new Error(`Handwriting recognition said ${JSON.stringify(body).slice(0, 200)}`);
  }
  const candidates: unknown = (body[1] as unknown[] | undefined)?.[0]
    ? ((body[1] as unknown[])[0] as unknown[])[1]
    : undefined;
  if (!Array.isArray(candidates) || !candidates.every((item) => typeof item === 'string')) {
    throw new Error('Handwriting recognition returned no readable candidates');
  }
  // What was asked for was a word in Chinese characters, so a guess with a letter or a comma in
  // it is not a wrong answer to the question; it is not an answer to it at all
  return (candidates as string[]).filter((candidate) => ALL_CHARACTERS.test(candidate));
}
