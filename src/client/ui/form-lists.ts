// Reusable add-word form widgets: translations, examples, synonyms.

import { exampleListEl } from './dom.js';
import type { Example } from '../../shared/types.js';
import type { SynonymEntry } from '../services.js';
import { suggestWords } from '../services.js';

export class TranslationList {
  values: string[] = [];
  private listEl: HTMLElement;
  private addInputEl: HTMLInputElement;
  private dragSrcIndex: number | null = null;
  private insertIndex: number | null = null;
  private stride = 0;
  private itemEls: HTMLElement[] = [];
  private draggableItem: HTMLElement | null = null;
  private isInferred: (value: string) => boolean;

  constructor(
    listEl: HTMLElement,
    addInputEl: HTMLInputElement,
    isInferred: (value: string) => boolean = () => false
  ) {
    this.listEl = listEl;
    this.addInputEl = addInputEl;
    this.isInferred = isInferred;
    addInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.add(addInputEl.value);
      }
    });
    document.addEventListener('mouseup', () => {
      if (this.draggableItem) {
        this.draggableItem.draggable = false;
        this.draggableItem = null;
      }
    });
    document.addEventListener('dragover', (e) => this.handleDragOver(e));
    document.addEventListener('drop', (e) => this.handleDrop(e));
  }

  setValues(values: string[]): void {
    this.values = [...values];
    this.addInputEl.value = '';
    this.render();
  }

  clear(): void {
    this.setValues([]);
  }

  add(value: string): void {
    const trimmed = value.trim();
    if (trimmed && !this.values.includes(trimmed)) {
      this.values.push(trimmed);
      this.render();
    }
    this.addInputEl.value = '';
  }

  private calcInsertIndex(clientY: number): number {
    for (let i = 0; i < this.itemEls.length; i++) {
      if (i === this.dragSrcIndex) {
        continue;
      }
      const rect = this.itemEls[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        return i;
      }
    }
    return this.values.length;
  }

  private applyTransforms(): void {
    const src = this.dragSrcIndex;
    const ins = this.insertIndex;
    if (src === null || ins === null) {
      return;
    }
    for (let i = 0; i < this.itemEls.length; i++) {
      if (i === src) {
        continue;
      }
      let shift = 0;
      if (ins > src && i > src && i < ins) {
        shift = -this.stride;
      } else if (ins < src && i >= ins && i < src) {
        shift = this.stride;
      }
      this.itemEls[i].style.transform = shift ? `translateY(${shift}px)` : '';
    }
  }

  private clearTransforms(): void {
    this.itemEls.forEach((el) => (el.style.transform = ''));
  }

  private handleDragOver(e: DragEvent): void {
    if (this.dragSrcIndex === null) {
      return;
    }
    e.preventDefault();
    const newIns = this.calcInsertIndex(e.clientY);
    if (newIns !== this.insertIndex) {
      this.insertIndex = newIns;
      this.applyTransforms();
    }
  }

  private handleDrop(e: DragEvent): void {
    if (this.dragSrcIndex === null) {
      return;
    }
    e.preventDefault();
    const src = this.dragSrcIndex;
    const ins = this.insertIndex;
    this.dragSrcIndex = null;
    this.insertIndex = null;
    if (ins === null || ins === src || ins === src + 1) {
      return;
    }
    const [moved] = this.values.splice(src, 1);
    this.values.splice(src < ins ? ins - 1 : ins, 0, moved);
    this.render();
  }

  private render(): void {
    this.listEl.innerHTML = '';
    this.itemEls.length = 0;

    this.values.forEach((val, i) => {
      const item = document.createElement('div');
      item.className = 'english-item';
      item.classList.toggle('ai-inferred', this.isInferred(val));
      this.itemEls.push(item);

      const handle = document.createElement('span');
      handle.className = 'drag-handle';
      handle.textContent = '⠿';
      handle.addEventListener('mousedown', () => {
        item.draggable = true;
        this.draggableItem = item;
      });

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'english-item-input';
      input.value = val;
      input.addEventListener('input', () => {
        this.values[i] = input.value;
        item.classList.toggle('ai-inferred', this.isInferred(input.value));
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'english-item-remove';
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        this.values.splice(i, 1);
        this.render();
      });

      item.addEventListener('dragstart', (e) => {
        this.dragSrcIndex = i;
        e.dataTransfer!.effectAllowed = 'move';
        if (this.itemEls.length > 1) {
          const a = this.itemEls[0].getBoundingClientRect().top;
          const b = this.itemEls[1].getBoundingClientRect().top;
          this.stride = b - a;
        } else {
          this.stride = item.offsetHeight;
        }
        setTimeout(() => item.classList.add('dragging'), 0);
      });
      item.addEventListener('dragend', () => {
        item.draggable = false;
        this.draggableItem = null;
        item.classList.remove('dragging');
        this.clearTransforms();
        this.dragSrcIndex = null;
        this.insertIndex = null;
      });

      item.append(handle, input, removeBtn);
      this.listEl.appendChild(item);
    });
  }
}

