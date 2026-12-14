import type {
  PageContextSnapshot,
  PageFieldEntry,
  PageTableRowEntry,
} from "@coridawn/ai";
import type { MentionCandidate } from "@coridawn/ui/components/ai-elements";

const UUID_REGEX =
  /\b[0-9a-f]{8}(?:[-\s][0-9a-f]{4}){3}[-\s][0-9a-f]{12}\b/gi;
const COMPACT_HEX32_REGEX = /\b[0-9a-f]{32}\b/gi;
const SENSITIVE_FIELD_RE =
  /password|passwd|secret|token|api[-_ ]?key|private[-_ ]?key|passphrase|otp/i;

function scrubText(value: string, maxLen: number): string {
  return value
    .replace(UUID_REGEX, "")
    .replace(COMPACT_HEX32_REGEX, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function resolveControlLabel(el: HTMLElement, root: HTMLElement): string {
  const ariaLabel = el.getAttribute("aria-label");
  if (ariaLabel?.trim()) return scrubText(ariaLabel, 60);

  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
      .filter(Boolean);
    if (parts.length > 0) return scrubText(parts.join(" "), 60);
  }

  const id = el.getAttribute("id");
  if (id) {
    try {
      const escaped =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(id)
          : id.replace(/"/g, '\\"');
      const labelEl =
        root.querySelector(`label[for="${escaped}"]`) ??
        document.querySelector(`label[for="${escaped}"]`);
      const text = labelEl?.textContent?.trim();
      if (text) return scrubText(text.replace(/\*+$/, ""), 60);
    } catch {
      // Ignore malformed selector ids
    }
  }

  const parentLabel = el.closest("label");
  if (parentLabel?.textContent?.trim()) {
    return scrubText(parentLabel.textContent.replace(/\*+$/, ""), 60);
  }

  const placeholder = el.getAttribute("placeholder");
  if (placeholder?.trim()) return scrubText(placeholder, 60);

  const name = el.getAttribute("name");
  if (name?.trim()) return scrubText(name, 60);

  return "";
}

function isSensitiveControl(el: HTMLElement, label: string): boolean {
  if (el instanceof HTMLInputElement) {
    const type = (el.type || "").toLowerCase();
    if (type === "password" || type === "hidden" || type === "file")
      return true;
  }
  const autocomplete = (el.getAttribute("autocomplete") || "").toLowerCase();
  if (autocomplete.includes("password")) return true;
  const name = el.getAttribute("name") || "";
  const id = el.getAttribute("id") || "";
  return (
    SENSITIVE_FIELD_RE.test(label) ||
    SENSITIVE_FIELD_RE.test(name) ||
    SENSITIVE_FIELD_RE.test(id)
  );
}

/**
 * Synchronously reads visible `<main>` controls, values, headings, and alerts
 * in < 2 ms right when the user clicks Send so Scout immediately sees unsaved
 * live inputs even before server save or React state propagation.
 */
export function collectLiveDomPageContext(
  base: PageContextSnapshot | null,
): PageContextSnapshot | null {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return base;
  }

  const pathname = base?.pathname || window.location.pathname || "/";
  const query =
    base?.query ||
    (window.location.search ? window.location.search.slice(1) : undefined);
  const rawTitle = base?.pageTitle || scrubText(document.title || "", 80);
  const pageTitle =
    pathname.startsWith("/assistant") || !rawTitle
      ? "Coridawn Scout"
      : rawTitle;
  const moduleName = base?.module || "workspace";

  const mainRoot =
    (document.querySelector("main") as HTMLElement | null) ?? document.body;

  const mergedFields: PageFieldEntry[] = [...(base?.activeFields ?? [])];
  const seenLabels = new Set(mergedFields.map((f) => f.label.toLowerCase()));

  if (mainRoot && mergedFields.length < 24) {
    const controls = mainRoot.querySelectorAll<HTMLElement>(
      "input, textarea, select, [role='combobox']",
    );

    for (const el of controls) {
      if (mergedFields.length >= 24) break;
      const label = resolveControlLabel(el, mainRoot);
      if (!label || isSensitiveControl(el, label)) continue;
      if (seenLabels.has(label.toLowerCase())) continue;

      let value = "";
      if (el instanceof HTMLInputElement) {
        if (el.type === "checkbox" || el.type === "radio") {
          value = el.checked ? "Checked" : "";
        } else {
          value = el.value;
        }
      } else if (el instanceof HTMLTextAreaElement) {
        value = el.value;
      } else if (el instanceof HTMLSelectElement) {
        value = el.selectedOptions[0]?.textContent?.trim() || el.value;
      } else if (el.getAttribute("role") === "combobox") {
        value = el.textContent?.trim() || "";
      }

      const cleaned = scrubText(value, 140);
      if (!cleaned) continue;

      seenLabels.add(label.toLowerCase());
      mergedFields.push({ label, value: cleaned });
    }
  }

  const alerts: string[] = [...(base?.alerts ?? [])];
  const screenHighlights: string[] = [...(base?.screenHighlights ?? [])];

  if (mainRoot) {
    for (const alertEl of mainRoot.querySelectorAll<HTMLElement>(
      "[role='alert'], [data-slot='alert']",
    )) {
      if (alerts.length >= 6) break;
      const txt = scrubText(alertEl.textContent || "", 180);
      if (txt && !alerts.includes(txt)) {
        alerts.push(txt);
      }
    }

    for (const headingEl of mainRoot.querySelectorAll<HTMLElement>("h1, h2")) {
      if (screenHighlights.length >= 6) break;
      const txt = scrubText(headingEl.textContent || "", 140);
      if (txt && !screenHighlights.includes(txt)) {
        screenHighlights.push(txt);
      }
    }
  }

  const visibleTableRows = collectLiveTableRowEntries(mainRoot);

  return {
    pathname,
    ...(query ? { query } : {}),
    pageTitle,
    module: moduleName,
    ...(base?.activeEntity ? { activeEntity: base.activeEntity } : {}),
    ...(base?.visibleSummary ? { visibleSummary: base.visibleSummary } : {}),
    ...(mergedFields.length > 0 ? { activeFields: mergedFields } : {}),
    ...(visibleTableRows.length > 0 ? { visibleTableRows } : {}),
    ...(alerts.length > 0 ? { alerts } : {}),
    ...(screenHighlights.length > 0
      ? { screenHighlights: screenHighlights }
      : {}),
  };
}

function collectLiveTableRowEntries(
  root: HTMLElement | null,
): PageTableRowEntry[] {
  if (!root) return [];
  const tableEl = root.querySelector<HTMLTableElement>("table");
  if (!tableEl) return [];

  const headers = Array.from(
    tableEl.querySelectorAll<HTMLElement>("thead th"),
  ).map((th) => scrubText(th.textContent || "", 40));

  const bodyRows = Array.from(
    tableEl.querySelectorAll<HTMLTableRowElement>("tbody tr"),
  );
  const rows: PageTableRowEntry[] = [];

  for (let i = 0; i < bodyRows.length && rows.length < 15; i++) {
    const tr = bodyRows[i]!;
    if (tr.getAttribute("aria-hidden") === "true") continue;
    const cells = Array.from(tr.querySelectorAll<HTMLElement>("td"));
    if (cells.length === 0) continue;

    const cellValues = cells.map((td) => scrubText(td.textContent || "", 100));
    const nonEmpty = cellValues.filter(Boolean);
    if (nonEmpty.length === 0) continue;

    const label = nonEmpty[0]!;
    const meta = nonEmpty.slice(1, 3).join(" · ") || undefined;
    const cellMap: Record<string, string> = {};
    for (let c = 0; c < cellValues.length && c < 8; c++) {
      const val = cellValues[c];
      if (!val) continue;
      const key = headers[c] || `Col ${c + 1}`;
      cellMap[key] = val;
    }

    rows.push({
      id: `table-row:${i + 1}:${label.toLowerCase().slice(0, 24)}`,
      label,
      ...(meta ? { meta } : {}),
      ...(Object.keys(cellMap).length > 0 ? { cells: cellMap } : {}),
    });
  }

  return rows;
}

/**
 * Extracts visible rows from the active page's table so the user can attach
 * specific records into the Scout `@ Add context` picker.
 */
export function collectLiveDomTableRecords(): MentionCandidate[] {
  if (typeof document === "undefined") return [];
  const mainRoot =
    (document.querySelector("main") as HTMLElement | null) ?? document.body;
  return collectLiveTableRowEntries(mainRoot).map((r) => ({
    kind: "table_row" as const,
    id: r.id,
    label: r.label,
    ...(r.meta ? { meta: r.meta } : {}),
  }));
}
