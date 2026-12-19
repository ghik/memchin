// The practice round: state, prompt rendering, and answer handlers.

import { editCurrentWord } from './add-word.js';
import { clickableHanzi, playAudio, preloadRound } from './audio.js';
import { closeBrowse } from './browse.js';
import { getExcludedCategories, getSelectedCategories } from './categories.js';
import {
  answerInput,
  editWordBtn,
  feedbackDiv,
  finishBtn,
  inkClearBtn,
  inkUndoBtn,
  mistakesList,
  mistakesSection,
  nextBtn,
  practiceActions,
  practiceScreen,
  progressText,
  promptDiv,
  quitBtn,
  resetWordBtn,
  restartBtn,
  resultScreen,
  resultStatsDiv,
  skipBtn,
  startScreen,
  submitBtn,
} from './dom.js';
import {
  answerIsWritten,
  answerShown,
  complainAboutAnswer,
  nextBlocked,
  offerMixUp,
  readDrawing,
  revealAnswer,
  setAnswerRevealed,
  setAnswerShown,
  setFeedbackActions,
  showAnswerDetails,
  showFinalFeedback,
  showTryAgain,
} from './feedback.js';
import {
  aiNotesHtml,
  categoryTagsHtml,
  formatBreakdown,
  formatExampleAnswers,
  formatExampleHints,
  formatPolish,
  formatPromptTranslations,
  formatTranslationsWithInferred,
  hasCategoryTags,
} from './format.js';
import {
  MODE_LABELS,
  answerIsHanzi,
  applyMode,
  bucketsFor,
  characterMode,
  currentMode,
  getModeWordCount,
  isEnglishPrompt,
  isInkMode,
  modeKey,
  promptGivesReading,
} from './modes.js';
import { currentView, showScreen, updateNavProgress } from './nav.js';
import { closePreview } from './preview.js';
import {
  clearValidationTimer,
  isRecording,
  pendingAudioData,
  setPendingAudioData,
  setSpeechAttemptCount,
  submitPendingAudio,
} from './speech.js';
import { latestStats, loadStats } from './stats.js';
import { formatNextEligible, shuffle } from './util.js';
import {
  inkPad,
  lastDrawing,
  mountStrokeOrder,
  mountWrittenInk,
  offerFail,
  rememberDrawing,
  startInk,
  startWriting,
  stopInk,
  stopWriting,
} from './writing.js';
import { validatePinyin } from '../../shared/pinyin.js';
import type {
  PracticeAttemptOutcome,
  PracticeAttemptReport,
  PracticeQuestion,
} from '../services.js';
import { completePractice, resetWordBucket, startPractice, submitAnswer } from '../services.js';

export let questions: PracticeQuestion[] = [];

export let currentIndex = 0;

export let results: Map<string, number> = new Map();

// hanzi -> round answered correctly (1 = first try)
export let allQuestions: PracticeQuestion[] = [];

// original question list for results display
export let incorrectThisRound: PracticeQuestion[] = [];

export let roundNumber = 1;

/**
 * Every answer given this round, kept until the round is marked: a word's next date only exists
 * once the whole round has been sent, so that is when the history can be written.
 */
export let practiceAttempts: PracticeAttemptReport[] = [];

/**
 * Set when the character on screen is to be asked for again the moment Next is pressed, as well
 * as going on the round's retry list.
 *
 * Handwriting practises a shape by drawing it, so a character whose strokes have just been shown
 * is asked for straight away — and again after the round, like any missed answer anywhere else.
 */
export let redrawCurrent = false;

/**
 * Where this round's answers start in the record.
 *
 * What is held against a character is what it has cost this round, not what it cost the session:
 * one missed early and written cleanly in the correction round has made no mistake that time, and
 * counting the old one would keep it on the retry list for ever. The round is the right span and
 * the question is not — a character skipped and then asked for again on the spot has still been
 * missed once, and that has to survive the pad going up again.
 */
export let roundStartedAt = 0;

export let submitBlocked = false;

export let newWords: Set<string> = new Set();

