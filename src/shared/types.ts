export interface Example {
  hanzi: string;
  pinyin: string;
  english: string;
}

export interface CharacterInfo {
  hanzi: string;
  traditional?: string;
  pinyin: string;
  meaning: string[];
  components: CharacterInfo[];
  alternates?: { pinyin: string; meaning: string[] }[];
}

export interface WordCore {
  hanzi: string;
  pinyin: string;
  english: string[];
  polish?: string[];
  hskLevel: number;
}

export interface Word extends WordCore {
  wordFrequencyRank?: number;
  hanziFrequencyRank?: number;
  examples: Example[];
  translatable: boolean;
  breakdown?: CharacterInfo[];
  categories: string[];
  /** Labels inferred by the AI, kept separate from the user's own categories */
  aiCategories: string[];
  /** English glosses inferred by the AI, kept separate from the curated ones */
  aiEnglish: string[];
  /** The AI's usage note for this word */
  aiNotes?: string;
  manual: boolean;
  queuedAt?: string;
  charQueuedAt?: string;
  mandarinspotTranslation?: {
    pinyin: string[];
    defs: string[];
    traditional?: string;
  };
}

/**
 * `handwriting` asks for a character drawn stroke by stroke from its pinyin and meaning. It is
 * marked in the browser, by the drawing itself, so the server never sees an answer to check.
 *
 * `pinyin2hanzi` asks the same of a whole word, but takes the answer as text — typed, or written
 * on the phone's own handwriting keyboard, which is the device's business and not ours. What it
 * checks is which characters the word is spelt with, not how they are formed.
 */
export type PracticeMode =
  | 'hanzi2pinyin'
  | 'english2hanzi'
  | 'english2pinyin'
  | 'handwriting'
  | 'pinyin2hanzi';

export const PRACTICE_MODES: PracticeMode[] = [
  'hanzi2pinyin',
  'english2hanzi',
  'english2pinyin',
  'handwriting',
  'pinyin2hanzi',
];

/** One stroke of a drawing: its points, as parallel arrays of x, y and milliseconds */
export interface InkStroke {
  x: number[];
  y: number[];
  t: number[];
}

/** What was written on the pad, in the pad's own pixel coordinates */
export interface Ink {
  width: number;
  height: number;
  strokes: InkStroke[];
}

export interface RecognizeInkRequest {
  ink: Ink;
}

/** What the ink says, best guess first, each guess a whole word; empty if nothing was written */
export interface RecognizeInkResponse {
  reads: string[];
}

export interface Progress {
  id: number;
  hanzi: string;
  mode: PracticeMode;
  bucket: number;
  lastPracticed: string | null;
  nextEligible: string | null;
  correctCount: number;
  incorrectCount: number;
}

export interface PracticeQuestion {
  word: Word;
  prompt: string;
  acceptedAnswers: string[];
  bucket: number | null; // null = new word
  containingWords: ContainingWord[];
  /** What this one gets mixed up with, shown with the answer so the two can be told apart */
  similar: SimilarEntry[];
}

export interface StartRequest {
  count: number;
  mode: PracticeMode;
  /** `similar` draws whole mix-up groups rather than scheduled words; see getSimilarGroups */
  wordSelection: 'review' | 'random' | 'similar';
  categories: string[];
  excludedCategories?: string[];
  characterMode: boolean;
  hanziList?: string[]; // specific words to practice (overrides count/wordSelection/categories)
  /** Which buckets to draw from; all of them when absent, none when empty */
  buckets?: number[];
}

export interface StartResponse {
  questions: PracticeQuestion[];
}

export interface AnswerRequest {
  mode: PracticeMode;
  hanzi: string;
  answer: string;
}

export interface ContainingWord {
  hanzi: string;
  pinyin: string;
  english: string[];
}

export interface AnswerResponse {
  correct: boolean;
  correctAnswers: string[];
  synonym: boolean; // True if answer is a valid synonym but not the target word
  /**
   * Characters the reading that was typed does belong to — what the learner most likely saw
   * instead. Offered so a mix-up can be recorded where it happened; empty unless it happened.
   */
  mistakenFor?: SimilarEntry[];
}

/**
 * How one answer in a practice round ended. `synonym` is an answer that was right about
 * something else — right meaning, wrong word — and was handed back rather than marked.
 * `retracted` is a mark taken back by Try again: the answer is kept, since it is still what was
 * typed, but it counts for nothing, the exercise having had no business marking it.
 */
