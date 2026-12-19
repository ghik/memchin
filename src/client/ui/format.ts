// Pure word/translation HTML formatters.

import { isEnglishPrompt } from './modes.js';
import { numberedToToneMarked, validatePinyin } from '../../shared/pinyin.js';
import type { Example } from '../../shared/types.js';
import type { CharacterInfo, Word } from '../services.js';

export function formatTranslations(english: string[]): string {
  const sep = '<span class="english-sep"> • </span>';
  return `<span class="translations">${english.map((t) => renderFullTranslationItem(t)).join(sep)}</span>`;
}

/**
 * The curated glosses and the inferred ones as a single list, reading on from one another in
 * one line. The inferred ones are only ever what the curated list does not already say, and
 * they carry a colour rather than a heading of their own.
 */
export function formatTranslationsWithInferred(word: {
  english: string[];
  aiEnglish?: string[];
}): string {
  const sep = '<span class="english-sep"> • </span>';
  const items = [
    ...word.english.map((t) => renderFullTranslationItem(t)),
    ...(word.aiEnglish ?? []).map((t) => renderFullTranslationItem(t, true)),
  ];
  return `<span class="translations">${items.join(sep)}</span>`;
}

/**
 * What stands in brackets in a gloss illustrates it rather than defines it — "(a way of life, a
 * way of paying)" after "the form something takes". Set back a step so it does not compete with
 * the meaning it is there to serve.
 */
export const GLOSS_ASIDE_RE = /\(([^()]+)\)/g;

export function renderGlossSegment(seg: Segment): string {
  if (seg.type === 'badge') {
    return renderSegment(seg);
  }
  let html = '';
  let from = 0;
  for (const match of seg.text.matchAll(GLOSS_ASIDE_RE)) {
    html += formatCedictRefs(seg.text.slice(from, match.index));
    html += `<span class="gloss-aside">(${formatCedictRefs(match[1])})</span>`;
    from = match.index + match[0].length;
  }
  return html + formatCedictRefs(seg.text.slice(from));
}

/**
 * The glosses as the question shows them: one line, bullet-separated, at one size, as elsewhere.
 *
 * What the question needs beyond that is room. A gloss written to distinguish a word from its
 * near-synonyms is a sentence, and .translation-item is nowrap for the inline lists elsewhere,
 * so it could not wrap at all. And the brackets, which illustrate rather than define, step back.
 */
export function formatPromptTranslations(word: {
  english: string[];
  aiEnglish?: string[];
}): string {
  const items = [
    ...word.english.map((text) => ({ text, inferred: false })),
    ...(word.aiEnglish ?? []).map((text) => ({ text, inferred: true })),
  ];
  const rendered = items.map(
    ({ text, inferred }) =>
      `<span class="translation-item${inferred ? ' inferred' : ''}">` +
      `${tokenizeBadges(text).map(renderGlossSegment).join('')}</span>`
  );
  return (
    `<span class="translations prompt-glosses">` +
    `${rendered.join('<span class="english-sep"> • </span>')}</span>`
  );
}

export const TRANSLATION_TRUNCATE_ABOVE = 10;

export const TRANSLATION_VISIBLE = 5;

export const ITEM_TRUNCATE_ABOVE = 30;

export const ITEM_VISIBLE = 20;

// CEDICT cross-references look like `忘不了[wang4 bu5 liao3]` or `無|无[wu2]`.
// Render them as a single clean reference: hanzi (simplified preferred) followed
// by tone-marked pinyin in a subtle pill, instead of dumping the raw bracketed
// numbered pinyin and the trad|simp pair inline.
export const CEDICT_REF_RE = /(?:([一-鿿]+)(?:\|([一-鿿]+))?)?\[([a-zA-Z0-9: ]+)\]/g;

/**
 * Whether what stands in the brackets is a reading rather than something else written in square
 * brackets. A reference carries numbered pinyin, so it has its tone numbers and reads as pinyin;
 * a label like [measure word for books] has neither and is not to be set as one.
 */
export function isReading(inside: string): boolean {
  return /[1-5]/.test(inside) && validatePinyin(inside);
}