// Session persistence
export function saveSession() {
  sessionStorage.setItem(
    'practiceSession',
    JSON.stringify({
      currentMode,
      characterMode,
      questions,
      allQuestions,
      currentIndex,
      results: [...results.entries()],
      newWords: [...newWords],
      incorrectThisRound,
      roundNumber,
      practiceAttempts,
      roundStartedAt,
      redrawCurrent,
      answerShown,
    })
  );
  updateNavProgress();
}

export function clearSession() {
  sessionStorage.removeItem('practiceSession');
  updateNavProgress();
}

export function restoreSession(): boolean {
  const raw = sessionStorage.getItem('practiceSession');
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    applyMode(data.currentMode, data.characterMode ?? false);
    questions = data.questions;
    allQuestions = data.allQuestions;
    currentIndex = data.currentIndex;
    results = new Map(data.results);
    newWords = new Set(data.newWords);
    incorrectThisRound = data.incorrectThisRound;
    roundNumber = data.roundNumber;
    practiceAttempts = data.practiceAttempts ?? [];
    roundStartedAt = data.roundStartedAt ?? 0;
    redrawCurrent = data.redrawCurrent ?? false;
    showScreen(practiceScreen);
    // showQuestion draws the question as unanswered and clears the mark of any answer, so what
    // was on the screen is read before it runs and put back after
    const shown = data.answerShown ?? null;
    showQuestion();
    if (shown && questions[currentIndex]) {
      restoreAnswerShown(questions[currentIndex], shown);
    }
    return true;
  } catch {
    clearSession();
    return false;
  }
}

// Start practice
export async function handleStart(
  hanziList?: string[],
  wordSelection: string = 'review',
  countOverride?: number
) {
  const count = countOverride ?? getModeWordCount(currentMode, characterMode, wordSelection);
  const key = modeKey(currentMode, characterMode);
  const stats = latestStats.find((s) => modeKey(s.mode, s.characterMode) === key);

  try {
    const selectedCategories = getSelectedCategories();
    const excludedCategoriesList = getExcludedCategories();
    const response = await startPractice(
      count,
      currentMode,
      wordSelection,
      selectedCategories,
      excludedCategoriesList,
      characterMode,
      hanziList,
      // A named list of words is a list, whatever bucket its words are in
      hanziList ? undefined : bucketsFor(key, stats?.buckets.length ?? 0)
    );
    // A mix-up round comes back grouped — a character next to the ones it is taken for — and
    // that adjacency is the exercise, so it is the one round that is not shuffled
    questions = wordSelection === 'similar' ? [...response.questions] : shuffle(response.questions);
    allQuestions = [...questions];
    currentIndex = 0;
    results.clear();
    incorrectThisRound = [];
    roundNumber = 1;
    newWords.clear();
    practiceAttempts = [];
    roundStartedAt = 0;
    redrawCurrent = false;

    closePreview();
    closeBrowse();

    showScreen(practiceScreen);
    showQuestion();
    saveSession();
    // Not awaited: the round is already under way, and this is only filling the cache behind it
    void preloadRound(allQuestions);
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Failed to start practice');
  }
}

/** Renders the question prompt for `question`, without touching the answer input or feedback */
export function renderPrompt(question: PracticeQuestion) {
  const word = question.word;
  // Show example hints alongside the question
  if (isEnglishPrompt()) {
    // english->X mode: show english prompt, no clickable hanzi. The writing modes give the
    // reading too: what is asked for is the shape of the word, not which word it is.
    let promptHtml = promptGivesReading() ? `<div class="prompt-pinyin">${word.pinyin}</div>` : '';
    promptHtml += formatPromptTranslations(word);
    const polishHtml = formatPolish(word.polish);
    if (polishHtml) {
      promptHtml += `<div class="prompt-polish">${polishHtml}</div>`;
    }

    // Show categories
    if (hasCategoryTags(word)) {
      promptHtml += `<div class="prompt-categories">${categoryTagsHtml(word)}</div>`;
    }

    // Show frequency rank
    const rank = characterMode ? word.hanziFrequencyRank : word.wordFrequencyRank;
    if (rank != null) {
      promptHtml += `<div class="prompt-rank">rank #${rank}</div>`;
    }

    // Only an English prompt gets them, and only where the answer is not the characters, which a
    // sentence using the word would hand over. A question in Chinese is answered from the
    // characters in front of it; an example beside them is reading practice taking the place of
    // a recall test, and it belongs on the answer screen, which shows the same sentences.
    if (word.examples.length > 0 && !answerIsHanzi() && currentMode !== 'handwriting') {
      promptHtml += `<div class="example-hint">${formatExampleHints(word.examples)}</div>`;
    }
    promptDiv.innerHTML = promptHtml;
  } else {
    // hanzi->X modes: show clickable hanzi prompt. One copy of it, in the brush form the
    // stylesheet sets the question in — it used to stand beside a printed copy of itself
    promptDiv.innerHTML = `<div class="hanzi-row">${clickableHanzi(word.hanzi, 'prompt-hanzi')}</div>`;
  }
  promptDiv.className = isEnglishPrompt() ? 'prompt english-prompt' : 'prompt';
}

