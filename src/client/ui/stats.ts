// The stats cards: loading, rendering, and their buttons.

import {
  browseMode,
  browseOffset,
  browseSelected,
  loadBrowsePage,
  setBrowseMode,
} from './browse.js';
import {
  excludeCategory,
  excludedCategories,
  getExcludedCategories,
  getSelectedCategories,
  hasCategoryFilter,
  selectedCategories,
  sortCategoryList,
  toggleCategory,
} from './categories.js';
import { categoryList, categorySelected, statsDiv } from './dom.js';
import { openForecast } from './forecast.js';
import {
  ALL_MODES,
  MODE_LABELS,
  allBucketsOn,
  applyMode,
  dueInSelectedBuckets,
  dueSoonLabel,
  getCardCollapsed,
  getModeWordCount,
  isPractised,
  makeBucketBar,
  makeBucketTimings,
  modeKey,
  parseCardKey,
  selectMode,
  setAllBuckets,
  setCardCollapsed,
  setModeWordCount,
  toggleBucket,
} from './modes.js';
import { handleStart } from './practice.js';
import {
  loadPreviewPage,
  previewMode,
  previewOffset,
  previewSelected,
  setPreviewMode,
} from './preview.js';
import { withButtonBusy } from './util.js';
import type { Stats } from '../../shared/types.js';
import type { PracticeMode } from '../services.js';
import {
  getCategories,
  getSimilarCount,
  getStats,
  getWordCount,
  pauseReviews,
} from '../services.js';

// State
/**
 * The rows of buttons that start a round, by the selection they ask the server for. A row's
 * button and its count box and presets all carry that selection, and everything that reaches for
 * one of them — labelling a count, starting a round from a preset — goes through here, so that
 * adding a row cannot leave half the card thinking the row is one of the other two.
 */
const SELECTION_ROWS: Record<string, { btnClass: string; label: string }> = {
  review: { btnClass: '.mode-review-btn', label: 'Review' },
  random: { btnClass: '.mode-random-btn', label: 'Random' },
  similar: { btnClass: '.mode-similar-btn', label: 'Mix-ups' },
};

export let latestStats: Stats[] = [];

/**
 * How many characters are on the mix-up list. Read when the cards are drawn rather than with
 * the stats: it belongs to no mode's schedule, and it only moves when a pair is recorded.
 */
let similarCount = 0;

// Load stats on start
/**
 * Lays the backlog of an absence over the days to come, for a learner just back.
 *
 * Asked about first, because it moves thousands of dates at once and is not the sort of thing to
 * do on a mis-click; what it moved is reported, and the card's due count drops with it.
 */
export async function pauseCard(mode: PracticeMode, charMode: boolean, btn: HTMLButtonElement) {
  const box = btn.parentElement?.querySelector<HTMLInputElement>('.mode-pause-days');
  const days = Number(box?.value ?? 14);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    alert('Days away must be a whole number between 1 and 365.');
    return;
  }
  const what = `${MODE_LABELS[mode] ?? mode} (${charMode ? 'characters' : 'words'})`;
  const asked =
    `Away for ${days} days? Every ${what} review that fell due in that time is put off by ` +
    `${days} days, which lays it over the days to come, longest-waiting first.`;
  if (!confirm(asked)) {
    return;
  }
  try {
    const result = await withButtonBusy(btn, 'Pausing…', () =>
      pauseReviews(mode, charMode, [...selectedCategories], [...excludedCategories], days)
    );
    await loadStats();
    alert(`${result?.moved ?? 0} ${what} reviews spread over the next ${days} days.`);
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Could not put the reviews off');
  }
}

