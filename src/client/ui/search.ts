// The search/explore screen: query state, highlighting, results.

import { editWordFromSearch } from './add-word.js';
import { clickableHanzi } from './audio.js';
import {
  hanziModeGroup,
  pinyinModeGroup,
  searchEnglishInput,
  searchHanziInput,
  searchPinyinInput,
  searchResultsDiv,
} from './dom.js';
import {
  aiNotesHtml,
  categoryTagsHtml,
  formatBreakdown,
  formatExampleAnswers,
  formatPolish,
  formatTranslationsWithInferred,
  hasCategoryTags,
} from './format.js';
import { PRACTISED_MODES } from './modes.js';
import { currentView } from './nav.js';
import { escapeHtml } from './util.js';
import {
  pinyinCandidateIndices,
  splitPinyinQuery,
  syllableMatchesToken,
} from '../../shared/pinyin.js';
import { fromStamp } from '../../shared/time.js';
import type { MatchMode, Progress, SearchResult, Word } from '../services.js';
import { searchWords } from '../services.js';

export function buildSearchUrl(): string {
  const params = new URLSearchParams();
  const h = searchHanziInput.value.trim();
  const p = searchPinyinInput.value.trim();
  const e = searchEnglishInput.value.trim();
  if (h) {
    params.set('hanzi', h);
  }
  if (hanziMode !== 'contains') {
    params.set('hanziMode', hanziMode);
  }
  if (p) {
    params.set('pinyin', p);
  }
  if (pinyinMode !== 'contains') {
    params.set('pinyinMode', pinyinMode);
  }
  if (e) {
    params.set('english', e);
  }
  const qs = params.toString();
  return '/explore' + (qs ? '?' + qs : '');
}

export function restoreSearchFromUrl(): void {
  const params = new URLSearchParams(location.search);
  const h = params.get('hanzi') ?? '';
  const p = params.get('pinyin') ?? '';
  const e = params.get('english') ?? '';
  const hm = params.get('hanziMode');
  const pm = params.get('pinyinMode');
  searchHanziInput.value = h;
  searchPinyinInput.value = p;
  searchEnglishInput.value = e;
  if (hm && ['prefix', 'contains', 'suffix', 'exact'].includes(hm)) {
    hanziMode = hm as MatchMode;
    hanziModeGroup
      .querySelectorAll('.match-mode-btn')
      .forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.mode === hm));
  }
  if (pm && ['prefix', 'contains', 'suffix', 'exact'].includes(pm)) {
    pinyinMode = pm as MatchMode;
    pinyinModeGroup
      .querySelectorAll('.match-mode-btn')
      .forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.mode === pm));
  }
  if (h || p || e) {
    triggerSearch(true);
  }
}

export function updateSearchUrl(): void {
  if (currentView === 'search') {
    const url = buildSearchUrl();
    if (location.pathname + location.search !== url) {
      history.pushState(null, '', url);
    }
  }
}

// Search screen
export const MODE_SHORT: Record<string, string> = {
  hanzi2pinyin: 'hanzi→pinyin',
  english2pinyin: 'english→pinyin',
  english2hanzi: 'english→hanzi',
  handwriting: 'handwriting',
  pinyin2hanzi: 'pinyin→hanzi',
};

export function formatDue(nextEligible: string | null): string {
  if (nextEligible === null) {
    return '—';
  }
  const diff = fromStamp(nextEligible).getTime() - Date.now();
  if (diff <= 0) {
    return 'now';
  }
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) {
    return `${mins}m`;
  }
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 24) {
    return `${hours}h`;
  }
  const days = Math.floor(diff / 86_400_000);
  return `${days}d`;
}

export function formatWordDetail(word: Word, progress: Progress[]): string {
  const polishHtml = formatPolish(word.polish);
  let html = `<div class="search-detail-top">
    ${clickableHanzi(word.hanzi, 'answer-hanzi')}
    <span class="answer-pinyin">${word.pinyin}</span>
    <span class="answer-english">${formatTranslationsWithInferred(word)}</span>
    ${polishHtml ? `<span class="answer-polish">${polishHtml}</span>` : ''}
  </div>`;

  if (hasCategoryTags(word)) {
    html += `<div class="answer-categories">${categoryTagsHtml(word)}</div>`;
  }

  const progressByMode = new Map(progress.map((p) => [p.mode, p]));
  const progressParts = PRACTISED_MODES.map((mode) => {
    const p = progressByMode.get(mode);
    const label = MODE_SHORT[mode];
    if (!p || p.bucket === null) {
      return `<span class="search-progress-item search-progress-none">${label}: —</span>`;
    }
    return `<span class="search-progress-item">${label}: bucket ${p.bucket} <span class="search-due-time">${formatDue(p.nextEligible)}</span></span>`;
  });
  html += `<div class="search-progress">${progressParts.join('')}</div>`;

  if (word.examples.length > 0) {
    html += `<div class="example-sentence">${formatExampleAnswers(word.examples)}</div>`;
  }

  html += aiNotesHtml(word);

  if (word.breakdown && word.breakdown.length > 0) {
    html += formatBreakdown(word.breakdown);
  }

  html += `<div class="search-detail-actions">
    <button class="search-edit-btn edit-word-btn">Edit word</button>
  </div>`;

  return html;
}

