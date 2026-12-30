import Decimal from "decimal.js";
import { z } from "zod";
import {
  DocumentTypeBlueprintSchema,
  type DocumentTypeBlueprint,
} from "@coridawn/kernel/document-type-compiler";

export const CUSTOM_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "currency",
  "date",
  "select",
  "account_picker",
  "party_picker",
  "item_table",
  "gst_block",
  "tds_block",
  "cost_centre",
  "file_upload",
  "computed",
  "checkbox",
  "divider",
] as const;

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const CUSTOM_COL_SPANS = [3, 4, 6, 8, 12] as const;
export type CustomColSpan = (typeof CUSTOM_COL_SPANS)[number];

export const CUSTOM_DOC_CATEGORIES = [
  "sales",
  "purchases",
  "banking",
  "accounting",
  "inventory",
  "internal",
  "memo",
] as const;
export type CustomDocCategory = (typeof CUSTOM_DOC_CATEGORIES)[number];

export const CUSTOM_BASE_VOUCHER_TYPES = [
  "sales",
  "purchase",
  "payment",
  "receipt",
  "journal",
  "contra",
  "credit_note",
  "debit_note",
  "delivery_note",
  "receipt_note",
  "purchase_order",
  "stock_journal",
  "memorandum",
] as const;
export type CustomBaseVoucherType = (typeof CUSTOM_BASE_VOUCHER_TYPES)[number];

export const CustomFieldSchema = z.object({
  id: z.string().min(1).max(64),
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,48}$/, {
      message:
        "Field key must start with a letter and contain lowercase letters, digits, or underscores.",
    }),
  label: z.string().trim().min(1).max(80),
  type: z.enum(CUSTOM_FIELD_TYPES),
  colSpan: z.union([
    z.literal(3),
    z.literal(4),
    z.literal(6),
    z.literal(8),
    z.literal(12),
  ]),
  required: z.boolean().default(false),
  placeholder: z.string().max(120).optional(),
  helpText: z.string().max(200).optional(),
  defaultValue: z.string().max(200).optional(),
  options: z.array(z.string().trim().min(1).max(80)).optional(),
  order: z.number().int().min(0),
  formula: z.string().max(300).optional(),
  visibilityExpr: z.string().max(240).optional(),
  audience: z.enum(["both", "founder", "ca_pro"]).optional(),
});

export type CustomFieldDef = z.infer<typeof CustomFieldSchema>;

export const CustomDocumentLayoutSchema = z.object({
  columns: z.literal(12).default(12),
  fields: z.array(CustomFieldSchema).max(40),
});

export type CustomDocumentLayout = z.infer<typeof CustomDocumentLayoutSchema>;

export const CustomPostingRulesSchema = z.object({
  mode: z.enum(["double_entry", "memo"]).default("double_entry"),
  defaultDebitAccountId: z.string().uuid().nullable().default(null),
  defaultCreditAccountId: z.string().uuid().nullable().default(null),
  amountFieldKey: z.string().trim().min(1).default("amount"),
  narrationFieldKey: z.string().trim().nullable().optional(),
  allowAccountOverride: z.boolean().default(true),
});

export type CustomPostingRules = z.infer<typeof CustomPostingRulesSchema>;

export const CreateCustomDocumentTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/, {
      message:
        "Code must be 3-50 lowercase letters, numbers, or hyphens (e.g. petty-cash-voucher).",
    }),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(280).nullable().optional(),
  category: z.enum(CUSTOM_DOC_CATEGORIES).default("accounting"),
  baseVoucherType: z.enum(CUSTOM_BASE_VOUCHER_TYPES).default("journal"),
  prefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/, {
      message: "Prefix must be 2-10 uppercase alphanumeric characters.",
    }),
  numberingFormat: z.string().trim().min(3).max(40).default("{PREFIX}-{SEQ:4}"),
  iconName: z.string().trim().min(1).max(40).default("file-text"),
  layoutJson: CustomDocumentLayoutSchema,
  postingRulesJson: CustomPostingRulesSchema,
  blueprintJson: DocumentTypeBlueprintSchema.nullable().optional(),
  postingGraphJson: z
    .object({
      nodes: z.array(z.unknown()),
      edges: z.array(z.unknown()),
    })
    .nullable()
    .optional(),
  schemaVersion: z.number().int().min(1).optional(),
  aiGenerated: z.boolean().optional(),
  sourceTemplateCode: z.string().trim().max(64).nullable().optional(),
  status: z.enum(["draft", "active", "archived"]).default("active"),
});

export type CreateCustomDocumentTypeInput = z.infer<
  typeof CreateCustomDocumentTypeSchema
>;

export const UpdateCustomDocumentTypeSchema =
  CreateCustomDocumentTypeSchema.partial();

