// Translation and big-character tooltips.

import { formatCedictRefs } from './format.js';

// Floating tooltip for per-item ellipsis buttons. Lives on <body> so it can escape
// the scrolling card and any other clip boundaries.
export let activeTooltip: HTMLDivElement | null = null;

export function hideTranslationTooltip(): void {
  if (activeTooltip) {
    activeTooltip.remove();
    activeTooltip = null;
  }
}

export function showTranslationTooltip(target: HTMLElement): void {
  const text = target.dataset.tooltip;
  if (!text) {
    return;
  }
  hideTranslationTooltip();
  const tip = document.createElement('div');
  tip.className = 'translation-tooltip';
  tip.innerHTML = formatCedictRefs(text);
  document.body.appendChild(tip);
  const margin = 6;
  const btn = target.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  let top = btn.top - tipRect.height - margin;
  if (top < margin) {
    top = btn.bottom + margin;
  }
  let left = btn.left + btn.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));
  tip.style.top = `${top}px`;
  tip.style.left = `${left}px`;
  activeTooltip = tip;
}

document.addEventListener('mouseover', (e) => {
  const target = e.target as HTMLElement;
  if (target && target.classList && target.classList.contains('translation-item-more')) {
    showTranslationTooltip(target);
  }
});

document.addEventListener('mouseout', (e) => {
  const target = e.target as HTMLElement;
  if (target && target.classList && target.classList.contains('translation-item-more')) {
    hideTranslationTooltip();
  }
});

// Stale positions if the underlying button moves — drop the tooltip on scroll.
window.addEventListener('scroll', hideTranslationTooltip, true);

// Floating big-character tooltip over a breakdown-tree hanzi span (simplified +
// traditional). Also portaled to body so it escapes the card's clip boundary.
export let activeHanziTooltip: HTMLDivElement | null = null;

export let activeHanziTooltipFor: HTMLElement | null = null;

export function hideHanziTooltip(): void {
  if (activeHanziTooltip) {
    activeHanziTooltip.remove();
    activeHanziTooltip = null;
  }
  activeHanziTooltipFor = null;
}

export function showHanziTooltip(hanziEl: HTMLElement): void {
  const trad = hanziEl.querySelector('.tree-traditional')?.textContent?.trim() ?? '';
  const simp = hanziEl.querySelector('.tree-simplified')?.textContent?.trim() ?? '';
  if (!simp) {
    return;
  }
  hideHanziTooltip();
  const tip = document.createElement('div');
  tip.className = 'char-tooltip';
  const parts: string[] = [];
  if (trad && trad !== simp) {
    parts.push(`<span class="char-tooltip-trad">${trad}</span>`);
  }
  parts.push(`<span class="char-tooltip-simp">${simp}</span>`);
  tip.innerHTML = parts.join('');
  document.body.appendChild(tip);
  const margin = 6;
  const r = hanziEl.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  let top = r.top - tipRect.height - margin;
  if (top < margin) {
    top = r.bottom + margin;
  }
  let left = r.left + r.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));
  tip.style.top = `${top}px`;
  tip.style.left = `${left}px`;
  activeHanziTooltip = tip;
  activeHanziTooltipFor = hanziEl;
}

document.addEventListener('mouseover', (e) => {
  const target = e.target as HTMLElement;
  if (!target || !target.closest) {
    return;
  }
  // Only trigger when over a non-empty character slot; an empty traditional
  // slot is a layout placeholder and should not pop the tooltip.
  const slot = target.closest('.tree-simplified, .tree-traditional') as HTMLElement | null;
  if (!slot || !slot.textContent?.trim()) {
    return;
  }
  const hanziEl = slot.closest('.tree-hanzi, .tree-hanzi-root') as HTMLElement | null;
  if (!hanziEl || hanziEl === activeHanziTooltipFor) {
    return;
  }
  showHanziTooltip(hanziEl);
});

document.addEventListener('mouseout', (e) => {
  const target = e.target as HTMLElement;
  if (!target || !target.closest) {
    return;
  }
  const hanziEl = target.closest('.tree-hanzi, .tree-hanzi-root') as HTMLElement | null;
  if (!hanziEl || hanziEl !== activeHanziTooltipFor) {
    return;
  }
  // Don't close when moving between child spans of the same hanzi container.
  const related = e.relatedTarget as Node | null;
  if (related && hanziEl.contains(related)) {
    return;
  }
  hideHanziTooltip();
});

window.addEventListener('scroll', hideHanziTooltip, true);

// Delegated handlers for the per-node chevrons in breakdown trees. Each chevron
// toggles only its own sibling block within the same <li>, so the alternates
// and IDS-components subtrees expand independently.
document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  let blockSelector: string | null = null;
  let scopeSelector = 'li.tree-node';
  if (target.classList.contains('tree-alt-toggle')) {
    blockSelector = ':scope > .tree-alternates';
  } else if (target.classList.contains('tree-components-toggle')) {
    blockSelector = ':scope > .tree-children';
  } else if (target.classList.contains('translation-more')) {
    blockSelector = ':scope > .translation-extra';
    scopeSelector = '.translations';
  } else if (target.classList.contains('translation-item-more')) {
    blockSelector = ':scope > .translation-tail';
    scopeSelector = '.translation-item';
  } else {
    return;
  }
  e.stopPropagation();
  e.preventDefault();
  const scope = target.closest(scopeSelector);
  if (!scope) {
    return;
  }
  const block = scope.querySelector(blockSelector) as HTMLElement | null;
  if (!block) {
    return;
  }
  const expanded = block.classList.toggle('hidden') === false;
  target.classList.toggle('expanded', expanded);
  target.setAttribute('aria-expanded', String(expanded));
  if (target.classList.contains('translation-item-paren')) {
    target.textContent = expanded ? '−' : '(…)';
  } else if (
    target.classList.contains('translation-more') ||
    target.classList.contains('translation-item-more')
  ) {
    target.textContent = expanded ? '−' : '…';
  }
});
