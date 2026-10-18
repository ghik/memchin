/**
 * A pad to write on, one ruled square per character of the word being asked for, which keeps the
 * ink so it can be sent off to be read.
 *
 * It does not mark anything and knows nothing about the answer: all it does is take down what was
 * drawn. A square per character rather than one long strip because a character is written inside a
 * square — and because reading each one on its own asks no recogniser to work out where one
 * character ends and the next begins.
 */
import { ruledSquare } from './handwriting.js';
import type { InkBox, InkStroke } from '../shared/types.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The largest a square gets, as on the other pad: past this a stroke is more arm than wrist */
const MAX_BOX_SIZE = 180;

/** Squares beyond this many go on another line rather than shrinking the whole row */
const MAX_PER_ROW = 3;

/** Has to match the gap the stylesheet puts between the squares, or the last one is cut off */
const GAP = 8;

export interface InkPad {
  /** What is on the pad, a square at a time, in the order the characters are written */
  boxes(): InkBox[];
  isEmpty(): boolean;
  /** Takes back the last stroke drawn, wherever on the pad it was */
  undo(): void;
  clear(): void;
  /** Takes the pad down, for when the question goes away */
  destroy(): void;
}

interface Box {
  svg: SVGSVGElement;
  strokes: InkStroke[];
}

/** Puts `count` squares in `container` and lets them be drawn on with a finger, a pen or a mouse */
export function createInkPad(container: HTMLElement, count: number): InkPad {
  container.innerHTML = '';
  const perRow = Math.min(count, MAX_PER_ROW);
  // Sized to the room the pad has, which it only has while it is on the screen. A width of zero
  // means it is not, and then the window is the best guess going
  const room = container.clientWidth || Math.min(window.innerWidth - 32, MAX_BOX_SIZE * perRow);
  const size = Math.min(MAX_BOX_SIZE, Math.floor((room - GAP * (perRow - 1)) / perRow));

  // Milliseconds are counted from the pad appearing, so the ink carries the rhythm it was drawn
  // with — part of what a recogniser reads a stroke by
  const started = performance.now();
  const boxes: Box[] = [];
  /** Every stroke in the order it was drawn, which is the order undo takes them back in */
  const history: { box: Box; stroke: InkStroke; line: SVGPolylineElement }[] = [];

  for (let index = 0; index < count; index++) {
    const svg = ruledSquare(size);
    svg.classList.add('ink-box');
    container.appendChild(svg);
    const box: Box = { svg, strokes: [] };
    boxes.push(box);

    svg.addEventListener('pointerdown', (event: PointerEvent) => {
      event.preventDefault();
      // The stroke carries on to wherever the finger goes, including off the square: a stroke
      // that overshoots is still the stroke that was drawn
      svg.setPointerCapture(event.pointerId);
      const stroke: InkStroke = { x: [], y: [], t: [] };
      const line = document.createElementNS(SVG_NS, 'polyline');
      line.classList.add('ink-stroke');
      svg.appendChild(line);
      box.strokes.push(stroke);
      history.push({ box, stroke, line });

      const addPoint = (at: PointerEvent) => {
        const rect = svg.getBoundingClientRect();
        stroke.x.push(Math.round(at.clientX - rect.left));
        stroke.y.push(Math.round(at.clientY - rect.top));
        stroke.t.push(Math.round(performance.now() - started));
        line.setAttribute(
          'points',
          stroke.x.map((x, point) => `${x},${stroke.y[point]}`).join(' ')
        );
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
  }

  return {
    boxes: () =>
      boxes.map((box) => ({
        width: size,
        height: size,
        // Copies, so a pad still being drawn on cannot change a reading already asked for
        strokes: box.strokes.map((stroke) => ({
          x: [...stroke.x],
          y: [...stroke.y],
          t: [...stroke.t],
        })),
      })),
    isEmpty: () => history.length === 0,
    undo: () => {
      const last = history.pop();
      if (!last) {
        return;
      }
      last.line.remove();
      last.box.strokes.splice(last.box.strokes.indexOf(last.stroke), 1);
    },
    clear: () => {
      for (const box of boxes) {
        box.strokes.length = 0;
      }
      for (const entry of history) {
        entry.line.remove();
      }
      history.length = 0;
    },
    destroy: () => {
      container.innerHTML = '';
      boxes.length = 0;
      history.length = 0;
    },
  };
}
