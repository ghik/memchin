// Sentence practice: setup, round, grading, and summary.

import { clickableHanzi, playAudio } from './audio.js';
import {
  sentenceActions,
  sentenceAgainBtn,
  sentenceCountInput,
  sentenceCountRow,
  sentenceFeedback,
  sentenceInput,
  sentenceLevelsRow,
  sentenceNextBtn,
  sentencePoolInfo,
  sentenceProgressText,
  sentencePrompt,
  sentenceQuitBtn,
  sentenceRetryBtn,
  sentenceRound,
  sentenceSetup,
  sentenceSkipBtn,
  sentenceSourceInputs,
  sentenceStartBtn,
  sentenceSubmitBtn,
  sentenceSummary,
  sentenceSummaryStats,
} from './dom.js';
import { formatTranslationsWithInferred } from './format.js';
import { currentView, updateNavProgress } from './nav.js';
import { armSentenceChat, resetSentenceChat } from './sentence-chat.js';
import { escapeHtml, withButtonBusy } from './util.js';
import { usesWord } from '../../shared/sentence-match.js';
import type { SentenceGradeResponse, SentenceQuestion } from '../services.js';
import {
  ensureSentenceAudio,
  generateSentenceRound,
  getSentencePoolSize,
  getSentenceQuestions,
  gradeSentence,
  recordSentenceAttempt,
} from '../services.js';

export let sentenceQuestions: SentenceQuestion[] = [];

export let sentenceIndex = 0;

export let sentencePassed = 0;

/** A grading request is in flight */
export let sentenceGrading = false;

/** This sentence has been answered and the reference is on screen */
export let sentenceAnswered = false;

/**
 * Enter submits, and an answer is sometimes settled without waiting for anything, so the
 * keypress that submits would otherwise still be down when Next goes live and would carry
 * straight past the answer unseen. Word practice guards its own Next the same way.
 *
 * Not applied when the sentence was simply right: there is nothing on that card to read but the
 * reference, and holding the guard would only make Enter feel stuck on the answers that deserve
 * the least attention.
 */
export let sentenceNextBlocked = false;

export let sentenceNextBlockedTimer: number | null = null;

export type SentenceOutcome =
  | { kind: 'graded'; grading: SentenceGradeResponse }
  | { kind: 'skipped' }
  | { kind: 'ungraded'; message: string };

/**
 * Good Chinese that leaves the word out answers the English but not the exercise, so it is
 * turned back rather than marked. Only worth saying when the sentence would otherwise have
 * passed: told they had missed the word *and* got it wrong, a learner would fix the wrong thing.
 */
export function askForTheWord(question: SentenceQuestion, word: string, answer: string): void {
  recordSentenceAttempt({ id: question.id, answer, outcome: 'missing-word' });
  sentenceFeedback.className = 'feedback synonym';
  sentenceFeedback.innerHTML =
    `<span class="verdict">Good, but not this word</span>` +
    `<span class="explanation">That says the same thing, but this sentence is for practising ` +
    `<span class="ex-hanzi">${escapeHtml(word)}</span>. Try again using it.</span>`;
  sentenceInput.disabled = false;
  sentenceInput.focus();
  sentenceInput.select();
}

export const SENTENCE_VERDICT_LABEL: Record<SentenceGradeResponse['verdict'], string> = {
  correct: '✓ Correct',
  acceptable: '✓ Acceptable',
  wrong: '✗ Not quite',
};

/** correct and acceptable both count; only the colour distinguishes them */
export const SENTENCE_VERDICT_CLASS: Record<SentenceGradeResponse['verdict'], string> = {
  correct: 'correct',
  acceptable: 'synonym',
  wrong: 'incorrect',
};

export function currentSentence(): SentenceQuestion | undefined {
  return sentenceQuestions[sentenceIndex];
}

/** Fetches a shuffled pool the first time the view is opened, and reshuffles when it runs out */
export const SENTENCE_COUNT_PRESETS = [5, 10, 20, 30];

export const MAX_SENTENCE_ROUND = 200;

/** Written sentences come one call at a time, and the wait grows with the number asked for */
export const MAX_WRITTEN_ROUND = 30;

export const HSK_LEVELS = [1, 2, 3, 4, 5, 6];

export type SentenceSource = 'words' | 'review' | 'hsk';

export function sentenceSource(): SentenceSource {
  for (const input of sentenceSourceInputs) {
    if (input.checked) {
      return input.value as SentenceSource;
    }
  }
  return 'words';
}

