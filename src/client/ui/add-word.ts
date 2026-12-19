// The add-word form: state, lookup, submit, and the edit bridge.

import {
  aiCategoryValues,
  aiEnglishValues,
  clearInferMarks,
  inferFromHanziBox,
  inferredEnglish,
  inferredPolish,
  setAiCategories,
  setAiEnglish,
  setAiNotes,
} from './ai-inference.js';
import { audioCacheBust } from './audio.js';
import {
  addCategoriesInput,
  addEnglishInput,
  addExampleBtn,
  addHanziInput,
  addPinyinInput,
  addPolishInput,
  addSynonymInput,
  addWordBtn,
  addWordStatus,
  aiNotesInput,
  cancelEditBtn,
  categoryChips,
  categorySuggestions,
  cedictEntries,
  editOnlyBtns,
  englishListEl,
  makeCharOnlyBtn,
  makeWordModeBtn,
  polishListEl,
  queueAsNewCb,
  queueAsNewLabel,
  regenAudioBtn,
  resetProgressBtn,
  synonymList,
  synonymSuggestions,
  synonymsGroup,
  similarGroup,
  similarList,
  similarSuggestions,
  addSimilarInput,
  wordBreakdown,
  wordInfoDiv,
} from './dom.js';
import { ExampleList, SynonymSearch, TranslationList } from './form-lists.js';
import { formatBreakdown } from './format.js';
import { currentMode } from './modes.js';
import { showView } from './nav.js';
import {
  allQuestions,
  currentIndex,
  finishPractice,
  incorrectThisRound,
  questions,
  refreshPracticeView,
  removeWordFromRound,
} from './practice.js';
import { allCategoriesList, loadStats } from './stats.js';
import { isSingleHanzi, withButtonBusy } from './util.js';
import { toNumberedPinyin, validatePinyin } from '../../shared/pinyin.js';
import type { CedictEntry, SimilarEntry, SynonymEntry, Word } from '../services.js';
import {
  addWord,
  lookupHanzi,
  makeProgressCharOnly,
  makeProgressWordMode,
  regenerateAudio,
  resetWordProgress,
  updateWord,
} from '../services.js';

export function setEditOnlyUiVisible(visible: boolean): void {
  for (const btn of editOnlyBtns) {
    btn.classList.toggle('hidden', !visible);
  }
  // Synonyms and mix-ups are stored per existing word, so they only apply while editing
  synonymsGroup.classList.toggle('hidden', !visible);
  similarGroup.classList.toggle('hidden', !visible);
  if (!visible) {
    setSynonymValues([]);
    setSimilarValues([]);
    setProgressActionsEnabled(false, false);
  }
}

export function setProgressActionsEnabled(hasProgress: boolean, isSingleChar: boolean): void {
  resetProgressBtn.disabled = !hasProgress;
  makeCharOnlyBtn.disabled = !hasProgress || !isSingleChar;
  makeWordModeBtn.disabled = !hasProgress || !isSingleChar;
}

// Edit current word during practice
export function editCurrentWord() {
  const question = questions[currentIndex];
  const word = question.word;

  // Populate the add-word form
  addHanziInput.value = word.hanzi;
  addPinyinInput.value = word.pinyin;
  englishList.setValues(word.english);
  polishList.setValues(word.polish ?? []);
  categoryValues = [...word.categories];
  ensureCurated();
  renderChips(categoryChips, categoryValues, removeCategoryChip);
  editingExistingWord = true;
  const alreadyQueued = Boolean(word.queuedAt) || question.bucket !== null;
  queueAsNewCb.checked = !alreadyQueued;
  setQueueAsNewDisabled(alreadyQueued);
  addWordBtn.textContent = 'Save';
  addWordStatus.classList.add('hidden');
  setSynonymValues([]);
  performHanziLookup(word.hanzi);

  returnToPractice = true;
  setEditOnlyUiVisible(true);
  showView('add-word');
  addPinyinInput.focus();
}

export function editWordFromSearch(word: Word) {
  addHanziInput.value = word.hanzi;
  addPinyinInput.value = word.pinyin;
  englishList.setValues(word.english);
  polishList.setValues(word.polish ?? []);
  categoryValues = [...word.categories];
  ensureCurated();
  renderChips(categoryChips, categoryValues, removeCategoryChip);
  editingExistingWord = true;
  const alreadyQueued = Boolean(word.queuedAt);
  queueAsNewCb.checked = !alreadyQueued;
  setQueueAsNewDisabled(alreadyQueued);
  addWordBtn.textContent = 'Save';
  addWordStatus.classList.add('hidden');
  setSynonymValues([]);
  performHanziLookup(word.hanzi);
  returnToSearch = true;
  setEditOnlyUiVisible(true);
  showView('add-word');
  addPinyinInput.focus();
}

