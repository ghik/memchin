// Entry point: wire the modules together and bootstrap the app.

// Imported for its side effects alone: it registers the delegated listeners behind the
// breakdown-tree chevrons, the "…" translation expanders and the hover tooltips, and exports
// nothing anyone calls, so without this line the module never loads and none of them respond
import './ui/tooltips.js';
import { startScreen } from './ui/dom.js';
import { showScreen, showView, updateNavProgress, viewFromPath } from './ui/nav.js';
import { restoreSession } from './ui/practice.js';
import { loadStats, reloadStats } from './ui/stats.js';

updateNavProgress();

// Initialize. A saved session only speaks for the practice view, so the path wins elsewhere.
const initialView = viewFromPath();

if (initialView !== 'practice') {
  showView(initialView, false);
} else if (!restoreSession()) {
  showScreen(startScreen);
}

loadStats();

setInterval(() => {
  if (startScreen.classList.contains('active')) {
    reloadStats();
  }
}, 10_000);

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && startScreen.classList.contains('active')) {
    reloadStats();
  }
});
