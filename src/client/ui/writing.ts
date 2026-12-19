// The ink pad and handwriting quiz.

import { feedbackDiv, inkActions, inkPadDiv, writingPad } from './dom.js';
import { setFeedbackActions, showFinalFeedback, showTryAgain } from './feedback.js';
import {
  handleNext,
  incorrectThisRound,
  practiceAttempts,
  recordPracticeAttempt,
  results,
  retractLastAttempt,
  roundNumber,
  roundStartedAt,
  saveSession,
  setRedrawCurrent,
  showPracticeProgress,
} from './practice.js';
import type { Ink } from '../../shared/types.js';
import type { WritingQuiz } from '../handwriting.js';
import { showStrokeOrder, startWritingQuiz } from '../handwriting.js';
import type { InkPad } from '../ink.js';
import { createInkPad, renderInk } from '../ink.js';
import type { PracticeAttemptOutcome, PracticeQuestion } from '../services.js';

/** The character being written, if there is one */
export let writingQuiz: WritingQuiz | null = null;

/** Abandons the character being written, if there is one, and takes the pad down */
export function stopWriting() {
  writingQuiz?.abandon();
  writingQuiz = null;
  writingPad.classList.add('hidden');
}

/** The pad being written on, if any */
export let inkPad: InkPad | null = null;

/**
 * What was last written on it, kept for the answer to show back.
 *
 * Taken before the pad goes, since the answer is only revealed once it has: what the learner
 * wants to see beside the character is the hand they wrote it in, which is not in the reading.
 */
export let lastDrawing: Ink | null = null;

/** How much of the pad's width the answer shows it at */
export const WRITING_SHOWN_AT = 0.6;

/** Puts up a strip to write the word on, to be read back as text */
export function startInk() {
  stopInk();
  lastDrawing = null;
  // Shown before the strip is made, so it can be sized to the room it has
  inkPadDiv.classList.remove('hidden');
  inkActions.classList.remove('hidden');
  inkPad = createInkPad(inkPadDiv);
}

/** Takes the pad and its buttons down */
export function stopInk() {
  inkPad?.destroy();
  inkPad = null;
  inkPadDiv.classList.add('hidden');
  inkActions.classList.add('hidden');
}

/** Puts up a blank pad for `question`, which is marked once its last stroke is in */
export function startWriting(question: PracticeQuestion) {
  stopWriting();
  // A character on a blank pad is not waiting to be asked for again: it is being asked for now
  setRedrawCurrent(false);
  writingPad.classList.remove('hidden');
  writingQuiz = startWritingQuiz(writingPad, question.word.hanzi, {
    onMistake: () => recordWritingMistake(question),
    onDone: () => {
      writingQuiz = null;
      handleWritten(question);
    },
    onUnavailable: () => {
      stopWriting();
      showTryAgain(`There are no strokes on record for ${question.word.hanzi} to check against.`);
    },
  });
}

/**
 * Keeps a wrong stroke, which the pad has already answered by starting the character over.
 *
 * The answer stays off the screen: there is nothing to say about a character still being written,
 * and the strokes are the exercise. What the miss costs is the score and the word's next sitting,
 * which is why it is recorded here rather than counted up when the character finally lands.
 *
 * It also offers to take the whole thing back, for a slip of the finger on the ninth stroke of
 * twelve, where starting over is a tax on the eight that were right.
 */
export function recordWritingMistake(question: PracticeQuestion) {
  const hanzi = question.word.hanzi;
  recordPracticeAttempt(hanzi, `${hanzi} (wrong stroke)`, 'incorrect');
  // The tally in the progress line counts answers, and one has just been given
  showPracticeProgress();
  offerUnmistake(question);
  saveSession();
}

/**
 * Offered as a character is being written, for a stroke the check was wrong about: the mistake
 * comes off the tally and off the word, and the stroke is still there to be drawn.
 */
export function offerUnmistake(question: PracticeQuestion) {
  setFeedbackActions(`<button class="synonym-btn" id="unmistake-btn">Not a mistake</button>`);
  document.getElementById('unmistake-btn')!.addEventListener('click', () => {
    // Every mistake standing against this attempt, not merely the last of them: a stroke missed
    // twice before it landed is one mistake as far as the learner saying so is concerned, and
    // the button has done its work and goes
    retractMistakes(question.word.hanzi);
    setFeedbackActions('');
    saveSession();
  });
}

/** Takes the mark off every mistake standing against the attempt now being made at `hanzi` */
export function retractMistakes(hanzi: string) {
  for (let index = practiceAttempts.length - 1; index >= roundStartedAt; index--) {
    const attempt = practiceAttempts[index];
    if (
      attempt.hanzi === hanzi &&
      (attempt.outcome === 'incorrect' || attempt.outcome === 'skipped')
    ) {
      practiceAttempts[index] = { ...attempt, outcome: 'retracted' };
    }
  }
  showPracticeProgress();
}

