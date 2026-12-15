import type {
  EntityReferenceKind,
  EntityRouteResolver,
} from "@coridawn/ui/components/data-grid/types";

export function createCoridawnEntityResolver(
  hrefFor: (path: string) => string,
): EntityRouteResolver {
  return {
    resolveRecordHref(entity: EntityReferenceKind, id: string) {
      if (!id) return null;
      const safeId = encodeURIComponent(id);
      switch (entity) {
        case "stock_item":
          return hrefFor(`/items/${safeId}`);
        case "party":
          return hrefFor(`/parties/${safeId}`);
        case "voucher":
          return hrefFor(`/vouchers/${safeId}`);
        case "warehouse":
          return hrefFor(`/inventory/warehouses/${safeId}`);
        case "ledger":
          return hrefFor(`/accounting/ledgers/${safeId}`);
        case "cost_centre":
          return hrefFor(`/reports/cc-voucher-register?costCentreId=${safeId}`);
        case "profit_centre":
          return hrefFor(`/reports/pc-breakup?profitCentreId=${safeId}`);
        case "purchase_order":
          return hrefFor(`/purchases/orders/${safeId}`);
        case "gst_return":
          return hrefFor(`/gst`);
        default:
          return null;
      }
    },
    resolveRegisterHref(entity: EntityReferenceKind) {
      switch (entity) {
        case "stock_item":
          return hrefFor("/items");
        case "party":
          return hrefFor("/parties");
        case "voucher":
          return hrefFor("/vouchers");
        case "warehouse":
          return hrefFor("/inventory/warehouses");
        case "ledger":
          return hrefFor("/accounting/ledgers");
        case "cost_centre":
          return hrefFor("/accounting/cost-centres");
        case "profit_centre":
          return hrefFor("/accounting/profit-centres");
        case "purchase_order":
          return hrefFor("/purchases/orders");
        case "gst_return":
          return hrefFor("/gst");
        default:
          return null;
      }
    },
  };
}
