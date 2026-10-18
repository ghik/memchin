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
import type { InkBox } from '../../shared/types.js';

/**
 * `zh-t-i0-handwrit` is Chinese handwriting. The locale is plain `zh`: there is no simplified or
 * traditional variant of it, and none is wanted — the reading follows the shape that was drawn.
 */
const ENDPOINT = 'https://inputtools.google.com/request?itc=zh-t-i0-handwrit&app=memchin';

/**
 * How many guesses to ask for. Only the first that is a character is used, and a drawing that is
 * at all hesitant comes back with punctuation and letters ahead of it — a stroke read as "/"
 * before it is read as 一 — so there have to be enough to see past those.
 */
const MAX_CANDIDATES = 10;

/** Long enough for a slow phone network, short enough not to hold up a round */
const TIMEOUT_MS = 8000;

/** Exactly one Han character, which is what one square of the pad was asking for */
const ONE_CHARACTER = /^\p{Script=Han}$/u;

/**
 * What one box of ink says, best guess first. An empty box reads as nothing, without a request:
 * there is no sense asking what an empty square says.
 */
export async function recognizeInk(box: InkBox): Promise<string[]> {
  if (box.strokes.length === 0) {
    return [];
  }

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      // The box the character was written in, so the ink can be read at the scale it was drawn
      requests: [
        {
          writing_guide: {
            writing_area_width: box.width,
            writing_area_height: box.height,
          },
          // No preceding text: a word the learner is being asked for must not be guessed from
          // context, only from what they drew
          pre_context: '',
          max_num_results: MAX_CANDIDATES,
          ink: box.strokes.map((stroke) => [stroke.x, stroke.y, stroke.t]),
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
  // A square was to hold one character, so that is all a guess at it can be. What a recogniser
  // offered to a general IME — punctuation, letters, strings of several characters — is not a
  // wrong answer to this question; it is not an answer to it at all
  return (candidates as string[]).filter((candidate) => ONE_CHARACTER.test(candidate));
}
