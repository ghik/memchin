import HanziWriter from 'hanzi-writer';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The largest the pad gets: past this a stroke is more arm than wrist */
const MAX_PAD_SIZE = 180;

function cssColor(name: string): string {
  return getComputedStyle(document.body).getPropertyValue(name).trim();
}

/**
 * The character's strokes come from our own server rather than the CDN Hanzi Writer defaults to,
 * so practice does not depend on a third party being reachable from the phone.
 */
function loadStrokes(
  hanzi: string,
  onLoad: (data: any) => void,
  onError: (reason?: any) => void
): void {
  fetch(`/api/strokes/${encodeURIComponent(hanzi)}.json`)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`No stroke data for ${hanzi}`);
      }
      return response.json();
    })
    .then(onLoad, onError);
}

/**
 * An empty square ruled as a 米字格 — the cross and diagonals of a practice sheet — sized to the
 * container it is put in. Hanzi Writer draws into it on top of the ruling.
 */
function createPad(container: HTMLElement): { svg: SVGSVGElement; size: number } {
  container.innerHTML = '';
  const size = Math.min(container.clientWidth || MAX_PAD_SIZE, MAX_PAD_SIZE);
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
  container.appendChild(svg);
  return { svg, size };
}

function colors() {
  return {
    strokeColor: cssColor('--text'),
    drawingColor: cssColor('--accent'),
    outlineColor: cssColor('--border'),
    highlightColor: cssColor('--accent'),
  };
}

/**
 * Asks for `hanzi` to be written on a blank pad. Each stroke is checked as it is drawn against the
 * one that should come next, so a stroke out of order is a miss just as a misshapen one is, and the
 * first miss ends the attempt: the character is missed already, and writing out the rest of it only
 * delays the answer it is going to get. `onUnavailable` is called instead of `onDone` if the
 * character has no stroke data to check against.
 *
 * Returns a function that abandons the quiz, for when the question goes away before it is done.
 */
export function startWritingQuiz(
  container: HTMLElement,
  hanzi: string,
  onDone: (correct: boolean) => void,
  onUnavailable: () => void
): () => void {
  const { svg, size } = createPad(container);
  let cancelled = false;
  const writer = HanziWriter.create(svg as any, hanzi, {
    width: size,
    height: size,
    padding: size / 20,
    showCharacter: false,
    showOutline: false,
    drawingWidth: Math.max(4, size / 30),
    ...colors(),
    charDataLoader: loadStrokes,
    onLoadCharDataError: () => {
      if (!cancelled) {
        onUnavailable();
      }
    },
  });
  /** Takes the quiz down, so nothing further is reported for a character that is done with */
  const abandon = () => {
    cancelled = true;
    writer.cancelQuiz();
  };
  void writer.quiz({
    onMistake: () => {
      if (!cancelled) {
        abandon();
        onDone(false);
      }
    },
    onComplete: () => {
      if (!cancelled) {
        onDone(true);
      }
    },
  });
  return abandon;
}

/** The animation running now, stopped when the next one starts rather than left looping unseen */
let looping: HanziWriter | null = null;

/** Writes `hanzi` out stroke by stroke, over and over, until the next one is shown */
export function showStrokeOrder(container: HTMLElement, hanzi: string): void {
  void looping?.pauseAnimation();
  const { svg, size } = createPad(container);
  const writer = HanziWriter.create(svg as any, hanzi, {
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
    onLoadCharDataError: () => {
      container.innerHTML = '';
    },
  });
  looping = writer;
  void writer.loopCharacterAnimation();
}
