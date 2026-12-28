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
import { godown, stockItem, unit } from "./inventory";
import { account, voucher } from "./kernel";

export const salesQuotation = pgTable(
  "sales_quotation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    quotationNumber: text("quotation_number").notNull(),
    customerAccountId: uuid("customer_account_id")
      .notNull()
      .references(() => account.id),
    quoteDate: date("quote_date").notNull(),
    validUntil: date("valid_until").notNull(),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("draft"), // draft | sent | accepted | declined | expired | converted
    placeOfSupply: text("place_of_supply"),
    salesperson: text("salesperson"),
    deliveryGodownId: uuid("delivery_godown_id").references(() => godown.id),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    internalOrderId: uuid("internal_order_id"),
    notes: text("notes"),
    totalAmount: numeric("total_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    convertedOrderId: uuid("converted_order_id"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_sales_quotation_company_number_active")
      .on(t.companyId, t.quotationNumber)
      .where(sql`"status" <> 'cancelled'`),
    index("idx_sales_quotation_company_status").on(t.companyId, t.status),
  ],
);

export const salesQuotationLine = pgTable(
  "sales_quotation_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    quotationId: uuid("quotation_id")
      .notNull()
      .references(() => salesQuotation.id, { onDelete: "cascade" }),
    lineNo: integer("line_no").notNull(),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id),
    description: text("description"),
    hsnCode: text("hsn_code"),
    quantity: numeric("quantity", { precision: 18, scale: 6 }).notNull(),
    unitName: text("unit_name"),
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
    rate: numeric("rate", { precision: 18, scale: 6 }).notNull(),
    discountPct: numeric("discount_pct", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    lineTotal: numeric("line_total", { precision: 18, scale: 2 }).notNull(),
    godownId: uuid("godown_id").references(() => godown.id),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    allocationsJson: jsonb("allocations_json"),
    internalOrderId: uuid("internal_order_id"),
  },
  (t) => [index("idx_sales_quotation_line_qid").on(t.quotationId, t.lineNo)],
);

export const salesOrder = pgTable(
  "sales_order",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    customerAccountId: uuid("customer_account_id")
      .notNull()
      .references(() => account.id),
    quotationId: uuid("quotation_id").references(() => salesQuotation.id, {
      onDelete: "set null",
    }),
    orderDate: date("order_date").notNull(),
    customerPoRef: text("customer_po_ref"),
    expectedDeliveryDate: date("expected_delivery_date"),
    paymentTerms: text("payment_terms"),
    creditDays: integer("credit_days"),
    billingAddress: text("billing_address"),
    shippingAddress: text("shipping_address"),
    placeOfSupply: text("place_of_supply"),
    salesperson: text("salesperson"),
    deliveryGodownId: uuid("delivery_godown_id").references(() => godown.id),
    profitCentreId: uuid("profit_centre_id"),
    costCentreId: uuid("cost_centre_id"),
    internalOrderId: uuid("internal_order_id"),
    status: text("status").notNull().default("draft"), // draft | pending_approval | confirmed | partially_delivered | partially_invoiced | fulfilled | closed | cancelled
    approvalRequired: boolean("approval_required").notNull().default(false),
    currentApprovalStep: integer("current_approval_step").notNull().default(0),
    cancelReason: text("cancel_reason"),
    totalAmount: numeric("total_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    notes: text("notes"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_sales_order_company_number_active")
      .on(t.companyId, t.orderNumber)
      .where(sql`"status" <> 'cancelled'`),
    index("idx_sales_order_company_status").on(t.companyId, t.status),
    index("idx_sales_order_customer").on(t.companyId, t.customerAccountId),
  ],
);