cancelEditBtn.addEventListener('click', () => {
  setEditOnlyUiVisible(false);
  if (returnToSearch) {
    returnToSearch = false;
    showView('search');
  } else if (returnToPractice) {
    returnToPractice = false;
    showView('practice');
  } else {
    addHanziInput.value = '';
    addHanziInput.dispatchEvent(new Event('input'));
    addHanziInput.focus();
  }
});

resetProgressBtn.addEventListener('click', async () => {
  const hanzi = addHanziInput.value.trim();
  if (!hanzi) return;

  try {
    await resetWordProgress(hanzi);
    setProgressActionsEnabled(false, isSingleHanzi(hanzi));
    showAddWordStatus(`Progress reset for "${hanzi}"`, 'success');

    if (returnToPractice) {
      // Remove this word from the practice round
      const removeHanzi = hanzi;
      removeWordFromRound(removeHanzi);

      returnToPractice = false;
      setEditOnlyUiVisible(false);

      if (questions.length === 0) {
        // No questions left — finish the session
        showView('practice');
        finishPractice();
      } else {
        showView('practice');
      }
    }
  } catch (error) {
    showAddWordStatus(error instanceof Error ? error.message : 'Failed to reset progress', 'error');
  }
});

regenAudioBtn.addEventListener('click', async () => {
  const hanzi = addHanziInput.value.trim();
  if (!hanzi) {
    return;
  }
  try {
    const updated = await withButtonBusy(regenAudioBtn, 'Regenerating…', () =>
      regenerateAudio(hanzi)
    );
    audioCacheBust.set(hanzi, Date.now());
    // The recording the browser is holding is now the old one, and a long cache life would have
    // it play that until it expired — so fetch the plain address past the cache, which replaces
    // what is kept there. Regeneration only ever happens in this client, so this is the one copy
    // that can be wrong.
    void fetch(`/audio/${encodeURIComponent(hanzi)}.mp3`, { cache: 'reload' }).catch(() => {});
    showAddWordStatus(`Regenerated audio for "${hanzi}"`, 'success');
  } catch (error) {
    showAddWordStatus(
      error instanceof Error ? error.message : 'Failed to regenerate audio',
      'error'
    );
  }
});

makeCharOnlyBtn.addEventListener('click', async () => {
  const hanzi = addHanziInput.value.trim();
  if (!hanzi) {
    return;
  }
  if (!isSingleHanzi(hanzi)) {
    showAddWordStatus('Char-only progress only applies to single characters', 'error');
    return;
  }
  try {
    const { changed } = (await withButtonBusy(makeCharOnlyBtn, 'Updating…', () =>
      makeProgressCharOnly(hanzi)
    )) ?? { changed: 0 };
    makeCharOnlyBtn.disabled = true;
    if (changed > 0) {
      showAddWordStatus(
        `Marked ${changed} progress row${changed === 1 ? '' : 's'} char-only for "${hanzi}"`,
        'success'
      );
    } else {
      showAddWordStatus(`No word-mode progress to convert for "${hanzi}"`, 'success');
    }
    loadStats();
  } catch (error) {
    showAddWordStatus(
      error instanceof Error ? error.message : 'Failed to convert progress',
      'error'
    );
  }
});

makeWordModeBtn.addEventListener('click', async () => {
  const hanzi = addHanziInput.value.trim();
  if (!hanzi) {
    return;
  }
  if (!isSingleHanzi(hanzi)) {
    showAddWordStatus('Word-mode progress only applies to single characters', 'error');
    return;
  }
  try {
    const { changed } = (await withButtonBusy(makeWordModeBtn, 'Updating…', () =>
      makeProgressWordMode(hanzi)
    )) ?? { changed: 0 };
    makeWordModeBtn.disabled = true;
    if (changed > 0) {
      showAddWordStatus(
        `Promoted ${changed} progress row${changed === 1 ? '' : 's'} to word mode for "${hanzi}"`,
        'success'
      );
    } else {
      showAddWordStatus(`No char-only progress to convert for "${hanzi}"`, 'success');
    }
    loadStats();
  } catch (error) {
    showAddWordStatus(
      error instanceof Error ? error.message : 'Failed to convert progress',
      'error'
    );
  }
});

