// The preview-new-words section.

import { clickableHanzi } from './audio.js';
import { getExcludedCategories, getSelectedCategories } from './categories.js';
import { statsDiv } from './dom.js';
import { categoryTagsHtml, hasCategoryTags } from './format.js';
import { characterMode, currentMode } from './modes.js';
import { bindPagination, pageSize, paginationHtml, setPageSize } from './pagination.js';
import { handleStart } from './practice.js';
import { reloadStats } from './stats.js';
import { withButtonBusy } from './util.js';
import { clearWordQueued, learnNow, pickNewWords, previewNewWords } from '../services.js';

export let previewSelected = new Set<string>();

export let previewOffset = 0;

export let previewTotal = 0;

export let previewMode: string | null = null;

// composite key from modeKey()
export let previewReverse = localStorage.getItem('previewReverse') === 'true';

export function updatePracticeSelectedBtn() {
  const section = getPreviewSection();
  if (!section) return;
  const count = previewSelected.size;
  const practiceBtn = section.querySelector('.practice-selected-btn') as HTMLButtonElement | null;
  if (practiceBtn) {
    practiceBtn.disabled = count === 0;
    practiceBtn.textContent = count === 0 ? 'Practice selected' : `Practice ${count} selected`;
  }
  const learnBtn = section.querySelector('.preview-learn-now-btn') as HTMLButtonElement | null;
  if (learnBtn) {
    learnBtn.disabled = count === 0;
    learnBtn.textContent = count === 0 ? 'Mark as known' : `Mark ${count} as known`;
  }
}

/** How many the AI is asked for — "about ten" in the sense of a sitting's worth */
export const AI_PICK_COUNT = 10;

/**
 * Hands the queue to the AI and takes its answer as the selection.
 *
 * It picks from the whole queue, not from the page on screen, since the page order is when things
 * were added and says nothing about what is worth knowing — so the picks are listed out here as
 * well as ticked, because most of them will be on some other page.
 */
export async function handleAiPick(btn: HTMLButtonElement): Promise<void> {
  const section = getPreviewSection();
  if (!section) {
    return;
  }
  const picked = section.querySelector('.preview-picked') as HTMLElement;
  picked.classList.remove('hidden');
  picked.textContent = 'Asking the AI which of these to learn…';
  try {
    const result = await withButtonBusy(btn, 'Picking…', () =>
      pickNewWords(
        currentMode,
        getSelectedCategories(),
        getExcludedCategories(),
        characterMode,
        AI_PICK_COUNT,
        previewReverse
      )
    );
    if (!result) {
      return;
    }

    previewSelected = new Set(result.words.map((w) => w.hanzi));
    section.querySelectorAll('.preview-checkbox').forEach((cb) => {
      const input = cb as HTMLInputElement;
      input.checked = previewSelected.has(input.dataset.hanzi!);
    });
    const selectAllCb = section.querySelector('.preview-select-all-cb') as HTMLInputElement | null;
    if (selectAllCb) {
      selectAllCb.checked = false;
    }
    updatePracticeSelectedBtn();

    // Said only when it bites, since below the cap it considered everything waiting
    const cappedNote =
      result.considered < result.total
        ? ` from the first ${result.considered} of ${result.total}`
        : ` from all ${result.total}`;
    picked.innerHTML =
      `<span class="preview-picked-label">Picked${cappedNote}</span>` +
      result.words
        .map(
          (w) =>
            `<span class="preview-picked-word">${clickableHanzi(w.hanzi, 'preview-hanzi')} ` +
            `<span class="preview-pinyin">${w.pinyin}</span> ` +
            `<span class="preview-english">${w.english.join('; ')}</span></span>`
        )
        .join('');
  } catch (error) {
    picked.textContent = error instanceof Error ? error.message : 'Could not pick words';
  }
}

export function getPreviewSection(): HTMLElement | null {
  if (!previewMode) return null;
  return statsDiv.querySelector(`.preview-section[data-key="${previewMode}"]`);
}

export function closePreview() {
  if (!previewMode) return;
  const section = getPreviewSection();
  if (section) {
    section.classList.add('hidden');
    section.innerHTML = '';
  }
  previewMode = null;
  previewSelected.clear();
}

