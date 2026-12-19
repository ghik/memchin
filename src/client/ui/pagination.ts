// Shared pagination controls and the page-size owner.

// Pagination helpers shared by preview/browse
export function paginationHtml(offset: number, count: number, total: number): string {
  const pageStart = offset + 1;
  const pageEnd = offset + count;
  const hasPrev = offset > 0;
  const hasNext = pageEnd < total;
  const pageSizeOpts = PAGE_SIZE_OPTIONS.map(
    (n) => `<option value="${n}"${n === pageSize ? ' selected' : ''}>${n} per page</option>`
  ).join('');
  return (
    `<div class="preview-pagination">` +
    `<button class="pagination-prev secondary-btn" ${hasPrev ? '' : 'disabled'}>Prev</button>` +
    `<span class="preview-page-info">${pageStart}–${pageEnd} of ${total}</span>` +
    `<button class="pagination-next secondary-btn" ${hasNext ? '' : 'disabled'}>Next</button>` +
    `<select class="page-size-select">${pageSizeOpts}</select>` +
    `</div>`
  );
}

export function bindPagination(
  section: Element,
  onPrev: () => void,
  onNext: () => void,
  onPageSize: (size: number) => void
): void {
  section
    .querySelectorAll('.pagination-prev')
    .forEach((b) => b.addEventListener('click', () => onPrev()));
  section
    .querySelectorAll('.pagination-next')
    .forEach((b) => b.addEventListener('click', () => onNext()));
  section.querySelectorAll('.page-size-select').forEach((sel) => {
    sel.addEventListener('change', () =>
      onPageSize(parseInt((sel as HTMLSelectElement).value, 10))
    );
  });
}

// Preview new words
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

export let pageSize: number = (() => {
  const stored = parseInt(localStorage.getItem('pageSize') ?? '20', 10);
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(stored) ? stored : 20;
})();

export function setPageSize(size: number): void {
  pageSize = size;
}