/** Re-renders what is on screen for `hanzi` after it was edited mid-practice */
export function refreshPracticeView(hanzi: string) {
  const question = questions[currentIndex];
  if (!question || question.word.hanzi !== hanzi) {
    return;
  }
  renderPrompt(question);
  // If the answer is already revealed, it is showing the pre-edit word
  const revealed = feedbackDiv.querySelector('.correct-answer');
  if (revealed) {
    const { head, rest } = formatAnswerParts(question);
    revealed.innerHTML = `${head}${answerIsWritten() ? '' : rest}`;
    showAnswerDetails(rest);
    mountStrokeOrder();
    mountWrittenInk();
  }
}

/**
 * Where the session stands, from the answers themselves rather than a counter kept alongside
 * them, so it cannot drift from what was recorded.
 *
 * Every answer counts, retries included: a word got wrong and then right is one of each, which
 * is what "how many of my responses" asks. A skip counts as a miss, since that is how the round
 * treats it. A synonym handed back counts as neither — the exercise asked for the answer again
 * rather than marking it — and nor does an answer taken back by Try again.
 */
export function showPracticeProgress() {
  let right = 0;
  let wrong = 0;
  for (const attempt of practiceAttempts) {
    if (attempt.outcome === 'correct') {
      right++;
    } else if (attempt.outcome === 'incorrect' || attempt.outcome === 'skipped') {
      wrong++;
    }
  }
  const round = roundNumber > 1 ? ` · round ${roundNumber}` : '';
  // Held back until there is an answer to take it of: 0 of 0 is not 0%
  const answered = right + wrong;
  const percent =
    answered > 0
      ? `<span class="tally-percent">${Math.round((right / answered) * 100)}%</span>`
      : '';
  progressText.innerHTML =
    `Question ${currentIndex + 1} of ${questions.length}${round}` +
    ` <span class="tally"><span class="tally-right">✓ ${right}</span>` +
    `<span class="tally-wrong">✗ ${wrong}</span>${percent}</span>`;
}

// Show current question
export function showQuestion() {
  const question = questions[currentIndex];
  const word = question.word;
  showPracticeProgress();
  renderPrompt(question);

  answerInput.value = '';
  answerInput.placeholder = answerIsHanzi()
    ? 'Write the hanzi…'
    : currentMode === 'english2pinyin' || currentMode === 'hanzi2pinyin'
      ? 'Enter pinyin…'
      : 'Enter English…';
  // Says which language is being typed, so a phone offers its Chinese keyboard — and with it the
  // handwriting pane — for an answer in characters without having to be switched over by hand
  answerInput.lang = answerIsHanzi() ? 'zh-Hans' : 'en';
  setPendingAudioData(null);
  setSpeechAttemptCount(0);
  answerInput.classList.remove('has-audio', 'recording', 'assessing', 'invalid');
  practiceScreen.classList.toggle('handwriting', currentMode === 'handwriting');
  practiceScreen.classList.toggle('inkwriting', isInkMode());
  stopWriting();
  stopInk();
  // Nothing has been drawn for this question yet, whatever was drawn for the last one — and the
  // last one may have been in another mode, or another session
  rememberDrawing(null);
  clearValidationTimer();

  if (question.bucket === null && !newWords.has(word.hanzi)) {
    // New word — show answer immediately for learning, will be quizzed next round
    newWords.add(word.hanzi);
    showForLearning(question);
    // Don't set results — will be retried in next round
    incorrectThisRound.push(question);
  } else {
    answerInput.disabled = false;
    answerInput.focus();
    feedbackDiv.classList.add('hidden');
    setAnswerRevealed(false);
    setFeedbackActions('');
    submitBtn.classList.remove('hidden');
    skipBtn.classList.remove('hidden');
    if (currentMode === 'handwriting') {
      startWriting(question);
    } else if (isInkMode()) {
      startInk();
    }
  }
}