export async function loadStats() {
  try {
    const [allStats, totalWords, categories] = await Promise.all([
      getStats(getSelectedCategories(), getExcludedCategories()),
      getWordCount(),
      getCategories(),
    ]);
    const stats = allStats.filter((s) => isPractised(s.mode, s.characterMode));
    allCategoriesList = categories;

    // Populate category checkboxes
    categoryList.innerHTML = '';
    categorySelected.innerHTML = '';
    for (const cat of categories) {
      const label = document.createElement('label');
      label.className = 'category-item';
      if (excludedCategories.has(cat)) {
        label.classList.add('excluded');
      }
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = cat;
      checkbox.checked = selectedCategories.has(cat);
      checkbox.addEventListener('change', () => toggleCategory(cat, checkbox.checked));
      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(cat));
      label.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        excludeCategory(cat);
      });
      categoryList.appendChild(label);
    }
    sortCategoryList();

    if (totalWords === 0) {
      statsDiv.innerHTML =
        '<p>No words in database. Run <code>npm run import-hsk</code> first.</p>';
      return;
    }

    renderStats(stats);
  } catch (error) {
    console.error('Failed to load stats:', error);
    statsDiv.innerHTML = '<p>Failed to load stats</p>';
  }
}

export function updateStatsInPlace(stats: Stats[]): void {
  for (const s of stats) {
    const card = statsDiv.querySelector(
      `.mode-card[data-key="${modeKey(s.mode, s.characterMode)}"]`
    );
    if (!card) {
      return;
    }
    card.querySelector('.mode-card-stats')!.textContent = dueSoonLabel(s);
    card.querySelector('.bucket-timings:not(.forecast-timings)')!.innerHTML = makeBucketTimings(s);
    card.querySelector('.bucket-bar')!.innerHTML = makeBucketBar(s);
    const dueBtn = card.querySelector('.due-mode-btn') as HTMLButtonElement;
    const due = dueInSelectedBuckets(s);
    dueBtn.textContent = `${due} due`;
    dueBtn.disabled = due === 0;
    dueBtn.dataset.count = String(due);
    dueBtn.classList.toggle('filtered', hasCategoryFilter());
    const previewBtn = card.querySelector('.mode-preview-btn') as HTMLButtonElement;
    previewBtn.textContent = `${s.newWordsCount} new`;
    previewBtn.disabled = s.newWordsCount === 0;
    previewBtn.classList.toggle('filtered', hasCategoryFilter());
  }
  latestStats = stats;

  // Reload open browse/preview sections with the user's current page intact.
  if (browseMode) {
    loadBrowsePage(browseOffset);
  }
  if (previewMode) {
    loadPreviewPage(previewOffset);
  }
}