/** Which HSK levels are ticked, always at least one so a round can always be asked for */
export let sentenceLevels = new Set<number>(
  (localStorage.getItem('sentenceLevels') ?? '')
    .split(',')
    .map(Number)
    .filter((level) => HSK_LEVELS.includes(level))
);

if (sentenceLevels.size === 0) {
  sentenceLevels = new Set([1]);
}

export function renderSentenceLevels(): void {
  sentenceLevelsRow.querySelectorAll('.count-preset').forEach((btn) => {
    const level = Number((btn as HTMLElement).dataset.level);
    btn.classList.toggle('active', sentenceLevels.has(level));
  });
}

export function savedSentenceCount(): number {
  const stored = parseInt(localStorage.getItem('sentenceCount') ?? '', 10);
  return Number.isInteger(stored) && stored >= 1 && stored <= MAX_SENTENCE_ROUND ? stored : 20;
}

/** Which of the three parts of the screen is showing: the setup, the round, or what it came to */
export function showSentencePart(part: 'setup' | 'round' | 'summary'): void {
  sentenceSetup.classList.toggle('hidden', part !== 'setup');
  sentenceRound.classList.toggle('hidden', part !== 'round');
  sentenceSummary.classList.toggle('hidden', part !== 'summary');
}

/**
 * Opening the view. A round already under way keeps its place — leaving to look a word up in
 * Explore and coming back should not throw the round away.
 */
export function openSentenceView(): void {
  if (sentenceQuestions.length > 0 && !sentenceRound.classList.contains('hidden')) {
    if (!sentenceAnswered) {
      sentenceInput.focus();
    }
    return;
  }
  if (!sentenceSummary.classList.contains('hidden')) {
    return;
  }
  showSentenceSetup();
}

export function showSentenceSetup(): void {
  showSentencePart('setup');
  sentenceCountInput.value = String(savedSentenceCount());
  const saved = localStorage.getItem('sentenceSource');
  sentenceSourceInputs.forEach((input) => {
    input.checked = input.value === (saved ?? 'words');
  });
  if (!saved) {
    sentenceSourceInputs[0].checked = true;
  }
  renderSentenceLevels();
  sentenceCountInput.focus();
  sentenceCountInput.select();
  void refreshSentencePoolInfo();
}

/** Said on the setup screen because the pool grows as words are learned */
export let sentencePoolCounts: {
  sentences: number;
  review: number;
  written: Record<number, number>;
} | null = null;

export function showSentencePoolInfo(): void {
  if (!sentencePoolCounts) {
    return;
  }
  const { sentences, review, written } = sentencePoolCounts;
  const source = sentenceSource();

  // The levels belong to the written round and say nothing about the other two sources
  sentenceLevelsRow.classList.toggle('disabled', source !== 'hsk');

  if (source === 'hsk') {
    const chosen = [...sentenceLevels].sort();
    // What is waiting is what a round costs nothing and no wait; past that the AI writes more,
    // which is worth saying, since that is where the seconds on the Start button come from
    const ready = chosen.reduce((sum, level) => sum + (written[level] ?? 0), 0);
    sentencePoolInfo.textContent =
      `${ready} unanswered sentences ready at HSK ${chosen.join(', ')}, and more written to ` +
      `order when those run out. How many would you like? (${MAX_WRITTEN_ROUND} at most.)`;
    return;
  }

  const reviewing = source === 'review';
  const total = reviewing ? review : sentences;
  if (total > 0) {
    sentencePoolInfo.textContent =
      (reviewing
        ? `${total} to put right: skipped, answered wrong, or only acceptable.`
        : `${total} sentences available, from the words you have learned.`) +
      ' How many would you like to do?';
  } else {
    sentencePoolInfo.textContent = reviewing
      ? 'Nothing to put right — everything you have answered came back correct.'
      : 'No sentences yet — they come from the example sentences of words you have learned.';
  }
}

export async function refreshSentencePoolInfo(): Promise<void> {
  try {
    sentencePoolCounts = await getSentencePoolSize();
    showSentencePoolInfo();
  } catch {
    sentencePoolInfo.textContent = '';
  }
}