/**
 * A word met for the first time, shown rather than asked. Also what a reload puts back, which is
 * why it does none of the bookkeeping around it: that was done when the word first came up.
 */
function showForLearning(question: PracticeQuestion): void {
  // On the restore path the question has already been drawn as one to answer, pad and all
  stopWriting();
  stopInk();
  answerInput.disabled = true;
  feedbackDiv.classList.remove('hidden', 'correct', 'incorrect', 'synonym');
  feedbackDiv.classList.add('correct');
  revealAnswer(question);
  setFeedbackActions('');
  setAnswerRevealed(true);
  playAudio(question.word.hanzi);
  submitBtn.classList.add('hidden');
  skipBtn.classList.add('hidden');
  setAnswerShown({ type: 'new' });
}

/**
 * Puts back the answer a reload interrupted, for a question answered but not yet moved on from.
 *
 * The verdict and its wording are replayed through the same reveal that first drew them, and the
 * offers that go with them are made again — Failed for writing that was passed, and the mix-up
 * for a reading that went wrong, though not the characters it suggested, which were worked out
 * from an answer the reload took with it. The drawing itself is gone for the same reason.
 */
function restoreAnswerShown(question: PracticeQuestion, shown: NonNullable<typeof answerShown>) {
  if (shown.type === 'new') {
    showForLearning(question);
    return;
  }
  showFinalFeedback(question, shown.type, shown.label);
  if (shown.type === 'correct' && answerIsWritten()) {
    offerFail(question);
  }
  if (shown.type === 'incorrect') {
    offerMixUp(question, []);
  }
}

/**
 * The revealed answer in two halves: the word, and everything else known about it.
 *
 * Handwriting puts its buttons between them, so that the stroke order it was answering with and
 * Next are on the screen together — below the examples, the notes and the character breakdown,
 * Next was off the bottom of a phone screen. The other modes run the halves together.
 */
export function formatAnswerParts(question: PracticeQuestion): { head: string; rest: string } {
  const word = question.word;
  const hanzi = clickableHanzi(word.hanzi, 'answer-hanzi');
  const pinyin = `<span class="answer-pinyin">${word.pinyin}</span>`;
  const polishHtml = formatPolish(word.polish);
  const polishBlock = polishHtml ? `<div class="answer-polish">${polishHtml}</div>` : '';

  const head =
    `${hanzi} ${pinyin}` +
    (answerIsWritten() ? `<div class="stroke-order" data-hanzi="${word.hanzi}"></div>` : '') +
    // The pad is this mode's, so the writing shown back is too: the stroke-by-stroke mode draws
    // on its own pad and has nothing of its own to show here
    (isInkMode() && lastDrawing ? `<div class="written-ink"></div>` : '');

  // Everything known about the word, whichever side of it was the question: the question is no
  // longer on the screen to be read off, so an answer that leaves half of it out leaves a gap
  let result =
    `<div class="answer-english">${formatTranslationsWithInferred(word)}</div>` + polishBlock;

  // Show categories
  if (hasCategoryTags(word)) {
    result += `<div class="answer-categories">${categoryTagsHtml(word)}</div>`;
  }

  // Show example answers
  if (word.examples.length > 0) {
    result += `<div class="example-sentence">${formatExampleAnswers(word.examples)}</div>`;
  }

  result += aiNotesHtml(word);

  // Show character breakdown for multi-character words
  if (word.breakdown && word.breakdown.length > 0) {
    result += formatBreakdown(word.breakdown);
  }

  // What this one gets taken for, said where it can do something about it: the answer is on the
  // screen and the look-alike is read beside it, which is the whole of the exercise
  if (question.similar.length > 0) {
    const items = question.similar
      .map(
        (similar) =>
          `<span class="containing-word">${clickableHanzi(similar.hanzi, 'containing-hanzi')} <span class="containing-pinyin">(${similar.pinyin})</span> <span class="containing-english">${similar.english[0] ?? ''}</span></span>`
      )
      .join('');
    result += `<div class="containing-words similar-words"><span class="containing-label">Similar:</span>${items}</div>`;
  }

  // Show containing words (character mode)
  if (question.containingWords.length > 0) {
    const items = question.containingWords
      .map(
        (w) =>
          `<span class="containing-word">${clickableHanzi(w.hanzi, 'containing-hanzi')} <span class="containing-pinyin">(${w.pinyin})</span> <span class="containing-english">${w.english[0]}</span></span>`
      )
      .join('');
    result += `<div class="containing-words"><span class="containing-label">Words with ${word.hanzi}:</span>${items}</div>`;
  }

  return { head, rest: result };
}

