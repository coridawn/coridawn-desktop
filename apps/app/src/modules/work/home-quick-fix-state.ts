import type {
  HomeQuickFixSummaryDto,
  QuickFixItemDto,
  QuickFixRecordGroup,
} from "@coridawn/services/quick-fix";

export interface UndoQuickFixEntry {
  group: QuickFixRecordGroup;
  recordId: string;
  recordTitle: string;
  appliedFields: string[];
  undoPatch: Record<string, unknown>;
  /** Snapshot of the removed/updated item so Undo immediately restores it cleanly. */
  previousItem: QuickFixItemDto;
}

/**
 * Optimistically removes or updates a resolved Quick-Fix item from the Home card summary
 * as soon as all or some of its missing fields are completed.
 */
export function resolveQuickFixItemInSummary(
  summary: HomeQuickFixSummaryDto,
  group: QuickFixRecordGroup,
  recordId: string,
  appliedFields: string[],
): HomeQuickFixSummaryDto {
  const appliedSet = new Set(appliedFields);
  let totalRecordsNeedingAttention = 0;
  let totalMissingFields = 0;

  const groups = summary.groups
    .map((bucket) => {
      if (bucket.group !== group) {
        totalRecordsNeedingAttention += bucket.count;
        totalMissingFields += bucket.items.reduce(
          (acc, it) => acc + it.missingFields.length,
          0,
        );
        return bucket;
      }

      const nextItems: QuickFixItemDto[] = [];
      let removedDelta = 0;
      for (const item of bucket.items) {
        if (item.recordId !== recordId) {
          nextItems.push(item);
          continue;
        }
        const remainingMissing = item.missingFields.filter(
          (f) => !appliedSet.has(f.field),
        );
        if (remainingMissing.length === 0) {
          removedDelta += 1;
        } else {
          const nextSuggestion = item.suggestion
            ? (() => {
                const nextFields: Record<string, string | number | null> = {};
                for (const [k, v] of Object.entries(item.suggestion.fields)) {
                  if (!appliedSet.has(k)) nextFields[k] = v;
                }
                return Object.keys(nextFields).length > 0
                  ? { ...item.suggestion, fields: nextFields }
                  : null;
              })()
            : null;
          nextItems.push({
            ...item,
            missingFields: remainingMissing,
            suggestion: nextSuggestion,
          });
        }
      }

      const nextCount = Math.max(0, bucket.count - removedDelta);
      totalRecordsNeedingAttention += nextCount;
      totalMissingFields += nextItems.reduce(
        (acc, it) => acc + it.missingFields.length,
        0,
      );

      return {
        ...bucket,
        count: nextCount,
        items: nextItems,
      };
    })
    .filter((b) => b.count > 0 && b.items.length > 0);

  return {
    totalRecordsNeedingAttention,
    totalMissingFields,
    groups,
  };
}

/**
 * Restores a previously resolved item when the user clicks 1-click Undo.
 */
export function restoreQuickFixItemInSummary(
  summary: HomeQuickFixSummaryDto,
  previousItem: QuickFixItemDto,
): HomeQuickFixSummaryDto {
  const existingGroup = summary.groups.find(
    (g) => g.group === previousItem.group,
  );
  if (existingGroup) {
    const groups = summary.groups.map((bucket) => {
      if (bucket.group !== previousItem.group) return bucket;
      const alreadyPresent = bucket.items.some(
        (i) => i.recordId === previousItem.recordId,
      );
      const nextItems = alreadyPresent
        ? bucket.items.map((i) =>
            i.recordId === previousItem.recordId ? previousItem : i,
          )
        : [previousItem, ...bucket.items];
      return {
        ...bucket,
        count: alreadyPresent ? bucket.count : bucket.count + 1,
        items: nextItems,
      };
    });
    return {
      totalRecordsNeedingAttention: groups.reduce((acc, g) => acc + g.count, 0),
      totalMissingFields: groups.reduce(
        (acc, g) =>
          acc + g.items.reduce((s, it) => s + it.missingFields.length, 0),
        0,
      ),
      groups,
    };
  }

  const labelByGroup: Record<
    QuickFixRecordGroup,
    { label: string; description: string }
  > = {
    company: {
      label: "Business profile",
      description:
        "Your company GSTIN, home state, and contact details on bills.",
    },
    party: {
      label: "Customers & Suppliers",
      description:
        "GSTIN, state, phone, email, and payment terms for reminders.",
    },
    item: {
      label: "Items & Services",
      description:
        "HSN/SAC codes, GST slabs, reorder alerts, and selling rates.",
    },
    voucher: {
      label: "Draft vouchers",
      description:
        "Optional references and Place of Supply on unposted drafts.",
    },
  };

  const meta = labelByGroup[previousItem.group];
  const groups = [
    ...summary.groups,
    {
      group: previousItem.group,
      label: meta.label,
      description: meta.description,
      count: 1,
      items: [previousItem],
    },
  ];
  return {
    totalRecordsNeedingAttention: groups.reduce((acc, g) => acc + g.count, 0),
    totalMissingFields: groups.reduce(
      (acc, g) =>
        acc + g.items.reduce((s, it) => s + it.missingFields.length, 0),
      0,
    ),
    groups,
  };
}
