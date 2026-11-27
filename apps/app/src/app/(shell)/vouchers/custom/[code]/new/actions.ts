"use server";

import { systemClock } from "@indisoftpro/contracts";
import { EntitlementError, resolvePeriod } from "@indisoftpro/services";
import {
  CustomDocumentTypeNotFoundError,
  CustomDocumentTypeValidationError,
  postCustomDocumentVoucher,
  type PostCustomDocumentVoucherInput,
} from "@indisoftpro/services/custom-document-types";
import { writeGate } from "@/lib/tenant-gate";

export async function postCustomDocumentVoucherAction(
  input: PostCustomDocumentVoucherInput,
): Promise<
  | { ok: true; id: string; voucherNumber: string }
  | { ok: false; error: string; code?: string }
> {
  const gate = await writeGate();
  if (!gate.ok) {
    return { ok: false, error: gate.error, code: gate.code };
  }

  try {
    const scope = {
      ...gate.scope,
      period: resolvePeriod(systemClock, "this_fy"),
    };
    const posted = await postCustomDocumentVoucher(scope, input);
    return { ok: true, id: posted.id, voucherNumber: posted.voucherNumber };
  } catch (err) {
    if (err instanceof EntitlementError) {
      return { ok: false, error: err.message, code: err.code };
    }
    if (
      err instanceof CustomDocumentTypeValidationError ||
      err instanceof CustomDocumentTypeNotFoundError
    ) {
      return { ok: false, error: err.message, code: "VALIDATION_FAILED" };
    }
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to post custom document voucher.",
      code: "POST_FAILED",
    };
  }
}