/** The three parts of an example, in the order they are written */
export const EXAMPLE_FIELDS = [
  { key: 'hanzi', placeholder: '汉字' },
  { key: 'pinyin', placeholder: 'pīnyīn' },
  { key: 'english', placeholder: 'English' },
] as const;

/**
 * The examples on the add-word form, each with a field of its own for the characters, the
 * reading and the English, the way the glosses above them have one each.
 *
 * No dragging: an example is found again by its place in the list — sentence practice stores an
 * answer against `word#index` — so the order is not the learner's to shuffle.
 */
export class ExampleList {
  values: Example[] = [];
  /** The sentences the AI gave, badged until the learner edits them */
  private inferred = new Set<string>();

  setValues(examples: Example[], inferred = false): void {
    this.values = examples.map((example) => ({ ...example }));
    this.inferred = new Set(inferred ? examples.map((example) => example.hanzi) : []);
    this.render();
  }

  clear(): void {
    this.setValues([]);
  }

  /** An empty example, for the learner to write one of their own into */
  addBlank(): void {
    this.values.push({ hanzi: '', pinyin: '', english: '' });
    this.render();
    const fields = exampleListEl.querySelectorAll<HTMLInputElement>('.example-field');
    fields[(this.values.length - 1) * EXAMPLE_FIELDS.length]?.focus();
  }

  /** What is written, dropping anything only half filled in */
  written(): Example[] {
    return this.values
      .map((example) => ({
        hanzi: example.hanzi.trim(),
        pinyin: example.pinyin.trim().toLowerCase(),
        english: example.english.trim(),
      }))
      .filter((example) => example.hanzi !== '' && example.pinyin !== '' && example.english !== '');
  }

  private render(): void {
    exampleListEl.innerHTML = '';
    this.values.forEach((example, index) => {
      const item = document.createElement('div');
      item.className = 'example-item';
      item.classList.toggle('ai-inferred', this.inferred.has(example.hanzi));

      const fields = document.createElement('div');
      fields.className = 'example-item-fields';
      for (const part of EXAMPLE_FIELDS) {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = `example-field example-${part.key}`;
        input.placeholder = part.placeholder;
        input.value = example[part.key];
        input.addEventListener('input', () => {
          // The badge goes with the first edit: what is in the boxes is the learner's now
          this.inferred.delete(this.values[index].hanzi);
          this.values[index][part.key] = input.value;
          item.classList.remove('ai-inferred');
        });
        fields.appendChild(input);
      }

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'example-item-remove';
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        this.values.splice(index, 1);
        this.render();
      });

      item.append(fields, removeBtn);
      exampleListEl.appendChild(item);
    });
  }
}

export const SYNONYM_SUGGESTION_LIMIT = 8;

