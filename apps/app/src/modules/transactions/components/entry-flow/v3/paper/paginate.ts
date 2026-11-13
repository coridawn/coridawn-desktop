/**
 * A4 Page Pagination Engine
 * Standard A4 height is 297mm (1123px at 96 DPI).
 *
 * Page 1 has:
 * - PageHeader (~140px)
 * - PartyBlock (~130px)
 * - DetailsGrid (~80px)
 * - LineTable Header (~35px)
 * - LineTable rows (~40px / 10.5mm each)
 * - TotalsStack (~220px)
 * - FooterBlocks (HSN, Notes, Bank, Signature: ~300px)
 *
 * When rows exceed Page 1 capacity, they spill into continuation pages.
 * Continuation pages only have:
 * - Minimal continuation header (~40px: Company name + Invoice # + "Page X of Y")
 * - LineTable header (~35px)
 * - Line rows (~40px each, up to ~18 rows)
 * - And on the final page, TotalsStack + FooterBlocks.
 */

export interface PaginatedPages<T> {
  pages: Array<{
    pageNumber: number;
    totalPages: number;
    isFirst: boolean;
    isLast: boolean;
    items: T[];
    startIndex: number;
  }>;
}

const PAGE_1_ROW_CAPACITY = 8;
const CONTINUATION_ROW_CAPACITY = 16;
const FINAL_PAGE_WITH_FOOTER_MAX_ROWS = 6;

export function paginateLines<T>(items: T[]): PaginatedPages<T> {
  if (items.length <= PAGE_1_ROW_CAPACITY) {
    return {
      pages: [
        {
          pageNumber: 1,
          totalPages: 1,
          isFirst: true,
          isLast: true,
          items,
          startIndex: 0,
        },
      ],
    };
  }

  // Multi-page distribution
  const pages: Array<{
    pageNumber: number;
    totalPages: number;
    isFirst: boolean;
    isLast: boolean;
    items: T[];
    startIndex: number;
  }> = [];

  // Page 1 gets up to PAGE_1_ROW_CAPACITY
  const page1Items = items.slice(0, PAGE_1_ROW_CAPACITY);
  pages.push({
    pageNumber: 1,
    totalPages: 1, // updated below
    isFirst: true,
    isLast: false,
    items: page1Items,
    startIndex: 0,
  });

  let remaining = items.slice(PAGE_1_ROW_CAPACITY);
  let currentIndex = PAGE_1_ROW_CAPACITY;
  let pageNum = 2;

  while (remaining.length > 0) {
    // If this is the last chunk, can it fit the footer?
    if (remaining.length <= FINAL_PAGE_WITH_FOOTER_MAX_ROWS) {
      pages.push({
        pageNumber: pageNum,
        totalPages: 1,
        isFirst: false,
        isLast: true,
        items: remaining,
        startIndex: currentIndex,
      });
      break;
    } else if (remaining.length <= CONTINUATION_ROW_CAPACITY) {
      // It fits on a continuation page, but footer might need another page if too tight
      pages.push({
        pageNumber: pageNum,
        totalPages: 1,
        isFirst: false,
        isLast: true,
        items: remaining,
        startIndex: currentIndex,
      });
      break;
    } else {
      const chunk = remaining.slice(0, CONTINUATION_ROW_CAPACITY);
      pages.push({
        pageNumber: pageNum,
        totalPages: 1,
        isFirst: false,
        isLast: false,
        items: chunk,
        startIndex: currentIndex,
      });
      currentIndex += CONTINUATION_ROW_CAPACITY;
      remaining = remaining.slice(CONTINUATION_ROW_CAPACITY);
      pageNum++;
    }
  }

  // Update totalPages on all pages
  const total = pages.length;
  pages.forEach((p) => {
    p.totalPages = total;
  });

  return { pages };
}