export function setQueueAsNewDisabled(disabled: boolean) {
  queueAsNewCb.disabled = disabled;
  queueAsNewLabel.classList.toggle('disabled', disabled);
}

export const englishList = new TranslationList(englishListEl, addEnglishInput, (val) =>
  inferredEnglish.has(val)
);

export const polishList = new TranslationList(polishListEl, addPolishInput, (val) =>
  inferredPolish.has(val)
);

export let categoryValues: string[] = [];

export let lookupTimer: ReturnType<typeof setTimeout> | null = null;

export let editingExistingWord = false;

export let returnToPractice = false;

export let returnToSearch = false;

export function ensureCurated() {
  if (!categoryValues.includes('curated')) {
    categoryValues.push('curated');
  }
}

export function renderChips(
  container: HTMLElement,
  values: string[],
  onRemove: (index: number) => void
) {
  container.innerHTML = '';
  values.forEach((val, i) => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.innerHTML = `${val}<button type="button" class="chip-remove" data-index="${i}">×</button>`;
    chip.querySelector('.chip-remove')!.addEventListener('click', () => onRemove(i));
    container.appendChild(chip);
  });
}

export function addCategoryChip(value: string) {
  const trimmed = value.trim();
  if (trimmed && !categoryValues.includes(trimmed)) {
    categoryValues.push(trimmed);
    renderChips(categoryChips, categoryValues, removeCategoryChip);
  }
  addCategoriesInput.value = '';
  categorySuggestions.classList.add('hidden');
}

export function removeCategoryChip(index: number) {
  categoryValues.splice(index, 1);
  renderChips(categoryChips, categoryValues, removeCategoryChip);
}

export const exampleList = new ExampleList();

addExampleBtn.addEventListener('click', () => exampleList.addBlank());

export let synonymValues: SynonymEntry[] = [];

export function renderSynonymList() {
  synonymList.innerHTML = '';
  synonymValues.forEach((syn, i) => {
    const item = document.createElement('div');
    item.className = 'synonym-item';

    const hanziEl = document.createElement('span');
    hanziEl.className = 'preview-hanzi';
    hanziEl.textContent = syn.hanzi;

    const pinyinEl = document.createElement('span');
    pinyinEl.className = 'preview-pinyin';
    pinyinEl.textContent = syn.pinyin;

    const englishEl = document.createElement('span');
    englishEl.className = 'preview-english';
    englishEl.textContent = syn.english.join('; ');

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'synonym-item-remove';
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => removeSynonym(i));

    item.append(hanziEl, pinyinEl, englishEl, removeBtn);
    synonymList.appendChild(item);
  });
}

export function setSynonymValues(values: SynonymEntry[]) {
  synonymValues = values;
  synonymSearch.clear();
  renderSynonymList();
}

export function removeSynonym(index: number) {
  synonymValues.splice(index, 1);
  renderSynonymList();
}

export function addSynonymEntry(entry: SynonymEntry) {
  if (entry.hanzi === addHanziInput.value.trim()) {
    showAddWordStatus('A word cannot be its own synonym', 'error');
    return;
  }
  if (!synonymValues.some((syn) => syn.hanzi === entry.hanzi)) {
    synonymValues.push(entry);
    renderSynonymList();
  }
  synonymSearch.clear();
}

/**
 * The characters this one gets mixed up with: the same list the synonyms use, for a relation
 * that works the same way — unordered, between entries the deck already has, and read from
 * either end. What it means is different enough to keep apart: a synonym is another way of
 * saying this, a mix-up is another thing this gets taken for.
 */
export let similarValues: SimilarEntry[] = [];

export function renderSimilarList() {
  similarList.innerHTML = '';
  similarValues.forEach((similar, i) => {
    const item = document.createElement('div');
    item.className = 'synonym-item';

    const hanziEl = document.createElement('span');
    hanziEl.className = 'preview-hanzi';
    hanziEl.textContent = similar.hanzi;

    const pinyinEl = document.createElement('span');
    pinyinEl.className = 'preview-pinyin';
    pinyinEl.textContent = similar.pinyin;

    const englishEl = document.createElement('span');
    englishEl.className = 'preview-english';
    englishEl.textContent = similar.english.join('; ');

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'synonym-item-remove';
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => removeSimilar(i));

    item.append(hanziEl, pinyinEl, englishEl, removeBtn);
    similarList.appendChild(item);
  });
}

