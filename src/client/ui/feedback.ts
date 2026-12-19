// Answer reveal and feedback: correct/incorrect/synonym paths.

import { playAudio } from './audio.js';
import {
  answerDetails,
  answerInput,
  feedbackActions,
  feedbackDiv,
  practiceActions,
  promptDiv,
  skipBtn,
  submitBtn,
} from './dom.js';
import { SynonymSearch } from './form-lists.js';
import { currentMode, isInkMode } from './modes.js';
import {
  dropFromRetryList,
  formatAnswerParts,
  results,
  retractLastAttempt,
  saveSession,
  setSubmitBlocked,
} from './practice.js';
import {
  inkPad,
  mountStrokeOrder,
  mountWrittenInk,
  rememberDrawing,
  startInk,
  startWriting,
  stopInk,
  stopWriting,
} from './writing.js';
import type { PracticeQuestion, SimilarEntry } from '../services.js';
import { addHanziSynonym, addSimilarCharacter, recognizeInk } from '../services.js';

/**
 * The answer that is on the screen for the question being looked at, or null while it is still
 * being asked. Saved with the session, so that a reload — which in development is every edit —
 * puts the answer back instead of asking the question again: the attempt has been recorded, and
 * a question that comes up blank invites a second answer to something already answered.
 */
export let answerShown: { type: 'correct' | 'incorrect' | 'skip' | 'new'; label?: string } | null =
  null;

export function setAnswerShown(shown: typeof answerShown): void {
  answerShown = shown;
}

/**
 * The answer stands where the question stood, rather than below it: one screen either way, and
 * nothing to scroll past to see what you got wrong. Only a revealed answer takes the question's
 * place — a note about an answer still being given leaves it up.
 */
export function setAnswerRevealed(revealed: boolean): void {
  promptDiv.classList.toggle('hidden', revealed);
  practiceActions.classList.toggle('hidden', !revealed);
  if (!revealed) {
    // The question is open again — Try again, a synonym accepted, or simply the next question
    answerShown = null;
    showAnswerDetails('');
  }
}

/**
 * Whether the question was answered by writing the characters, which decides two things about the
 * answer when it is revealed: it leads with the word written out stroke by stroke, and everything
 * else known about the word waits below the buttons, so that the strokes and Next share a screen.
 */
export function answerIsWritten(): boolean {
  return currentMode === 'handwriting' || isInkMode();
}

/**
 * Puts the far half of a revealed answer below the buttons, or takes it down again.
 *
 * It is a panel in the same colours as the half above them, the buttons being the seam: the two
 * read as one answer that Next happens to sit inside.
 */
export function showAnswerDetails(rest: string): void {
  if (rest === '' || !answerIsWritten()) {
    answerDetails.innerHTML = '';
    answerDetails.classList.add('hidden');
    return;
  }
  answerDetails.innerHTML = `<div class="correct-answer">${rest}</div>`;
  answerDetails.className = feedbackDiv.className;
  answerDetails.classList.remove('hidden');
}

/** Reveals everything known about a question's word, under an optional headline */
export function revealAnswer(question: PracticeQuestion, label = ''): void {
  const { head, rest } = formatAnswerParts(question);
  const inlineRest = answerIsWritten() ? '' : rest;
  feedbackDiv.innerHTML = `${label}<div class="correct-answer">${head}${inlineRest}</div>`;
  showAnswerDetails(rest);
  mountStrokeOrder();
  mountWrittenInk();
}

/**
 * What the feedback offers you to do about it — Try again, Synonym, and the synonym search that
 * one of them opens. It lives with the other buttons, under the question, rather than inside
 * the feedback panel it belongs to.
 */
export function setFeedbackActions(html: string): void {
  feedbackActions.innerHTML = html;
  feedbackActions.classList.toggle('hidden', html === '');
}

/** Another offer beside whatever the feedback is already offering, rather than instead of it */
export function appendFeedbackAction(html: string): void {
  feedbackActions.insertAdjacentHTML('beforeend', html);
  feedbackActions.classList.remove('hidden');
}

export let nextBlocked = false;