export async function startSentenceRound(): Promise<void> {
  const count = Math.min(
    Math.max(parseInt(sentenceCountInput.value, 10) || 0, 1),
    MAX_SENTENCE_ROUND
  );
  const source = sentenceSource();
  localStorage.setItem('sentenceCount', String(count));
  localStorage.setItem('sentenceSource', source);
  localStorage.setItem('sentenceLevels', [...sentenceLevels].join(','));
  try {
    // Writing them takes long enough that the wait needs saying, where drawing from the pool is
    // a query and a shuffle
    const result = await withButtonBusy(sentenceStartBtn, '…', () =>
      source === 'hsk'
        ? generateSentenceRound(Math.min(count, MAX_WRITTEN_ROUND), [...sentenceLevels])
        : getSentenceQuestions(count, source === 'review')
    );
    if (!result) {
      return;
    }
    if (result.questions.length === 0) {
      sentencePoolInfo.textContent =
        source === 'hsk'
          ? 'Nothing new came back — every sentence written this time had been written before.'
          : 'No sentences to practise yet.';
      return;
    }
    sentenceQuestions = result.questions;
    sentenceIndex = 0;
    sentencePassed = 0;
    sentenceAnswered = false;
    showSentencePart('round');
    showSentenceQuestion();
    updateNavProgress();
  } catch (error) {
    sentencePoolInfo.textContent =
      error instanceof Error ? error.message : 'Could not load sentences';
  }
}

/**
 * Ends the round, whether it ran out or was walked away from. Nothing is scheduled here, so
 * quitting costs only the sentences not asked — everything answered is already recorded.
 */
export function endSentenceRound(): void {
  const answered = sentenceIndex + (sentenceAnswered ? 1 : 0);
  sentenceSummaryStats.innerHTML =
    `<p class="success">✓ ${sentencePassed} right</p>` +
    `<p class="retry">✗ ${answered - sentencePassed} not</p>` +
    `<p class="sentence-summary-of">out of ${answered} answered` +
    `${answered < sentenceQuestions.length ? ` of ${sentenceQuestions.length}` : ''}</p>`;
  sentenceQuestions = [];
  sentenceIndex = 0;
  // Next is still on screen from the last answer, and the document-level Enter handler goes by
  // whether it is showing — left visible, one Enter on the summary would end the round again
  sentenceActions.classList.add('hidden');
  resetSentenceChat();
  showSentencePart('summary');
  updateNavProgress();
}

export function showSentenceProgress(): void {
  sentenceProgressText.textContent = `Sentence ${sentenceIndex + 1} of ${sentenceQuestions.length} · ${sentencePassed} right`;
}

export function showSentenceQuestion(): void {
  const question = currentSentence();
  if (!question) {
    return;
  }
  sentenceAnswered = false;
  sentencePrompt.textContent = question.english;
  sentencePrompt.classList.remove('hidden');
  sentenceFeedback.className = 'feedback hidden';
  sentenceFeedback.innerHTML = '';
  sentenceInput.value = '';
  sentenceInput.disabled = false;
  sentenceSubmitBtn.classList.remove('hidden');
  sentenceSkipBtn.classList.remove('hidden');
  sentenceActions.classList.add('hidden');
  resetSentenceChat();
  showSentenceProgress();
  sentenceInput.focus();
}

/**
 * The word the sentence was written for — the point of the exercise, said only afterwards. A
 * sentence written to order was not set for a word, so there is nothing to say.
 */
export function sentenceWordHtml(question: SentenceQuestion): string {
  if (!question.hanzi || !question.word) {
    return '';
  }
  return (
    `<span class="sentence-word"><span class="sentence-label">Word</span>` +
    `<span class="ex-hanzi">${escapeHtml(question.hanzi)}</span> ` +
    `${formatTranslationsWithInferred(question.word)}</span>`
  );
}

/**
 * The other ways the model offered to say it. Worth as much as the reference and sometimes more:
 * the reference is built around one word, which is not the same as being how anyone would say it.
 */
export function alternativesHtml(alternatives: string[] | undefined): string {
  if (!alternatives || alternatives.length === 0) {
    return '';
  }
  return (
    `<span class="sentence-alternatives"><span class="sentence-label">Also</span>` +
    alternatives
      .map((alternative) => `<span class="ex-hanzi">${escapeHtml(alternative)}</span>`)
      .join('') +
    `</span>`
  );
}

export function referenceHtml(question: SentenceQuestion): string {
  return (
    `<span class="sentence-reference"><span class="sentence-label">Reference</span>` +
    `${clickableHanzi(question.reference.hanzi, 'ex-hanzi')} ` +
    `<span class="ex-pinyin">${escapeHtml(question.reference.pinyin)}</span></span>`
  );
}

/**
 * Speaks the reference once the answer is in, as word practice speaks the word.
 *
 * The file is made on the first ask, so this waits on the server the first time a sentence comes
 * up and on nothing afterwards. It is the last thing the card does and nothing depends on it: a
 * missing voice costs the reading aloud, not the answer.
 */
export async function speakSentence(question: SentenceQuestion): Promise<void> {
  try {
    await ensureSentenceAudio(question.id);
    playAudio(question.reference.hanzi);
  } catch (error) {
    console.warn('Could not play the reference:', error);
  }
}