export function setSimilarValues(values: SimilarEntry[]) {
  similarValues = values;
  similarSearch.clear();
  renderSimilarList();
}

export function removeSimilar(index: number) {
  similarValues.splice(index, 1);
  renderSimilarList();
}

export function addSimilarEntry(entry: SimilarEntry) {
  if (entry.hanzi === addHanziInput.value.trim()) {
    showAddWordStatus('A character cannot be mixed up with itself', 'error');
    return;
  }
  if (similarValues.some((similar) => similar.hanzi === entry.hanzi)) {
    // Said rather than passed over: a character that is on the list is what a search for it
    // should find, and silently dropping it reads as the search not knowing the character
    showAddWordStatus(`${entry.hanzi} is already on the list`, 'success');
  } else {
    similarValues.push(entry);
    renderSimilarList();
  }
  similarSearch.clear();
}

export const similarSearch = new SynonymSearch(addSimilarInput, similarSuggestions, {
  onSelect: (entry) => {
    addSimilarEntry(entry);
    addSimilarInput.focus();
  },
  // Only the character itself is kept out of its own search. The ones already on the list stay
  // in the suggestions, since a search that hides them cannot be told from one that is missing
  // entries — and the list is on the screen above the box to compare against.
  excluded: () => [addHanziInput.value.trim()],
  onNoMatch: (query) => showAddWordStatus(`No learned word matches "${query}"`, 'error'),
});

export const synonymSearch = new SynonymSearch(addSynonymInput, synonymSuggestions, {
  onSelect: (entry) => {
    addSynonymEntry(entry);
    addSynonymInput.focus();
  },
  excluded: () => [addHanziInput.value.trim(), ...synonymValues.map((syn) => syn.hanzi)],
  onNoMatch: (query) => showAddWordStatus(`No learned word matches "${query}"`, 'error'),
});

addCategoriesInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    addCategoryChip(addCategoriesInput.value);
  }
});

addCategoriesInput.addEventListener('input', () => {
  const query = addCategoriesInput.value.toLowerCase().trim();
  if (!query) {
    categorySuggestions.classList.add('hidden');
    return;
  }
  const matches = allCategoriesList.filter(
    (c) => c.toLowerCase().includes(query) && !categoryValues.includes(c)
  );
  if (matches.length === 0) {
    categorySuggestions.classList.add('hidden');
    return;
  }
  categorySuggestions.innerHTML = '';
  for (const cat of matches.slice(0, 8)) {
    const div = document.createElement('div');
    div.className = 'category-suggestion';
    div.textContent = cat;
    div.addEventListener('click', () => addCategoryChip(cat));
    categorySuggestions.appendChild(div);
  }
  categorySuggestions.classList.remove('hidden');
});

addCategoriesInput.addEventListener('blur', () => {
  // Delay to allow click on suggestion
  setTimeout(() => categorySuggestions.classList.add('hidden'), 150);
});