export let nextBlockedTimer: ReturnType<typeof setTimeout> | null = null;

// Show incorrect feedback with optional synonym button
export function showIncorrectFeedback(question: PracticeQuestion, prefix?: string) {
  const showSynonymBtn = currentMode === 'english2hanzi' || currentMode === 'english2pinyin';
  const synonymBtn = showSynonymBtn
    ? `<button class="synonym-btn" id="synonym-btn">Synonym</button>`
    : '';
  // Try again takes back a wrong answer, for a typo or an answer that was right in a way the
  // check did not allow for. Handwriting has nothing to take back — Next already asks for the
  // character again, and the strokes either went down right or they did not
  const showAcceptBtn = currentMode !== 'handwriting';
  const acceptBtn = showAcceptBtn
    ? `<button class="synonym-btn" id="accept-btn">Try again</button>`
    : '';
  const label = prefix ?? '✗ Incorrect';
  revealAnswer(question, label);
  setFeedbackActions(`${synonymBtn}${acceptBtn}`);

  document.getElementById('accept-btn')?.addEventListener('click', () => {
    dropFromRetryList(question);
    results.delete(question.word.hanzi);
    retractLastAttempt(question.word.hanzi);
    feedbackDiv.classList.remove('incorrect');
    feedbackDiv.classList.add('synonym');
    feedbackDiv.innerHTML = `Try again!`;
    setFeedbackActions('');
    setAnswerRevealed(false);
    answerInput.value = '';
    answerInput.disabled = false;
    answerInput.focus();
    submitBtn.classList.remove('hidden');
    skipBtn.classList.remove('hidden');
    if (currentMode === 'handwriting') {
      startWriting(question);
    } else if (isInkMode()) {
      startInk();
    }

    setSubmitBlocked(true);
    const unblock = () => {
      setSubmitBlocked(false);
    };
    const timer = setTimeout(unblock, 1000);
    answerInput.addEventListener(
      'input',
      () => {
        clearTimeout(timer);
        unblock();
      },
      { once: true }
    );
    saveSession();
  });

  if (showSynonymBtn) {
    document.getElementById('synonym-btn')!.addEventListener('click', () => {
      setFeedbackActions(
        `<div class="synonym-input-row"><div class="synonym-search-container"><input type="text" id="synonym-hanzi-input" placeholder="Search learned words by hanzi or pinyin" class="synonym-hanzi-input" autocomplete="off"><div id="synonym-hanzi-suggestions" class="category-suggestions synonym-suggestions hidden"></div></div><button id="synonym-confirm-btn" class="primary-btn">Confirm</button><button id="synonym-cancel-btn" class="secondary-btn">Cancel</button></div><div id="synonym-search-hint" class="synonym-search-hint hidden"></div>`
      );
      const synonymInput = document.getElementById('synonym-hanzi-input') as HTMLInputElement;
      const synonymDropdown = document.getElementById('synonym-hanzi-suggestions')!;
      const synonymHint = document.getElementById('synonym-search-hint')!;
      synonymInput.focus();

      const saveSynonym = async (synonymHanzi: string) => {
        try {
          await addHanziSynonym(question.word.hanzi, synonymHanzi);
          dropFromRetryList(question);
          results.delete(question.word.hanzi);
          // The answer was a synonym all along, now that the deck knows it is one
          retractLastAttempt(question.word.hanzi);
          feedbackDiv.classList.remove('incorrect');
          feedbackDiv.classList.add('synonym');
          feedbackDiv.innerHTML = `✓ Synonym saved. Try again!`;
          setFeedbackActions('');
          setAnswerRevealed(false);
          answerInput.value = '';
          answerInput.disabled = false;
          answerInput.focus();
          submitBtn.classList.remove('hidden');
          skipBtn.classList.remove('hidden');

          setSubmitBlocked(true);
          const unblock = () => {
            setSubmitBlocked(false);
          };
          const timer = setTimeout(unblock, 1000);
          answerInput.addEventListener(
            'input',
            () => {
              clearTimeout(timer);
              unblock();
            },
            { once: true }
          );
        } catch (error) {
          console.error('Failed to save synonym:', error);
          setFeedbackActions(`<span class="error">Failed to save synonym</span>`);
        }
      };

      const search = new SynonymSearch(synonymInput, synonymDropdown, {
        onSelect: (entry) => {
          synonymHint.classList.add('hidden');
          void saveSynonym(entry.hanzi);
        },
        excluded: () => [question.word.hanzi],
        onNoMatch: (query) => {
          synonymHint.textContent = `No learned word matches "${query}"`;
          synonymHint.classList.remove('hidden');
        },
      });

      document.getElementById('synonym-confirm-btn')!.addEventListener('click', () => {
        void search.confirm();
      });

      document.getElementById('synonym-cancel-btn')!.addEventListener('click', () => {
        // Re-render rather than restoring markup, so the buttons get listeners again
        showIncorrectFeedback(question, prefix);
      });
    });
  }
}