export type UpdateCustomDocumentTypeInput = z.infer<
  typeof UpdateCustomDocumentTypeSchema
>;

export interface CustomDocumentTypeRecord {
  id: string;
  companyId: string;
  code: string;
  name: string;
  description: string | null;
  category: CustomDocCategory;
  baseVoucherType: CustomBaseVoucherType;
  prefix: string;
  numberingFormat: string;
  iconName: string;
  layoutJson: CustomDocumentLayout;
  postingRulesJson: CustomPostingRules;
  blueprintJson?: DocumentTypeBlueprint | null;
  postingGraphJson?: { nodes: unknown[]; edges: unknown[] } | null;
  isSystem?: boolean;
  schemaVersion?: number;
  aiGenerated?: boolean;
  sourceTemplateCode?: string | null;
  status: "draft" | "active" | "archived";
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomDocStarterTemplate {
  id: string;
  name: string;
  code: string;
  prefix: string;
  description: string;
  category: CustomDocCategory;
  baseVoucherType: CustomBaseVoucherType;
  layoutJson: CustomDocumentLayout;
  postingRulesJson: CustomPostingRules;
}

export const STARTER_TEMPLATES: readonly CustomDocStarterTemplate[] = [
  {
    id: "petty-cash-voucher",
    name: "Petty Cash Voucher",
    code: "petty-cash-voucher",
    prefix: "PCV",
    description:
      "Track small cash disbursements with payee, purpose, receipt ref, and approver.",
    category: "accounting",
    baseVoucherType: "payment",
    layoutJson: {
      columns: 12,
      fields: [
        {
          id: "fld-pcv-payee",
          key: "payee_name",
          label: "Payee / Handed To",
          type: "text",
          colSpan: 6,
          required: true,
          placeholder: "Staff or vendor name",
          order: 0,
        },
        {
          id: "fld-pcv-purpose",
          key: "expense_purpose",
          label: "Expense Purpose",
          type: "select",
          colSpan: 6,
          required: true,
          options: [
            "Conveyance",
            "Tea & Refreshments",
            "Courier & Postage",
            "Stationery",
            "Repairs",
            "Other",
          ],
          order: 1,
        },
        {
          id: "fld-pcv-amount",
          key: "amount",
          label: "Cash Amount (₹)",
          type: "currency",
          colSpan: 6,
          required: true,
          placeholder: "0.00",
          order: 2,
        },
        {
          id: "fld-pcv-receipt",
          key: "receipt_ref",
          label: "Slip / Bill Reference",
          type: "text",
          colSpan: 6,
          required: false,
          placeholder: "Optional slip number",
          order: 3,
        },
        {
          id: "fld-pcv-approved",
          key: "approved_by",
          label: "Approved By",
          type: "text",
          colSpan: 6,
          required: false,
          placeholder: "Manager name",
          order: 4,
        },
        {
          id: "fld-pcv-remarks",
          key: "remarks",
          label: "Remarks",
          type: "textarea",
          colSpan: 12,
          required: false,
          placeholder: "Additional notes or justification",
          order: 5,
        },
      ],
    },
    postingRulesJson: {
      mode: "double_entry",
      defaultDebitAccountId: null,
      defaultCreditAccountId: null,
      amountFieldKey: "amount",
      narrationFieldKey: "remarks",
      allowAccountOverride: true,
    },
  },
  {
    id: "employee-reimbursement",
    name: "Employee Reimbursement",
    code: "employee-reimbursement",
    prefix: "REIMB",
    description:
      "Record staff travel and out-of-pocket expense claims for reimbursement.",
    category: "accounting",
    baseVoucherType: "journal",
    layoutJson: {
      columns: 12,
      fields: [
        {
          id: "fld-reimb-emp",
          key: "employee_name",
          label: "Employee Name",
          type: "text",
          colSpan: 6,
          required: true,
          order: 0,
        },
        {
          id: "fld-reimb-date",
          key: "claim_date",
          label: "Expense Date",
          type: "date",
          colSpan: 6,
          required: true,
          order: 1,
        },
        {
          id: "fld-reimb-amount",
          key: "amount",
          label: "Claim Amount (₹)",
          type: "currency",
          colSpan: 6,
          required: true,
          order: 2,
        },
        {
          id: "fld-reimb-mode",
          key: "claim_category",
          label: "Claim Category",
          type: "select",
          colSpan: 6,
          required: true,
          options: ["Travel", "Lodging", "Meals", "Client Meeting", "Other"],
          order: 3,
        },
        {
          id: "fld-reimb-notes",
          key: "claim_notes",
          label: "Details",
          type: "textarea",
          colSpan: 12,
          required: false,
          order: 4,
        },
      ],
    },
    postingRulesJson: {
      mode: "double_entry",
      defaultDebitAccountId: null,
      defaultCreditAccountId: null,
      amountFieldKey: "amount",
      narrationFieldKey: "claim_notes",
      allowAccountOverride: true,
    },
  },
  {
    id: "internal-material-issue",
    name: "Internal Material Issue",
    code: "internal-material-issue",
    prefix: "IMI",
    description:
      "Log internal departmental issuance and cost allocation vouchers.",
    category: "inventory",
    baseVoucherType: "journal",
    layoutJson: {
      columns: 12,
      fields: [
        {
          id: "fld-imi-dept",
          key: "department_name",
          label: "Requesting Department",
          type: "text",
          colSpan: 6,
          required: true,
          order: 0,
        },
        {
          id: "fld-imi-req",
          key: "requisition_no",
          label: "Requisition #",
          type: "text",
          colSpan: 6,
          required: false,
          order: 1,
        },
        {
          id: "fld-imi-amount",
          key: "amount",
          label: "Issue Value (₹)",
          type: "currency",
          colSpan: 6,
          required: true,
          order: 2,
        },
        {
          id: "fld-imi-notes",
          key: "issue_notes",
          label: "Material Notes",
          type: "textarea",
          colSpan: 12,
          required: false,
          order: 3,
        },
      ],
    },
    postingRulesJson: {
      mode: "double_entry",
      defaultDebitAccountId: null,
      defaultCreditAccountId: null,
      amountFieldKey: "amount",
      narrationFieldKey: "issue_notes",
      allowAccountOverride: true,
    },
  },
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/**
 * Pure runtime validator for `customFieldsJson` keyed by `layout.fields[].key`.
 */
export function buildCustomFieldValuesValidator(
  layout: CustomDocumentLayout,
): z.ZodType<Record<string, unknown>> {
  const shape: Record<string, z.ZodTypeAny> = {};

  for (const field of layout.fields) {
    if (field.type === "divider" || field.type === "computed") continue;

    let fieldSchema: z.ZodTypeAny;
    if (field.type === "item_table") {
      fieldSchema = z.array(z.record(z.string(), z.unknown())).optional();
    } else if (field.type === "gst_block" || field.type === "tds_block") {
      fieldSchema = z
        .union([z.record(z.string(), z.unknown()), z.string()])
        .optional();
    } else if (field.type === "checkbox") {
      fieldSchema = z.boolean().optional();
    } else if (field.type === "currency" || field.type === "number") {
      fieldSchema = z
        .union([z.string(), z.number()])
        .optional()
        .superRefine((val, ctx) => {
          const str =
            val === undefined || val === null ? "" : String(val).trim();
          if (!str) {
            if (field.required) {
              ctx.addIssue({
                code: "custom",
                message: `${field.label} is required.`,
              });
            }
            return;
          }
          if (!DECIMAL_RE.test(str)) {
            ctx.addIssue({
              code: "custom",
              message: `${field.label} must be a valid number.`,
            });
            return;
          }
          const d = new Decimal(str);
          if (!d.isFinite() || (field.type === "currency" && d.lt(0))) {
            ctx.addIssue({
              code: "custom",
              message: `${field.label} cannot be negative.`,
            });
          }
        });
    } else if (field.type === "date") {
      fieldSchema = z
        .string()
        .optional()
        .superRefine((val, ctx) => {
          const str = (val ?? "").trim();
          if (!str) {
            if (field.required) {
              ctx.addIssue({
                code: "custom",
                message: `${field.label} is required.`,
              });
            }
            return;
          }
          if (!ISO_DATE_RE.test(str)) {
            ctx.addIssue({
              code: "custom",
              message: `${field.label} must be a valid YYYY-MM-DD date.`,
            });
          }
        });
    } else if (
      field.type === "select" &&
      field.options &&
      field.options.length > 0
    ) {
      const allowed = new Set(field.options);
      fieldSchema = z
        .string()
        .optional()
        .superRefine((val, ctx) => {
          const str = (val ?? "").trim();
          if (!str) {
            if (field.required) {
              ctx.addIssue({
                code: "custom",
                message: `${field.label} is required.`,
              });
            }
            return;
          }
          if (!allowed.has(str)) {
            ctx.addIssue({
              code: "custom",
              message: `${field.label} must be one of the configured options.`,
            });
          }
        });
    } else {
      fieldSchema = z
        .string()
        .optional()
        .superRefine((val, ctx) => {
          const str = (val ?? "").trim();
          if (field.required && !str) {
            ctx.addIssue({
              code: "custom",
              message: `${field.label} is required.`,
            });
          }
        });
    }

    shape[field.key] = fieldSchema;
  }

  return z.object(shape).passthrough();
}

export function slugifyDocumentCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export * from "./system-catalog";