export function formatCedictRefs(text: string): string {
  return text.replace(
    CEDICT_REF_RE,
    (match, trad: string | undefined, simp: string | undefined, pinyin: string) => {
      // The hanzi says it is a reference even if the reading is odd; without it, the reading is
      // all there is to go on
      if (!trad && !simp && !isReading(pinyin.trim())) {
        return match;
      }
      let pretty: string;
      try {
        pretty = numberedToToneMarked(pinyin.trim());
      } catch {
        pretty = pinyin.trim();
      }
      const display = simp || trad;
      const hanziHtml = display ? `<span class="cedict-ref-hanzi">${display}</span>` : '';
      return `<span class="cedict-ref">${hanziHtml}<span class="cedict-ref-pinyin">${pretty}</span></span>`;
    }
  );
}

// `Beijing dialect` must come before `dialect` so the longer match wins.
// Each pattern optionally consumes trailing whitespace so the badge doesn't
// leave a literal space next to its neighbor (CSS margin handles visual gap).
export const BADGE_DEFS: Array<{ re: RegExp; label: string; tip: string }> = [
  { re: /^\(bound form\)\s*/i, label: 'bf', tip: 'bound form' },
  { re: /^\(idiom\)\s*/i, label: 'id', tip: 'idiom' },
  { re: /^\(Beijing dialect\)\s*/i, label: 'bj', tip: 'Beijing dialect' },
  { re: /^\(Cantonese\)\s*/i, label: 'can', tip: 'Cantonese' },
  { re: /^\(Taiwanese\)\s*/i, label: 'tw', tip: 'Taiwan usage' },
  { re: /^\(Tw\)\s*/, label: 'tw', tip: 'Taiwan usage' },
  { re: /^\(PRC\)\s*/, label: 'prc', tip: 'PRC (mainland) usage' },
  { re: /^\(literary\)\s*/i, label: 'lit', tip: 'literary' },
  { re: /^\(fig\.\)\s*/i, label: 'fig', tip: 'figurative' },
  { re: /^\(coll\.\)\s*/i, label: 'col', tip: 'colloquial' },
  { re: /^\(loanword\)\s*/i, label: 'lw', tip: 'loanword' },
  { re: /^\(old\)\s*/i, label: 'old', tip: 'old usage' },
  { re: /^\(dialect\)\s*/i, label: 'dia', tip: 'dialect' },
  { re: /^\(slang\)\s*/i, label: 'sl', tip: 'slang' },
  { re: /^\(archaic\)\s*/i, label: 'arc', tip: 'archaic' },
  { re: /^\(onom\.\)\s*/i, label: 'ono', tip: 'onomatopoeia' },
  { re: /^\(honorific\)\s*/i, label: 'hon', tip: 'honorific' },
  { re: /^\(polite\)\s*/i, label: 'pol', tip: 'polite' },
  { re: /^\(derog(?:atory|\.)\)\s*/i, label: 'der', tip: 'derogatory' },
  { re: /^\(vulgar\)\s*/i, label: 'vul', tip: 'vulgar' },
  { re: /^\(abbr\.\)\s*/i, label: 'abbr', tip: 'abbreviation' },
  { re: /^\(esp\.\)\s*/i, label: 'esp', tip: 'especially' },
  { re: /^\(neologism\)\s*/i, label: 'neo', tip: 'neologism' },
  { re: /^\(euph(?:emism|\.)\)\s*/i, label: 'eup', tip: 'euphemism' },
  { re: /^\(hist(?:orical|\.)\)\s*/i, label: 'hist', tip: 'historical' },
  { re: /^classifier for\s+/i, label: 'mw', tip: 'measure word for' },
  { re: /^CL:/, label: 'mw:', tip: 'classifier: takes measure word' },
];

export type Segment =
  | { type: 'badge'; label: string; tip: string }
  | { type: 'text'; text: string };

