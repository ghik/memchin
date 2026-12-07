import HanziWriter, { type ColorOptions } from 'hanzi-writer';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The largest the pad gets: past this a stroke is more arm than wrist */
const MAX_PAD_SIZE = 180;

/**
 * The length a stroke has to reach to be taken for an attempt at one, in the character's own
 * coordinate space, which is 1024 units across whatever the pad measures in pixels. At 5% of that
 * it is about nine pixels of travel on the pad as it stands — more than a brush of the hand or a
 * stray tap leaves behind, and well under the shortest stroke anyone writes, a dot.
 */
const MIN_STROKE_LENGTH = 50;

/**
 * How forgiving the stroke check is, as a multiple of Hanzi Writer's own thresholds: how far a
 * stroke may start and end from where it belongs, how far its shape may wander from the model, and
 * how short it may fall. The pad is a couple of inches across and a fingertip is wide, so the
 * default of 1 fails strokes that are plainly the right one — but 1.5 passes strokes that are
 * plainly not, and a check that accepts anything is not a check. Found between the two.
 */
const LENIENCY = 1.25;

/** How far the pen travelled, following the points rather than measuring end to end */
function pathLength(points: { x: number; y: number }[]): number {
  let length = 0;
  for (let point = 1; point < points.length; point++) {
    length += Math.hypot(
      points[point].x - points[point - 1].x,
      points[point].y - points[point - 1].y
    );
  }
  return length;
}

function cssColor(name: string): string {
  return getComputedStyle(document.body).getPropertyValue(name).trim();
}

/**
 * The character's strokes come from our own server rather than the CDN Hanzi Writer defaults to,
 * so practice does not depend on a third party being reachable from the phone.
 */
/** Where a character's strokes are served from, for the loader and for warming the cache */
export function strokesUrl(hanzi: string): string {
  return `/api/strokes/${encodeURIComponent(hanzi)}.json`;
}

function loadStrokes(
  hanzi: string,
  onLoad: (data: any) => void,
  onError: (reason?: any) => void
): void {
  fetch(strokesUrl(hanzi))
    .then((response) => {
      if (!response.ok) {
        throw new Error(`No stroke data for ${hanzi}`);
      }
      return response.json();
    })
    .then(onLoad, onError);
}

/**
 * An empty square of the given size, ruled as a 米字格 — the cross and diagonals of a practice
 * sheet. Hanzi Writer draws into it on top of the ruling.
 */
function ruledSquare(size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.classList.add('writing-grid');
  const half = size / 2;
  const lines: [number, number, number, number][] = [
    [0, half, size, half],
    [half, 0, half, size],
    [0, 0, size, size],
    [size, 0, 0, size],
  ];
  for (const [x1, y1, x2, y2] of lines) {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(x1));
    line.setAttribute('y1', String(y1));
    line.setAttribute('x2', String(x2));
    line.setAttribute('y2', String(y2));
    svg.appendChild(line);
  }
  return svg;
}

/** The square the quiz is written on, sized to the container it is put in */
function createPad(container: HTMLElement): { svg: SVGSVGElement; size: number } {
  container.innerHTML = '';
  const size = Math.min(container.clientWidth || MAX_PAD_SIZE, MAX_PAD_SIZE);
  const svg = ruledSquare(size);
  container.appendChild(svg);
  return { svg, size };
}

function colors(): Partial<ColorOptions> {
  return {
    strokeColor: cssColor('--text'),
    drawingColor: cssColor('--accent'),
    outlineColor: cssColor('--border'),
    highlightColor: cssColor('--accent'),
  };
}

/**
 * The writers on screen now.
 *
 * Hanzi Writer is given colours as values, read off the stylesheet at the moment a writer is
 * made, so it has no way of noticing that the theme has changed under it. Keeping the live ones
 * to hand is what lets them be told.
 */
const live = new Set<HanziWriter>();

/**
 * Puts the colours of the theme now in force on the characters already on screen, which a writer
 * made under the other one would otherwise keep until it was replaced.
 */
export function restyleWriting(): void {
  const colours = Object.entries(colors()) as [keyof ColorOptions, string][];
  for (const writer of live) {
    for (const [name, value] of colours) {
      // No fade: the rest of the page changes theme in one go, and so should this
      void writer.updateColor(name, value, { duration: 0 });
    }
  }
}

