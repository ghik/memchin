// AI inference: assessment, merging, and the Infer button.

import {
  categoryValues,
  englishList,
  exampleList,
  lookupTimer,
  performHanziLookup,
  polishList,
  setLookupTimer,
  showAddWordStatus,
} from './add-word.js';
import {
  addHanziInput,
  addPinyinInput,
  aiAssessment,
  aiCategoryChips,
  aiEnglishGroup,
  aiEnglishList,
  aiNotesInput,
  inferBtn,
} from './dom.js';
import { TranslationList } from './form-lists.js';
import { withButtonBusy } from './util.js';
import type { InferResponse } from '../services.js';
import { inferWord } from '../services.js';

// Values the AI filled in, badged until the user edits them away
export let inferredEnglish = new Set<string>();

export let inferredPolish = new Set<string>();

export let inferredPinyin: string | null = null;

export let aiCategoryValues: string[] = [];

export let aiEnglishValues: string[] = [];

export function renderAiCategoryChips() {
  aiCategoryChips.innerHTML = '';
  aiCategoryChips.classList.toggle('hidden', aiCategoryValues.length === 0);
  aiCategoryValues.forEach((val, i) => {
    const chip = document.createElement('span');
    chip.className = 'chip ai-chip';
    chip.title = 'Inferred by AI';
    chip.innerHTML = `<span class="ai-mark" aria-hidden="true">✨</span>${val}<button type="button" class="chip-remove">×</button>`;
    chip.querySelector('.chip-remove')!.addEventListener('click', () => {
      aiCategoryValues.splice(i, 1);
      renderAiCategoryChips();
    });
    aiCategoryChips.appendChild(chip);
  });
}

export function setAiCategories(values: string[]) {
  aiCategoryValues = [...values];
  renderAiCategoryChips();
}

export function renderAiEnglish() {
  aiEnglishGroup.classList.toggle('hidden', aiEnglishValues.length === 0);
  aiEnglishList.innerHTML = '';
  aiEnglishValues.forEach((value, i) => {
    const item = document.createElement('div');
    item.className = 'english-item ai-inferred';
    const text = document.createElement('span');
    text.className = 'ai-english-text';
    text.textContent = value;
    const promote = document.createElement('button');
    promote.type = 'button';
    promote.className = 'ai-english-promote';
    promote.title = 'Move to English';
    promote.textContent = '↑';
    promote.addEventListener('click', () => {
      englishList.add(value);
      aiEnglishValues.splice(i, 1);
      renderAiEnglish();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'english-item-remove';
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      aiEnglishValues.splice(i, 1);
      renderAiEnglish();
    });
    item.append(text, promote, remove);
    aiEnglishList.appendChild(item);
  });
}

export function setAiEnglish(values: string[]) {
  aiEnglishValues = [...values];
  renderAiEnglish();
}

export function setAiNotes(notes: string) {
  aiNotesInput.value = notes;
  aiNotesInput.classList.toggle('ai-inferred', notes.trim() !== '');
}

/** Drop the "filled in by AI" badges (the labels themselves are kept — they are stored) */
export function clearInferMarks() {
  inferredEnglish = new Set();
  inferredPolish = new Set();
  inferredPinyin = null;
  addPinyinInput.classList.remove('ai-inferred');
  aiAssessment.classList.add('hidden');
  aiAssessment.innerHTML = '';
}

export const VERDICT_LABEL: Record<InferResponse['verdict'], string> = {
  ok: 'Looks natural',
  unnatural: 'Unnatural',
  invalid: 'Not valid Chinese',
};