export function tokenizeBadges(text: string): Segment[] {
  const segments: Segment[] = [];
  let i = 0;
  let textStart = 0;
  while (i < text.length) {
    let matched: { label: string; tip: string; len: number } | null = null;
    const c = text[i];
    if (c === '(' || c === 'c' || c === 'C') {
      const sub = text.slice(i);
      for (const b of BADGE_DEFS) {
        const m = sub.match(b.re);
        if (m) {
          matched = { label: b.label, tip: b.tip, len: m[0].length };
          break;
        }
      }
    }
    if (matched) {
      if (textStart < i) {
        segments.push({ type: 'text', text: text.slice(textStart, i) });
      }
      segments.push({ type: 'badge', label: matched.label, tip: matched.tip });
      i += matched.len;
      textStart = i;
    } else {
      i++;
    }
  }
  if (textStart < text.length) {
    segments.push({ type: 'text', text: text.slice(textStart) });
  }
  return segments;
}

export function renderSegment(seg: Segment): string {
  if (seg.type === 'badge') {
    return `<span class="grammar-badge" data-tip="${seg.tip}">${seg.label}</span>`;
  }
  return formatCedictRefs(seg.text);
}

export function segmentLen(seg: Segment): number {
  return seg.type === 'badge' ? seg.label.length : seg.text.length;
}

export function renderFullTranslationItem(text: string, inferred = false): string {
  const inner = tokenizeBadges(text).map(renderSegment).join('');
  const className = inferred ? 'translation-item inferred' : 'translation-item';
  return `<span class="${className}">${inner}</span>`;
}

// Non-nested parenthetical group. Used to collapse the "( ... )" tail of a
// translation like "something (blah blah blah)" before resorting to a hard
// character cut.
export const PAREN_RE = /\(([^()]+)\)/g;