export async function renderStats(stats: Stats[]) {
  try {
    similarCount = (await getSimilarCount()).count;
  } catch {
    // The cards are worth drawing without it; the row just says what it last knew
  }
  stats = [...stats].sort((a, b) => {
    const mi = ALL_MODES.indexOf(a.mode) - ALL_MODES.indexOf(b.mode);
    if (mi !== 0) return mi;
    return (a.characterMode ? 1 : 0) - (b.characterMode ? 1 : 0);
  });
  const html = stats
    .map((s) => {
      const cm = s.characterMode;
      const cardKey = modeKey(s.mode, cm);
      const bucketTimings = makeBucketTimings(s);
      const bucketBar = makeBucketBar(s);
      const filtered = hasCategoryFilter() ? ' filtered' : '';
      const due = dueInSelectedBuckets(s);
      const dueBtn = `<button class="due-mode-btn${filtered}" data-mode="${s.mode}" data-charmode="${cm}" data-count="${due}" ${due === 0 ? 'disabled' : ''}>${due} due</button>`;
      const previewBtn = `<button class="mode-preview-btn${filtered}${previewMode === cardKey ? ' active' : ''}" data-mode="${s.mode}" data-charmode="${cm}" ${s.newWordsCount === 0 ? 'disabled' : ''}>${s.newWordsCount} new</button>`;
      const browseBtn = `<button class="mode-browse-btn${browseMode === cardKey ? ' active' : ''}" data-mode="${s.mode}" data-charmode="${cm}">Browse</button>`;
      const forecastBtn = `<button class="mode-forecast-btn" data-mode="${s.mode}" data-charmode="${cm}">Forecast</button>`;
      // Days in the box, so the length of the absence is said once and plainly
      const pauseCombo = `<span class="action-btn-combo mode-pause-btn">
            <button class="mode-pause-btn action-btn-label" data-mode="${s.mode}" data-charmode="${cm}">Pause</button>
            <input type="number" class="count-input mode-pause-days" value="14" min="1" max="365" title="How many days you were away">
          </span>`;
      const presets = [10, 20, 30, 40, 50];
      const reviewCount = getModeWordCount(s.mode, cm, 'review');
      const randomCount = getModeWordCount(s.mode, cm, 'random');
      const actionRow = (
        sel: string,
        btnClass: string,
        label: string,
        count: number,
        extra = ''
      ) => {
        return `<div class="mode-card-actions action-row-${sel}">
          <span class="action-btn-combo ${btnClass}">
            <button class="${btnClass} action-btn-label" data-mode="${s.mode}" data-charmode="${cm}">${label}</button>
            <input type="number" class="count-input" data-mode="${s.mode}" data-charmode="${cm}" data-sel="${sel}" value="${count}" min="1" max="999">
          </span>
          ${presets.map((n) => `<button class="count-preset" data-mode="${s.mode}" data-charmode="${cm}" data-sel="${sel}" data-count="${n}">${n}</button>`).join('')}
          ${extra}
        </div>`;
      };
      const reviewRow = actionRow('review', 'mode-review-btn', 'Review', reviewCount);
      const randomRow = actionRow('random', 'mode-random-btn', 'Random', randomCount);
      // Mix-ups are a list of characters taken for each other, so the row belongs to the one
      // card that asks for a character's reading: the reading is what comes out wrong
      const similarRow =
        s.mode === 'hanzi2pinyin' && cm
          ? actionRow(
              'similar',
              'mode-similar-btn',
              'Mix-ups',
              getModeWordCount(s.mode, cm, 'similar'),
              `<span class="mode-card-note">${similarCount} on the list</span>`
            )
          : '';
      const label = `${MODE_LABELS[s.mode] ?? s.mode} <span class="mode-card-scope">(${cm ? 'characters' : 'words'})</span>`;
      const collapsed = getCardCollapsed(cardKey);
      return `
      <div class="mode-card${collapsed ? ' collapsed' : ''}" data-mode="${s.mode}" data-charmode="${cm}" data-key="${cardKey}">
        <div class="mode-card-header">
          <strong>${label}</strong>
          <span class="mode-card-stats">${dueSoonLabel(s)}</span>
        </div>
        <div class="mode-card-body">
          <div class="mode-card-body-inner">
          <div class="bucket-timings">${bucketTimings}</div>
          <div class="bucket-bar">${bucketBar}</div>
          <div class="mode-card-actions-pair">
            ${reviewRow}
            ${randomRow}
          </div>
          ${similarRow}
          <div class="mode-card-actions">
            ${browseBtn}${previewBtn}${dueBtn}${forecastBtn}${pauseCombo}
          </div>
          <div class="preview-section hidden" data-key="${cardKey}"></div>
          <div class="browse-section hidden" data-key="${cardKey}"></div>
          </div>
        </div>
      </div>
    `;
    })
    .join('');

  statsDiv.innerHTML = html;
  latestStats = stats;

  // Collapsible headers
  statsDiv.querySelectorAll('.mode-card-header').forEach((header) => {
    header.addEventListener('click', () => {
      const card = header.closest('.mode-card') as HTMLElement;
      const key = card.dataset.key!;
      const collapsed = card.classList.toggle('collapsed');
      setCardCollapsed(key, collapsed);
    });
  });

  function cardCharMode(el: Element): boolean {
    return (el as HTMLElement).dataset.charmode === 'true';
  }

  // Review buttons
  statsDiv.querySelectorAll('.mode-review-btn.action-btn-label').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      const cm = cardCharMode(btn);
      selectMode(mode, cm);
      handleStart(undefined, 'review');
    });
  });

  // Mix-up buttons — whole groups of characters that get taken for each other
  statsDiv.querySelectorAll('.mode-similar-btn.action-btn-label').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      const cm = cardCharMode(btn);
      selectMode(mode, cm);
      handleStart(undefined, 'similar');
    });
  });

  // Random buttons
  statsDiv.querySelectorAll('.mode-random-btn.action-btn-label').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      const cm = cardCharMode(btn);
      selectMode(mode, cm);
      handleStart(undefined, 'random');
    });
  });

  // Due buttons — review all due words
  statsDiv.querySelectorAll('.due-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      const cm = cardCharMode(btn);
      const count = parseInt((btn as HTMLElement).dataset.count!);
      selectMode(mode, cm);
      handleStart(undefined, 'review', count);
    });
  });

  function setPreviewBtnActive(key: string | null) {
    statsDiv.querySelectorAll('.mode-preview-btn').forEach((b) => {
      b.classList.toggle(
        'active',
        modeKey((b as HTMLElement).dataset.mode as PracticeMode, cardCharMode(b)) === key
      );
    });
  }
  function setBrowseBtnActive(key: string | null) {
    statsDiv.querySelectorAll('.mode-browse-btn').forEach((b) => {
      b.classList.toggle(
        'active',
        modeKey((b as HTMLElement).dataset.mode as PracticeMode, cardCharMode(b)) === key
      );
    });
  }

  // Preview buttons (toggle)
  statsDiv.querySelectorAll('.mode-preview-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      const cm = cardCharMode(btn);
      const key = modeKey(mode, cm);
      const section = statsDiv.querySelector(`.preview-section[data-key="${key}"]`) as HTMLElement;
      if (previewMode === key) {
        // Toggle off
        section.classList.add('hidden');
        section.innerHTML = '';
        setPreviewMode(null);
        previewSelected.clear();
        setPreviewBtnActive(null);
        return;
      }
      // Close any other open preview
      if (previewMode) {
        const prev = statsDiv.querySelector(
          `.preview-section[data-key="${previewMode}"]`
        ) as HTMLElement;
        prev.classList.add('hidden');
        prev.innerHTML = '';
      }
      selectMode(mode, cm);
      previewSelected.clear();
      setPreviewMode(key);
      setPreviewBtnActive(key);
      loadPreviewPage(0, btn as HTMLButtonElement);
    });
  });

  // Forecast buttons
  statsDiv.querySelectorAll('.mode-forecast-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      void openForecast(mode, cardCharMode(btn));
    });
  });

  statsDiv.querySelectorAll('button.mode-pause-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      void pauseCard(mode, cardCharMode(btn), btn as HTMLButtonElement);
    });
  });

  // Browse buttons (toggle)
  statsDiv.querySelectorAll('.mode-browse-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      const cm = cardCharMode(btn);
      const key = modeKey(mode, cm);
      const section = statsDiv.querySelector(`.browse-section[data-key="${key}"]`) as HTMLElement;
      if (browseMode === key) {
        section.classList.add('hidden');
        section.innerHTML = '';
        setBrowseMode(null);
        browseSelected.clear();
        setBrowseBtnActive(null);
        return;
      }
      if (browseMode) {
        const prev = statsDiv.querySelector(
          `.browse-section[data-key="${browseMode}"]`
        ) as HTMLElement;
        prev.classList.add('hidden');
        prev.innerHTML = '';
      }
      selectMode(mode, cm);
      browseSelected.clear();
      setBrowseMode(key);
      setBrowseBtnActive(key);
      loadBrowsePage(0, btn as HTMLButtonElement);
    });
  });

  // Count inputs and preset buttons
  function updateModeCount(mode: PracticeMode, cm: boolean, sel: string, count: number) {
    setModeWordCount(mode, cm, count, sel);
    const card = statsDiv.querySelector(`.mode-card[data-mode="${mode}"][data-charmode="${cm}"]`)!;
    const input = card.querySelector(`.count-input[data-sel="${sel}"]`) as HTMLInputElement;
    input.value = String(count);
    const row = SELECTION_ROWS[sel];
    const mainBtn = card.querySelector(
      `${row?.btnClass ?? ''}.action-btn-label`
    ) as HTMLButtonElement | null;
    if (row && mainBtn) {
      mainBtn.textContent = `${row.label} ${count}`;
    }
  }

  statsDiv.querySelectorAll('.count-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as PracticeMode;
      const cm = cardCharMode(btn);
      const sel = (btn as HTMLElement).dataset.sel!;
      const count = parseInt((btn as HTMLElement).dataset.count!);
      selectMode(mode, cm);
      // The row the preset belongs to decides what kind of round it starts: anything that was
      // not Review used to start a random one, which quietly turned Mix-ups into Random
      handleStart(undefined, sel, count);
    });
  });

  statsDiv.querySelectorAll('.count-input').forEach((input) => {
    input.addEventListener('focus', () => {
      (input as HTMLInputElement).select();
    });
    input.addEventListener('change', () => {
      const mode = (input as HTMLElement).dataset.mode as PracticeMode;
      const cm = cardCharMode(input);
      const sel = (input as HTMLElement).dataset.sel!;
      updateModeCount(mode, cm, sel, parseInt((input as HTMLInputElement).value) || 10);
    });
  });

  // Restore open preview/browse sections after re-render
  // Use the key to restore currentMode/characterMode correctly regardless of what was last clicked
  const pending: Promise<void>[] = [];
  if (previewMode) {
    const parsed = parseCardKey(previewMode);
    applyMode(parsed.mode, parsed.cm);
    pending.push(loadPreviewPage(previewOffset));
  }
  if (browseMode) {
    const parsed = parseCardKey(browseMode);
    applyMode(parsed.mode, parsed.cm);
    pending.push(loadBrowsePage(browseOffset));
  }
  await Promise.all(pending);
}

