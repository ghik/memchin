// Element references pulled out of the DOM once, by id.

// DOM Elements
export const startScreen = document.getElementById('start-screen')!;

export const practiceScreen = document.getElementById('practice-screen')!;

export const resultScreen = document.getElementById('result-screen')!;

export const addWordScreen = document.getElementById('add-word-screen')!;

export const searchScreen = document.getElementById('search-screen')!;

export const sentenceScreen = document.getElementById('sentence-screen')!;

export const searchHanziInput = document.getElementById('search-hanzi') as HTMLInputElement;

export const searchPinyinInput = document.getElementById('search-pinyin') as HTMLInputElement;

export const searchEnglishInput = document.getElementById('search-english') as HTMLInputElement;

export const searchResultsDiv = document.getElementById('search-results')!;

export const hanziModeGroup = document.getElementById('hanzi-mode-group')!;

export const pinyinModeGroup = document.getElementById('pinyin-mode-group')!;

export const statsDiv = document.getElementById('stats')!;

export const progressText = document.getElementById('progress-text')!;

export const promptDiv = document.getElementById('prompt')!;

export const answerInput = document.getElementById('answer-input') as HTMLInputElement;

export const submitBtn = document.getElementById('submit-btn') as HTMLButtonElement;

export const feedbackDiv = document.getElementById('feedback')!;

export const nextBtn = document.getElementById('next-btn')!;

export const skipBtn = document.getElementById('skip-btn')!;

export const writingPad = document.getElementById('writing-pad')!;

export const inkPadDiv = document.getElementById('ink-pad')!;

export const inkActions = document.getElementById('ink-actions')!;

export const inkUndoBtn = document.getElementById('ink-undo-btn')!;

export const inkClearBtn = document.getElementById('ink-clear-btn')!;

export const practiceActions = document.getElementById('practice-actions')!;

export const answerDetails = document.getElementById('answer-details')!;

export const feedbackActions = document.getElementById('feedback-actions')!;

export const editWordBtn = document.getElementById('edit-word-btn')!;

export const resetWordBtn = document.getElementById('reset-word-btn')!;

export const cancelEditBtn = document.getElementById('cancel-edit-btn') as HTMLButtonElement;

export const regenAudioBtn = document.getElementById('regen-audio-btn') as HTMLButtonElement;

export const makeCharOnlyBtn = document.getElementById('make-char-only-btn') as HTMLButtonElement;

export const makeWordModeBtn = document.getElementById('make-word-mode-btn') as HTMLButtonElement;

export const resetProgressBtn = document.getElementById('reset-progress-btn') as HTMLButtonElement;

export const editOnlyBtns: HTMLButtonElement[] = [
  cancelEditBtn,
  resetProgressBtn,
  regenAudioBtn,
  makeCharOnlyBtn,
  makeWordModeBtn,
];

export const resultStatsDiv = document.getElementById('result-stats')!;

export const mistakesSection = document.getElementById('mistakes-section')!;

export const mistakesList = document.getElementById('mistakes-list')!;

export const restartBtn = document.getElementById('restart-btn')!;

export const categoryList = document.getElementById('category-list')!;

export const categorySelected = document.getElementById('category-selected')!;

export const categorySearch = document.getElementById('category-search') as HTMLInputElement;

export const muteCheckbox = document.getElementById('mute-checkbox') as HTMLInputElement;

export const audioVolumeInput = document.getElementById('audio-volume') as HTMLInputElement;

export const audioVolumeValue = document.getElementById('audio-volume-value')!;

// Dark mode toggle
export const themeCheckbox = document.getElementById('theme-checkbox') as HTMLInputElement;

// Sidebar nav
export const navItems = document.querySelectorAll('.nav-item');

// Event listeners
export const quitBtn = document.getElementById('quit-btn')!;

export const finishBtn = document.getElementById('finish-btn')!;

// ---------------------------------------------------------------------------------------------
// The forecast: what falls due on each of the coming days, and which buckets it comes from.
//
// Its own popup rather than a row on the card, because a month of days needs the width of the
// window and a card has none to spare.
// ---------------------------------------------------------------------------------------------
export const forecastPopup = document.getElementById('forecast-popup')!;

export const forecastTitle = document.getElementById('forecast-title')!;

export const forecastLegend = document.getElementById('forecast-legend')!;

export const forecastChart = document.getElementById('forecast-chart')!;

export const forecastAxis = document.getElementById('forecast-axis')!;

export const forecastTip = document.getElementById('forecast-tip')!;

export const forecastRange = document.getElementById('forecast-range')!;

export const forecastMoreBtn = document.getElementById('forecast-more-btn') as HTMLButtonElement;

export const forecastCloseBtn = document.getElementById('forecast-close-btn')!;

// Add word form
export const addWordForm = document.getElementById('add-word-screen')!;

export const addHanziInput = document.getElementById('add-hanzi') as HTMLInputElement;