export const salesOrderLine = pgTable(
  "sales_order_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => salesOrder.id, { onDelete: "cascade" }),
    lineNo: integer("line_no").notNull(),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id),
    description: text("description"),
    hsnCode: text("hsn_code"),
    orderedQty: numeric("ordered_qty", { precision: 18, scale: 6 }).notNull(),
    deliveredQty: numeric("delivered_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    invoicedQty: numeric("invoiced_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    returnedQty: numeric("returned_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    reservedQty: numeric("reserved_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    unitName: text("unit_name"),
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
    rate: numeric("rate", { precision: 18, scale: 6 }).notNull(),
    discountPct: numeric("discount_pct", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    lineTotal: numeric("line_total", { precision: 18, scale: 2 }).notNull(),
    deliveryDate: date("delivery_date"),
    godownId: uuid("godown_id").references(() => godown.id),
    profitCentreId: uuid("profit_centre_id"),
    costCentreId: uuid("cost_centre_id"),
    allocationsJson: jsonb("allocations_json"),
    internalOrderId: uuid("internal_order_id"),
  },
  (t) => [index("idx_sales_order_line_oid").on(t.orderId, t.lineNo)],
);

export const salesOrderApproval = pgTable(
  "sales_order_approval",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => salesOrder.id, { onDelete: "cascade" }),
    stepNo: integer("step_no").notNull(),
    approverRole: text("approver_role").notNull(),
    status: text("status").notNull().default("pending"), // pending | approved | rejected
    actedBy: text("acted_by"),
    actedAt: timestamp("acted_at"),
    remarks: text("remarks"),
  },
  (t) => [index("idx_sales_order_approval_oid").on(t.orderId, t.stepNo)],
);

export const stockReservation = pgTable(
  "stock_reservation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    salesOrderId: uuid("sales_order_id")
      .notNull()
      .references(() => salesOrder.id, { onDelete: "cascade" }),
    salesOrderLineId: uuid("sales_order_line_id")
      .notNull()
      .references(() => salesOrderLine.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id),
    godownId: uuid("godown_id").references(() => godown.id),
    reservedQty: numeric("reserved_qty", { precision: 18, scale: 4 }).notNull(),
    releasedQty: numeric("released_qty", { precision: 18, scale: 4 })
      .notNull()
      .default("0.0000"),
    status: text("status").notNull().default("active"), // active | fulfilled | released
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_stock_reservation_item_godown").on(
      t.companyId,
      t.stockItemId,
      t.godownId,
      t.status,
    ),
  ],
);

export const deliveryNote = pgTable(
  "delivery_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    deliveryNumber: text("delivery_number").notNull(),
    customerAccountId: uuid("customer_account_id")
      .notNull()
      .references(() => account.id),
    deliveryDate: date("delivery_date").notNull(),
    godownId: uuid("godown_id").references(() => godown.id),
    salesperson: text("salesperson"),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    internalOrderId: uuid("internal_order_id"),
    transporterName: text("transporter_name"),
    vehicleNo: text("vehicle_no"),
    ewayBillNo: text("eway_bill_no"),
    status: text("status").notNull().default("posted"), // posted | cancelled
    voucherId: uuid("voucher_id").references(() => voucher.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_delivery_note_company_number_active")
      .on(t.companyId, t.deliveryNumber)
      .where(sql`"status" <> 'cancelled'`),
    index("idx_delivery_note_company").on(t.companyId, t.deliveryDate),
  ],
);

export const deliveryNoteLine = pgTable(
  "delivery_note_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    deliveryNoteId: uuid("delivery_note_id")
      .notNull()
      .references(() => deliveryNote.id, { onDelete: "cascade" }),
    salesOrderId: uuid("sales_order_id").references(() => salesOrder.id),
    salesOrderLineId: uuid("sales_order_line_id").references(
      () => salesOrderLine.id,
    ),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id),
    godownId: uuid("godown_id").references(() => godown.id),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    allocationsJson: jsonb("allocations_json"),
    internalOrderId: uuid("internal_order_id"),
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
    quantity: numeric("quantity", { precision: 18, scale: 6 }).notNull(),
    invoicedQty: numeric("invoiced_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    rate: numeric("rate", { precision: 18, scale: 6 }).notNull(),
    batchName: text("batch_name"),
    serialNumber: text("serial_number"),
  },
  (t) => [index("idx_delivery_note_line_dnid").on(t.deliveryNoteId)],
);

export const documentLinks = pgTable(
  "document_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    sourceType: text("source_type").notNull(), // quotation | sales_order | delivery_note | sales_invoice
    sourceId: uuid("source_id").notNull(),
    sourceLineId: uuid("source_line_id"),
    targetType: text("target_type").notNull(), // sales_order | delivery_note | sales_invoice | receipt
    targetId: uuid("target_id").notNull(),
    targetLineId: uuid("target_line_id"),
    quantity: numeric("quantity", { precision: 18, scale: 4 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_document_links_source").on(
      t.companyId,
      t.sourceType,
      t.sourceId,
    ),
    index("idx_document_links_target").on(
      t.companyId,
      t.targetType,
      t.targetId,
    ),
  ],
);