export let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export let expandedSearchEl: HTMLElement | null = null;

export let originalResultOrder: HTMLElement[] = [];

export let hanziMode: MatchMode = 'contains';

export let pinyinMode: MatchMode = 'contains';

export function insertRelatedDuplicates(anchor: HTMLElement) {
  removeRelatedDuplicates();
  const hanzi = anchor.dataset.hanzi!;
  let insertAfter = anchor;
  for (const el of originalResultOrder) {
    if (el === anchor) {
      continue;
    }
    if (el.dataset.hanzi!.includes(hanzi)) {
      const clone = el.cloneNode(true) as HTMLElement;
      clone.classList.add('search-result-duplicate');
      clone.querySelector('.search-detail')?.classList.add('hidden');
      insertAfter.after(clone);
      insertAfter = clone;
    }
  }
}

export function removeRelatedDuplicates() {
  searchResultsDiv.querySelectorAll('.search-result-duplicate').forEach((el) => el.remove());
}

export function initModeGroup(
  group: HTMLElement,
  getCurrent: () => MatchMode,
  setCurrent: (m: MatchMode) => void
) {
  group.querySelectorAll<HTMLButtonElement>('.match-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode as MatchMode;
      setCurrent(mode);
      group.querySelectorAll('.match-mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      triggerSearch();
    });
  });
}

initModeGroup(
  hanziModeGroup,
  () => hanziMode,
  (m) => {
    hanziMode = m;
  }
);

initModeGroup(
  pinyinModeGroup,
  () => pinyinMode,
  (m) => {
    pinyinMode = m;
  }
);

export function highlightHanzi(text: string, query: string, mode: MatchMode): string {
  if (!query) {
    return escapeHtml(text);
  }
  let idx: number;
  switch (mode) {
    case 'prefix':
      idx = text.startsWith(query) ? 0 : -1;
      break;
    case 'suffix':
      idx = text.endsWith(query) ? text.length - query.length : -1;
      break;
    case 'exact':
      idx = text === query ? 0 : -1;
      break;
    default:
      idx = text.indexOf(query);
  }
  if (idx === -1) {
    return escapeHtml(text);
  }
  return (
    escapeHtml(text.slice(0, idx)) +
    `<mark class="search-match">${escapeHtml(text.slice(idx, idx + query.length))}</mark>` +
    escapeHtml(text.slice(idx + query.length))
  );
}

export function highlightPinyin(pinyin: string, pinyinQuery: string, mode: MatchMode): string {
  if (!pinyinQuery) {
    return escapeHtml(pinyin);
  }
  const tokens = splitPinyinQuery(pinyinQuery.trim()).filter((t) => t.base.length > 0);
  if (tokens.length === 0) {
    return escapeHtml(pinyin);
  }
  const syllables = pinyin.split(' ');
  const candidates = pinyinCandidateIndices(syllables.length, tokens.length, mode);

  let matchStart = -1;
  for (const i of candidates) {
    if (i >= 0 && tokens.every((tok, j) => syllableMatchesToken(syllables[i + j], tok))) {
      matchStart = i;
      break;
    }
  }
  if (matchStart === -1) {
    return escapeHtml(pinyin);
  }
  const matchEnd = matchStart + tokens.length;
  const before = syllables.slice(0, matchStart).map(escapeHtml).join(' ');
  const matched = syllables.slice(matchStart, matchEnd).map(escapeHtml).join(' ');
  const after = syllables.slice(matchEnd).map(escapeHtml).join(' ');
  const parts = [];
  if (before) {
    parts.push(before);
  }
  parts.push(`<mark class="search-match">${matched}</mark>`);
  if (after) {
    parts.push(after);
  }
  return parts.join(' ');
}

