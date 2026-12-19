// The browse-unqueued-words section.

import { clickableHanzi } from './audio.js';
import { getExcludedCategories, getSelectedCategories } from './categories.js';
import { statsDiv } from './dom.js';
import { categoryTagsHtml, hasCategoryTags } from './format.js';
import { characterMode, currentMode } from './modes.js';
import { bindPagination, pageSize, paginationHtml, setPageSize } from './pagination.js';
import { handleStart } from './practice.js';
import { reloadStats } from './stats.js';
import { browseUnqueuedWords, learnNow, queueWords } from '../services.js';

// Browse unqueued words
export let browseSelected = new Set<string>();

export let browseOffset = 0;

export let browseTotal = 0;

export let browseMode: string | null = null;

export function getBrowseSection(): HTMLElement | null {
  if (!browseMode) return null;
  return statsDiv.querySelector(`.browse-section[data-key="${browseMode}"]`);
}

export function closeBrowse() {
  if (!browseMode) return;
  const section = getBrowseSection();
  if (section) {
    section.classList.add('hidden');
    section.innerHTML = '';
  }
  browseMode = null;
  browseSelected.clear();
}

export function updateBrowseActionBtns() {
  const section = getBrowseSection();
  if (!section) return;
  const count = browseSelected.size;
  const practiceBtn = section.querySelector('.browse-practice-btn') as HTMLButtonElement | null;
  const queueBtn = section.querySelector('.browse-queue-btn') as HTMLButtonElement | null;
  const learnBtn = section.querySelector('.browse-learn-now-btn') as HTMLButtonElement | null;
  if (practiceBtn) {
    practiceBtn.disabled = count === 0;
    practiceBtn.textContent = count === 0 ? 'Practice selected' : `Practice ${count} selected`;
  }
  if (queueBtn) {
    queueBtn.disabled = count === 0;
    queueBtn.textContent = count === 0 ? 'Queue selected' : `Queue ${count} selected`;
  }
  if (learnBtn) {
    learnBtn.disabled = count === 0;
    learnBtn.textContent = count === 0 ? 'Mark as known' : `Mark ${count} as known`;
  }
}

export async function loadBrowsePage(offset: number, triggerBtn?: HTMLButtonElement) {
  const section = getBrowseSection();
  if (!section) return;
  browseOffset = offset;
  const originalLabel = triggerBtn?.textContent ?? null;
  const loadingTimer = triggerBtn
    ? setTimeout(() => {
        triggerBtn.textContent = 'Loading…';
      }, 100)
    : null;
  try {
    const { words, total } = await browseUnqueuedWords(
      currentMode,
      getSelectedCategories(),
      getExcludedCategories(),
      characterMode,
      pageSize,
      offset
    );
    browseTotal = total;

    if (total === 0) {
      section.innerHTML = '<p class="preview-empty">No words available to browse.</p>';
      section.classList.remove('hidden');
      return;
    }

    const pagerHtml = paginationHtml(offset, words.length, total);

    section.innerHTML =
      `<div class="preview-header"><label class="preview-select-all"><input type="checkbox" class="browse-select-all-cb"> Select all</label>` +
      `<div class="browse-action-btns"><button class="browse-queue-btn primary-btn" disabled>Queue selected</button>` +
      `<button class="browse-learn-now-btn primary-btn" disabled>Mark as known</button>` +
      `<button class="browse-practice-btn primary-btn" disabled>Practice selected</button></div></div>` +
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
          const checked = browseSelected.has(w.hanzi) ? 'checked' : '';
          const polishSpan =
            w.polish && w.polish.length > 0
              ? ` <span class="preview-polish">${w.polish.join('; ')}</span>`
              : '';
          return `<label class="preview-word"><input type="checkbox" class="browse-checkbox" data-hanzi="${w.hanzi}" ${checked}> ${clickableHanzi(w.hanzi, 'preview-hanzi')} <span class="preview-pinyin">${w.pinyin}</span> <span class="preview-english">${w.english.join('; ')}</span>${polishSpan}${rankSpan}${cats}</label>`;
        })
        .join('') +
      pagerHtml;

    const pageHanzis = words.map((w) => w.hanzi);
    const selectAllCb = section.querySelector('.browse-select-all-cb') as HTMLInputElement;
    selectAllCb.checked = pageHanzis.every((h) => browseSelected.has(h));

    section.querySelectorAll('.browse-checkbox').forEach((cb) => {
      cb.addEventListener('change', () => {
        const input = cb as HTMLInputElement;
        const hanzi = input.dataset.hanzi!;
        if (input.checked) {
          browseSelected.add(hanzi);
        } else {
          browseSelected.delete(hanzi);
        }
        selectAllCb.checked = pageHanzis.every((h) => browseSelected.has(h));
        updateBrowseActionBtns();
      });
    });

    selectAllCb.addEventListener('change', async (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      if (checked) {
        const { words: allWords } = await browseUnqueuedWords(
          currentMode,
          getSelectedCategories(),
          getExcludedCategories(),
          characterMode,
          browseTotal,
          0
        );
        allWords.forEach((w) => browseSelected.add(w.hanzi));
        section.querySelectorAll('.browse-checkbox').forEach((cb) => {
          (cb as HTMLInputElement).checked = true;
        });
      } else {
        browseSelected.clear();
        section.querySelectorAll('.browse-checkbox').forEach((cb) => {
          (cb as HTMLInputElement).checked = false;
        });
      }
      updateBrowseActionBtns();
    });

    section.querySelector('.browse-practice-btn')!.addEventListener('click', async () => {
      const hanzis = [...browseSelected];
      await queueWords(hanzis, characterMode);
      handleStart(hanzis);
    });

    section.querySelector('.browse-queue-btn')!.addEventListener('click', async () => {
      const hanzis = [...browseSelected];
      await queueWords(hanzis, characterMode);
      browseSelected.clear();
      loadBrowsePage(browseOffset);
      reloadStats();
    });

    section.querySelector('.browse-learn-now-btn')!.addEventListener('click', async () => {
      const hanzis = [...browseSelected];
      if (hanzis.length === 0) {
        return;
      }
      await learnNow(hanzis, currentMode, characterMode);
      browseSelected.clear();
      loadBrowsePage(browseOffset);
      reloadStats();
    });

    bindPagination(
      section,
      () => loadBrowsePage(Math.max(0, browseOffset - pageSize)),
      () => loadBrowsePage(browseOffset + pageSize),
      (size) => {
        setPageSize(size);
        localStorage.setItem('pageSize', String(size));
        loadBrowsePage(0);
      }
    );

    updateBrowseActionBtns();
    section.classList.remove('hidden');
  } catch (error) {
    console.error('Failed to browse words:', error);
  } finally {
    if (loadingTimer !== null) {
      clearTimeout(loadingTimer);
    }
    if (triggerBtn && originalLabel !== null) {
      triggerBtn.textContent = originalLabel;
    }
  }
}

export function setBrowseMode(mode: string | null): void {
  browseMode = mode;
}

export function resetBrowseOffset(): void {
  browseOffset = 0;
}
