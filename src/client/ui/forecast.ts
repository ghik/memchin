// The forecast popup.

import { getExcludedCategories, getSelectedCategories } from './categories.js';
import {
  forecastAxis,
  forecastChart,
  forecastCloseBtn,
  forecastLegend,
  forecastMoreBtn,
  forecastPopup,
  forecastRange,
  forecastTip,
  forecastTitle,
} from './dom.js';
import { BUCKET_LABELS, MODE_LABELS, MONTH_LABELS, WEEKDAY_LABELS, bucketColour } from './modes.js';
import { withButtonBusy } from './util.js';
import type { PracticeMode } from '../services.js';
import { getForecast } from '../services.js';

/**
 * Six months to open with, then a month at a time on request.
 *
 * Enough to hold the whole schedule: the longest interval is 120 days and its spread can stretch
 * one to 150, so nothing can fall due beyond that, and the opening view cuts nothing off.
 */
export const FORECAST_START = 180;

export const FORECAST_PAGE = 30;

export const FORECAST_MAX = 365;

export let forecastMode: PracticeMode = 'hanzi2pinyin';

export let forecastCharMode = false;

export let forecastDays = FORECAST_START;

export let forecastData: number[][] = [];

export function forecastDate(day: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + day);
  return d;
}

export function forecastDayLabel(day: number): string {
  const d = forecastDate(day);
  return `${d.getDate()} ${MONTH_LABELS[d.getMonth()]}`;
}

/** How far ahead, which is what the axis is measuring; the date is in the hover readout */
export function forecastAhead(day: number): string {
  return day === 0 ? 'today' : `in ${day} day${day === 1 ? '' : 's'}`;
}

export async function openForecast(mode: PracticeMode, charMode: boolean): Promise<void> {
  forecastMode = mode;
  forecastCharMode = charMode;
  forecastDays = FORECAST_START;
  forecastTitle.textContent = `${MODE_LABELS[mode] ?? mode} · ${charMode ? 'characters' : 'words'}`;
  forecastPopup.classList.remove('hidden');
  await loadForecast();
}

export function closeForecast(): void {
  forecastPopup.classList.add('hidden');
  forecastTip.classList.add('hidden');
}

export async function loadForecast(): Promise<void> {
  try {
    const result = await withButtonBusy(forecastMoreBtn, 'Loading…', () =>
      getForecast(
        forecastMode,
        getSelectedCategories(),
        getExcludedCategories(),
        forecastCharMode,
        forecastDays
      )
    );
    if (!result) {
      return;
    }
    forecastData = result.days;
    renderForecast();
  } catch (error) {
    forecastRange.textContent = error instanceof Error ? error.message : 'Could not load it';
  }
}

export function renderForecast(): void {
  const bucketCount = forecastData[0]?.length ?? 0;
  const totals = forecastData.map((byBucket) => byBucket.reduce((a, b) => a + b, 0));
  const busiest = Math.max(1, ...totals);

  forecastLegend.innerHTML = Array.from(
    { length: bucketCount },
    (_, bucket) =>
      `<span class="forecast-key"><span class="forecast-swatch" ` +
      `style="background:${bucketColour(bucket, bucketCount)}"></span>` +
      `${BUCKET_LABELS[bucket] ?? bucket}</span>`
  ).join('');

  forecastChart.innerHTML = forecastData
    .map((byBucket, day) => {
      const segments = byBucket
        .map((count, bucket) =>
          count === 0
            ? ''
            : `<span class="forecast-seg" style="flex:${count} 0 auto;` +
              `background:${bucketColour(bucket, bucketCount)}"></span>`
        )
        .join('');
      // The column is as tall a share of the frame as its day is of the busiest one, and the
      // segments divide that height between them by count — so both readings are to scale
      const height = totals[day] === 0 ? 0 : Math.max(2, (totals[day] / busiest) * 100);
      return (
        `<span class="forecast-col" data-day="${day}">` +
        `<span class="forecast-stack" style="height:${height}%">${segments}</span></span>`
      );
    })
    .join('');

  forecastAxis.innerHTML = forecastData
    .map((_, day) => `<span class="forecast-tick">${day % 7 === 0 ? day : ''}</span>`)
    .join('');

  const total = totals.reduce((a, b) => a + b, 0);
  forecastRange.textContent = `${total} due over ${forecastDays} days, to ${forecastDayLabel(forecastDays - 1)}`;
  forecastMoreBtn.disabled = forecastDays >= FORECAST_MAX;
}

/** The numbers themselves, for the day under the pointer */
export function showForecastTip(col: HTMLElement, e: MouseEvent): void {
  const day = Number(col.dataset.day);
  const byBucket = forecastData[day] ?? [];
  const total = byBucket.reduce((a, b) => a + b, 0);
  const d = forecastDate(day);
  const rows = byBucket
    .map((count, bucket) =>
      count === 0
        ? ''
        : `<span class="forecast-tip-row"><span class="forecast-swatch" ` +
          `style="background:${bucketColour(bucket, byBucket.length)}"></span>` +
          `<span class="forecast-tip-bucket">${BUCKET_LABELS[bucket] ?? bucket}</span>` +
          `<span class="forecast-tip-count">${count}</span></span>`
    )
    .join('');
  forecastTip.innerHTML =
    `<span class="forecast-tip-head">${WEEKDAY_LABELS[d.getDay()]} ${forecastDayLabel(day)} · ` +
    `${forecastAhead(day)} · ${total} due</span>${rows}`;
  forecastTip.classList.remove('hidden');
  const margin = 14;
  const width = forecastTip.offsetWidth;
  const left = Math.min(e.clientX + margin, window.innerWidth - width - margin);
  forecastTip.style.left = `${Math.max(margin, left)}px`;
  forecastTip.style.top = `${Math.min(e.clientY + margin, window.innerHeight - forecastTip.offsetHeight - margin)}px`;
}

forecastChart.addEventListener('mousemove', (e) => {
  const col = (e.target as HTMLElement).closest('.forecast-col') as HTMLElement | null;
  if (col) {
    showForecastTip(col, e);
  } else {
    forecastTip.classList.add('hidden');
  }
});

forecastChart.addEventListener('mouseleave', () => forecastTip.classList.add('hidden'));

forecastMoreBtn.addEventListener('click', () => {
  forecastDays = Math.min(forecastDays + FORECAST_PAGE, FORECAST_MAX);
  void loadForecast();
});

forecastCloseBtn.addEventListener('click', closeForecast);

forecastPopup.addEventListener('click', (e) => {
  if (e.target === forecastPopup) {
    closeForecast();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !forecastPopup.classList.contains('hidden')) {
    closeForecast();
  }
});