export const SYNONYM_SUGGEST_DEBOUNCE_MS = 200;

export interface SynonymSearchOptions {
  onSelect: (entry: SynonymEntry) => void;
  /** Hanzi that must not be offered (the word itself, already-added synonyms) */
  excluded: () => string[];
  onNoMatch?: (query: string) => void;
}

/** Autocomplete over learned words, driven by hanzi or pinyin. */
export class SynonymSearch {
  private items: SynonymEntry[] = [];
  private highlight = -1;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private input: HTMLInputElement,
    private dropdown: HTMLElement,
    private options: SynonymSearchOptions
  ) {
    this.input.addEventListener('input', () => this.scheduleLoad());
    this.input.addEventListener('keydown', (e) => this.handleKeydown(e));
    this.input.addEventListener('blur', () => {
      // Delay so a suggestion click still lands
      setTimeout(() => this.hide(), 150);
    });
  }

  clear(): void {
    this.input.value = '';
    this.hide();
  }

  hide(): void {
    this.items = [];
    this.highlight = -1;
    this.dropdown.classList.add('hidden');
  }

  /** Adds the highlighted suggestion, resolving a still-pending query first. */
  async confirm(): Promise<void> {
    const query = this.input.value.trim();
    if (!query) {
      return;
    }
    if (this.timer) {
      // Confirmed before the debounce fired — resolve the query first
      clearTimeout(this.timer);
      this.timer = null;
      await this.load(query);
    }
    const highlighted = this.items[this.highlight];
    if (highlighted) {
      this.clear();
      this.options.onSelect(highlighted);
    } else {
      this.options.onNoMatch?.(query);
    }
  }

  private scheduleLoad(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    const query = this.input.value.trim();
    if (!query) {
      this.hide();
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.load(query);
    }, SYNONYM_SUGGEST_DEBOUNCE_MS);
  }

  private async load(query: string): Promise<void> {
    try {
      const results = await suggestWords(query, SYNONYM_SUGGESTION_LIMIT * 2);
      if (this.input.value.trim() !== query) {
        // A newer keystroke already superseded this response
        return;
      }
      const excluded = this.options.excluded();
      this.items = results
        .filter((r) => !excluded.includes(r.hanzi))
        .slice(0, SYNONYM_SUGGESTION_LIMIT);
      this.highlight = this.items.length > 0 ? 0 : -1;
      this.render();
    } catch (error) {
      console.error('Synonym lookup failed:', error);
      this.hide();
    }
  }

  private render(): void {
    this.dropdown.innerHTML = '';
    if (this.items.length === 0) {
      this.hide();
      return;
    }
    this.items.forEach((entry, i) => {
      const div = document.createElement('div');
      div.className = 'category-suggestion synonym-suggestion';
      div.classList.toggle('active', i === this.highlight);

      const hanziEl = document.createElement('span');
      hanziEl.className = 'preview-hanzi';
      hanziEl.textContent = entry.hanzi;

      const pinyinEl = document.createElement('span');
      pinyinEl.className = 'preview-pinyin';
      pinyinEl.textContent = entry.pinyin;

      const englishEl = document.createElement('span');
      englishEl.className = 'preview-english';
      englishEl.textContent = entry.english.join('; ');

      div.append(hanziEl, pinyinEl, englishEl);
      // mousedown, not click: the input's blur handler would hide the list first
      div.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.clear();
        this.options.onSelect(entry);
      });
      this.dropdown.appendChild(div);
    });
    this.dropdown.classList.remove('hidden');
  }

  private move(delta: number): void {
    if (this.items.length === 0) {
      return;
    }
    const count = this.items.length;
    this.highlight = (this.highlight + delta + count) % count;
    this.render();
  }

  private handleKeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.move(-1);
    } else if (e.key === 'Escape') {
      this.hide();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Practice binds Enter globally to "next question"
      e.stopPropagation();
      void this.confirm();
    }
  }
}