/**
 * Offered once a written answer has been passed — by the stroke check, or by the recogniser
 * reading the pad — because written is not the same as known: a word can come out right, or be
 * read as right, and still not be one the learner would claim.
 */
export function offerFail(question: PracticeQuestion) {
  setFeedbackActions(`<button class="synonym-btn" id="fail-writing-btn">Failed</button>`);
  document.getElementById('fail-writing-btn')!.addEventListener('click', () => {
    failWriting(question);
  });
}

/**
 * Takes the character as not written, whether or not the pad has just passed it.
 *
 * A pass the learner disowns — the stroke check's, or the recogniser's — is withdrawn rather than
 * left standing beside the failure, and the word goes back on the round's retry list. If nothing
 * had been marked against it yet — a clean attempt given up halfway, or one that was passed — the
 * failure is recorded as the answer, since something has to stand for it in the history.
 *
 * Then straight on to the next question: there is nothing to read in the answer to a character
 * that has just been given up on, and it will be back before the round is out.
 */
export function failWriting(question: PracticeQuestion) {
  const hanzi = question.word.hanzi;
  if (lastAttemptOutcome(hanzi) === 'correct') {
    retractLastAttempt(hanzi);
  }
  if (mistakesStanding(hanzi) === 0 || lastAttemptOutcome(hanzi) === 'retracted') {
    recordPracticeAttempt(hanzi, `${hanzi} (failed)`, 'incorrect');
  }
  results.delete(hanzi);
  if (!incorrectThisRound.includes(question)) {
    incorrectThisRound.push(question);
  }
  handleNext();
}

/**
 * How many mistakes stand against `hanzi` in the attempt now being made at it.
 *
 * Counted from the answers on record rather than kept alongside them, so that taking one back
 * takes it off here too: a tally of its own went out of step with the retractions, and a
 * character cleared of a mistake was still being told it had made one.
 *
 * A skip counts, as it does in the progress line: not knowing the character is a kind of miss.
 */
export function mistakesStanding(hanzi: string): number {
  return practiceAttempts
    .slice(roundStartedAt)
    .filter(
      (attempt) =>
        attempt.hanzi === hanzi &&
        (attempt.outcome === 'incorrect' || attempt.outcome === 'skipped')
    ).length;
}

/** How the last answer recorded for `hanzi` this session ended, if there was one */
export function lastAttemptOutcome(hanzi: string): PracticeAttemptOutcome | undefined {
  for (let index = practiceAttempts.length - 1; index >= 0; index--) {
    if (practiceAttempts[index].hanzi === hanzi) {
      return practiceAttempts[index].outcome;
    }
  }
  return undefined;
}

/**
 * Takes a character written in full. A wrong stroke starts the drawing over, so getting here means
 * every stroke of it went down right — in order, in the right direction and the right shape —
 * however many attempts it took to get through them.
 */
export function handleWritten(question: PracticeQuestion) {
  const hanzi = question.word.hanzi;
  const missed = mistakesStanding(hanzi);
  recordPracticeAttempt(hanzi, hanzi, 'correct');
  // The round each word was got right in is how the session scores itself, so a character that
  // took three goes is recorded as though it had taken three rounds — otherwise the attempts the
  // pad absorbed on its own would pass as a first-time success
  if (!results.has(hanzi)) {
    results.set(hanzi, roundNumber + missed);
  }
  if (missed > 0 && !incorrectThisRound.includes(question)) {
    // Written in the end, but not cleanly: a missed answer comes round again after the round here
    // as it does in every other mode
    incorrectThisRound.push(question);
  }
  const label =
    missed > 0 ? `✓ Written, after ${missed} mistake${missed === 1 ? '' : 's'}` : undefined;
  showFinalFeedback(question, 'correct', label);
  // Written is not the same as known: the verdict stays open until Next
  offerFail(question);
}

/** Puts the learner's own writing in a revealed answer, below the strokes it was aiming at */
export function mountWrittenInk() {
  const target = feedbackDiv.querySelector<HTMLElement>('.written-ink');
  if (target && lastDrawing) {
    target.innerHTML = '';
    target.appendChild(renderInk(lastDrawing, Math.round(lastDrawing.width * WRITING_SHOWN_AT)));
  }
}

/** Starts the stroke order animation in a revealed answer, which the writing modes put there */
export function mountStrokeOrder() {
  const target = feedbackDiv.querySelector<HTMLElement>('.stroke-order');
  if (target) {
    showStrokeOrder(target, target.dataset.hanzi!);
  }
}

export function rememberDrawing(ink: Ink | null): void {
  lastDrawing = ink;
}
