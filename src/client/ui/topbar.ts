// Dark-mode toggle plus the mute and volume controls.

import { audioVolumeInput, audioVolumeValue, muteCheckbox, themeCheckbox } from './dom.js';
import { restyleWriting } from '../handwriting.js';

export const isDark = localStorage.getItem('theme') === 'dark';

document.body.classList.toggle('dark', isDark);

themeCheckbox.checked = isDark;

themeCheckbox.addEventListener('change', () => {
  document.body.classList.toggle('dark', themeCheckbox.checked);
  localStorage.setItem('theme', themeCheckbox.checked ? 'dark' : 'light');
  // A character on screen was drawn in the colours of the theme being left behind
  restyleWriting();
});

// Load preferences from localStorage
muteCheckbox.checked = localStorage.getItem('audioMuted') === 'true';

muteCheckbox.addEventListener('change', () => {
  localStorage.setItem('audioMuted', String(muteCheckbox.checked));
});

export let audioVolume = (() => {
  const stored = parseInt(localStorage.getItem('audioVolume') ?? '100', 10);
  return Number.isFinite(stored) ? Math.min(100, Math.max(0, stored)) : 100;
})();

audioVolumeInput.value = String(audioVolume);

audioVolumeValue.textContent = `${audioVolume}%`;

audioVolumeInput.addEventListener('input', () => {
  audioVolume = parseInt(audioVolumeInput.value, 10);
  audioVolumeValue.textContent = `${audioVolume}%`;
  localStorage.setItem('audioVolume', String(audioVolume));
  if (muteCheckbox.checked) {
    muteCheckbox.checked = false;
    localStorage.setItem('audioMuted', 'false');
  }
});