export async function loadPreviewPage(offset: number, triggerBtn?: HTMLButtonElement) {
  const section = getPreviewSection();
  if (!section) return;
  previewOffset = offset;
  const originalLabel = triggerBtn?.textContent ?? null;
  const loadingTimer = triggerBtn
    ? setTimeout(() => {
        triggerBtn.textContent = 'Loading…';
      }, 100)
    : null;
  try {
    const { words, total, learnedElsewhere } = await previewNewWords(
      currentMode,
      getSelectedCategories(),
      getExcludedCategories(),
      characterMode,
      pageSize,
      offset,
      previewReverse
    );
    previewTotal = total;

    const learnedSet = new Set(learnedElsewhere);
    const selectLearnedLabel = characterMode
      ? `Select ${learnedElsewhere.length} from word mode`
      : `Select ${learnedElsewhere.length} from other modes`;
    const selectLearnedHtml =
      learnedElsewhere.length > 0
        ? `<label class="preview-select-all"><input type="checkbox" class="select-learned-cb"> ${selectLearnedLabel}</label>`
        : '';

    if (total === 0) {
      section.innerHTML = '<p class="preview-empty">No new words available.</p>';
      section.classList.remove('hidden');
      return;
    }

    const pagerHtml = paginationHtml(offset, words.length, total);
    const reverseHtml = `<div class="preview-sort-toggle" role="group" aria-label="Sort order">
      <button class="preview-sort-opt${previewReverse ? '' : ' active'}" data-order="oldest">Oldest first</button>
      <button class="preview-sort-opt${previewReverse ? ' active' : ''}" data-order="newest">Newest first</button>
    </div>`;
    section.innerHTML =
      `<div class="preview-header"><label class="preview-select-all"><input type="checkbox" class="preview-select-all-cb"> Select all</label>${selectLearnedHtml}${reverseHtml}<button class="preview-ai-pick-btn primary-btn">✨ Pick ${AI_PICK_COUNT}</button><button class="preview-learn-now-btn primary-btn" disabled>Mark as known</button><button class="practice-selected-btn primary-btn" disabled>Practice selected</button></div>` +
      `<div class="preview-picked hidden"></div>` +
      pagerHtml +
      words
        .map((w) => {
          const ranks = [
            w.wordFrequencyRank != null ? `word #${w.wordFrequencyRank}` : null,
            w.hanziFrequencyRank != null ? `char #${w.hanziFrequencyRank}` : null,
          ]
            .filter(Boolean)
            .join(', ');
          const rankSpan = ranks ? ` <span class="preview-rank">${ranks}</span>` : '';
          const cats = hasCategoryTags(w)
            ? ` <span class="preview-categories">${categoryTagsHtml(w)}</span>`
            : '';
          const resetTag = `<button class="preview-dismiss-btn" data-hanzi="${w.hanzi}">✕</button>`;
          const checked = previewSelected.has(w.hanzi) ? 'checked' : '';
          const polishSpan =
            w.polish && w.polish.length > 0
              ? ` <span class="preview-polish">${w.polish.join('; ')}</span>`
              : '';
          return `<label class="preview-word"><input type="checkbox" class="preview-checkbox" data-hanzi="${w.hanzi}" ${checked}> ${clickableHanzi(w.hanzi, 'preview-hanzi')} <span class="preview-pinyin">${w.pinyin}</span> <span class="preview-english">${w.english.join('; ')}</span>${polishSpan}${rankSpan}${cats}${resetTag}</label>`;
        })
        .join('') +
      pagerHtml;

    // Checkbox handlers
    const pageHanzis = words.map((w) => w.hanzi);
    const selectAllCb = section.querySelector('.preview-select-all-cb') as HTMLInputElement;
    selectAllCb.checked = pageHanzis.every((h) => previewSelected.has(h));

    // Individual checkbox handlers
    section.querySelectorAll('.preview-checkbox').forEach((cb) => {
      cb.addEventListener('change', () => {
        const input = cb as HTMLInputElement;
        const hanzi = input.dataset.hanzi!;
        if (input.checked) {
          previewSelected.add(hanzi);
        } else {
          previewSelected.delete(hanzi);
        }
        selectAllCb.checked = pageHanzis.every((h) => previewSelected.has(h));
        updatePracticeSelectedBtn();
      });
    });

    // Select all handler
    selectAllCb.addEventListener('change', async (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      if (checked) {
        const { words: allWords } = await previewNewWords(
          currentMode,
          getSelectedCategories(),
          getExcludedCategories(),
          characterMode,
          previewTotal,
          0,
          previewReverse
        );
        allWords.forEach((w) => previewSelected.add(w.hanzi));
        section.querySelectorAll('.preview-checkbox').forEach((cb) => {
          (cb as HTMLInputElement).checked = true;
        });
      } else {
        previewSelected.clear();
        section.querySelectorAll('.preview-checkbox').forEach((cb) => {
          (cb as HTMLInputElement).checked = false;
        });
      }
      updatePracticeSelectedBtn();
    });

    section
      .querySelector('.preview-ai-pick-btn')!
      .addEventListener('click', (e) => void handleAiPick(e.currentTarget as HTMLButtonElement));

    // Practice selected handler
    section.querySelector('.practice-selected-btn')!.addEventListener('click', () => {
      handleStart([...previewSelected]);
    });

    // Learn now handler (adds selected words directly to bucket 0)
    section.querySelector('.preview-learn-now-btn')!.addEventListener('click', async () => {
      const hanzis = [...previewSelected];
      if (hanzis.length === 0) {
        return;
      }
      await learnNow(hanzis, currentMode, characterMode);
      previewSelected.clear();
      await loadPreviewPage(previewOffset);
      reloadStats();
    });

    // Dismiss (clear reset priority) handlers
    section.querySelectorAll('.preview-dismiss-btn').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const hanzi = (btn as HTMLButtonElement).dataset.hanzi!;
        await clearWordQueued(hanzi, characterMode);
        loadPreviewPage(previewOffset);
      });
    });

    bindPagination(
      section,
      () => loadPreviewPage(Math.max(0, previewOffset - pageSize)),
      () => loadPreviewPage(previewOffset + pageSize),
      (size) => {
        setPageSize(size);
        localStorage.setItem('pageSize', String(size));
        loadPreviewPage(0);
      }
    );

    // Order toggle (segmented)
    section.querySelectorAll('.preview-sort-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wantReverse = (btn as HTMLElement).dataset.order === 'newest';
        if (wantReverse === previewReverse) {
          return;
        }
        previewReverse = wantReverse;
        localStorage.setItem('previewReverse', String(previewReverse));
        loadPreviewPage(0);
      });
    });

    // Select learned elsewhere handler
    const selectLearnedCb = section.querySelector('.select-learned-cb') as HTMLInputElement | null;
    if (selectLearnedCb) {
      selectLearnedCb.checked =
        learnedElsewhere.length > 0 && learnedElsewhere.every((h) => previewSelected.has(h));
      selectLearnedCb.addEventListener('change', () => {
        const checked = selectLearnedCb.checked;
        if (checked) {
          learnedElsewhere.forEach((h) => previewSelected.add(h));
        } else {
          learnedElsewhere.forEach((h) => previewSelected.delete(h));
        }
        section.querySelectorAll('.preview-checkbox').forEach((cb) => {
          const input = cb as HTMLInputElement;
          input.checked = previewSelected.has(input.dataset.hanzi!);
        });
        selectAllCb.checked = pageHanzis.every((h) => previewSelected.has(h));
        updatePracticeSelectedBtn();
      });
    }

    updatePracticeSelectedBtn();
    section.classList.remove('hidden');
  } catch (error) {
    console.error('Failed to preview words:', error);
  } finally {
    if (loadingTimer !== null) {
      clearTimeout(loadingTimer);
    }
    if (triggerBtn && originalLabel !== null) {
      triggerBtn.textContent = originalLabel;
    }
  }
}

export function setPreviewMode(mode: string | null): void {
  previewMode = mode;
}

export function resetPreviewOffset(): void {
  previewOffset = 0;
}