export function renderAssessment(result: InferResponse) {
  aiAssessment.className = `ai-assessment ${result.verdict}`;
  aiAssessment.innerHTML = '';

  const header = document.createElement('div');
  header.className = 'ai-assessment-header';
  header.innerHTML = `<span class="ai-mark" aria-hidden="true">✨</span><span class="ai-verdict">${VERDICT_LABEL[result.verdict]}</span>`;
  aiAssessment.appendChild(header);

  if (result.notes) {
    const notes = document.createElement('div');
    notes.className = 'ai-assessment-notes';
    notes.textContent = result.notes;
    aiAssessment.appendChild(notes);
  }

  if (result.suggestion) {
    const row = document.createElement('div');
    row.className = 'ai-assessment-suggestion';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'aux-btn';
    btn.textContent = `Use ${result.suggestion} instead`;
    btn.addEventListener('click', () => {
      addHanziInput.value = result.suggestion!;
      addHanziInput.dispatchEvent(new Event('input'));
      addHanziInput.focus();
    });
    row.appendChild(btn);
    aiAssessment.appendChild(row);
  }

  aiAssessment.classList.remove('hidden');
}

export function mergeInferred(list: TranslationList, values: string[], marks: Set<string>) {
  const merged = [...list.values];
  for (const value of values) {
    marks.add(value);
    if (!merged.includes(value)) {
      merged.push(value);
    }
  }
  list.setValues(merged);
}

export function applyInference(result: InferResponse) {
  setAiNotes(result.notes);
  // Examples the learner has already edited are not thrown away by a fresh inference
  if (exampleList.written().length === 0) {
    exampleList.setValues(result.examples, true);
  }
  addPinyinInput.value = result.pinyin;
  inferredPinyin = result.pinyin;
  addPinyinInput.classList.add('ai-inferred');

  // The inferred English stays in its own list, minus whatever the curated one already has
  // (the server dedupes on save too); Polish still merges into the curated list
  const known = new Set(englishList.values.map((value) => value.trim().toLowerCase()));
  setAiEnglish(result.english.filter((gloss) => !known.has(gloss.trim().toLowerCase())));
  mergeInferred(polishList, result.polish, inferredPolish);

  // Same rule the server applies on save: a label already on the word is not worth repeating
  const knownCategories = new Set(
    [...categoryValues, ...aiCategoryValues].map((value) => value.trim().toLowerCase())
  );
  for (const category of result.categories) {
    if (!knownCategories.has(category.trim().toLowerCase())) {
      knownCategories.add(category.trim().toLowerCase());
      aiCategoryValues.push(category);
    }
  }
  renderAiCategoryChips();
  renderAssessment(result);
}

addPinyinInput.addEventListener('input', () => {
  if (inferredPinyin !== null && addPinyinInput.value !== inferredPinyin) {
    inferredPinyin = null;
    addPinyinInput.classList.remove('ai-inferred');
  }
});

/** Whether the form is already showing something the AI has said about this word */
export function hasInferredData(): boolean {
  return (
    aiEnglishValues.length > 0 || aiCategoryValues.length > 0 || aiNotesInput.value.trim() !== ''
  );
}

/**
 * Enter in the hanzi box asks the AI about the word, unless it has been asked already.
 *
 * The lookup that fills the form is debounced, so it is finished first: Enter pressed straight
 * after the last character would otherwise be answered on what the box held before it.
 */
export async function inferFromHanziBox(): Promise<void> {
  const hanzi = addHanziInput.value.trim();
  if (!hanzi) {
    return;
  }
  if (lookupTimer) {
    clearTimeout(lookupTimer);
    setLookupTimer(null);
    await performHanziLookup(hanzi);
  }
  if (!hasInferredData()) {
    inferBtn.click();
  }
}

inferBtn.addEventListener('click', async () => {
  const hanzi = addHanziInput.value.trim();
  if (!hanzi) {
    showAddWordStatus('Type a word or sentence first', 'error');
    return;
  }
  try {
    const result = await withButtonBusy(inferBtn, 'Inferring…', () => inferWord(hanzi));
    if (result) {
      applyInference(result);
    }
  } catch (error) {
    showAddWordStatus(error instanceof Error ? error.message : 'Inference failed', 'error');
  }
});