/**
 * Offers to record what the character was taken for, on a wrong answer.
 *
 * A reading typed for a look-alike is the confusion itself, caught in the act, and the deck can
 * only drill a mix-up it has been told about — so the characters that reading does belong to are
 * put forward as buttons, one tap each, with a search behind them for a confusion the reading
 * does not give away (a character read right and written wrong, or simply recognised wrongly).
 *
 * It is offered for a reading asked in characters and nothing else: in the other modes a wrong
 * answer says nothing about which character was seen instead of this one.
 */
export function offerMixUp(question: PracticeQuestion, suggestions: SimilarEntry[]): void {
  if (currentMode !== 'hanzi2pinyin') {
    return;
  }
  const buttons = suggestions
    .map(
      (entry, index) =>
        `<button class="synonym-btn mixup-suggestion" data-mixup="${index}">Mixed up with ${entry.hanzi}?</button>`
    )
    .join('');
  appendFeedbackAction(
    `${buttons}<button class="synonym-btn" id="mixup-btn">Mixed up with…</button>`
  );

  const record = async (hanzi: string) => {
    try {
      const { added } = await addSimilarCharacter(question.word.hanzi, hanzi);
      // The round holds its own copy of the question, so the answer panel can say it at once —
      // and says it again when the word comes back in the correction round
      if (!question.similar.some((similar) => similar.hanzi === hanzi)) {
        question.similar = [...question.similar, { hanzi, pinyin: '', english: [] }];
      }
      revealAnswer(question, '✗ Incorrect');
      appendFeedbackAction(
        `<span class="mixup-noted">✓ ${hanzi} ${added ? 'noted as a mix-up' : 'was already noted'}</span>`
      );
    } catch (error) {
      console.error('Failed to record the mix-up:', error);
      appendFeedbackAction(`<span class="error">Failed to record the mix-up</span>`);
    }
  };

  for (const btn of document.querySelectorAll<HTMLElement>('.mixup-suggestion')) {
    btn.addEventListener('click', () => {
      void record(suggestions[Number(btn.dataset.mixup)].hanzi);
    });
  }

  document.getElementById('mixup-btn')!.addEventListener('click', () => {
    setFeedbackActions(
      `<div class="synonym-input-row"><div class="synonym-search-container"><input type="text" id="mixup-hanzi-input" placeholder="Search learned words by hanzi or pinyin" class="synonym-hanzi-input" autocomplete="off"><div id="mixup-hanzi-suggestions" class="category-suggestions synonym-suggestions hidden"></div></div><button id="mixup-confirm-btn" class="primary-btn">Confirm</button><button id="mixup-cancel-btn" class="secondary-btn">Cancel</button></div><div id="mixup-search-hint" class="synonym-search-hint hidden"></div>`
    );
    const input = document.getElementById('mixup-hanzi-input') as HTMLInputElement;
    const dropdown = document.getElementById('mixup-hanzi-suggestions')!;
    const hint = document.getElementById('mixup-search-hint')!;
    input.focus();

    const search = new SynonymSearch(input, dropdown, {
      onSelect: (entry) => {
        hint.classList.add('hidden');
        setFeedbackActions('');
        void record(entry.hanzi);
      },
      excluded: () => [question.word.hanzi, ...question.similar.map((similar) => similar.hanzi)],
      onNoMatch: (query) => {
        hint.textContent = `No learned word matches "${query}"`;
        hint.classList.remove('hidden');
      },
    });

    document.getElementById('mixup-confirm-btn')!.addEventListener('click', () => {
      void search.confirm();
    });
    document.getElementById('mixup-cancel-btn')!.addEventListener('click', () => {
      showIncorrectFeedback(question);
      offerMixUp(question, suggestions);
    });
  });
}