// Handle answer submission
export async function handleSubmit() {
  const question = questions[currentIndex];
  const answer = isInkMode() ? await readDrawing(question.word.hanzi) : answerInput.value.trim();
  if (!answer) return;

  function markInvalid() {
    answerInput.classList.add('invalid');
    answerInput.focus();
  }

  // Validate pinyin input for pinyin-answer modes
  if (
    (currentMode === 'hanzi2pinyin' || currentMode === 'english2pinyin') &&
    !validatePinyin(answer)
  ) {
    complainAboutAnswer('Not valid pinyin. Use tone marks (zhōng) or tone numbers (zhong1).');
    markInvalid();
    return;
  }

  // Validate hanzi input for the hanzi-answer modes
  if (answerIsHanzi() && !/\p{Script=Han}/u.test(answer)) {
    complainAboutAnswer('Answer must contain hanzi (Chinese characters).');
    markInvalid();
    return;
  }

  answerInput.classList.remove('invalid');

  try {
    submitBtn.disabled = true;
    const response = await submitAnswer(currentMode, question.word.hanzi, answer);

    if (response.synonym) {
      recordPracticeAttempt(question.word.hanzi, answer, 'synonym');
      showTryAgain(`✓ "${answer}" is correct, but not the word I'm looking for. Try again!`);
      answerInput.focus();
      submitBtn.disabled = false;

      submitBlocked = true;
      const unblock = () => {
        submitBlocked = false;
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
      return;
    }

    recordPracticeAttempt(question.word.hanzi, answer, response.correct ? 'correct' : 'incorrect');
    if (response.correct && !results.has(question.word.hanzi)) {
      results.set(question.word.hanzi, roundNumber);
    }
    if (!response.correct) {
      incorrectThisRound.push(question);
    }

    // What the drawing was read as, so a misreading can be told from a wrong answer
    const misread = isInkMode() && !response.correct ? `✗ Read as ${answer}` : undefined;
    showFinalFeedback(question, response.correct ? 'correct' : 'incorrect', misread);
    if (!response.correct) {
      offerMixUp(question, response.mistakenFor ?? []);
    }
    // A reading the recogniser passed is the learner's to disown; one it failed needs no help
    if (isInkMode() && response.correct) {
      offerFail(question);
    }
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Failed to submit answer');
  } finally {
    submitBtn.disabled = false;
  }
}

/**
 * Takes back the mark on the last answer recorded for `hanzi`, which is what Try again means: the
 * answer was right, or near enough, and the word is not to be held to it. The round already
 * forgets it — the word leaves the retry list and its result is dropped — and this is the same
 * thing for the tally, which would otherwise go on showing a wrong answer nothing came of.
 *
 * The attempt itself stays in the history. It is still what was typed, and that a mark was taken
 * back is worth more there than a gap would be.
 */
export function retractLastAttempt(hanzi: string) {
  for (let index = practiceAttempts.length - 1; index >= 0; index--) {
    if (practiceAttempts[index].hanzi === hanzi) {
      practiceAttempts[index] = { ...practiceAttempts[index], outcome: 'retracted' };
      break;
    }
  }
  showPracticeProgress();
}

export function recordPracticeAttempt(
  hanzi: string,
  answer: string,
  outcome: PracticeAttemptOutcome
) {
  practiceAttempts.push({ hanzi, answer, outcome, at: new Date().toISOString() });
  showPracticeProgress();
}

// Handle "I don't know" button
export function handleSkip() {
  const question = questions[currentIndex];
  const hanzi = question.word.hanzi;
  if (inkPad && !inkPad.isEmpty()) {
    rememberDrawing(inkPad.ink());
  }
  recordPracticeAttempt(hanzi, '', 'skipped');
  incorrectThisRound.push(question);
  // A character whose strokes have just been shown is asked for again on the spot, since drawing
  // it is the exercise — and it comes round again after the round, as a miss does anywhere
  redrawCurrent = currentMode === 'handwriting';
  showFinalFeedback(question, 'skip');
}

// Handle next question
export function handleNext() {
  if (redrawCurrent) {
    redrawCurrent = false;
    showQuestion();
    saveSession();
    return;
  }
  currentIndex++;

  if (currentIndex >= questions.length) {
    // Round complete
    if (incorrectThisRound.length > 0) {
      // Retry incorrect questions
      questions = shuffle(incorrectThisRound);
      incorrectThisRound = [];
      roundNumber++;
      roundStartedAt = practiceAttempts.length;
      currentIndex = 0;
      showQuestion();
      saveSession();
    } else {
      // All done
      finishPractice();
    }
  } else {
    showQuestion();
    saveSession();
  }
}

// Finish practice session
export async function finishPractice() {
  clearSession();
  try {
    const resultArray = Array.from(results.entries()).map(([hanzi, round]) => {
      const isNew = newWords.has(hanzi);
      return {
        hanzi,
        correctFirstTry: isNew ? round === 2 : round === 1,
        incorrectCount: isNew ? round - 2 : round - 1,
      };
    });

    const response = await completePractice(
      currentMode,
      resultArray,
      characterMode,
      practiceAttempts
    );
    const progressMap = new Map(response.progress.map((p) => [p.hanzi, p]));

    // Show results
    const correctCount = resultArray.filter((r) => r.correctFirstTry).length;
    const incorrectCount = resultArray.length - correctCount;

    // Said rather than done quietly: writing a character can mark a dozen words known in the
    // mode that asks for words to be written, and that should not be a surprise found later
    const alsoKnown = response.writableWords
      ? `<p class="also-known">+ ${response.writableWords} word${
          response.writableWords === 1 ? '' : 's'
        } you can now write, marked known in ${MODE_LABELS.pinyin2hanzi}</p>`
      : '';
    resultStatsDiv.innerHTML = `
      <p class="success">✓ ${correctCount} correct on first try</p>
      <p class="retry">✗ ${incorrectCount} needed retry</p>
      ${alsoKnown}
    `;

    // Show all practiced words with attempt info
    mistakesSection.classList.remove('hidden');
    mistakesList.innerHTML = [...allQuestions]
      .sort((a, b) => {
        const rawRa = results.get(a.word.hanzi) ?? Infinity;
        const rawRb = results.get(b.word.hanzi) ?? Infinity;
        const ra = newWords.has(a.word.hanzi) && rawRa !== Infinity ? rawRa - 1 : rawRa;
        const rb = newWords.has(b.word.hanzi) && rawRb !== Infinity ? rawRb - 1 : rawRb;
        if (ra !== rb) return rb - ra;
        const pa = progressMap.get(a.word.hanzi)?.nextEligible ?? '';
        const pb = progressMap.get(b.word.hanzi)?.nextEligible ?? '';
        return pa < pb ? -1 : pa > pb ? 1 : 0;
      })
      .map((q) => {
        const round = results.get(q.word.hanzi);
        const prog = progressMap.get(q.word.hanzi);
        const isNew = newWords.has(q.word.hanzi);
        const firstTry = isNew ? round === 2 : round === 1;
        const label = firstTry
          ? '✓'
          : round !== undefined
            ? `try ${isNew ? round - 1 : round}`
            : '?';
        const className = firstTry ? 'result-correct' : 'result-retry';
        const bucketLabel = q.bucket === null ? 'new' : `B${q.bucket}`;
        const progressInfo = prog
          ? `<span class="progress-info">${bucketLabel} · ${formatNextEligible(prog.nextEligible)}</span>`
          : '';
        return `
        <li class="${className}">
          ${clickableHanzi(q.word.hanzi, 'hanzi')}
          <span class="details">(${q.word.pinyin}) - ${q.word.english[0]}${q.word.polish && q.word.polish.length > 0 ? ` / ${q.word.polish[0]}` : ''}</span>
          <span class="attempt-label">${label}</span>
          ${progressInfo}
        </li>`;
      })
      .join('');

    showScreen(resultScreen);
  } catch (error) {
    console.error('Failed to complete practice:', error);
    showScreen(resultScreen);
  }
}

// Handle restart
export function handleRestart() {
  loadStats();
  showScreen(startScreen);
}

submitBtn.addEventListener('click', handleSubmit);

inkUndoBtn.addEventListener('click', () => inkPad?.undo());

inkClearBtn.addEventListener('click', () => inkPad?.clear());

skipBtn.addEventListener('click', handleSkip);

nextBtn.addEventListener('click', handleNext);

restartBtn.addEventListener('click', handleRestart);

quitBtn.addEventListener('click', () => {
  clearSession();
  handleRestart();
});

finishBtn.addEventListener('click', () => {
  finishPractice();
});

editWordBtn.addEventListener('click', editCurrentWord);

resetWordBtn.addEventListener('click', async () => {
  const question = questions[currentIndex];
  const hanzi = question.word.hanzi;
  try {
    if (question.bucket !== null) {
      const toCharacterModeOnly = question.word.hanzi.length === 1 && !characterMode;
      await resetWordBucket(hanzi, currentMode, toCharacterModeOnly);
    }
    // Remove this word from all remaining state
    questions = questions.filter((q, i) => (i === currentIndex ? false : q.word.hanzi !== hanzi));
    incorrectThisRound = incorrectThisRound.filter((q) => q.word.hanzi !== hanzi);
    allQuestions = allQuestions.filter((q) => q.word.hanzi !== hanzi);
    results.delete(hanzi);
    newWords.delete(hanzi);
    // currentIndex now points to the next question (or past end) since we removed current
    if (currentIndex >= questions.length) {
      if (incorrectThisRound.length > 0) {
        questions = shuffle(incorrectThisRound);
        incorrectThisRound = [];
        roundNumber++;
        currentIndex = 0;
        showQuestion();
        saveSession();
      } else {
        finishPractice();
      }
    } else {
      showQuestion();
      saveSession();
    }
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Failed to reset word');
  }
});

answerInput.addEventListener('keydown', (e) => {
  // Ignore Enter during IME composition (e.g. pinyin input)
  if (e.isComposing) return;
  if (isRecording) return;
  if (e.key === 'Enter' && !submitBtn.classList.contains('hidden') && !submitBlocked) {
    if (pendingAudioData) {
      e.stopPropagation();
      submitPendingAudio();
    } else if (answerInput.value.trim() === '') {
      handleSkip();
    } else {
      handleSubmit();
    }
    e.stopPropagation();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (currentView !== 'practice') return;
  if (e.key === 'Enter') {
    if (resultScreen.classList.contains('active')) {
      handleRestart();
    } else if (!practiceActions.classList.contains('hidden') && !nextBlocked) {
      handleNext();
    }
  }
});

export function dropFromRetryList(question: PracticeQuestion): void {
  incorrectThisRound = incorrectThisRound.filter((q) => q !== question);
}

export function setSubmitBlocked(value: boolean): void {
  submitBlocked = value;
}

export function setRedrawCurrent(value: boolean): void {
  redrawCurrent = value;
}

export function removeWordFromRound(hanzi: string): void {
  questions = questions.filter((q) => q.word.hanzi !== hanzi);
  allQuestions = allQuestions.filter((q) => q.word.hanzi !== hanzi);
  incorrectThisRound = incorrectThisRound.filter((q) => q.word.hanzi !== hanzi);
  results.delete(hanzi);
  newWords.delete(hanzi);

  // After filtering, the next word shifted into currentIndex.
  // Decrement so that handleNext() lands on it after incrementing.
  currentIndex--;
  if (currentIndex < -1) {
    currentIndex = -1;
  }
}
