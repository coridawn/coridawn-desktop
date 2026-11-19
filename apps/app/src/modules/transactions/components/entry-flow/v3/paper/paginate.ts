/**
 * A4 Page Pagination Engine
 * Standard A4 height is 297mm (1123px at 96 DPI).
 *
 * Single Page capacity (with Header + Party + Details + Totals + Footer):
 * - Max 5 line items.
 *
 * Multi-page capacity:
 * - Page 1 (Header + Party + Details + Items): Max 8 items.
 * - Continuation Pages (Minimal header + Items only): Max 16 items.
 * - Final Page (Minimal header + Items + Totals + Footer): Max 5 items.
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

const SINGLE_PAGE_ROW_CAPACITY = 5;
const MULTI_PAGE_1_ROW_CAPACITY = 8;
const CONTINUATION_ROW_CAPACITY = 16;
const FINAL_PAGE_WITH_FOOTER_MAX_ROWS = 5;

export function paginateLines<T>(items: T[]): PaginatedPages<T> {
  if (items.length <= SINGLE_PAGE_ROW_CAPACITY) {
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

  // Page 1 gets up to MULTI_PAGE_1_ROW_CAPACITY
  const page1Count = Math.min(items.length, MULTI_PAGE_1_ROW_CAPACITY);
  const page1Items = items.slice(0, page1Count);
  pages.push({
    pageNumber: 1,
    totalPages: 1,
    isFirst: true,
    isLast: false,
    items: page1Items,
    startIndex: 0,
  });

  let remaining = items.slice(page1Count);
  let currentIndex = page1Count;
  let pageNum = 2;

  while (remaining.length > 0) {
    // Can remaining items fit on the final page together with the footer?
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
    }

    // Otherwise, we take a continuation page of items.
    let take = CONTINUATION_ROW_CAPACITY;
    if (
      remaining.length <=
      CONTINUATION_ROW_CAPACITY + FINAL_PAGE_WITH_FOOTER_MAX_ROWS
    ) {
      take = Math.min(
        CONTINUATION_ROW_CAPACITY,
        remaining.length - FINAL_PAGE_WITH_FOOTER_MAX_ROWS,
      );
    }

    const chunk = remaining.slice(0, take);
    pages.push({
      pageNumber: pageNum,
      totalPages: 1,
      isFirst: false,
      isLast: false,
      items: chunk,
      startIndex: currentIndex,
    });
    currentIndex += take;
    remaining = remaining.slice(take);
    pageNum++;
  }

  // If remaining is 0 but we haven't created a last page with footer, create one
  if (!pages.some((p) => p.isLast)) {
    pages.push({
      pageNumber: pageNum,
      totalPages: 1,
      isFirst: false,
      isLast: true,
      items: [],
      startIndex: currentIndex,
    });
  }

  // Update totalPages on all pages
  const total = pages.length;
  pages.forEach((p) => {
    p.totalPages = total;
  });

  return { pages };
}
