// Small pure helpers shared across the UI.

import { fromStamp } from '../../shared/time.js';

export function isSingleHanzi(s: string): boolean {
  // Count Unicode code points, not UTF-16 units, so CJK chars in the
  // supplementary plane (e.g. CJK Extension B) still count as one character.
  return [...s].length === 1;
}

export function formatNextEligible(stamp: string): string {
  const diff = fromStamp(stamp).getTime() - Date.now();
  if (diff < 60_000) return '< 1m';
  if (diff < 3600_000) return `${Math.round(diff / 60_000)}m`;
  if (diff < 86400_000) return `${Math.round(diff / 3600_000)}h`;
  return `${Math.round(diff / 86400_000)}d`;
}

export function shuffle<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export async function withButtonBusy<T>(
  btn: HTMLButtonElement,
  busyLabel: string,
  fn: () => Promise<T>
): Promise<T | undefined> {
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = busyLabel;
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
