/**
 * Client-Side Error Mapper & Field Highlighter
 *
 * Provides human-readable error messages and 1-click jump/focus helpers for form fields.
 */

export {
  mapRawErrorToHuman,
  mapErrorMessageToHuman,
  sanitizeMessage,
  resolveTargetId,
  type MappedErrorItem,
} from "@indisoftpro/services/errors";
import { type MappedErrorItem } from "@indisoftpro/services/errors";

/**
 * Focuses and scrolls to the DOM element with the given target ID.
 * Works seamlessly with buttons, inputs, selects, and custom triggers.
 */
export function focusErrorTarget(targetId?: string): boolean {
  if (!targetId) return false;
  const el = document.getElementById(targetId);
  if (!el) return false;

  el.scrollIntoView({ behavior: "smooth", block: "center" });

  // If focusable, focus it
  if (typeof el.focus === "function") {
    el.focus();
  }

  // If it's a dropdown trigger or button, open it
  if (
    el.tagName.toLowerCase() === "button" ||
    el.getAttribute("role") === "combobox"
  ) {
    el.click();
  }

  return true;
}

/**
 * Converts a list of MappedErrorItems into a fieldPath -> plainMessage dictionary
 * for instant inline error styling on inputs.
 */
export function buildFieldErrors(
  issues: MappedErrorItem[],
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of issues) {
    if (issue.fieldPath && !map[issue.fieldPath]) {
      map[issue.fieldPath] = issue.plainMessage;
    }
  }
  return map;
}