// A common translation shape is "meaning (clarification)". When such an item is
// too long, prefer hiding just the parenthetical over chopping mid-word. Returns
// the rendered item if collapsing a single parenthetical brings it under budget,
// or null to let the caller fall back to character truncation. Among qualifying
// parentheticals we collapse the smallest one that suffices — only hide more
// than necessary when a single collapse isn't enough (then the caller truncates).
export function tryParenCollapse(
  segments: Segment[],
  displayLen: number,
  fullText: string
): string | null {
  let best: { si: number; open: number; closeEnd: number; save: number } | null = null;
  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    if (seg.type !== 'text') {
      continue;
    }
    PAREN_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = PAREN_RE.exec(seg.text)) !== null) {
      // Hiding the whole "( ... )" group, so the savings include the parens.
      const save = m[0].length;
      if (displayLen - save > ITEM_TRUNCATE_ABOVE) {
        continue;
      }
      // Only collapse a parenthetical that is strictly a suffix of the whole
      // translation — nothing but whitespace may follow the closing paren.
      const closeEnd = m.index + save;
      const isSuffix =
        seg.text.slice(closeEnd).trim().length === 0 &&
        segments.slice(si + 1).every((s) => s.type === 'text' && s.text.trim().length === 0);
      if (!isSuffix) {
        continue;
      }
      // Skip if the whole translation is the parenthetical — collapsing it would
      // hide everything, leaving only "(…)". There must be real text before it.
      const hasTextBefore =
        seg.text.slice(0, m.index).trim().length > 0 ||
        segments.slice(0, si).some((s) => s.type === 'text' && s.text.trim().length > 0);
      if (!hasTextBefore) {
        continue;
      }
      if (!best || save < best.save) {
        best = { si, open: m.index, closeEnd: m.index + m[0].length, save };
      }
    }
  }
  if (!best) {
    return null;
  }
  const headParts: string[] = [];
  const tailParts: string[] = [];
  const suffixParts: string[] = [];
  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    if (si < best.si) {
      headParts.push(renderSegment(seg));
      continue;
    }
    if (si > best.si) {
      suffixParts.push(renderSegment(seg));
      continue;
    }
    // The text segment carrying the collapsed parenthetical: hide the whole
    // "( ... )" group along with the space before it, so the collapsed form
    // reads "meaning(…)"; keep the text before it and any trailing text visible.
    const t = (seg as { type: 'text'; text: string }).text;
    let headEnd = best.open;
    while (headEnd > 0 && t[headEnd - 1] === ' ') {
      headEnd--;
    }
    headParts.push(formatCedictRefs(t.slice(0, headEnd)));
    tailParts.push(formatCedictRefs(t.slice(headEnd, best.closeEnd)));
    suffixParts.push(formatCedictRefs(t.slice(best.closeEnd)));
  }
  const fullAttr = fullText.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<span class="translation-item">${headParts.join('')}<button type="button" class="translation-item-more translation-item-paren" aria-expanded="false" data-tooltip="${fullAttr}">(…)</button><span class="translation-tail hidden">${tailParts.join('')}</span>${suffixParts.join('')}</span>`;
}

export function formatTranslationItem(text: string): string {
  const segments = tokenizeBadges(text);
  const displayLen = segments.reduce((s, seg) => s + segmentLen(seg), 0);
  if (displayLen <= ITEM_TRUNCATE_ABOVE) {
    return `<span class="translation-item">${segments.map(renderSegment).join('')}</span>`;
  }
  const collapsed = tryParenCollapse(segments, displayLen, text);
  if (collapsed) {
    return collapsed;
  }
  const headParts: string[] = [];
  const tailParts: string[] = [];
  let acc = 0;
  let cut = false;
  for (const seg of segments) {
    if (cut) {
      tailParts.push(renderSegment(seg));
      continue;
    }
    const segLen = segmentLen(seg);
    if (acc + segLen <= ITEM_VISIBLE) {
      headParts.push(renderSegment(seg));
      acc += segLen;
      continue;
    }
    if (seg.type === 'badge') {
      // Atomic — keep it in the head and cut after.
      headParts.push(renderSegment(seg));
      cut = true;
      continue;
    }
    // Split text segment at nearest word boundary, snapping out of CEDICT refs.
    let sliceAt = ITEM_VISIBLE - acc;
    const space = seg.text.lastIndexOf(' ', sliceAt);
    if (space > sliceAt * 0.6) {
      sliceAt = space;
    }
    CEDICT_REF_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = CEDICT_REF_RE.exec(seg.text)) !== null) {
      if (sliceAt > m.index && sliceAt < m.index + m[0].length) {
        sliceAt = m.index;
        break;
      }
    }
    // Push any space right before the cut into the hidden tail so the collapsed
    // form reads "head…" rather than "head …".
    while (sliceAt > 0 && seg.text[sliceAt - 1] === ' ') {
      sliceAt--;
    }
    headParts.push(formatCedictRefs(seg.text.slice(0, sliceAt)));
    tailParts.push(formatCedictRefs(seg.text.slice(sliceAt)));
    cut = true;
  }
  const fullAttr = text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<span class="translation-item">${headParts.join('')}<button type="button" class="translation-item-more" aria-expanded="false" data-tooltip="${fullAttr}">…</button><span class="translation-tail hidden">${tailParts.join('')}</span></span>`;
}

export function formatTranslationsTruncated(items: string[]): string {
  const sep = '<span class="english-sep"> • </span>';
  if (items.length <= TRANSLATION_TRUNCATE_ABOVE) {
    return `<span class="translations">${items.map(formatTranslationItem).join(sep)}</span>`;
  }
  const first = items.slice(0, TRANSLATION_VISIBLE);
  const rest = items.slice(TRANSLATION_VISIBLE);
  const firstHtml = first.map(formatTranslationItem).join(sep);
  const restHtml = rest.map(formatTranslationItem).join(sep);
  return `<span class="translations">${firstHtml}<button type="button" class="translation-more" aria-expanded="false" title="Show ${rest.length} more">…</button><span class="translation-extra hidden">${sep}${restHtml}</span></span>`;
}

export function formatPolish(polish: string[] | undefined): string {
  if (!polish || polish.length === 0) {
    return '';
  }
  return `<span class="translations polish">${polish.map((t) => `<span class="translation-item">${t}</span>`).join('<span class="english-sep"> • </span>')}</span>`;
}

// Format example hints for question (varies by mode)
export function formatExampleHints(examples: Example[]): string {
  if (isEnglishPrompt()) {
    // english->X: show english only (to not give away the answer)
    return examples.map((ex) => `<span class="ex-english">${ex.english}</span>`).join('<br>');
  } else {
    // hanzi->X modes: show the example hanzi (not clickable — examples have no audio)
    return examples.map((ex) => `<span class="ex-hanzi">${ex.hanzi}</span>`).join('<br>');
  }
}