export const addPinyinInput = document.getElementById('add-pinyin') as HTMLInputElement;

export const addEnglishInput = document.getElementById('add-english') as HTMLInputElement;

export const addPolishInput = document.getElementById('add-polish') as HTMLInputElement;

export const addCategoriesInput = document.getElementById('add-categories') as HTMLInputElement;

export const englishListEl = document.getElementById('english-list')!;

export const polishListEl = document.getElementById('polish-list')!;

export const categoryChips = document.getElementById('category-chips')!;

export const synonymsGroup = document.getElementById('synonyms-group')!;

export const synonymList = document.getElementById('synonym-list')!;

export const synonymSuggestions = document.getElementById('synonym-suggestions')!;

export const addSynonymInput = document.getElementById('add-synonym') as HTMLInputElement;

export const sentenceChatBtn = document.getElementById('sentence-chat-btn') as HTMLButtonElement;

export const sentenceChat = document.getElementById('sentence-chat')!;

export const sentenceChatLog = document.getElementById('sentence-chat-log')!;

export const sentenceChatInput = document.getElementById('sentence-chat-input') as HTMLInputElement;

export const sentenceChatSend = document.getElementById('sentence-chat-send') as HTMLButtonElement;

export const similarGroup = document.getElementById('similar-group')!;

export const similarList = document.getElementById('similar-list')!;

export const similarSuggestions = document.getElementById('similar-suggestions')!;

export const addSimilarInput = document.getElementById('add-similar') as HTMLInputElement;

export const cedictEntries = document.getElementById('cedict-entries')!;

export const wordInfoDiv = document.getElementById('word-info')!;

export const wordBreakdown = document.getElementById('word-breakdown')!;

export const categorySuggestions = document.getElementById('category-suggestions')!;

export const aiCategoryChips = document.getElementById('ai-category-chips')!;

export const inferBtn = document.getElementById('infer-btn') as HTMLButtonElement;

export const aiNotesInput = document.getElementById('ai-notes') as HTMLTextAreaElement;

export const exampleListEl = document.getElementById('example-list')!;

export const addExampleBtn = document.getElementById('add-example-btn') as HTMLButtonElement;

export const aiEnglishGroup = document.getElementById('ai-english-group')!;

export const aiEnglishList = document.getElementById('ai-english-list')!;

export const aiAssessment = document.getElementById('ai-assessment')!;

export const addWordBtn = document.getElementById('add-word-btn') as HTMLButtonElement;

export const addWordStatus = document.getElementById('add-word-status')!;

export const queueAsNewCb = document.getElementById('queue-as-new-cb') as HTMLInputElement;

export const queueAsNewLabel = document.getElementById('queue-as-new-label')!;

// ---------------------------------------------------------------------------------------------
// Sentence practice: translate an English sentence into Chinese, and have the AI mark it.
//
// Deliberately apart from the SRS flow above — nothing is scheduled here, so there is no bucket
// and no result screen, only a record of what was answered. The server hands over the whole pool
// in a random order, which is what lets a session see every sentence before it sees one twice
// without anything having to remember what was asked.
// ---------------------------------------------------------------------------------------------
export const sentencePrompt = document.getElementById('sentence-prompt')!;

export const sentenceFeedback = document.getElementById('sentence-feedback')!;

export const sentenceInput = document.getElementById('sentence-input') as HTMLInputElement;

export const sentenceSubmitBtn = document.getElementById(
  'sentence-submit-btn'
) as HTMLButtonElement;

export const sentenceSkipBtn = document.getElementById('sentence-skip-btn') as HTMLButtonElement;

export const sentenceActions = document.getElementById('sentence-actions')!;

export const sentenceNextBtn = document.getElementById('sentence-next-btn')!;

export const sentenceRetryBtn = document.getElementById('sentence-retry-btn')!;

export const sentenceProgressText = document.getElementById('sentence-progress-text')!;

export const sentenceSetup = document.getElementById('sentence-setup')!;

export const sentenceRound = document.getElementById('sentence-round')!;

export const sentenceSummary = document.getElementById('sentence-summary')!;

export const sentenceSummaryStats = document.getElementById('sentence-summary-stats')!;

export const sentencePoolInfo = document.getElementById('sentence-pool-info')!;

export const sentenceCountInput = document.getElementById('sentence-count') as HTMLInputElement;

export const sentenceLevelsRow = document.getElementById('sentence-levels')!;

export const sentenceSourceInputs = document.querySelectorAll<HTMLInputElement>(
  'input[name="sentence-source"]'
);

export const sentenceCountRow = document.getElementById('sentence-count-row')!;

export const sentenceStartBtn = document.getElementById('sentence-start-btn') as HTMLButtonElement;

export const sentenceQuitBtn = document.getElementById('sentence-quit-btn')!;

export const sentenceAgainBtn = document.getElementById('sentence-again-btn')!;
