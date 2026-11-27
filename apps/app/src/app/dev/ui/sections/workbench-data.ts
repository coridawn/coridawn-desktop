"use client";

import type { HierarchicalOption } from "@indisoftpro/ui/components/ui/hierarchical-combobox";

export interface StockWorkbenchRow {
  id: string;
  sku: string;
  name: string;
  hsn: string;
  group: string;
  gstRate: string;
  unit: string;
  altUnit: string;
  qtyOnHand: number;
  reorderLevel: number;
  rateInr: number;
  stockValueInr: number;
  godown: string;
  batchNo: string;
  expiryDate: string;
  status: "In stock" | "Low stock" | "Out of stock";
}

export interface UnitConversionRow {
  id: string;
  altUnit: string;
  factor: string;
  baseUnit: string;
  barcode: string;
}

export interface ImportReviewRow {
  id: string;
  rowNo: number;
  name: string;
  sku: string;
  hsn: string;
  gstRate: string;
  openingQty: string;
  rateInr: string;
  issue: "duplicate" | "invalid_hsn" | "ok";
  issueText: string;
}

export const STOCK_WORKBENCH_ROWS: StockWorkbenchRow[] = [
  {
    id: "stk-1",
    sku: "SKU-AR-101",
    name: "Brass Diya Gift Box (Set of 4)",
    hsn: "83062990",
    group: "Festive Decor",
    gstRate: "12%",
    unit: "BOX",
    altUnit: "1 BOX = 4 PCS",
    qtyOnHand: 148,
    reorderLevel: 40,
    rateInr: 640,
    stockValueInr: 94720,
    godown: "Bhiwandi Hub",
    batchNo: "B-2611-A",
    expiryDate: "—",
    status: "In stock",
  },
  {
    id: "stk-2",
    sku: "SKU-AR-204",
    name: "Terracotta Chai Kulhad (120 ml)",
    hsn: "69120040",
    group: "Tableware",
    gstRate: "12%",
    unit: "CTN",
    altUnit: "1 CTN = 48 PCS",
    qtyOnHand: 18,
    reorderLevel: 30,
    rateInr: 1120,
    stockValueInr: 20160,
    godown: "Pune Depot",
    batchNo: "T-2610-C",
    expiryDate: "—",
    status: "Low stock",
  },
  {
    id: "stk-3",
    sku: "SKU-AR-309",
    name: "Organic Jaggery Powder (500g Pouch)",
    hsn: "17011490",
    group: "Pantry Staples",
    gstRate: "5%",
    unit: "PCS",
    altUnit: "1 CASE = 24 PCS",
    qtyOnHand: 312,
    reorderLevel: 100,
    rateInr: 145,
    stockValueInr: 45240,
    godown: "Bhiwandi Hub",
    batchNo: "JG-2611",
    expiryDate: "2027-08-31",
    status: "In stock",
  },
  {
    id: "stk-4",
    sku: "SKU-AR-415",
    name: "Cold-Pressed Mustard Oil (1L Tin)",
    hsn: "15149120",
    group: "Edible Oils",
    gstRate: "5%",
    unit: "TIN",
    altUnit: "1 CRATE = 12 TIN",
    qtyOnHand: 0,
    reorderLevel: 25,
    rateInr: 235,
    stockValueInr: 0,
    godown: "Jaipur Godown",
    batchNo: "MO-2609",
    expiryDate: "2027-03-15",
    status: "Out of stock",
  },
  {
    id: "stk-5",
    sku: "SKU-AR-522",
    name: "Handloom Cotton Table Runner (180 cm)",
    hsn: "63025190",
    group: "Home Textiles",
    gstRate: "5%",
    unit: "PCS",
    altUnit: "1 BUNDLE = 10 PCS",
    qtyOnHand: 64,
    reorderLevel: 20,
    rateInr: 490,
    stockValueInr: 31360,
    godown: "Pune Depot",
    batchNo: "HT-2611",
    expiryDate: "—",
    status: "In stock",
  },
];

export const INITIAL_UNIT_CONVERSIONS: UnitConversionRow[] = [
  {
    id: "uc-1",
    altUnit: "BOX",
    factor: "12",
    baseUnit: "PCS",
    barcode: "8904123400112",
  },
  {
    id: "uc-2",
    altUnit: "CTN",
    factor: "144",
    baseUnit: "PCS",
    barcode: "8904123400129",
  },
];

export const INITIAL_IMPORT_REVIEW_ROWS: ImportReviewRow[] = [
  {
    id: "imp-1",
    rowNo: 2,
    name: "Brass Diya Gift Box (Set of 4)",
    sku: "SKU-AR-101",
    hsn: "83062990",
    gstRate: "12",
    openingQty: "24",
    rateInr: "640.00",
    issue: "duplicate",
    issueText: "Matches existing SKU-AR-101",
  },
  {
    id: "imp-2",
    rowNo: 3,
    name: "Kansa Dinner Thali (30 cm)",
    sku: "SKU-AR-608",
    hsn: "7418",
    gstRate: "12",
    openingQty: "15",
    rateInr: "1850.00",
    issue: "invalid_hsn",
    issueText: "HSN should be 6 or 8 digits",
  },
  {
    id: "imp-3",
    rowNo: 4,
    name: "Madhubani Coaster Set (6 pcs)",
    sku: "SKU-AR-609",
    hsn: "44209090",
    gstRate: "12",
    openingQty: "40",
    rateInr: "320.00",
    issue: "ok",
    issueText: "Ready to import",
  },
];

export const STOCK_GROUP_TREE: HierarchicalOption[] = [
  {
    id: "grp-finished",
    label: "Finished Goods",
    description: "Primary retail & wholesale SKUs",
    children: [
      {
        id: "grp-decor",
        label: "Festive Decor",
        description: "Brassware, diyas, gift hampers",
      },
      {
        id: "grp-tableware",
        label: "Tableware & Ceramics",
        description: "Terracotta, kansa, stoneware",
      },
    ],
  },
  {
    id: "grp-fmcg",
    label: "Pantry & Consumables",
    description: "Batch & expiry tracked items",
    children: [
      {
        id: "grp-staples",
        label: "Pantry Staples",
        description: "Jaggery, spices, grains",
      },
      {
        id: "grp-oils",
        label: "Edible Oils",
        description: "Cold-pressed & tin packs",
      },
    ],
  },
];

export const HSN_CHOICES = [
  { value: "83062990", label: "83062990 — Brass & metal ornaments (12%)" },
  { value: "69120040", label: "69120040 — Clay & terracotta tableware (12%)" },
  { value: "17011490", label: "17011490 — Cane jaggery powder (5%)" },
  { value: "15149120", label: "15149120 — Mustard oil, crude/refined (5%)" },
  { value: "63025190", label: "63025190 — Cotton table linen (5%)" },
];