export async function performHanziLookup(hanzi: string) {
  try {
    const { entries, existing, maxBucket, breakdown, wordRank, charRank, synonyms, similar } =
      await lookupHanzi(hanzi);

    if (existing) {
      editingExistingWord = true;
      const alreadyQueued = Boolean(existing.queuedAt) || maxBucket !== null;
      queueAsNewCb.checked = !alreadyQueued;
      setQueueAsNewDisabled(alreadyQueued);
      addWordBtn.textContent = 'Save';
      setEditOnlyUiVisible(true);
      setSynonymValues(synonyms);
      setSimilarValues(similar);
      setProgressActionsEnabled(maxBucket !== null, isSingleHanzi(existing.hanzi));
      addPinyinInput.value = existing.pinyin;
      englishList.setValues(existing.english);
      polishList.setValues(existing.polish ?? []);
      categoryValues = [...existing.categories];
      ensureCurated();
      renderChips(categoryChips, categoryValues, removeCategoryChip);
      setAiCategories(existing.aiCategories ?? []);
      setAiEnglish(existing.aiEnglish ?? []);
      setAiNotes(existing.aiNotes ?? '');
      exampleList.setValues(existing.examples ?? []);
      clearInferMarks();

      const infoParts: string[] = [];
      if (wordRank != null) infoParts.push(`word #${wordRank}`);
      if (charRank != null) infoParts.push(`char #${charRank}`);
      infoParts.push(`Bucket: ${maxBucket ?? 'new'}`);
      wordInfoDiv.textContent = infoParts.join(' · ');
      wordInfoDiv.classList.remove('hidden');
    } else {
      editingExistingWord = false;
      queueAsNewCb.checked = true;
      setQueueAsNewDisabled(false);
      addWordBtn.textContent = 'Add';
      setEditOnlyUiVisible(false);
      addPinyinInput.value = '';
      addCategoriesInput.value = '';
      englishList.clear();
      polishList.clear();
      categoryValues = [];
      ensureCurated();
      renderChips(categoryChips, categoryValues, removeCategoryChip);
      setAiCategories([]);
      setAiEnglish([]);
      setAiNotes('');
      exampleList.clear();
      clearInferMarks();
      const rankParts: string[] = [];
      if (wordRank != null) rankParts.push(`word #${wordRank}`);
      if (charRank != null) rankParts.push(`char #${charRank}`);
      if (rankParts.length > 0) {
        wordInfoDiv.textContent = rankParts.join(' · ');
        wordInfoDiv.classList.remove('hidden');
      } else {
        wordInfoDiv.classList.add('hidden');
      }
    }

    // Show character breakdown
    const breakdownHtml = formatBreakdown(breakdown);
    if (breakdownHtml) {
      wordBreakdown.innerHTML = breakdownHtml;
      wordBreakdown.classList.remove('hidden');
    } else {
      wordBreakdown.classList.add('hidden');
    }

    if (entries.length === 0) {
      cedictEntries.classList.add('hidden');
      return;
    }
    renderCedictEntries(entries);
    cedictEntries.classList.remove('hidden');

    // Auto-fill from CEDICT only for new words
    if (!existing) {
      if (entries.length === 1) {
        addPinyinInput.value = entries[0].pinyin;
        englishList.setValues(entries[0].definitions);
      } else {
        const allSamePinyin = entries.every((e) => e.pinyin === entries[0].pinyin);
        if (allSamePinyin) {
          addPinyinInput.value = entries[0].pinyin;
        }
      }
    }
  } catch (error) {
    console.error('Lookup failed:', error);
  }
}

// Debounced CEDICT lookup + existing word check
addHanziInput.addEventListener('input', () => {
  if (lookupTimer) clearTimeout(lookupTimer);
  const hanzi = addHanziInput.value.trim();
  if (!hanzi) {
    addPinyinInput.value = '';
    addCategoriesInput.value = '';
    englishList.clear();
    polishList.clear();
    categoryValues = [];
    ensureCurated();
    renderChips(categoryChips, categoryValues, removeCategoryChip);
    setAiCategories([]);
    setAiEnglish([]);
    setAiNotes('');
    exampleList.clear();
    clearInferMarks();
    cedictEntries.classList.add('hidden');
    wordInfoDiv.classList.add('hidden');
    wordBreakdown.classList.add('hidden');
    editingExistingWord = false;
    queueAsNewCb.checked = true;
    setQueueAsNewDisabled(false);
    addWordBtn.textContent = 'Add';
    setEditOnlyUiVisible(false);
    return;
  }
  lookupTimer = setTimeout(() => performHanziLookup(hanzi), 300);
});

addHanziInput.addEventListener('keydown', (e) => {
  // Enter is how a Chinese keyboard accepts the character being composed, and that keystroke is
  // not a word being asked about
  if (e.isComposing || e.key !== 'Enter') {
    return;
  }
  e.preventDefault();
  void inferFromHanziBox();
});

export function renderCedictEntries(entries: CedictEntry[]) {
  cedictEntries.innerHTML = '';
  for (const entry of entries) {
    const div = document.createElement('div');
    div.className = 'cedict-entry';
    div.innerHTML = `<span class="cedict-pinyin">${entry.pinyin}</span><span class="cedict-defs">${entry.definitions.join('; ')}</span>`;
    div.addEventListener('click', () => {
      addPinyinInput.value = entry.pinyin;
      englishList.setValues(entry.definitions);
    });
    cedictEntries.appendChild(div);
  }
}

