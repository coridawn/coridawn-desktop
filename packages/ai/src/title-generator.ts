/**
 * Generates concise, Shopify Sidekick-grade conversation titles
 * from the user's initial message.
 */

export function generateConversationTitle(input: string): string {
  const text = (input || "").trim();
  if (!text) return "New conversation";

  const lower = text.toLowerCase();

  // Greetings with no accounting topic
  if (
    /^(hi|hello|hey|namaste|good\s*(morning|afternoon|evening)|munshi|kaise\s*ho)[\s!.,?]*$/i.test(
      lower,
    )
  ) {
    return "Greeting with no topic raised";
  }

  // Model / identity questions
  if (
    /model|who\s*are\s*you|what\s*are\s*you|who\s*made\s*you|powering\s*this/i.test(
      lower,
    )
  ) {
    return "Assistant identity inquiry";
  }

  // Sales / Revenue
  if (/sales|turnover|revenue|top\s*customers|highest\s*sales/i.test(lower)) {
    if (/vs\s*last\s*month|growth|trend/i.test(lower)) {
      return "Sales trend & monthly comparison";
    }
    if (/top\s*customer|debtor/i.test(lower)) {
      return "FY sales & top customers";
    }
    return "Sales & revenue analysis";
  }

  // Receivables / Payables / Aging
  if (
    /who\s*owes|receivable|outstanding|pending\s*payment|debtor|aging|due\s*date/i.test(
      lower,
    )
  ) {
    return "Outstanding receivables & aging";
  }
  if (/payable|creditor|vendor\s*payment|bill\s*pending/i.test(lower)) {
    return "Outstanding payables & vendor dues";
  }

  // Stock / Inventory
  if (
    /stock|inventory|item|reorder|low\s*stock|godown|warehouse/i.test(lower)
  ) {
    if (/low\s*stock|reorder/i.test(lower)) {
      return "Low stock & reorder status";
    }
    return "Stock position & item catalogue";
  }

  // GST / Tax
  if (/gst|gstr|itc|tax|hsn|sac|tds|tcs|eway/i.test(lower)) {
    if (/gstr-?3b|liability/i.test(lower)) {
      return "GSTR-3B tax liability & ITC";
    }
    if (/gstr-?1|filing/i.test(lower)) {
      return "GSTR-1 return & sales verification";
    }
    if (/hsn|sac|rate/i.test(lower)) {
      return "HSN / SAC tax rate lookup";
    }
    return "GST summary & tax schedules";
  }

  // Month-end / Checklist / Plan
  if (
    /month-?end|reconciliation|checklist|audit|close\s*books|period\s*end/i.test(
      lower,
    )
  ) {
    return "Month-end checklist & reconciliation";
  }

  // Voucher / Invoicing / Drafting
  if (
    /draft|invoice|bill|receipt|payment\s*voucher|create\s*(a\s*)?sale/i.test(
      lower,
    )
  ) {
    if (/purchase|bill/i.test(lower)) {
      return "Draft purchase bill entry";
    }
    if (/payment|receipt/i.test(lower)) {
      return "Draft payment / receipt entry";
    }
    return "Draft sales invoice entry";
  }

  // Profit & Loss / Balance Sheet
  if (/profit|loss|p&l|balance\s*sheet|net\s*margin|expense/i.test(lower)) {
    return "Financial statements & P&L review";
  }

  // Bank / Cash
  if (/bank|cash|statement|reconcile\s*bank|chq|cheque/i.test(lower)) {
    return "Bank balance & statement review";
  }

  // General clean title fallback: title case up to 45 chars without trailing punctuation
  const clean = text.replace(/[?!.,;:]+$/, "").replace(/\s+/g, " ");

  if (clean.length <= 45) {
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  const words = clean.split(" ");
  let result = "";
  for (const w of words) {
    if ((result + " " + w).trim().length > 42) break;
    result = (result + " " + w).trim();
  }
  return (result || clean.slice(0, 42)) + "...";
}