// Format full examples for answer
export function formatExampleAnswers(examples: Example[]): string {
  return examples
    .map(
      (ex) =>
        `<span class="ex-hanzi">${ex.hanzi}</span> <span class="ex-pinyin">${ex.pinyin}</span> <span class="ex-english">— ${ex.english}</span>`
    )
    .join('<br>');
}

// Format character breakdown as a collapsible tree
export function formatTreeNodes(nodes: CharacterInfo[], isRoot: boolean): string {
  return nodes
    .map((node) => {
      const hanziClass = isRoot ? 'tree-hanzi-root' : 'tree-hanzi';
      const hanziSpan = `<span class="${hanziClass}${node.traditional ? ' tree-has-traditional' : ''}"><span class="tree-traditional">${node.traditional ?? ''}</span><span class="tree-simplified">${node.hanzi}</span></span>`;
      const hasAlternates = node.alternates && node.alternates.length > 0;
      const hasComponents = node.components.length > 0;
      const componentsToggle = hasComponents
        ? `<button type="button" class="tree-components-toggle" aria-expanded="false" title="Components">▶</button>`
        : `<span class="tree-components-toggle tree-toggle-placeholder" aria-hidden="true"></span>`;
      const altToggle = hasAlternates
        ? `<button type="button" class="tree-alt-toggle" aria-expanded="false" title="Other readings">▸</button>`
        : `<span class="tree-alt-toggle tree-toggle-placeholder" aria-hidden="true"></span>`;
      const label = `${componentsToggle}${hanziSpan}${altToggle}<span class="tree-pinyin">${node.pinyin}</span><span class="tree-meaning">${formatTranslationsTruncated(node.meaning)}</span>`;
      // Invisible mirror of the main row's leading elements so alt-row pinyin aligns under main pinyin.
      const altRowPrefix = hasAlternates
        ? `<span class="tree-prefix-mirror" aria-hidden="true">${componentsToggle}${hanziSpan}<button type="button" class="tree-alt-toggle" tabindex="-1">▸</button></span>`
        : '';
      const altBlock = hasAlternates
        ? `<div class="tree-alternates hidden">${node
            .alternates!.map(
              (a) =>
                `<div class="tree-alt">${altRowPrefix}<span class="tree-pinyin">${a.pinyin}</span><span class="tree-meaning">${formatTranslationsTruncated(a.meaning)}</span></div>`
            )
            .join('')}</div>`
        : '';
      const childrenBlock = hasComponents
        ? `<ul class="tree-children hidden">${formatTreeNodes(node.components, false)}</ul>`
        : '';
      return `<li class="tree-node${hasComponents ? '' : ' tree-leaf'}"><div class="tree-row">${label}</div>${altBlock}${childrenBlock}</li>`;
    })
    .join('');
}

export function formatBreakdown(breakdown: CharacterInfo[]): string {
  if (breakdown.length === 0) return '';
  return `<ul class="breakdown-tree">${formatTreeNodes(breakdown, true)}</ul>`;
}

/** Category tags for a word — the user's own first, then the AI-inferred ones, badged */
export function categoryTagsHtml(word: { categories: string[]; aiCategories?: string[] }): string {
  const tags = word.categories.map((c) => `<span class="answer-category">${c}</span>`);
  for (const cat of word.aiCategories ?? []) {
    tags.push(
      `<span class="answer-category ai-category" title="Inferred by AI"><span class="ai-mark" aria-hidden="true">✨</span>${cat}</span>`
    );
  }
  return tags.join(' ');
}

/** The AI's usage note for a word, badged so its origin is obvious */
export function aiNotesHtml(word: Word): string {
  if (!word.aiNotes) {
    return '';
  }
  return `<div class="ai-note"><span class="ai-mark" aria-hidden="true">✨</span><span class="ai-note-text">${word.aiNotes}</span></div>`;
}

export function hasCategoryTags(word: { categories: string[]; aiCategories?: string[] }): boolean {
  return word.categories.length > 0 || (word.aiCategories ?? []).length > 0;
}