addWordBtn.addEventListener('click', async () => {
  const hanzi = addHanziInput.value.trim();
  const pinyin = addPinyinInput.value.trim();

  if (!hanzi || !pinyin || englishList.values.length === 0) {
    showAddWordStatus(
      'Please fill in hanzi, pinyin, and at least one English translation',
      'error'
    );
    return;
  }

  if (!validatePinyin(pinyin)) {
    showAddWordStatus('Invalid pinyin. Use tone marks (zhōng) or tone numbers (zhong1).', 'error');
    return;
  }

  try {
    addWordBtn.disabled = true;
    addWordBtn.textContent = editingExistingWord ? 'Saving...' : 'Adding...';

    const englishValues = englishList.values;
    const polishValues = polishList.values;
    if (editingExistingWord) {
      const updated = await updateWord(
        hanzi,
        pinyin,
        englishValues,
        polishValues,
        categoryValues,
        queueAsNewCb.checked,
        synonymValues.map((syn) => syn.hanzi),
        aiCategoryValues,
        aiEnglishValues,
        aiNotesInput.value.trim(),
        exampleList.written(),
        similarValues.map((similar) => similar.hanzi)
      );
      showAddWordStatus(`Updated "${hanzi}" successfully!`, 'success');

      // Update word data in practice questions so display stays current
      if (returnToPractice && updated) {
        const numberedPinyin = toNumberedPinyin(updated.pinyin);
        const englishPrompt = updated.english.join(', ');
        for (const q of [...questions, ...allQuestions, ...incorrectThisRound]) {
          if (q.word.hanzi !== hanzi) {
            continue;
          }
          q.word.pinyin = updated.pinyin;
          q.word.english = updated.english;
          q.word.polish = updated.polish;
          q.word.categories = updated.categories;
          q.word.aiCategories = updated.aiCategories;
          q.word.aiEnglish = updated.aiEnglish;
          q.word.aiNotes = updated.aiNotes;
          q.word.examples = updated.examples;
          if (currentMode === 'english2hanzi' || currentMode === 'english2pinyin') {
            q.prompt = englishPrompt;
          }
          if (currentMode === 'hanzi2pinyin' || currentMode === 'english2pinyin') {
            q.acceptedAnswers = [numberedPinyin];
          }
        }
      }
    } else {
      const added = await addWord(
        hanzi,
        pinyin,
        englishValues,
        polishValues,
        categoryValues,
        queueAsNewCb.checked,
        aiCategoryValues,
        aiEnglishValues,
        aiNotesInput.value.trim(),
        exampleList.written()
      );
      if (added.warnings && added.warnings.length > 0) {
        showAddWordStatus(`Added "${hanzi}", but: ${added.warnings.join('; ')}`, 'error');
      } else {
        showAddWordStatus(`Added "${hanzi}" successfully!`, 'success');
      }
    }

    // Reset form
    addHanziInput.value = '';
    addPinyinInput.value = '';
    addCategoriesInput.value = '';
    englishList.clear();
    polishList.clear();
    categoryValues = [];
    editingExistingWord = false;
    renderChips(categoryChips, categoryValues, removeCategoryChip);
    setAiCategories([]);
    setAiEnglish([]);
    setAiNotes('');
    exampleList.clear();
    clearInferMarks();
    cedictEntries.classList.add('hidden');
    wordInfoDiv.classList.add('hidden');
    wordBreakdown.classList.add('hidden');
    setEditOnlyUiVisible(false);

    // Reload stats and categories
    loadStats();

    // Return to origin screen if editing from practice or search
    if (returnToSearch) {
      returnToSearch = false;
      showView('search');
    } else if (returnToPractice) {
      returnToPractice = false;
      showView('practice');
      refreshPracticeView(hanzi);
    }
  } catch (error) {
    showAddWordStatus(error instanceof Error ? error.message : 'Failed to save word', 'error');
  } finally {
    addWordBtn.disabled = false;
    addWordBtn.textContent = editingExistingWord ? 'Save' : 'Add';
  }
});

export function showAddWordStatus(message: string, type: 'success' | 'error') {
  addWordStatus.textContent = message;
  addWordStatus.className = `add-word-status ${type}`;
  addWordStatus.classList.remove('hidden');
  setTimeout(() => addWordStatus.classList.add('hidden'), 5000);
}

export function setReturnToPractice(value: boolean): void {
  returnToPractice = value;
}

export function setLookupTimer(timer: ReturnType<typeof setTimeout> | null): void {
  lookupTimer = timer;
}