export function revealSentence(outcome: SentenceOutcome, answer: string): void {
  const question = currentSentence();
  if (!question) {
    return;
  }

  // Everything but a grader that fell over: an attempt nobody managed to mark says nothing
  // about the learner, and would only show up in the history as an answer of unknown standing
  if (outcome.kind === 'graded') {
    recordSentenceAttempt({
      id: question.id,
      answer,
      outcome: outcome.grading.verdict,
      explanation: outcome.grading.explanation,
      suggestion: outcome.grading.suggestion,
    });
  } else if (outcome.kind === 'skipped') {
    recordSentenceAttempt({ id: question.id, answer: '', outcome: 'skipped' });
  }

  let cssClass: string;
  let parts: string;

  if (outcome.kind === 'graded') {
    const { verdict, explanation, suggestion } = outcome.grading;
    cssClass = SENTENCE_VERDICT_CLASS[verdict];
    parts = `<span class="verdict">${SENTENCE_VERDICT_LABEL[verdict]}</span>`;
    if (explanation) {
      parts += `<span class="explanation">${escapeHtml(explanation)}</span>`;
    }
    if (suggestion) {
      parts +=
        `<span class="sentence-suggestion"><span class="sentence-label">Try</span>` +
        `<span class="ex-hanzi">${escapeHtml(suggestion)}</span></span>`;
    }
    // Shown even when they typed it themselves: the point of answering is to see the sentence
    // whole, with the reading, and to be told which word it was for
    parts += referenceHtml(question);
    parts += alternativesHtml(outcome.grading.alternatives);
    parts += sentenceWordHtml(question);
    if (verdict !== 'wrong') {
      sentencePassed++;
    }
  } else if (outcome.kind === 'skipped') {
    cssClass = 'synonym';
    parts = `<span class="verdict">Skipped</span>${referenceHtml(question)}${sentenceWordHtml(question)}`;
  } else {
    cssClass = 'synonym';
    parts =
      `<span class="verdict">Couldn't grade that</span>` +
      `<span class="explanation">${escapeHtml(outcome.message)}</span>` +
      referenceHtml(question) +
      sentenceWordHtml(question);
  }

  sentenceFeedback.className = `feedback ${cssClass}`;
  sentenceFeedback.innerHTML = parts;
  void speakSentence(question);
  sentenceAnswered = true;
  sentenceInput.disabled = true;
  sentenceSubmitBtn.classList.add('hidden');
  sentenceSkipBtn.classList.add('hidden');
  sentenceActions.classList.remove('hidden');
  // A grader that fell over is the one outcome worth another go: the answer is still there and
  // nothing about it has been decided
  sentenceRetryBtn.classList.toggle('hidden', outcome.kind !== 'ungraded');
  // Anything that has been answered can be asked about, a failed grading included — "why could
  // you not grade that" is a fair question, and the sentence is there to talk about either way
  armSentenceChat({
    id: question.id,
    answer,
    ...(outcome.kind === 'graded'
      ? { verdict: outcome.grading.verdict, explanation: outcome.grading.explanation }
      : {}),
  });
  showSentenceProgress();

  // Deliberately not focusing Next: a focused button takes Enter as a click of its own, which
  // would slip past the guard below
  if (sentenceNextBlockedTimer !== null) {
    clearTimeout(sentenceNextBlockedTimer);
    sentenceNextBlockedTimer = null;
  }
  sentenceNextBlocked = !(outcome.kind === 'graded' && outcome.grading.verdict === 'correct');
  if (sentenceNextBlocked) {
    sentenceNextBlockedTimer = window.setTimeout(() => {
      sentenceNextBlocked = false;
      sentenceNextBlockedTimer = null;
    }, 1000);
  }
}

export async function handleSentenceSubmit(): Promise<void> {
  const question = currentSentence();
  if (!question || sentenceGrading || sentenceAnswered) {
    return;
  }
  const answer = sentenceInput.value.trim();
  if (answer === '') {
    handleSentenceSkip();
    return;
  }

  sentenceGrading = true;
  sentenceInput.disabled = true;
  sentenceFeedback.className = 'feedback pending';
  sentenceFeedback.textContent = 'Grading your answer…';
  try {
    const grading = await withButtonBusy(sentenceSubmitBtn, 'Grading…', () =>
      gradeSentence(question.id, answer)
    );
    if (!grading) {
      return;
    }
    // Containment settles it whenever it finds the word; only when it does not is the model's
    // reading worth having, since it can see a separable verb split around its object. A
    // sentence written to order was set for no word, so there is nothing to hand it back for.
    const word = question.hanzi;
    const used = !word || usesWord(answer, word) || grading.usesWord === true;
    // Being told the word is missing *and* that the sentence is wrong would have the learner
    // fixing the wrong thing, so an answer that fails on both counts is simply marked wrong
    if (!used && grading.verdict !== 'wrong') {
      askForTheWord(question, word, answer);
      return;
    }
    revealSentence({ kind: 'graded', grading }, answer);
  } catch (error) {
    // The reference is already here, so a grader that is down costs the marking, not the lesson
    revealSentence(
      {
        kind: 'ungraded',
        message: error instanceof Error ? error.message : 'Grading failed',
      },
      answer
    );
  } finally {
    sentenceGrading = false;
  }
}