export async function reloadStats() {
  try {
    const all = await getStats(getSelectedCategories(), getExcludedCategories());
    const stats = all.filter((s) => isPractised(s.mode, s.characterMode));
    const sorted = [...stats].sort((a, b) => {
      const mi = ALL_MODES.indexOf(a.mode) - ALL_MODES.indexOf(b.mode);
      if (mi !== 0) return mi;
      return (a.characterMode ? 1 : 0) - (b.characterMode ? 1 : 0);
    });
    if (statsDiv.querySelector('.mode-card')) {
      updateStatsInPlace(sorted);
    } else {
      await renderStats(stats);
    }
  } catch (error) {
    console.error('Failed to reload stats:', error);
  }
}

/**
 * Bucket pills: click one to take that bucket out of what the card practises, or put it back.
 *
 * Delegated from the container rather than bound to each pill, because updateStatsInPlace
 * rewrites the bar's markup every time the stats reload and would leave the new pills dead.
 */
statsDiv.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const pill = target.closest('.bucket-count') as HTMLElement | null;
  const allBtn = target.closest('.bucket-all-btn') as HTMLElement | null;
  const clicked = pill ?? allBtn;
  if (!clicked) {
    return;
  }
  const card = clicked.closest('.mode-card') as HTMLElement;
  const key = card.dataset.key!;
  const stats = latestStats.find((s) => modeKey(s.mode, s.characterMode) === key);

  if (allBtn) {
    setAllBuckets(key, !allBucketsOn(stats!), stats!.buckets.length);
  } else {
    toggleBucket(key, Number(pill!.dataset.bucket));
  }
  if (stats) {
    card.querySelector('.bucket-bar')!.innerHTML = makeBucketBar(stats);
    card.querySelector('.mode-card-stats')!.textContent = dueSoonLabel(stats);
    const dueBtn = card.querySelector('.due-mode-btn') as HTMLButtonElement;
    const due = dueInSelectedBuckets(stats);
    dueBtn.textContent = `${due} due`;
    dueBtn.disabled = due === 0;
    dueBtn.dataset.count = String(due);
  }
});

export let allCategoriesList: string[] = [];
