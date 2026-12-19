// Audio playback, cache warming, and clickable-hanzi delegation.

import { muteCheckbox } from './dom.js';
import { answerIsWritten } from './feedback.js';
import { audioVolume } from './topbar.js';
import { strokesUrl } from '../handwriting.js';
import type { PracticeQuestion } from '../services.js';

// Audio playback
export const audioCacheBust = new Map<string, number>();

/** How many of a round's files to ask for at a time, so the first question is not kept waiting */
export const PRELOAD_AT_A_TIME = 6;

/** Asks for `url` and forgets it: what is wanted is the browser's cache, not the bytes */
export function warmCache(url: string): Promise<void> {
  return fetch(url).then(
    () => undefined,
    () => undefined
  );
}

/**
 * Fetches what a round will need before it needs it: the recording of every word, and the strokes
 * of every character its answers will draw.
 *
 * Both are served with a long cache life, so this fills the browser's cache while the learner
 * reads the first question rather than holding anything itself. Nothing waits for it — the round
 * starts regardless, and a file that fails to arrive is simply asked for again by whatever needs
 * it. A few at a time, so the question on screen is not queued behind the end of the round.
 *
 * Recordings are left alone while the sound is muted: there is no sense fetching what will not be
 * played, and unmuting mid-round loads them as they come up. Strokes are fetched only for the
 * modes that draw them, which is where the answer writes the character out.
 */
export async function preloadRound(round: PracticeQuestion[]): Promise<void> {
  const urls: string[] = [];
  if (!muteCheckbox.checked) {
    urls.push(...round.map((question) => audioUrl(question.word.hanzi)));
  }
  if (answerIsWritten()) {
    const characters = new Set<string>();
    for (const question of round) {
      for (const character of question.word.hanzi) {
        characters.add(character);
      }
    }
    urls.push(...[...characters].map(strokesUrl));
  }
  for (let at = 0; at < urls.length; at += PRELOAD_AT_A_TIME) {
    await Promise.all(urls.slice(at, at + PRELOAD_AT_A_TIME).map(warmCache));
  }
}

/** Where a word's recording is served from, carrying whatever has made it stale */
export function audioUrl(hanzi: string): string {
  const version = audioCacheBust.get(hanzi);
  return `/audio/${encodeURIComponent(hanzi)}.mp3${version ? `?v=${version}` : ''}`;
}

export function playAudio(hanzi: string) {
  if (muteCheckbox.checked) {
    return;
  }
  const audio = new Audio(audioUrl(hanzi));
  const linear = audioVolume / 100;
  audio.volume = linear * linear * linear;
  audio.play().catch((err) => console.warn('Audio playback failed:', err));
}

// Make hanzi clickable for audio
export function clickableHanzi(hanzi: string, className: string): string {
  return `<span class="${className} clickable-hanzi" data-hanzi="${hanzi}">${hanzi}</span>`;
}

// Click handler for audio playback on hanzi
document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  if (target.classList.contains('clickable-hanzi')) {
    const hanzi = target.dataset.hanzi;
    if (hanzi) {
      playAudio(hanzi);
    }
  }
});
