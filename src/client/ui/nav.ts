// View routing: which screen is shown and how the URL maps to it.

import {
  categoryValues,
  ensureCurated,
  removeCategoryChip,
  renderChips,
  setReturnToPractice,
} from './add-word.js';
import {
  addWordScreen,
  cancelEditBtn,
  categoryChips,
  navItems,
  searchHanziInput,
  searchScreen,
  sentenceScreen,
  startScreen,
} from './dom.js';
import { buildSearchUrl, restoreSearchFromUrl } from './search.js';
import { openSentenceView, sentenceQuestions } from './sentence.js';
import { reloadStats } from './stats.js';

export type View = 'practice' | 'sentences' | 'search' | 'add-word';

export let currentView: View = 'practice';

export let lastPracticeScreen: HTMLElement = startScreen;

export const VIEW_PATHS: Record<string, View> = {
  '/': 'practice',
  '/sentences': 'sentences',
  '/explore': 'search',
  '/add': 'add-word',
};

export const PATH_FOR_VIEW: Record<string, string> = {
  practice: '/',
  sentences: '/sentences',
  search: '/explore',
  'add-word': '/add',
};

export function viewFromPath(): View {
  return VIEW_PATHS[location.pathname] ?? 'practice';
}

/**
 * A dot beside the view of a session left part-done, so going off to look a word up in Explore
 * does not lose track of one. Practice is asked of sessionStorage, which is where its session
 * actually lives and what survives a reload; a sentence round is held in memory only, so that
 * one is asked of the round itself.
 */
export function updateNavProgress(): void {
  navItems.forEach((item) => {
    const view = (item as HTMLElement).dataset.view;
    if (view !== 'practice' && view !== 'sentences') {
      return;
    }
    const busy =
      view === 'practice'
        ? sessionStorage.getItem('practiceSession') !== null
        : sentenceQuestions.length > 0;
    item.classList.toggle('in-progress', busy);
  });
}

export function showView(view: View, push = true) {
  currentView = view;

  // Update nav active state
  navItems.forEach((item) => {
    item.classList.toggle('active', (item as HTMLElement).dataset.view === view);
  });

  hideAllScreens();

  if (view === 'practice') {
    lastPracticeScreen.classList.add('active');
    reloadStats();
  } else if (view === 'sentences') {
    sentenceScreen.classList.add('active');
    openSentenceView();
  } else if (view === 'search') {
    searchScreen.classList.add('active');
    searchHanziInput.focus();
    restoreSearchFromUrl();
  } else if (view === 'add-word') {
    addWordScreen.classList.add('active');
    ensureCurated();
    renderChips(categoryChips, categoryValues, removeCategoryChip);
  }

  if (push) {
    const url = view === 'search' ? buildSearchUrl() : PATH_FOR_VIEW[view];
    if (location.pathname + location.search !== url) {
      history.pushState(null, '', url);
    }
  }
}

window.addEventListener('popstate', () => {
  const view = viewFromPath();
  showView(view, false);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentView === 'practice') {
    reloadStats();
  }
});

window.addEventListener('focus', () => {
  if (currentView === 'practice') {
    reloadStats();
  }
});

navItems.forEach((item) => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    const view = (item as HTMLElement).dataset.view as 'practice' | 'search' | 'add-word';
    if (view === 'practice') {
      setReturnToPractice(false);
      cancelEditBtn.classList.add('hidden');
    }
    showView(view);
  });
});

// Utility functions
/**
 * One sweep rather than a list per caller, so a screen added later cannot be forgotten in one
 * of them — which is how the search screen came to be missing from showScreen's list.
 */
export function hideAllScreens(): void {
  document.querySelectorAll('.screen').forEach((screen) => screen.classList.remove('active'));
}

/** Switches between the screens the practice view owns; sentence practice never comes here */
export function showScreen(screen: HTMLElement) {
  hideAllScreens();
  screen.classList.add('active');
  lastPracticeScreen = screen;
}