// Show "try again" feedback (synonym or low accuracy)
export function showTryAgain(message: string) {
  feedbackDiv.classList.remove('hidden', 'correct', 'incorrect', 'synonym');
  feedbackDiv.classList.add('synonym');
  feedbackDiv.innerHTML = message;
  setFeedbackActions('');
}

// Show final feedback (correct, incorrect, or skip) with common post-feedback actions
export function showFinalFeedback(
  question: PracticeQuestion,
  type: 'correct' | 'incorrect' | 'skip',
  label?: string
) {
  feedbackDiv.classList.remove('hidden', 'correct', 'incorrect', 'synonym');
  setFeedbackActions('');
  stopWriting();
  stopInk();

  if (type === 'correct') {
    feedbackDiv.classList.add('correct');
    revealAnswer(question, label ?? '✓ Correct!');
  } else if (type === 'incorrect') {
    feedbackDiv.classList.add('incorrect');
    showIncorrectFeedback(question, label);
  } else {
    feedbackDiv.classList.add('incorrect');
    revealAnswer(question);
  }

  setAnswerRevealed(true);
  playAudio(question.word.hanzi);
  submitBtn.classList.add('hidden');
  skipBtn.classList.add('hidden');
  answerInput.disabled = true;
  if (type === 'incorrect') {
    nextBlocked = true;
    if (nextBlockedTimer !== null) {
      clearTimeout(nextBlockedTimer);
    }
    nextBlockedTimer = setTimeout(() => {
      nextBlocked = false;
      nextBlockedTimer = null;
    }, 1000);
  }
  answerShown = { type, ...(label ? { label } : {}) };
  saveSession();
}

/**
 * Puts a complaint about the answer where the feedback goes, without marking anything: the
 * question stays open and the answer stays where it was typed or drawn, to be sent again.
 */
export function complainAboutAnswer(message: string) {
  feedbackDiv.classList.remove('hidden', 'correct', 'incorrect', 'synonym');
  feedbackDiv.classList.add('incorrect');
  feedbackDiv.innerHTML = message;
}

/**
 * Which guess to take as the answer: the first that is as long as the word, and failing that the
 * first of all.
 *
 * How many characters the word has is not what is being tested — the reading on the prompt says
 * that much — and a recogniser that has run two characters into one or split one in two is wrong
 * about the same ink rather than right about a different word. Which characters they are is the
 * question, and that is left to the marking.
 */
export function pickReading(reads: string[], expected: string): string {
  const length = [...expected].length;
  return reads.find((read) => [...read].length === length) ?? reads[0] ?? '';
}

/**
 * What is written on the ink pad, read as text, or nothing at all having said why.
 *
 * A reading that fails is not a wrong answer. The writing is still on the pad, so the learner can
 * simply press Submit again — which is also the remedy for a word read as the wrong one, since
 * Try again is offered on every answer this mode marks.
 */
export async function readDrawing(expected: string): Promise<string> {
  if (!inkPad || inkPad.isEmpty()) {
    complainAboutAnswer('Write the word on the pad first.');
    return '';
  }
  const ink = inkPad.ink();
  rememberDrawing(ink);
  try {
    submitBtn.disabled = true;
    const { reads } = await recognizeInk(ink);
    const answer = pickReading(reads, expected);
    if (answer === '') {
      complainAboutAnswer('Could not make anything of that. Try writing it again.');
    }
    return answer;
  } catch {
    complainAboutAnswer('Could not read the handwriting — nothing came back. Try again.');
    return '';
  } finally {
    submitBtn.disabled = false;
  }
}
