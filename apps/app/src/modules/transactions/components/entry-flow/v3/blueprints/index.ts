import type { FlowId } from "@indisoftpro/services/transactions/flows";
import type { VoucherBlueprint } from "./types";
import { saleBlueprint } from "./sale";
import { purchaseBlueprint } from "./purchase";
import { saleReturnBlueprint } from "./saleReturn";
import { purchaseReturnBlueprint } from "./purchaseReturn";
import { receiptBlueprint } from "./receipt";
import { paymentBlueprint } from "./payment";
import { contraBlueprint } from "./contra";
import { journalBlueprint } from "./journal";

export * from "./types";
export {
  saleBlueprint,
  purchaseBlueprint,
  saleReturnBlueprint,
  purchaseReturnBlueprint,
  receiptBlueprint,
  paymentBlueprint,
  contraBlueprint,
  journalBlueprint,
};

const BLUEPRINT_REGISTRY: Record<FlowId, VoucherBlueprint> = {
  sale: saleBlueprint,
  purchase: purchaseBlueprint,
  "sale-return": saleReturnBlueprint,
  "purchase-return": purchaseReturnBlueprint,
  "money-in": receiptBlueprint,
  "money-out": paymentBlueprint,
  transfer: contraBlueprint,
  adjustment: journalBlueprint,
};

export function getBlueprint(flowId: FlowId | string): VoucherBlueprint {
  return BLUEPRINT_REGISTRY[flowId as FlowId] ?? saleBlueprint;
}