export type PracticeAttemptOutcome = 'correct' | 'incorrect' | 'synonym' | 'skipped' | 'retracted';

/** One answer, as the client reports it when the round it belongs to is finished */
export interface PracticeAttemptReport {
  hanzi: string;
  /** Empty when the question was skipped */
  answer: string;
  outcome: PracticeAttemptOutcome;
  /** When it was answered, ISO 8601 — the round it is reported with can end much later */
  at: string;
}

/** One answer, as it is kept */
export interface PracticeAttempt {
  /** UTC, as everything else in the deck is stored */
  at: string;
  mode: PracticeMode;
  hanzi: string;
  /** The bucket the word was in when the answer was given; null if it was not yet learned */
  bucket: number | null;
  answer: string;
  outcome: PracticeAttemptOutcome;
  /** When the word came due once the round had been marked */
  nextEligible: string;
}

export interface PracticeResult {
  hanzi: string;
  correctFirstTry: boolean;
  incorrectCount: number;
}

export interface CompleteRequest {
  mode: PracticeMode;
  results: PracticeResult[];
  characterMode: boolean;
  /** Every answer given during the round, in the order they were given */
  attempts?: PracticeAttemptReport[];
}

export interface WordProgress {
  hanzi: string;
  bucket: number;
  nextEligible: string;
}

export interface CompleteResponse {
  wordsReviewed: number;
  newWordsLearned: number;
  progress: WordProgress[];
  /** Words that writing a character has just made answerable in Pinyin → Hanzi */
  writableWords?: number;
}

/** Words falling due each of the next N days, split by bucket: days[day][bucket] */
export interface ForecastResponse {
  days: number[][];
}

export interface Stats {
  mode: PracticeMode;
  characterMode: boolean;
  totalWords: number;
  learned: number;
  dueForReview: number;
  newWordsCount: number;
  buckets: number[]; // count of words in each bucket (index = bucket number)
  dueBuckets: number[]; // count of due words in each bucket
  /** Today and tomorrow, split by bucket: dueSoon[day][bucket] */
  dueSoon: number[][];
}

export interface SynonymEntry {
  hanzi: string;
  pinyin: string;
  english: string[];
}

/** A character the learner mixes up with another, with what it says, for telling the two apart */
export interface SimilarEntry {
  hanzi: string;
  pinyin: string;
  english: string[];
}

export interface LookupResponse {
  entries: CedictEntry[];
  existing: Word | null;
  maxBucket: number | null;
  breakdown: CharacterInfo[];
  wordRank: number | null;
  charRank: number | null;
  synonyms: SynonymEntry[];
  /** The characters this one is mixed up with, as the edit form lists them */
  similar: SimilarEntry[];
}

/**
 * How the model judged the input text:
 * - `ok`: a real, natural word/phrase/sentence
 * - `unnatural`: understandable but awkward, unidiomatic or vanishingly rare
 * - `invalid`: not a real word, ungrammatical or nonsensical
 */
export type InferVerdict = 'ok' | 'unnatural' | 'invalid';

export interface InferResponse {
  verdict: InferVerdict;
  pinyin: string;
  english: string[];
  polish: string[];
  /**
   * Inferred labels: `sentence` for a full sentence, `expression` for a multi-word
   * phrase, or one or more parts of speech for a single word — plus a register
   * label (`casual`, `neutral`, `formal`, `written`, `vernacular`, `vulgar`).
   */
  categories: string[];
  /** Why the verdict was given — usage note for `ok`, explanation of the problem otherwise */
  notes: string;
  /** Sentences showing the word doing what the note says it does */
  examples: Example[];
  /** A corrected or more idiomatic form, when the model can offer one */
  suggestion?: string;
}

export interface CedictEntry {
  traditional: string;
  simplified: string;
  pinyin: string; // With tone marks
  pinyinNumbered: string; // Original numbered format from CEDICT
  definitions: string[];
}


export interface SpeechAssessResponse {
  accuracyScore: number;
  synonym?: string; // if the best match was a synonym, which one
}

export interface SearchResult {
  word: Word;
  progress: Progress[];
  queued?: boolean;
}

export type MatchMode = 'prefix' | 'contains' | 'suffix' | 'exact';