export function highlightEnglish(english: string[], englishQuery: string): string {
  const sep = '<span class="english-sep"> • </span>';
  if (!englishQuery) {
    return english.map(escapeHtml).join(sep);
  }
  const q = englishQuery.toLowerCase();
  const qEscaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b${qEscaped}`, 'gi');
  return english
    .map((def) => {
      let result = '';
      let lastIndex = 0;
      for (const m of def.matchAll(re)) {
        result += escapeHtml(def.slice(lastIndex, m.index));
        result += `<mark class="search-match">${escapeHtml(def.slice(m.index, m.index + q.length))}</mark>`;
        lastIndex = m.index + q.length;
      }
      result += escapeHtml(def.slice(lastIndex));
      return result;
    })
    .join(sep);
}

export function renderSearchResults(
  results: SearchResult[],
  hanziQ: string,
  pinyinQ: string,
  englishQ: string
) {
  if (results.length === 0) {
    searchResultsDiv.innerHTML = '<p class="search-empty">No results.</p>';
    return;
  }
  const header = `<div class="search-results-header">
    <span class="search-col-focus"></span>
    <span class="search-col-hanzi">Hanzi</span>
    <span class="search-col-pinyin">Pinyin</span>
    <span class="search-col-english">English</span>
    <span class="search-rank-col">Word</span>
    <span class="search-rank-col">Char</span>
  </div>`;

  searchResultsDiv.innerHTML =
    header +
    results
      .map((r) => {
        const hanziHtml = highlightHanzi(r.word.hanzi, hanziQ, hanziMode);
        const pinyinHtml = highlightPinyin(r.word.pinyin, pinyinQ, pinyinMode);
        const englishHtml = highlightEnglish(r.word.english, englishQ);
        const polishInline =
          r.word.polish && r.word.polish.length > 0
            ? `<div class="search-polish">${r.word.polish.map((p) => escapeHtml(p)).join('; ')}</div>`
            : '';
        const wordRank = r.word.wordFrequencyRank != null ? `#${r.word.wordFrequencyRank}` : '—';
        const charRank = r.word.hanziFrequencyRank != null ? `#${r.word.hanziFrequencyRank}` : '—';
        const queuedClass = r.queued ? ' search-result-queued' : '';
        const queuedTitle = r.queued ? ' title="Queued for practice, not yet learned"' : '';
        return `<div class="search-result${queuedClass}" data-hanzi="${escapeHtml(r.word.hanzi)}"${queuedTitle}>
      <div class="search-result-summary">
        <span class="search-col-focus"><button class="search-focus-btn" data-hanzi="${escapeHtml(r.word.hanzi)}"></button></span>
        <span class="search-hanzi">${hanziHtml}</span>
        <span class="preview-pinyin">${pinyinHtml}</span>
        <span class="preview-english">${englishHtml}${polishInline}</span>
        <span class="search-rank-col" title="Word frequency rank">${wordRank}</span>
        <span class="search-rank-col" title="Character frequency rank">${charRank}</span>
      </div>
      <div class="search-detail hidden">${formatWordDetail(r.word, r.progress)}</div>
    </div>`;
      })
      .join('');

  originalResultOrder = Array.from(
    searchResultsDiv.querySelectorAll<HTMLElement>('.search-result')
  );

  searchResultsDiv.querySelectorAll<HTMLElement>('.search-result').forEach((el) => {
    el.querySelector('.search-result-summary')!.addEventListener('click', () => {
      const detail = el.querySelector('.search-detail') as HTMLElement;
      if (expandedSearchEl === el) {
        detail.classList.add('hidden');
        el.classList.remove('search-result-expanded');
        removeRelatedDuplicates();
        expandedSearchEl = null;
      } else {
        if (expandedSearchEl) {
          expandedSearchEl.querySelector('.search-detail')?.classList.add('hidden');
          expandedSearchEl.classList.remove('search-result-expanded');
        }
        detail.classList.remove('hidden');
        el.classList.add('search-result-expanded');
        insertRelatedDuplicates(el);
        expandedSearchEl = el;
      }
    });

    el.querySelector('.search-focus-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const hanzi = (e.currentTarget as HTMLElement).dataset.hanzi!;
      searchHanziInput.value = hanzi;
      searchPinyinInput.value = '';
      searchEnglishInput.value = '';
      triggerSearch(true);
    });

    el.querySelector('.search-edit-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const hanzi = (el as HTMLElement).dataset.hanzi!;
      const result = results.find((r) => r.word.hanzi === hanzi);
      if (result) {
        editWordFromSearch(result.word);
      }
    });
  });
}

export async function executeSearch() {
  const hanziQ = searchHanziInput.value.trim();
  const pinyinQ = searchPinyinInput.value.trim();
  const englishQ = searchEnglishInput.value.trim();
  updateSearchUrl();
  if (!hanziQ && !pinyinQ && !englishQ) {
    searchResultsDiv.innerHTML = '';
    expandedSearchEl = null;
    return;
  }
  try {
    const results = await searchWords(hanziQ, hanziMode, pinyinQ, pinyinMode, englishQ);
    expandedSearchEl = null;
    renderSearchResults(results, hanziQ, pinyinQ, englishQ);
  } catch (error) {
    console.error('Search failed:', error);
  }
}

export function triggerSearch(immediate = false) {
  if (searchDebounceTimer !== null) {
    clearTimeout(searchDebounceTimer);
  }
  if (immediate) {
    executeSearch();
    return;
  }
  searchDebounceTimer = setTimeout(() => {
    executeSearch();
  }, 300);
}

for (const input of [searchHanziInput, searchPinyinInput, searchEnglishInput]) {
  input.addEventListener('input', () => {
    for (const other of [searchHanziInput, searchPinyinInput, searchEnglishInput]) {
      if (other !== input) {
        other.value = '';
      }
    }
    triggerSearch();
  });
}