export interface WritingQuiz {
  /** Takes the quiz down, for when the question goes away before it is done */
  abandon(): void;
}

/**
 * Asks for `hanzi` to be written on a blank pad. Each stroke is checked as it is drawn against the
 * one that should come next, so a stroke out of order is a miss just as a misshapen one is.
 *
 * A wrong stroke is reported and nothing else: the strokes already down stay down and the quiz
 * waits for that one again, so a slip near the end of a long character costs a stroke rather than
 * the character. `onMistake` says one was made and `onDone` that the character is written in full,
 * so between them they say how cleanly it went. `onUnavailable` is called instead if the character
 * has no stroke data to check against.
 */
export function startWritingQuiz(
  container: HTMLElement,
  hanzi: string,
  handlers: { onMistake: () => void; onDone: () => void; onUnavailable: () => void }
): WritingQuiz {
  const { svg, size } = createPad(container);
  let cancelled = false;
  const writer = HanziWriter.create(svg as any, hanzi, {
    width: size,
    height: size,
    padding: size / 20,
    showCharacter: false,
    showOutline: false,
    drawingWidth: Math.max(4, size / 30),
    leniency: LENIENCY,
    ...colors(),
    charDataLoader: loadStrokes,
    onLoadCharDataError: () => {
      if (!cancelled) {
        handlers.onUnavailable();
      }
    },
  });
  live.add(writer);
  /** Takes the quiz down, so nothing further is reported for a character that is done with */
  const abandon = () => {
    cancelled = true;
    live.delete(writer);
    writer.cancelQuiz();
  };
  void writer.quiz({
    onMistake: ({ strokeNum, drawnPath }) => {
      if (cancelled) {
        return;
      }
      // Two misses that are not reported at all. The first stroke goes down on an empty square
      // with nothing to place it against, so a false start there is a slip of aim rather than a
      // character not known; and a mark too short to be a stroke was the hand resting on the
      // screen, not an attempt at one. Either way the quiz simply waits for the stroke again.
      if (strokeNum === 0 || pathLength(drawnPath.points) < MIN_STROKE_LENGTH) {
        return;
      }
      handlers.onMistake();
    },
    onComplete: () => {
      if (!cancelled) {
        handlers.onDone();
      }
    },
  });
  return { abandon };
}

/**
 * The largest a square in a revealed answer gets. Smaller than the pad a character is written on:
 * the answer is being read rather than written in, and on a writing question it now shares the
 * room with the learner's own hand below it.
 */
const MAX_ANSWER_SIZE = 110;

/** Squares beyond this many go on another line rather than shrinking the whole row */
const MAX_PER_ROW = 3;

/** The animations running now, stopped when the next lot starts rather than left looping unseen */
let looping: HanziWriter[] = [];

/**
 * Writes `word` out stroke by stroke, over and over, until the next one is shown.
 *
 * A square per character, each writing itself: a word is drawn a character at a time, and a word
 * of one character — which is all handwriting practice ever asks for — is the same thing once.
 */
export function showStrokeOrder(container: HTMLElement, word: string): void {
  for (const writer of looping) {
    void writer.pauseAnimation();
    live.delete(writer);
  }
  looping = [];
  container.innerHTML = '';

  const characters = [...word];
  const perRow = Math.min(characters.length, MAX_PER_ROW);
  const room = container.clientWidth || MAX_ANSWER_SIZE * perRow;
  // Nothing to allow for between them: the stylesheet sets them flush
  const size = Math.min(MAX_ANSWER_SIZE, Math.floor(room / perRow));

  for (const character of characters) {
    const svg = ruledSquare(size);
    container.appendChild(svg);
    const writer = HanziWriter.create(svg as any, character, {
      width: size,
      height: size,
      padding: size / 20,
      showCharacter: false,
      showOutline: true,
      strokeAnimationSpeed: 1.5,
      delayBetweenStrokes: 200,
      delayBetweenLoops: 1500,
      ...colors(),
      charDataLoader: loadStrokes,
      // Only this character goes, so the rest of the word is still written out
      onLoadCharDataError: () => {
        svg.remove();
      },
    });
    looping.push(writer);
    live.add(writer);
    void writer.loopCharacterAnimation();
  }
}
