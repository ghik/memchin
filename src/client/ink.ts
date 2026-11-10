/**
 * A pad to write a word on, which keeps the ink so that it can be sent off to be read.
 *
 * One strip, not a square per character: a word is written as a word, and working out where one
 * character ends and the next begins is the recogniser's job — the same job it does for a phone's
 * own handwriting keyboard. It also means the pad does not give away how many characters the word
 * has, which a row of squares would.
 *
 * It marks nothing and knows nothing about the answer. All it does is take down what was drawn.
 */
import type { Ink, InkStroke } from '../shared/types.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The widest the strip gets: a word written wider than this is written with the arm */
const MAX_WIDTH = 420;

/** How tall the strip is against its width, and the bounds on that: a character wants room */
const ASPECT = 2.4;
const MIN_HEIGHT = 120;
const MAX_HEIGHT = 180;

export interface InkPad {
  /** What is on the pad, with the size of the strip it was written on */
  ink(): Ink;
  isEmpty(): boolean;
  /** Takes back the last stroke drawn */
  undo(): void;
  clear(): void;
  /** Takes the pad down, for when the question goes away */
  destroy(): void;
}

/**
 * A blank sheet to write on: a rounded box with one dashed line down the middle of it, which is
 * there to write along rather than to divide anything up.
 */
function sheet(width: number, height: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.classList.add('writing-grid', 'ink-sheet');
  const middle = document.createElementNS(SVG_NS, 'line');
  middle.setAttribute('x1', '0');
  middle.setAttribute('y1', String(height / 2));
  middle.setAttribute('x2', String(width));
  middle.setAttribute('y2', String(height / 2));
  svg.appendChild(middle);
  return svg;
}

/**
 * The ink as it was drawn, on a sheet `width` pixels across: the pad over again at another size,
 * which the view box does by scaling the coordinates the strokes were taken down in. The stroke
 * itself scales with them, so the writing keeps the weight of the hand that made it.
 */
export function renderInk(ink: Ink, width: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(Math.round((ink.height * width) / ink.width)));
  svg.setAttribute('viewBox', `0 0 ${ink.width} ${ink.height}`);
  svg.classList.add('writing-grid', 'ink-sheet');
  for (const stroke of ink.strokes) {
    const line = document.createElementNS(SVG_NS, 'polyline');
    line.classList.add('ink-stroke');
    line.setAttribute('points', stroke.x.map((x, point) => `${x},${stroke.y[point]}`).join(' '));
    svg.appendChild(line);
  }
  return svg;
}

/** Puts a strip in `container` and lets it be written on with a finger, a pen or a mouse */
export function createInkPad(container: HTMLElement): InkPad {
  container.innerHTML = '';
  // Sized to the room the pad has, which it only has while it is on the screen. A width of zero
  // means it is not, and then the window is the best guess going
  const room = container.clientWidth || window.innerWidth - 32;
  const width = Math.min(room, MAX_WIDTH);
  const height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(width / ASPECT)));
  const svg = sheet(width, height);
  container.appendChild(svg);

  // Milliseconds are counted from the pad appearing, so the ink carries the rhythm it was drawn
  // with — part of what a recogniser reads a stroke by
  const started = performance.now();
  const strokes: InkStroke[] = [];
  /** The line drawn for each stroke, so that undo can take the two away together */
  const lines: SVGPolylineElement[] = [];

  svg.addEventListener('pointerdown', (event: PointerEvent) => {
    event.preventDefault();
    // The stroke carries on to wherever the finger goes, including off the strip: a stroke that
    // overshoots is still the stroke that was drawn
    svg.setPointerCapture(event.pointerId);
    const stroke: InkStroke = { x: [], y: [], t: [] };
    const line = document.createElementNS(SVG_NS, 'polyline');
    line.classList.add('ink-stroke');
    svg.appendChild(line);
    strokes.push(stroke);
    lines.push(line);

    const addPoint = (at: PointerEvent) => {
      const rect = svg.getBoundingClientRect();
      stroke.x.push(Math.round(at.clientX - rect.left));
      stroke.y.push(Math.round(at.clientY - rect.top));
      stroke.t.push(Math.round(performance.now() - started));
      line.setAttribute('points', stroke.x.map((x, point) => `${x},${stroke.y[point]}`).join(' '));
    };
    addPoint(event);

    const onMove = (at: PointerEvent) => {
      at.preventDefault();
      addPoint(at);
    };
    const onUp = () => {
      svg.removeEventListener('pointermove', onMove);
      svg.removeEventListener('pointerup', onUp);
      svg.removeEventListener('pointercancel', onUp);
    };
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', onUp);
  });

  return {
    ink: () => ({
      width,
      height,
      // Copies, so a pad still being written on cannot change a reading already asked for
      strokes: strokes.map((stroke) => ({
        x: [...stroke.x],
        y: [...stroke.y],
        t: [...stroke.t],
      })),
    }),
    isEmpty: () => strokes.length === 0,
    undo: () => {
      strokes.pop();
      lines.pop()?.remove();
    },
    clear: () => {
      strokes.length = 0;
      for (const line of lines) {
        line.remove();
      }
      lines.length = 0;
    },
    destroy: () => {
      container.innerHTML = '';
      strokes.length = 0;
      lines.length = 0;
    },
  };
}
