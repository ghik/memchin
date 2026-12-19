// Category filter state and the category list interactions.

import { resetBrowseOffset } from './browse.js';
import { categoryList, categorySearch, categorySelected } from './dom.js';
import { resetPreviewOffset } from './preview.js';
import { reloadStats } from './stats.js';

categorySearch.addEventListener('input', filterCategoryList);

// Category selection state
export const savedCategories = localStorage.getItem('selectedCategories');

export let selectedCategories: Set<string> = savedCategories
  ? new Set(JSON.parse(savedCategories))
  : new Set();

export const savedExcludedCategories = localStorage.getItem('excludedCategories');

export let excludedCategories: Set<string> = savedExcludedCategories
  ? new Set(JSON.parse(savedExcludedCategories))
  : new Set();

export function persistCategoryFilters(): void {
  localStorage.setItem('selectedCategories', JSON.stringify([...selectedCategories]));
  localStorage.setItem('excludedCategories', JSON.stringify([...excludedCategories]));
}

export function hasCategoryFilter(): boolean {
  return selectedCategories.size > 0 || excludedCategories.size > 0;
}

export function toggleCategory(cat: string, checked: boolean) {
  if (checked) {
    selectedCategories.add(cat);
    excludedCategories.delete(cat);
  } else {
    selectedCategories.delete(cat);
  }
  persistCategoryFilters();
  refreshCategoryItemStates();
  sortCategoryList();
  // Filter change can shrink the result set — drop back to page 0 so we don't
  // land past the new last page.
  resetBrowseOffset();
  resetPreviewOffset();
  reloadStats();
}

export function excludeCategory(cat: string): void {
  if (excludedCategories.has(cat)) {
    excludedCategories.delete(cat);
  } else {
    excludedCategories.add(cat);
    if (selectedCategories.delete(cat)) {
      // Reflect the unchecked state in the master list checkbox.
      const cb = categoryList.querySelector<HTMLInputElement>(
        `input[type="checkbox"][value="${CSS.escape(cat)}"]`
      );
      if (cb) {
        cb.checked = false;
      }
    }
  }
  persistCategoryFilters();
  refreshCategoryItemStates();
  sortCategoryList();
  resetBrowseOffset();
  resetPreviewOffset();
  reloadStats();
}

export function refreshCategoryItemStates(): void {
  for (const item of Array.from(categoryList.children) as HTMLElement[]) {
    const cb = item.querySelector('input') as HTMLInputElement | null;
    if (!cb) {
      continue;
    }
    item.classList.toggle('excluded', excludedCategories.has(cb.value));
  }
}

export function filterCategoryList() {
  const query = categorySearch.value.toLowerCase();
  for (const item of Array.from(categoryList.children) as HTMLElement[]) {
    const value = (item.querySelector('input') as HTMLInputElement).value.toLowerCase();
    item.classList.toggle('hidden', query !== '' && !value.includes(query));
  }
}

export function sortCategoryList() {
  // Rebuild the selected-categories section from clones (included + excluded)
  categorySelected.innerHTML = '';
  for (const item of Array.from(categoryList.children) as HTMLElement[]) {
    const checkbox = item.querySelector('input') as HTMLInputElement;
    const value = checkbox.value;
    if (checkbox.checked) {
      const clone = document.createElement('label');
      clone.className = 'category-item';
      const cloneCb = document.createElement('input');
      cloneCb.type = 'checkbox';
      cloneCb.value = value;
      cloneCb.checked = true;
      cloneCb.addEventListener('change', () => {
        checkbox.checked = false;
        toggleCategory(value, false);
      });
      clone.appendChild(cloneCb);
      clone.appendChild(document.createTextNode(value));
      clone.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        excludeCategory(value);
      });
      categorySelected.appendChild(clone);
    } else if (excludedCategories.has(value)) {
      const clone = document.createElement('label');
      clone.className = 'category-item excluded';
      const cloneCb = document.createElement('input');
      cloneCb.type = 'checkbox';
      cloneCb.value = value;
      cloneCb.checked = false;
      clone.appendChild(cloneCb);
      clone.appendChild(document.createTextNode(value));
      // Clicking the chip (or its checkbox) removes the exclusion.
      const remove = (e: Event) => {
        e.preventDefault();
        excludeCategory(value);
      };
      clone.addEventListener('click', remove);
      clone.addEventListener('contextmenu', remove);
      categorySelected.appendChild(clone);
    }
  }
  filterCategoryList();
}

export function getSelectedCategories(): string[] {
  return Array.from(selectedCategories);
}

export function getExcludedCategories(): string[] {
  return Array.from(excludedCategories);
}