/**
 * How the AI marked a sentence the learner translated:
 * - `correct` — says what the English says, grammatical, and how a native would put it. The
 *   wording need not match the reference: there is more than one right answer.
 * - `acceptable` — understandable, grammatical and faithful, but not what a native reaches
 *   for first. Counts as a pass.
 * - `wrong` — a grammar or vocabulary mistake, or Chinese that does not say what was asked.
 */
export type SentenceVerdict = 'correct' | 'acceptable' | 'wrong';

/** What the word the sentence was written for means, shown once the answer is in */
export interface SentenceWordInfo {
  english: string[];
  aiEnglish: string[];
}

/** One sentence to translate: the English is the prompt, the reference one right answer */
export interface SentenceQuestion {
  /** How the server finds this question again */
  id: string;
  /** The deck word this example belongs to; absent when the sentence was written to order */
  hanzi?: string;
  english: string;
  /** What the word the sentence illustrates means; absent along with the word itself */
  word?: SentenceWordInfo;
  /** Shown once the learner has committed to an answer of their own */
  reference: Example;
}

/** What a round of written-to-order sentences asks for */
export interface GenerateSentencesRequest {
  count: number;
  /** HSK levels, 1 to 6 */
  levels: number[];
}

export interface SentenceQuestionsResponse {
  questions: SentenceQuestion[];
}

export interface SentenceGradeRequest {
  /** The question's id, not the word's: a word has a sentence of each length */
  id: string;
  answer: string;
}

/** One turn of a conversation about an exercise, as the client keeps it */
export interface SentenceChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** The exercise a conversation is about, as the server reads it off the question */
export interface SentenceChatContext {
  english: string;
  reference: string;
  /** The word the sentence was written to practise, where it had one */
  word?: string;
  /** What the learner wrote, empty when they skipped */
  answer: string;
  verdict?: string;
  explanation?: string;
}

/**
 * A question about an exercise just answered. The sentence itself is named rather than sent —
 * the server has it — while the conversation so far travels with every ask, since the server
 * keeps no chat of its own and a round drops the whole thing at Next.
 */
export interface SentenceChatRequest {
  id: string;
  /** What the learner wrote, empty when they skipped */
  answer: string;
  verdict?: string;
  explanation?: string;
  messages: SentenceChatTurn[];
}

export interface SentenceChatResponse {
  reply: string;
}

export interface SentenceGradeResponse {
  verdict: SentenceVerdict;
  /** Why, in English. Empty only when the answer was the reference itself. */
  explanation: string;
  /** The learner's own sentence corrected — never merely the reference */
  suggestion?: string;
  /**
   * Other natural ways to say the same English, none of them the reference. The reference is
   * written to show off one particular word, which is not the same as being the way a native
   * would put it, so these are what the sentence is actually worth learning from.
   */
  alternatives?: string[];
  /**
   * Whether the answer used the word the sentence is for, in any form. Asked of the model
   * because containment cannot see a separable verb split around its object — 吃了饭 uses 吃饭
   * without containing it. Absent when the model did not say, in which case containment stands.
   */
  usesWord?: boolean;
}

/**
 * How an attempt at a sentence ended. The three verdicts are the grader's; the other two are
 * settled without it — `missing-word` is good Chinese that left out the word being practised,
 * and so was handed back rather than marked, and `skipped` is an answer never attempted.
 */
export type SentenceAttemptOutcome = SentenceVerdict | 'missing-word' | 'skipped';

/** One attempt at a sentence, as it is kept */
export interface SentenceAttempt {
  /** UTC, as everything else in the deck is stored */
  at: string;
  /** The word the sentence was set for */
  hanzi: string;
  english: string;
  /** Normalised, as answers are for comparison — punctuation and case are not the exercise */
  reference: string;
  /** What the learner wrote; empty when they skipped */
  answer: string;
  outcome: SentenceAttemptOutcome;
  /** Absent when nothing graded it: an exact answer, or one handed back or skipped */
  explanation?: string;
  suggestion?: string;
}

/** One attempt, as the client reports it for the history. The server fills in the question. */
export interface SentenceAttemptRequest {
  id: string;
  /** Empty when skipped */
  answer: string;
  outcome: SentenceAttemptOutcome;
  explanation?: string;
  suggestion?: string;
}
