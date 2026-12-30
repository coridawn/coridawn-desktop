import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { company } from "./company";
import { account, voucher } from "./kernel";
import { godown, stockItem, unit } from "./inventory";

export const purchaseOrder = pgTable(
  "purchase_order",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    poDate: date("po_date").notNull(),
    expectedDeliveryDate: date("expected_delivery_date"),
    supplierAccountId: uuid("supplier_account_id")
      .notNull()
      .references(() => account.id),
    supplierName: text("supplier_name").notNull(),
    supplierGstin: text("supplier_gstin"),
    placeOfSupply: text("place_of_supply"),
    referenceNo: text("reference_no"),
    deliveryGodownId: uuid("delivery_godown_id").references(() => godown.id),
    paymentTerms: text("payment_terms"),
    notes: text("notes"),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    internalOrderId: uuid("internal_order_id"),
    status: text("status").notNull().default("draft"),
    approvalRequired: boolean("approval_required").notNull().default(false),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at"),
    cancelledBy: text("cancelled_by"),
    cancelledAt: timestamp("cancelled_at"),
    cancelReason: text("cancel_reason"),
    subtotal: numeric("subtotal", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    taxTotal: numeric("tax_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    totalAmount: numeric("total_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    voucherId: uuid("voucher_id").references(() => voucher.id),
    creditDays: integer("credit_days"),
    createdBy: text("created_by").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_purchase_order_company_number_active")
      .on(t.companyId, t.poNumber)
      .where(sql`"status" <> 'cancelled'`),
    index("purchase_order_company_status_date_idx").on(
      t.companyId,
      t.status,
      t.poDate,
    ),
    index("purchase_order_company_supplier_idx").on(
      t.companyId,
      t.supplierAccountId,
    ),
  ],
);

export const purchaseOrderLine = pgTable(
  "purchase_order_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrder.id, { onDelete: "cascade" }),
    lineNo: integer("line_no").notNull(),
    stockItemId: uuid("stock_item_id").references(() => stockItem.id),
    itemName: text("item_name").notNull(),
    hsnSac: text("hsn_sac"),
    unitSymbol: text("unit_symbol"),
    enteredQty: numeric("entered_qty", { precision: 18, scale: 6 }),
    enteredUnitId: uuid("entered_unit_id").references(() => unit.id, {
      onDelete: "set null",
    }),
    enteredUnitSymbol: text("entered_unit_symbol"),
    conversionFactor: numeric("conversion_factor", { precision: 18, scale: 6 })
      .notNull()
      .default("1.000000"),
    baseQty: numeric("base_qty", { precision: 18, scale: 6 }),
    ratePerEnteredUnit: numeric("rate_per_entered_unit", {
      precision: 18,
      scale: 6,
    }),
    orderedQty: numeric("ordered_qty", { precision: 18, scale: 6 }).notNull(),
    receivedQty: numeric("received_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    billedQty: numeric("billed_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    rate: numeric("rate", { precision: 18, scale: 6 }).notNull(),
    discount: numeric("discount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    discountType: text("discount_type"),
    discountValue: numeric("discount_value", { precision: 18, scale: 4 }),
    freeQty: numeric("free_qty", { precision: 18, scale: 4 })
      .notNull()
      .default("0.0000"),
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    taxAmount: numeric("tax_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    lineTotal: numeric("line_total", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    godownId: uuid("godown_id").references(() => godown.id),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    allocationsJson: jsonb("allocations_json"),
    internalOrderId: uuid("internal_order_id"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("purchase_order_line_po_idx").on(
      t.companyId,
      t.purchaseOrderId,
      t.lineNo,
    ),
  ],
);

export const goodsReceiptNote = pgTable(
  "goods_receipt_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    grnNumber: text("grn_number").notNull(),
    grnDate: date("grn_date").notNull(),
    purchaseOrderId: uuid("purchase_order_id").references(
      () => purchaseOrder.id,
    ),
    supplierAccountId: uuid("supplier_account_id")
      .notNull()
      .references(() => account.id),
    supplierName: text("supplier_name").notNull(),
    godownId: uuid("godown_id").references(() => godown.id),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    internalOrderId: uuid("internal_order_id"),
    supplierChallanNo: text("supplier_challan_no"),
    supplierChallanDate: date("supplier_challan_date"),
    ewayBillNo: text("eway_bill_no"),
    vehicleNo: text("vehicle_no"),
    transporterName: text("transporter_name"),
    notes: text("notes"),
    status: text("status").notNull().default("posted"),
    voucherId: uuid("voucher_id").references(() => voucher.id),
    subtotal: numeric("subtotal", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    cancelledBy: text("cancelled_by"),
    cancelledAt: timestamp("cancelled_at"),
    cancelReason: text("cancel_reason"),
    createdBy: text("created_by").notNull(),
    version: integer("version").notNull().default(1),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_grn_company_number_active")
      .on(t.companyId, t.grnNumber)
      .where(sql`"status" <> 'cancelled'`),
    uniqueIndex("uq_grn_company_idempotency")
      .on(t.companyId, t.idempotencyKey)
      .where(sql`"idempotency_key" IS NOT NULL`),
    index("grn_company_status_date_idx").on(t.companyId, t.status, t.grnDate),
    index("grn_company_po_idx").on(t.companyId, t.purchaseOrderId),
    index("grn_company_supplier_idx").on(t.companyId, t.supplierAccountId),
  ],
);

export const grnLine = pgTable(
  "grn_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    grnId: uuid("grn_id")
      .notNull()
      .references(() => goodsReceiptNote.id, { onDelete: "cascade" }),
    purchaseOrderId: uuid("purchase_order_id").references(
      () => purchaseOrder.id,
      { onDelete: "set null" },
    ),
    purchaseOrderLineId: uuid("purchase_order_line_id").references(
      () => purchaseOrderLine.id,
    ),
    lineNo: integer("line_no").notNull(),
    stockItemId: uuid("stock_item_id").references(() => stockItem.id),
    itemName: text("item_name").notNull(),
    unitSymbol: text("unit_symbol"),
    enteredQty: numeric("entered_qty", { precision: 18, scale: 6 }),
    enteredUnitId: uuid("entered_unit_id").references(() => unit.id, {
      onDelete: "set null",
    }),
    enteredUnitSymbol: text("entered_unit_symbol"),
    conversionFactor: numeric("conversion_factor", { precision: 18, scale: 6 })
      .notNull()
      .default("1.000000"),
    baseQty: numeric("base_qty", { precision: 18, scale: 6 }),
    ratePerEnteredUnit: numeric("rate_per_entered_unit", {
      precision: 18,
      scale: 6,
    }),
    godownId: uuid("godown_id").references(() => godown.id),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    allocationsJson: jsonb("allocations_json"),
    internalOrderId: uuid("internal_order_id"),
    receivedQty: numeric("received_qty", { precision: 18, scale: 6 }).notNull(),
    acceptedQty: numeric("accepted_qty", { precision: 18, scale: 6 }).notNull(),
    rejectedQty: numeric("rejected_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    rejectionReason: text("rejection_reason"),
    billedQty: numeric("billed_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    rate: numeric("rate", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    batchName: text("batch_name"),
    serialNumber: text("serial_number"),
    manufacturingDate: date("manufacturing_date"),
    expiryDate: date("expiry_date"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("grn_line_grn_idx").on(t.companyId, t.grnId, t.lineNo)],
);

export const grnPurchaseOrder = pgTable(
  "grn_purchase_order",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    grnId: uuid("grn_id")
      .notNull()
      .references(() => goodsReceiptNote.id, { onDelete: "cascade" }),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrder.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ux_grn_purchase_order_pair").on(
      t.companyId,
      t.grnId,
      t.purchaseOrderId,
    ),
    index("ix_grn_purchase_order_po").on(t.companyId, t.purchaseOrderId),
  ],
);

export const purchaseBillMatch = pgTable(
  "purchase_bill_match",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    purchaseVoucherId: uuid("purchase_voucher_id")
      .notNull()
      .references(() => voucher.id, { onDelete: "cascade" }),
    purchaseOrderId: uuid("purchase_order_id").references(
      () => purchaseOrder.id,
    ),
    purchaseOrderLineId: uuid("purchase_order_line_id").references(
      () => purchaseOrderLine.id,
    ),
    grnId: uuid("grn_id").references(() => goodsReceiptNote.id),
    grnLineId: uuid("grn_line_id").references(() => grnLine.id),
    stockItemId: uuid("stock_item_id").references(() => stockItem.id),
    orderedQty: numeric("ordered_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    receivedQty: numeric("received_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    billedQty: numeric("billed_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    poRate: numeric("po_rate", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    billedRate: numeric("billed_rate", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    qtyVariance: numeric("qty_variance", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    rateVariance: numeric("rate_variance", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    poTaxAmount: numeric("po_tax_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    invoiceTaxAmount: numeric("invoice_tax_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    taxVariance: numeric("tax_variance", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    flagsJson: jsonb("flags_json").notNull().default([]),
    matchStatus: text("match_status").notNull().default("matched"),
    overrideReason: text("override_reason"),
    isReversed: boolean("is_reversed").notNull().default(false),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
    reversedBy: text("reversed_by"),
    reversalVoucherId: uuid("reversal_voucher_id").references(
      () => voucher.id,
      {
        onDelete: "set null",
      },
    ),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("purchase_bill_match_voucher_idx").on(
      t.companyId,
      t.purchaseVoucherId,
    ),
    index("purchase_bill_match_active_idx").on(
      t.companyId,
      t.purchaseVoucherId,
      t.isReversed,
    ),
  ],
);

export const poReleaseStrategy = pgTable(
  "po_release_strategy",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull().default("Default PO Release Strategy"),
    isActive: boolean("is_active").notNull().default(true),
    allowSelfApproval: boolean("allow_self_approval").notNull().default(false),
    activeVersion: integer("active_version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("uq_po_release_strategy_company").on(t.companyId)],
);

export const poReleaseStrategyVersion = pgTable(
  "po_release_strategy_version",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    strategyId: uuid("strategy_id")
      .notNull()
      .references(() => poReleaseStrategy.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    slabsJson: jsonb("slabs_json").notNull(),
    allowSelfApproval: boolean("allow_self_approval").notNull().default(false),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_po_release_strategy_version").on(t.strategyId, t.version),
  ],
);

export const purchaseOrderRevision = pgTable(
  "purchase_order_revision",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrder.id, { onDelete: "cascade" }),
    revisionNo: integer("revision_no").notNull(),
    snapshotJson: jsonb("snapshot_json").notNull(),
    diffJson: jsonb("diff_json").notNull(),
    editedBy: text("edited_by").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("uq_po_revision_no").on(t.purchaseOrderId, t.revisionNo)],
);

export const purchaseOrderApproval = pgTable(
  "purchase_order_approval",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrder.id, { onDelete: "cascade" }),
    strategyVersionId: uuid("strategy_version_id").references(
      () => poReleaseStrategyVersion.id,
    ),
    stepOrder: integer("step_order").notNull(),
    stepLabel: text("step_label").notNull(),
    approverRole: text("approver_role").notNull(),
    status: text("status").notNull().default("pending"),
    actedBy: text("acted_by"),
    actedAt: timestamp("acted_at", { withTimezone: true }),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_po_approval_company_po").on(
      t.companyId,
      t.purchaseOrderId,
      t.stepOrder,
    ),
  ],
);

export const purchaseOrderApprovalEvent = pgTable(
  "purchase_order_approval_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrder.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    stepOrder: integer("step_order"),
    actorUserId: text("actor_user_id").notNull(),
    comment: text("comment"),
    metadataJson: jsonb("metadata_json"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_po_approval_event_company_po").on(
      t.companyId,
      t.purchaseOrderId,
      t.createdAt,
    ),
  ],
);