/** Nothing to grade, and nothing to bill for grading it */
export function handleSentenceSkip(): void {
  if (sentenceGrading || sentenceAnswered || !currentSentence()) {
    return;
  }
  revealSentence({ kind: 'skipped' }, '');
}

export function handleSentenceNext(): void {
  if (sentenceGrading || sentenceQuestions.length === 0) {
    return;
  }
  if (sentenceNextBlockedTimer !== null) {
    clearTimeout(sentenceNextBlockedTimer);
    sentenceNextBlockedTimer = null;
  }
  sentenceNextBlocked = false;
  if (sentenceIndex + 1 >= sentenceQuestions.length) {
    endSentenceRound();
    return;
  }
  sentenceIndex++;
  showSentenceQuestion();
}

/** Puts the card back the way it was before the failed grading, answer and all, and tries again */
export function handleSentenceRetry(): void {
  if (sentenceGrading || !currentSentence()) {
    return;
  }
  sentenceAnswered = false;
  sentenceInput.disabled = false;
  sentenceSubmitBtn.classList.remove('hidden');
  sentenceSkipBtn.classList.remove('hidden');
  sentenceActions.classList.add('hidden');
  sentenceRetryBtn.classList.add('hidden');
  resetSentenceChat();
  void handleSentenceSubmit();
}

// Appended rather than written into the markup so the presets are flex children of the row
// itself, which is what the practice cards' spacing and colouring key off
sentenceCountRow.insertAdjacentHTML(
  'beforeend',
  SENTENCE_COUNT_PRESETS.map(
    (n) => `<button class="count-preset" data-count="${n}">${n}</button>`
  ).join('')
);

sentenceCountRow.querySelectorAll('.count-preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    sentenceCountInput.value = (btn as HTMLElement).dataset.count!;
    void startSentenceRound();
  });
});

// Start is fused to the box, as Review is on a mode card, so the typed number has something to
// act on; the presets beside it are the shortcuts
sentenceLevelsRow.innerHTML = HSK_LEVELS.map(
  (level) => `<button class="count-preset" data-level="${level}">${level}</button>`
).join('');

sentenceLevelsRow.querySelectorAll('.count-preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    const level = Number((btn as HTMLElement).dataset.level);
    if (sentenceLevels.has(level)) {
      // Never all of them off: a round has to be at some level
      if (sentenceLevels.size > 1) {
        sentenceLevels.delete(level);
      }
    } else {
      sentenceLevels.add(level);
    }
    renderSentenceLevels();
    showSentencePoolInfo();
  });
});

sentenceSourceInputs.forEach((input) => input.addEventListener('change', showSentencePoolInfo));

sentenceStartBtn.addEventListener('click', () => void startSentenceRound());

sentenceCountInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    void startSentenceRound();
  }
});

sentenceQuitBtn.addEventListener('click', endSentenceRound);

sentenceAgainBtn.addEventListener('click', showSentenceSetup);

sentenceSubmitBtn.addEventListener('click', () => void handleSentenceSubmit());

sentenceRetryBtn.addEventListener('click', handleSentenceRetry);

sentenceSkipBtn.addEventListener('click', handleSentenceSkip);

sentenceNextBtn.addEventListener('click', handleSentenceNext);

sentenceInput.addEventListener('keydown', (e) => {
  // The whole mode is typed through a Chinese IME, where Enter accepts a candidate rather than
  // submitting anything
  if (e.isComposing || e.key !== 'Enter') {
    return;
  }
  e.stopPropagation();
  void handleSentenceSubmit();
});

document.addEventListener('keydown', (e) => {
  if (e.isComposing || currentView !== 'sentences' || e.key !== 'Enter') {
    return;
  }
  if (!sentenceActions.classList.contains('hidden') && !sentenceNextBlocked) {
    handleSentenceNext();
  }
});
