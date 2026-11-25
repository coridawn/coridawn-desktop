import type { MappableEntityType } from "./field-mapper";

const GODOWN_TYPES = [
  "standard",
  "sub_godown_group",
  "third_party_with_us",
  "our_stock_with_third_party",
  "in_transit",
  "damaged_quarantine",
] as const;

const TAX_CALCULATION_TYPES = ["on_value", "on_item_rate_slab"] as const;

const ITEM_GST_APPLICABILITY = [
  "applicable",
  "exempt",
  "nil_rated",
  "non_gst",
  "not_applicable",
] as const;

const ITEM_ITC_ELIGIBILITY = [
  "eligible",
  "ineligible_17_5",
  "exempt_supply",
] as const;

const VALUATION_METHODS = [
  "weighted_average",
  "fifo",
  "lifo",
  "std_cost",
] as const;

const OFFICIAL_GST_UQC_LABELS: readonly string[] = [
  "BAG-BAGS", "BAL-BALE", "BDL-BUNDLES", "BKL-BUCKLES", "BOU-BILLION OF UNITS",
  "BOX-BOX", "BTL-BOTTLES", "BUN-BUNCHES", "CAN-CANS", "CBM-CUBIC METERS",
  "CCM-CUBIC CENTIMETERS", "CMS-CENTIMETERS", "CTN-CARTONS", "DOZ-DOZENS",
  "DRM-DRUMS", "GGK-GREAT GROSS", "GMS-GRAMMES", "GRS-GROSS", "GYD-GROSS YARDS",
  "KGS-KILOGRAMS", "KLR-KILOLITRE", "KME-KILOMETRE", "LTR-LITRES", "MLT-MILILITRE",
  "MTR-METERS", "MTS-METRIC TON", "NOS-NUMBERS", "OTH-OTHERS", "PAC-PACKS",
  "PCS-PIECES", "PRS-PAIRS", "QTL-QUINTAL", "ROL-ROLLS", "SET-SETS",
  "SQF-SQUARE FEET", "SQM-SQUARE METERS", "SQY-SQUARE YARDS", "TBS-TABLETS",
  "TGM-TEN GROSS", "THD-THOUSANDS", "TON-TONNES", "TUB-TUBES",
  "UGS-US GALLONS", "UNT-UNITS", "YDS-YARDS",
];

export type TemplateDepth = "basic" | "advanced";
export type ColumnTier = "required" | "recommended" | "optional";

export type TemplateLookupKey =
  | "uqc"
  | "godownTypes"
  | "states"
  | "stateCodes"
  | "yesNo"
  | "taxability"
  | "gstRates"
  | "calcTypes"
  | "itcEligibility"
  | "valuationMethods"
  | "unitTypes"
  | "accountNatures"
  | "drCr"
  | "itemTypes"
  | "voucherTypes"
  | "partyTypes"
  | "registrationTypes"
  | "companyGroups"
  | "companyUnits"
  | "companyGodowns"
  | "companyCategories"
  | "companyAccountGroups"
  | "companyLedgers"
  | "companyCostCentres"
  | "companyProfitCentres";

export interface MasterColumnSpec {
  key: string;
  header: string;
  tier: ColumnTier;
  formatHint: string;
  ruleDescription: string;
  width: number;
  lookupKey?: TemplateLookupKey;
}

export interface MasterTemplateSpec {
  entityType: MappableEntityType;
  dependencyOrder: number;
  category: "inventory_foundation" | "accounting_foundation" | "catalog_pricing" | "balances_vouchers";
  titleEn: string;
  titleHi: string;
  descriptionEn: string;
  descriptionHi: string;
  sheetTitle: string;
  supportsDepth: boolean;
  basicColumns: MasterColumnSpec[];
  advancedColumns: MasterColumnSpec[];
  basicSamples: string[][];
  advancedSamples: string[][];
  generalRules: string[];
}

export const STANDARD_INDIAN_STATES_AND_CODES = [
  "01-Jammu & Kashmir",
  "02-Himachal Pradesh",
  "03-Punjab",
  "04-Chandigarh",
  "05-Uttarakhand",
  "06-Haryana",
  "07-Delhi",
  "08-Rajasthan",
  "09-Uttar Pradesh",
  "10-Bihar",
  "11-Sikkim",
  "12-Arunachal Pradesh",
  "13-Nagaland",
  "14-Manipur",
  "15-Mizoram",
  "16-Tripura",
  "17-Meghalaya",
  "18-Assam",
  "19-West Bengal",
  "20-Jharkhand",
  "21-Odisha",
  "22-Chhattisgarh",
  "23-Madhya Pradesh",
  "24-Gujarat",
  "26-Dadra & Nagar Haveli and Daman & Diu",
  "27-Maharashtra",
  "29-Karnataka",
  "30-Goa",
  "31-Lakshadweep",
  "32-Kerala",
  "33-Tamil Nadu",
  "34-Puducherry",
  "35-Andaman & Nicobar Islands",
  "36-Telangana",
  "37-Andhra Pradesh",
  "38-Ladakh",
] as const;

export const STATIC_LOOKUP_LISTS: Record<
  Exclude<
    TemplateLookupKey,
    | "companyGroups"
    | "companyUnits"
    | "companyGodowns"
    | "companyCategories"
    | "companyAccountGroups"
    | "companyLedgers"
    | "companyCostCentres"
    | "companyProfitCentres"
  >,
  readonly string[]
> = {
  uqc: OFFICIAL_GST_UQC_LABELS,
  godownTypes: [...GODOWN_TYPES],
  states: [
    "Maharashtra",
    "Karnataka",
    "Gujarat",
    "Delhi",
    "Tamil Nadu",
    "Telangana",
    "Uttar Pradesh",
    "West Bengal",
    "Rajasthan",
    "Haryana",
    "Madhya Pradesh",
    "Kerala",
    "Punjab",
    "Andhra Pradesh",
    "Bihar",
    "Odisha",
    "Assam",
    "Jharkhand",
    "Chhattisgarh",
    "Goa",
  ],
  stateCodes: STANDARD_INDIAN_STATES_AND_CODES.map((s) => s.slice(0, 2)),
  yesNo: ["Yes", "No"],
  taxability: [...ITEM_GST_APPLICABILITY],
  gstRates: ["0", "5", "12", "18", "28", "40"],
  calcTypes: [...TAX_CALCULATION_TYPES],
  itcEligibility: [...ITEM_ITC_ELIGIBILITY],
  valuationMethods: [...VALUATION_METHODS],
  unitTypes: ["simple", "compound"],
  accountNatures: ["asset", "liability", "income", "expense", "equity"],
  drCr: ["Dr", "Cr"],
  itemTypes: ["stock", "service"],
  voucherTypes: [
    "sales",
    "purchases",
    "receipt",
    "payment",
    "journal",
    "contra",
    "credit_note",
    "debit_note",
  ],
  partyTypes: ["customer", "vendor", "both"],
  registrationTypes: [
    "regular",
    "composition",
    "unregistered",
    "consumer",
    "overseas",
    "sez",
  ],
};

function col(
  key: string,
  header: string,
  tier: ColumnTier,
  formatHint: string,
  ruleDescription: string,
  width = 22,
  lookupKey?: TemplateLookupKey,
): MasterColumnSpec {
  return {
    key,
    header: tier === "required" ? `${header} *` : header,
    tier,
    formatHint: `↳ ${tier === "required" ? "Required" : tier === "recommended" ? "Recommended" : "Optional"} · ${formatHint}`,
    ruleDescription,
    width,
    lookupKey,
  };
}

export const MASTER_IMPORT_CATALOG: Record<
  MappableEntityType,
  MasterTemplateSpec
> = {
  units: {
    entityType: "units",
    dependencyOrder: 1,
    category: "inventory_foundation",
    titleEn: "Units of Measurement",
    titleHi: "मापन की इकाइयाँ (Units)",
    descriptionEn:
      "Simple units with official GST UQC codes and compound conversion units (e.g. 1 BOX = 12 PCS).",
    descriptionHi:
      "GST UQC कोड वाली सरल इकाइयाँ और मिश्रित रूपांतरण इकाइयाँ।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Unit Name", "required", "e.g. Pieces", "Display name for the unit (unique per company).", 24),
      col("symbol", "Symbol", "required", "e.g. PCS", "Short symbol printed on invoices (PCS, KGS, BOX).", 16),
      col("uqc", "GST UQC", "recommended", "Select UQC (PCS-PIECES)", "Official CBIC UQC code for GSTR-1 Table 12 & e-Invoice.", 24, "uqc"),
      col("unitType", "Unit Type", "recommended", "simple | compound", "Use simple for base units; compound for packaging conversions.", 18, "unitTypes"),
      col("decimalPlaces", "Decimal Places", "optional", "Integer 0-4", "Allowed decimal precision for quantities (0 for PCS, 3 for KGS).", 16),
    ],
    advancedColumns: [
      col("name", "Unit Name", "required", "e.g. Box of 12 Pieces", "Display name for the unit.", 26),
      col("symbol", "Symbol", "required", "e.g. BOX12", "Short code printed on vouchers.", 16),
      col("uqc", "GST UQC", "recommended", "Select UQC (BOX-BOX)", "Official CBIC UQC code from Reference Lists tab.", 24, "uqc"),
      col("unitType", "Unit Type", "required", "simple | compound", "Simple base unit or Compound packaging unit.", 16, "unitTypes"),
      col("decimalPlaces", "Decimal Places", "optional", "0 to 4", "Quantity precision (0-4 decimals).", 16),
      col("baseUnit", "Base Unit Symbol", "optional", "For compound: e.g. BOX", "Larger/primary unit in a compound ratio (1 Base = Conversion × Secondary).", 22, "companyUnits"),
      col("conversion", "Conversion Factor", "optional", "Number > 0 (e.g. 12)", "How many Secondary Units make 1 Base Unit.", 18),
      col("secondaryUnit", "Secondary Unit Symbol", "optional", "For compound: e.g. PCS", "Smaller unit in a compound ratio.", 22, "companyUnits"),
      col("isActive", "Active", "optional", "Yes | No", "Defaults to Yes.", 12, "yesNo"),
    ],
    basicSamples: [
      ["Pieces", "PCS", "PCS-PIECES", "simple", "0"],
      ["Kilograms", "KGS", "KGS-KILOGRAMS", "simple", "3"],
    ],
    advancedSamples: [
      ["Pieces", "PCS", "PCS-PIECES", "simple", "0", "", "", "", "Yes"],
      ["Box of 12 Pcs", "BOX12", "BOX-BOX", "compound", "0", "BOX", "12", "PCS", "Yes"],
    ],
    generalRules: [
      "Import simple units BEFORE compound units so base & secondary unit symbols already exist.",
      "Do not reduce decimal precision once an item uses a unit on posted vouchers.",
      "GSTR-1 HSN summary requires an official 3-letter CBIC UQC code (see Reference Lists tab).",
    ],
  },

  account_groups: {
    entityType: "account_groups",
    dependencyOrder: 2,
    category: "accounting_foundation",
    titleEn: "Account Groups",
    titleHi: "खाता समूह (Account Groups)",
    descriptionEn:
      "Chart of Accounts hierarchy under Assets, Liabilities, Income, Expense, and Equity.",
    descriptionHi:
      "संपत्ति, देनदारी, आय, व्यय और पूंजी के अंतर्गत खाता वर्ग संरचना।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Group Name", "required", "e.g. Retail Debtors", "Unique Account Group name.", 26),
      col("parentName", "Parent Group", "recommended", "e.g. Sundry Debtors", "Existing parent group name (sorted topologically on import).", 26, "companyAccountGroups"),
      col("nature", "Nature", "recommended", "asset|liability|income|expense|equity", "Accounting nature if creating a primary/root group.", 22, "accountNatures"),
    ],
    advancedColumns: [
      col("name", "Group Name", "required", "e.g. Export Debtors", "Unique Account Group name.", 26),
      col("parentName", "Parent Group", "recommended", "e.g. Sundry Debtors", "Parent group (parent rows in this sheet are automatically imported first).", 26, "companyAccountGroups"),
      col("nature", "Nature", "recommended", "asset|liability|income|expense|equity", "Accounting nature (inherited from parent if omitted).", 22, "accountNatures"),
      col("code", "Group Code", "optional", "Alphanumeric code", "Optional short accounting code.", 16),
      col("affectsGrossProfit", "Affects Gross Profit", "optional", "Yes | No", "Yes for Direct Income / Direct Expenses (Trading Account).", 20, "yesNo"),
      col("isActive", "Active", "optional", "Yes | No", "Defaults to Yes.", 12, "yesNo"),
    ],
    basicSamples: [
      ["Wholesale Debtors", "Sundry Debtors", "asset"],
      ["Freight & Forwarding", "Direct Expenses", "expense"],
    ],
    advancedSamples: [
      ["Wholesale Debtors", "Sundry Debtors", "asset", "AG-WDR", "No", "Yes"],
      ["Freight & Forwarding", "Direct Expenses", "expense", "AG-FRT", "Yes", "Yes"],
    ],
    generalRules: [
      "Parent-before-child ordering is handled automatically via topological sort.",
      "Cyclic hierarchies (A -> B -> A) are rejected cleanly during Dry Run.",
    ],
  },

  stock_groups: {
    entityType: "stock_groups",
    dependencyOrder: 3,
    category: "inventory_foundation",
    titleEn: "Stock Groups",
    titleHi: "स्टॉक समूह (Stock Groups)",
    descriptionEn:
      "Hierarchical product groups with quantity summation rules and default GST/HSN inheritance.",
    descriptionHi:
      "मात्रा योग नियम और डिफ़ॉल्ट GST/HSN उत्तराधिकार वाले स्टॉक समूह।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Group Name", "required", "e.g. Electrical Cables", "Unique Stock Group name.", 26),
      col("parentName", "Parent Group", "optional", "Blank = Primary root", "Parent stock group name.", 24, "companyGroups"),
      col("shouldQuantitiesBeAdded", "Qty Added", "recommended", "Yes | No", "Yes sums child item quantities in Group Summary (No for mixed UOMs).", 16, "yesNo"),
      col("defaultGstRate", "Default GST %", "optional", "0 | 5 | 12 | 18 | 28 | 40", "Inherited by items under this group unless overridden.", 16, "gstRates"),
    ],
    advancedColumns: [
      col("name", "Group Name", "required", "e.g. Armoured Cables", "Unique Stock Group name.", 26),
      col("parentName", "Parent Group", "optional", "Blank = Primary root", "Parent group (parent rows in this sheet are created automatically first).", 24, "companyGroups"),
      col("alias", "Alias", "optional", "Short code", "Optional lookup alias.", 16),
      col("shouldQuantitiesBeAdded", "Qty Added", "recommended", "Yes | No", "Whether stock quantities of items in this group can be summed.", 16, "yesNo"),
      col("defaultHsnSac", "Default HSN/SAC", "optional", "4, 6 or 8 digits", "Inherited HSN/SAC for items in this group.", 18),
      col("defaultGstTaxability", "Default Taxability", "optional", "applicable | exempt | nil_rated", "Default GST taxability mode.", 20, "taxability"),
      col("defaultGstRate", "Default GST %", "optional", "0 | 5 | 12 | 18 | 28 | 40", "Default GST percentage.", 16, "gstRates"),
      col("defaultValuationMethod", "Valuation Method", "optional", "weighted_average | fifo | lifo | std_cost", "Default inventory costing method.", 24, "valuationMethods"),
      col("isActive", "Active", "optional", "Yes | No", "Defaults to Yes.", 12, "yesNo"),
    ],
    basicSamples: [
      ["Electricals & Lighting", "", "Yes", "18"],
      ["PVC Insulated Cables", "Electricals & Lighting", "Yes", "18"],
    ],
    advancedSamples: [
      ["Electricals & Lighting", "", "ELEC", "Yes", "8544", "applicable", "18", "weighted_average", "Yes"],
      ["PVC Insulated Cables", "Electricals & Lighting", "CABL", "Yes", "85444999", "applicable", "18", "fifo", "Yes"],
    ],
    generalRules: [
      "Max hierarchy depth is 6 levels. Parent groups listed later in the sheet are sorted automatically.",
      "Set Qty Added = No for groups containing items with incompatible units (e.g. Litres + Pieces).",
    ],
  },

  stock_categories: {
    entityType: "stock_categories",
    dependencyOrder: 4,
    category: "inventory_foundation",
    titleEn: "Stock Categories",
    titleHi: "स्टॉक श्रेणियाँ (Categories)",
    descriptionEn:
      "Parallel product classification across brands, grades, or sizes independent of Stock Groups.",
    descriptionHi:
      "ब्रांड, ग्रेड या आकार के आधार पर समानांतर उत्पाद वर्गीकरण।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Category Name", "required", "e.g. Havells Brand", "Unique category name.", 26),
      col("parentName", "Parent Category", "optional", "Blank = Top level", "Optional parent category for nested brands/grades.", 24, "companyCategories"),
    ],
    advancedColumns: [
      col("name", "Category Name", "required", "e.g. Heavy Duty Series", "Unique category name.", 26),
      col("parentName", "Parent Category", "optional", "Blank = Top level", "Parent category name.", 24, "companyCategories"),
      col("alias", "Alias", "optional", "Short code", "Optional search alias.", 16),
      col("description", "Description", "optional", "Classification note", "Detailed description.", 28),
      col("isActive", "Active", "optional", "Yes | No", "Defaults to Yes.", 12, "yesNo"),
    ],
    basicSamples: [
      ["Premium Brands", ""],
      ["Havells", "Premium Brands"],
    ],
    advancedSamples: [
      ["Premium Brands", "", "PREM", "Top-tier branded electrical lines", "Yes"],
      ["Havells", "Premium Brands", "HAV", "Havells India certified SKU range", "Yes"],
    ],
    generalRules: [
      "Categories let you slice stock reports across Brands/Sizes orthogonally to Stock Groups.",
    ],
  },

  godowns: {
    entityType: "godowns",
    dependencyOrder: 5,
    category: "inventory_foundation",
    titleEn: "Godowns & Warehouses",
    titleHi: "गोदाम और वेयरहाउस (Godowns)",
    descriptionEn:
      "Hierarchical warehouses, container parent groups, quarantine bays, and third-party storage with E-Way Bill address fields.",
    descriptionHi:
      "पदानुक्रमित वेयरहाउस, कंटेनर समूह, क्वारंटाइन और थर्ड-पार्टी स्टॉक स्थान।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Godown Name", "required", "e.g. Bhiwandi Hub A", "Unique warehouse / location name.", 26),
      col("code", "Code", "recommended", "e.g. WH-BHW-A", "Short warehouse code.", 16),
      col("parentName", "Parent Godown", "optional", "Blank = Primary", "Parent container or hub godown.", 24, "companyGodowns"),
      col("stateCode", "State Code", "recommended", "2-digit GST code (27)", "2-digit Indian state code required for E-Way Bill Dispatch-From.", 18, "stateCodes"),
      col("address", "Address", "optional", "Street & locality", "Warehouse street address.", 28),
    ],
    advancedColumns: [
      col("name", "Godown Name", "required", "e.g. Mumbai Zone", "Unique godown / hub name.", 26),
      col("code", "Code", "recommended", "e.g. ZONE-MUM", "Unique short warehouse code.", 16),
      col("alias", "Alias", "optional", "Short lookup alias", "Alternative search name.", 16),
      col("parentName", "Parent Godown", "optional", "Blank = Primary", "Parent godown name.", 22, "companyGodowns"),
      col("godownType", "Godown Type", "recommended", "Select type", "standard | sub_godown_group | third_party_with_us | our_stock_with_third_party | in_transit | damaged_quarantine", 26, "godownTypes"),
      col("allowDirectStock", "Allow Direct Stock", "recommended", "Yes | No", "No for container-only groups (sub_godown_group) so stock can only enter child sub-godowns.", 18, "yesNo"),
      col("includeInStockReports", "Include in Reports", "optional", "Yes | No", "Whether stock here appears in standard Closing Stock & Valuation reports.", 18, "yesNo"),
      col("includeInAvailableStock", "Sellable Stock", "optional", "Yes | No", "Whether stock here counts as sellable/available during invoicing.", 18, "yesNo"),
      col("rollupToParentReports", "Rollup to Parent", "optional", "Yes | No", "Whether child quantities roll up into parent summaries.", 18, "yesNo"),
      col("isDefault", "Default Godown", "optional", "Yes | No", "Only one default godown per company.", 16, "yesNo"),
      col("branchGstin", "Branch GSTIN", "optional", "15-char GSTIN", "Optional branch GSTIN if different state.", 20),
      col("address", "Address", "optional", "Full address", "Dispatch-from address.", 28),
      col("city", "City", "optional", "e.g. Bhiwandi", "City or industrial estate.", 18),
      col("stateCode", "State Code", "recommended", "e.g. 27", "2-digit GST state code (see Reference Lists).", 14, "stateCodes"),
      col("pincode", "PIN Code", "optional", "6-digit PIN", "6-digit Indian PIN code for E-Way Bill distance.", 14),
      col("managerName", "Manager Name", "optional", "Contact person", "Warehouse in-charge.", 20),
      col("contactPhone", "Contact Phone", "optional", "10-digit phone", "In-charge mobile number.", 16),
      col("isActive", "Active", "optional", "Yes | No", "Defaults to Yes.", 12, "yesNo"),
    ],
    basicSamples: [
      ["Mumbai Main Warehouse", "WH-MUM", "", "27", "Plot 44, MIDC Andheri East"],
      ["Damaged & Quarantine Bay", "WH-DMG", "Mumbai Main Warehouse", "27", "Bay 9, MIDC Andheri East"],
    ],
    advancedSamples: [
      ["West Zone Hubs", "ZONE-W", "", "", "sub_godown_group", "No", "Yes", "Yes", "Yes", "No", "", "Western Distribution", "Mumbai", "27", "400093", "Ramesh Kulkarni", "9820011223", "Yes"],
      ["Bhiwandi Fulfillment", "WH-BHW", "BHW", "West Zone Hubs", "standard", "Yes", "Yes", "Yes", "Yes", "No", "27AABCI1234F1Z5", "Gala 14, Pimplas Logistics Park", "Bhiwandi", "27", "421302", "Suresh Patil", "9820099887", "Yes"],
    ],
    generalRules: [
      "Container parent godowns (godownType = sub_godown_group or Allow Direct Stock = No) cannot receive direct stock vouchers or opening balances.",
      "Damaged / Quarantine or Third-Party Stock Held With Us should set Sellable Stock = No so sales invoices don't treat it as sellable.",
    ],
  },

  ledgers: {
    entityType: "ledgers",
    dependencyOrder: 6,
    category: "accounting_foundation",
    titleEn: "Ledgers / Chart of Accounts",
    titleHi: "लेजर / खाता बही (Ledgers)",
    descriptionEn:
      "General ledgers (Cash, Bank, Expenses, Duties & Taxes, Sales, Purchases) with opening balances.",
    descriptionHi:
      "बैंक, नकद, व्यय, कर, बिक्री और खरीद के मुख्य लेजर खाते।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Ledger Name", "required", "e.g. HDFC Current A/c", "Unique Ledger Name.", 28),
      col("group", "Account Group", "required", "e.g. Bank Accounts", "Existing Account Group name.", 24, "companyAccountGroups"),
      col("openingBalance", "Opening Balance", "recommended", "Decimal (e.g. 25000.00)", "Non-negative opening balance amount.", 18),
      col("drCr", "Dr/Cr", "recommended", "Dr | Cr", "Dr for Assets/Expenses; Cr for Liabilities/Income.", 12, "drCr"),
    ],
    advancedColumns: [
      col("name", "Ledger Name", "required", "e.g. Office Rent Expense", "Unique Ledger Name.", 28),
      col("group", "Account Group", "required", "e.g. Indirect Expenses", "Target Account Group.", 24, "companyAccountGroups"),
      col("code", "Ledger Code", "optional", "Short code", "Optional accounting code.", 16),
      col("openingBalance", "Opening Balance", "recommended", "Decimal", "Opening balance magnitude.", 18),
      col("drCr", "Dr/Cr", "recommended", "Dr | Cr", "Debit or Credit opening side.", 12, "drCr"),
      col("gstin", "GSTIN", "optional", "15-char GSTIN", "Optional GSTIN if party/branch ledger.", 20),
      col("state", "State", "optional", "State name", "Indian state for GST place of supply.", 20, "states"),
      col("isActive", "Active", "optional", "Yes | No", "Defaults to Yes.", 12, "yesNo"),
    ],
    basicSamples: [
      ["HDFC Current A/c 4012", "Bank Accounts", "185000.00", "Dr"],
      ["Logistics & Freight Outward", "Indirect Expenses", "0.00", "Dr"],
    ],
    advancedSamples: [
      ["HDFC Current A/c 4012", "Bank Accounts", "BNK-HDFC", "185000.00", "Dr", "", "Maharashtra", "Yes"],
      ["Office Rent Expense", "Indirect Expenses", "EXP-RENT", "0.00", "Dr", "", "Maharashtra", "Yes"],
    ],
    generalRules: [
      "Customer and Vendor accounts with addresses/GSTIN/credit limits belong in Parties for full GSTR-1/2B tracking.",
    ],
  },

  parties: {
    entityType: "parties",
    dependencyOrder: 7,
    category: "accounting_foundation",
    titleEn: "Parties (Customers & Suppliers)",
    titleHi: "पार्टी मास्टर (ग्राहक और आपूर्तिकर्ता)",
    descriptionEn:
      "Customers and Vendors with 15-character GSTIN, PAN, Place of Supply state, credit limits & opening balances.",
    descriptionHi:
      "15-अंकीय GSTIN, पैन, राज्य, क्रेडिट सीमा और शुरुआती शेष वाले ग्राहक और आपूर्तिकर्ता।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Party Name", "required", "e.g. Shree Ganesh Traders", "Legal / display name of customer or vendor.", 28),
      col("group", "Account Group", "recommended", "Sundry Debtors | Sundry Creditors", "Sundry Debtors for customers, Sundry Creditors for vendors.", 24, "companyAccountGroups"),
      col("gstin", "GSTIN", "recommended", "15-char (27AABCS1429B1Z5)", "Leave blank for unregistered / consumer parties.", 22),
      col("pan", "PAN", "optional", "10-char (AABCS1429B)", "Auto-derived from GSTIN characters 3-12 if omitted.", 16),
      col("phone", "Phone", "optional", "10-digit mobile", "Primary contact phone.", 16),
      col("state", "State", "recommended", "e.g. Maharashtra", "Determines CGST+SGST vs IGST.", 20, "states"),
      col("openingBalance", "Opening Balance", "optional", "Decimal >= 0", "Opening receivable (Dr) or payable (Cr).", 18),
      col("drCr", "Dr/Cr", "optional", "Dr | Cr", "Dr = Receivable, Cr = Payable.", 12, "drCr"),
    ],
    advancedColumns: [
      col("name", "Party Name", "required", "e.g. Shree Ganesh Traders", "Party name.", 28),
      col("group", "Account Group", "required", "Sundry Debtors | Sundry Creditors", "Linked receivable/payable group.", 24, "companyAccountGroups"),
      col("partyType", "Party Type", "recommended", "customer | vendor | both", "Business relationship role.", 16, "partyTypes"),
      col("registrationType", "GST Registration", "recommended", "regular | composition | unregistered", "GST dealer status for GSTR-1 B2B/B2C classification.", 20, "registrationTypes"),
      col("gstin", "GSTIN", "recommended", "15-char GSTIN", "15-character Indian GSTIN.", 22),
      col("pan", "PAN", "optional", "10-char PAN", "Income Tax PAN.", 16),
      col("phone", "Phone", "optional", "Mobile number", "Primary phone.", 16),
      col("email", "Email", "optional", "billing@party.in", "Billing contact email.", 24),
      col("address", "Address", "optional", "Street & locality", "Billing address.", 28),
      col("city", "City", "optional", "e.g. Pune", "City name.", 16),
      col("state", "State", "recommended", "e.g. Maharashtra", "Place of Supply state.", 20, "states"),
      col("pincode", "PIN Code", "optional", "6-digit PIN", "Postal PIN code.", 12),
      col("creditLimit", "Credit Limit", "optional", "Decimal >= 0", "Maximum exposure alert limit.", 16),
      col("creditDays", "Credit Days", "optional", "Integer (e.g. 30)", "Default payment terms in days.", 14),
      col("openingBalance", "Opening Balance", "optional", "Decimal >= 0", "Opening balance magnitude.", 18),
      col("drCr", "Dr/Cr", "optional", "Dr | Cr", "Dr for Receivable, Cr for Payable.", 12, "drCr"),
    ],
    basicSamples: [
      ["Shree Ganesh Enterprises", "Sundry Debtors", "27AABCS1429B1Z5", "AABCS1429B", "9820112233", "Maharashtra", "25000.00", "Dr"],
      ["Bharat Steel Suppliers", "Sundry Creditors", "29AAACB9988C1Z2", "AAACB9988C", "9845055443", "Karnataka", "48500.00", "Cr"],
    ],
    advancedSamples: [
      ["Shree Ganesh Enterprises", "Sundry Debtors", "customer", "regular", "27AABCS1429B1Z5", "AABCS1429B", "9820112233", "accounts@ganesh.in", "14 Nariman Point", "Mumbai", "Maharashtra", "400021", "500000.00", "30", "25000.00", "Dr"],
      ["Bharat Steel Suppliers", "Sundry Creditors", "vendor", "regular", "29AAACB9988C1Z2", "AAACB9988C", "9845055443", "billing@bharatsteel.in", "Peenya Phase 2", "Bengaluru", "Karnataka", "560058", "1000000.00", "45", "48500.00", "Cr"],
    ],
    generalRules: [
      "GSTIN first 2 digits must match the selected State's GST code.",
      "PAN is automatically checked against GSTIN characters 3..12 when both are supplied.",
    ],
  },

  tax_hsn: {
    entityType: "tax_hsn",
    dependencyOrder: 8,
    category: "catalog_pricing",
    titleEn: "Tax / HSN & SAC Masters",
    titleHi: "टैक्स / HSN और SAC मास्टर",
    descriptionEn:
      "Company-level HSN (Goods) & SAC (Services 99xxxx) tariff codes with GST %, Cess %, and effective dates.",
    descriptionHi:
      "GST % और सेस के साथ कस्टम HSN (माल) और SAC (सेवा) दरें।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("code", "HSN / SAC Code", "required", "4, 6 or 8 digits", "8-digit HSN for Goods or 6-digit SAC (99xxxx) for Services.", 18),
      col("description", "Description", "required", "Short tariff description", "Statutory description.", 34),
      col("supplyType", "Supply Type", "required", "goods | services", "Must be services if code starts with 99.", 16, "itemTypes"),
      col("gstRate", "GST Rate %", "required", "0 | 5 | 12 | 18 | 28 | 40", "Combined GST percentage (CGST+SGST or IGST).", 16, "gstRates"),
    ],
    advancedColumns: [
      col("code", "HSN / SAC Code", "required", "4, 6 or 8 digits", "CBIC HSN / SAC tariff code.", 18),
      col("description", "Description", "required", "Official tariff wording", "Official GST tariff description.", 36),
      col("supplyType", "Supply Type", "required", "goods | services", "goods for Chapters 01-97; services for Chapter 99.", 16, "itemTypes"),
      col("gstRate", "GST Rate %", "required", "0 | 5 | 12 | 18 | 28 | 40", "Combined GST % rate.", 16, "gstRates"),
      col("cessRate", "Cess %", "optional", "Decimal >= 0", "Compensation cess percentage.", 14),
      col("effectiveFrom", "Effective From", "optional", "YYYY-MM-DD", "Rate effective date.", 16),
      col("isExempt", "Exempt", "optional", "Yes | No", "Yes if exempted by notification.", 12, "yesNo"),
      col("isNilRated", "Nil Rated", "optional", "Yes | No", "Yes if nil-rated under GST.", 12, "yesNo"),
    ],
    basicSamples: [
      ["85444999", "Electric conductors & insulated cables", "stock", "18"],
      ["998314", "IT consulting & software implementation services", "service", "18"],
    ],
    advancedSamples: [
      ["85444999", "Electric conductors & insulated cables", "stock", "18", "0", "2017-07-01", "No", "No"],
      ["998314", "IT consulting & software implementation services", "service", "18", "0", "2017-07-01", "No", "No"],
    ],
    generalRules: [
      "SAC codes for services must always start with '99'. Goods HSN codes must NOT start with '99'.",
    ],
  },

  cost_centres: {
    entityType: "cost_centres",
    dependencyOrder: 9,
    category: "accounting_foundation",
    titleEn: "Cost Centres",
    titleHi: "लागत केंद्र (Cost Centres)",
    descriptionEn:
      "Departments, branches, vehicles, or projects for granular expense & revenue allocation.",
    descriptionHi:
      "विभागों, शाखाओं या परियोजनाओं के लिए लागत केंद्र।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Cost Centre Name", "required", "e.g. Mumbai Branch Ops", "Unique Cost Centre name.", 28),
      col("categoryName", "Cost Category", "recommended", "e.g. Branches", "Cost Category (e.g. Departments, Branches, Vehicles).", 24),
      col("parentName", "Parent Cost Centre", "optional", "Blank = Primary", "Parent cost centre name.", 24, "companyCostCentres"),
    ],
    advancedColumns: [
      col("name", "Cost Centre Name", "required", "e.g. West Fleet Truck MH02", "Unique Cost Centre name.", 28),
      col("categoryName", "Cost Category", "required", "e.g. Vehicles", "Cost Category name (auto-created if missing).", 24),
      col("parentName", "Parent Cost Centre", "optional", "Blank = Primary", "Parent cost centre name.", 24, "companyCostCentres"),
      col("code", "Code", "optional", "Short code", "Optional short reference code.", 16),
      col("isActive", "Active", "optional", "Yes | No", "Defaults to Yes.", 12, "yesNo"),
    ],
    basicSamples: [
      ["Mumbai Sales Team", "Departments", ""],
      ["Pune Field Team", "Departments", "Mumbai Sales Team"],
    ],
    advancedSamples: [
      ["Mumbai Sales Team", "Departments", "", "CC-MUM-SLS", "Yes"],
      ["Pune Field Team", "Departments", "Mumbai Sales Team", "CC-PUN-FLD", "Yes"],
    ],
    generalRules: [
      "Parent cost centres in the same sheet are imported automatically before child centres.",
    ],
  },

  profit_centres: {
    entityType: "profit_centres",
    dependencyOrder: 10,
    category: "accounting_foundation",
    titleEn: "Profit Centres",
    titleHi: "लाभ केंद्र (Profit Centres)",
    descriptionEn:
      "Business lines, divisions, or store P&L units for division-wise P&L reporting.",
    descriptionHi:
      "व्यवसाय प्रभाग या स्टोर-वार लाभ-हानि रिपोर्टिंग के लिए लाभ केंद्र।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Profit Centre Name", "required", "e.g. Retail Division", "Unique Profit Centre name.", 28),
      col("parentName", "Parent Profit Centre", "optional", "Blank = Primary", "Parent profit centre name.", 24, "companyProfitCentres"),
    ],
    advancedColumns: [
      col("name", "Profit Centre Name", "required", "e.g. Online Store B2C", "Unique Profit Centre name.", 28),
      col("parentName", "Parent Profit Centre", "optional", "Blank = Primary", "Parent profit centre name.", 24, "companyProfitCentres"),
      col("code", "Code", "optional", "Short code", "Optional short reference code.", 16),
      col("isActive", "Active", "optional", "Yes | No", "Defaults to Yes.", 12, "yesNo"),
    ],
    basicSamples: [
      ["B2B Distribution", ""],
      ["Direct Retail Stores", ""],
    ],
    advancedSamples: [
      ["B2B Distribution", "", "PC-B2B", "Yes"],
      ["Direct Retail Stores", "", "PC-RET", "Yes"],
    ],
    generalRules: [
      "Assign Profit Centres on vouchers or item defaults for segmented P&L reports.",
    ],
  },

  goods: {
    entityType: "goods",
    dependencyOrder: 11,
    category: "catalog_pricing",
    titleEn: "Stock Items (Physical Goods)",
    titleHi: "स्टॉक आइटम (भौतिक माल)",
    descriptionEn:
      "Physical inventory items with HSN, GST %, Cess, Alternate Unit math, Godowns & Opening Stock.",
    descriptionHi:
      "HSN, GST %, वैकल्पिक इकाई, गोदाम और शुरुआती स्टॉक वाले भौतिक उत्पाद।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Item Name", "required", "e.g. Finolex Cable 2.5mm", "Unique product name.", 28),
      col("unit", "Primary Unit", "required", "e.g. MTR or PCS", "Symbol matching Units master.", 14, "companyUnits"),
      col("group", "Stock Group", "recommended", "e.g. Electricals", "Stock Group (inherits GST/HSN if omitted).", 22, "companyGroups"),
      col("hsnSac", "HSN Code", "recommended", "6 or 8 digits (not 99*)", "Goods HSN code (Chapters 01-97).", 16),
      col("gstRate", "GST Rate %", "recommended", "0 | 5 | 12 | 18 | 28 | 40", "Combined GST % rate.", 14, "gstRates"),
      col("sellingPrice", "Selling Price", "optional", "Decimal >= 0", "Default sales rate.", 16),
      col("openingRate", "Purchase / Cost", "optional", "Decimal >= 0", "Default purchase & opening valuation rate.", 16),
      col("openingQty", "Opening Qty", "optional", "Decimal >= 0", "Opening stock quantity.", 14),
      col("godown", "Godown", "optional", "Direct-stock godown", "Godown holding opening stock (must allow direct stock).", 20, "companyGodowns"),
    ],
    advancedColumns: [
      col("name", "Item Name", "required", "e.g. Finolex Cable 2.5mm Coil", "Unique Stock Item name.", 28),
      col("sku", "SKU / Part No", "optional", "e.g. FIN-25-90M", "Unique SKU code.", 16),
      col("alias", "Alias", "optional", "Search alias", "Alternative short name.", 14),
      col("group", "Stock Group", "recommended", "e.g. Cables", "Stock Group name.", 20, "companyGroups"),
      col("category", "Stock Category", "optional", "e.g. Finolex", "Stock Category / Brand.", 18, "companyCategories"),
      col("unit", "Primary Unit", "required", "e.g. PCS", "Primary UOM symbol.", 14, "companyUnits"),
      col("alternateUnit", "Alternate Unit", "optional", "e.g. BOX", "Secondary packaging unit symbol.", 16, "companyUnits"),
      col("altUnitNumerator", "Alt Numerator (Primary Qty)", "optional", "e.g. 12", "Primary qty per Alt unit denominator.", 18),
      col("altUnitDenominator", "Alt Denominator (Alt Qty)", "optional", "e.g. 1", "Alt unit qty base (e.g. 1 BOX = 12 PCS -> 12 / 1).", 18),
      col("hsnSac", "HSN Code", "recommended", "4, 6 or 8 digits", "Goods HSN code (never 99xxxx).", 16),
      col("taxability", "GST Applicability", "recommended", "applicable | exempt | nil_rated | non_gst", "GST supply classification.", 20, "taxability"),
      col("gstRate", "GST Rate %", "recommended", "0 | 5 | 12 | 18 | 28 | 40", "Combined GST % rate.", 14, "gstRates"),
      col("cessRate", "Cess %", "optional", "Decimal >= 0", "Percentage cess if applicable.", 12),
      col("cessPerUnitRupees", "Cess / Unit (₹)", "optional", "Decimal >= 0", "Fixed ₹ cess per primary unit.", 14),
      col("taxInclusive", "Sales Incl. Tax", "optional", "Yes | No", "Selling price includes GST.", 14, "yesNo"),
      col("isTaxInclusivePurchase", "Purchase Incl. Tax", "optional", "Yes | No", "Purchase rate includes GST.", 16, "yesNo"),
      col("reverseCharge", "Reverse Charge (RCM)", "optional", "Yes | No", "Tax payable under reverse charge.", 16, "yesNo"),
      col("itcEligibility", "ITC Eligibility", "optional", "eligible | ineligible_17_5 | exempt_supply", "GST Input Tax Credit eligibility.", 20, "itcEligibility"),
      col("sellingPrice", "Selling Price", "optional", "Decimal >= 0", "Standard selling price.", 15),
      col("openingRate", "Purchase / Cost Rate", "optional", "Decimal >= 0", "Standard cost / opening rate.", 16),
      col("mrp", "MRP (₹)", "optional", "Decimal >= 0", "Maximum Retail Price.", 14),
      col("barcode", "Barcode", "optional", "EAN / UPC", "Scannable barcode.", 16),
      col("valuationMethod", "Valuation Method", "optional", "weighted_average | fifo | lifo | std_cost", "Inventory valuation method.", 20, "valuationMethods"),
      col("godown", "Godown", "optional", "Direct-stock godown", "Godown for opening stock (container godowns rejected).", 20, "companyGodowns"),
      col("openingQty", "Opening Qty", "optional", "Decimal >= 0", "Opening stock quantity.", 14),
      col("reorderLevel", "Reorder Level", "optional", "Decimal >= 0", "Alert threshold quantity.", 14),
      col("isBatchWise", "Track Batches", "optional", "Yes | No", "Enable lot/batch tracking.", 14, "yesNo"),
      col("trackExpiry", "Track Expiry", "optional", "Yes | No", "Track mfg/expiry dates.", 14, "yesNo"),
      col("isSerialWise", "Track Serials", "optional", "Yes | No", "Track serial/IMEI numbers.", 14, "yesNo"),
      col("allowNegativeStock", "Allow Negative", "optional", "Yes | No", "Override negative stock block.", 14, "yesNo"),
    ],
    basicSamples: [
      ["Finolex FR PVC Cable 2.5 sqmm (90m)", "NOS", "Electricals & Lighting", "85444999", "18", "2450.00", "2100.00", "40", "Mumbai Main Warehouse"],
      ["Philips LED Batten 20W", "PCS", "Electricals & Lighting", "94054090", "18", "320.00", "245.00", "120", "Mumbai Main Warehouse"],
    ],
    advancedSamples: [
      ["Finolex FR PVC Cable 2.5 sqmm (90m)", "FIN-25-90", "FIN25", "Electricals & Lighting", "Finolex", "NOS", "BOX", "10", "1", "85444999", "applicable", "18", "0", "0", "No", "No", "No", "eligible", "2450.00", "2100.00", "2750.00", "8901234560011", "weighted_average", "Bhiwandi Fulfillment", "40", "10", "No", "No", "No", "No"],
      ["Philips LED Batten 20W", "PHI-LED-20", "LED20", "Electricals & Lighting", "Philips", "PCS", "BOX", "20", "1", "94054090", "applicable", "18", "0", "0", "No", "No", "No", "eligible", "320.00", "245.00", "399.00", "8901234560028", "fifo", "Bhiwandi Fulfillment", "120", "25", "Yes", "Yes", "No", "No"],
    ],
    generalRules: [
      "Goods HSN codes fall under Chapters 01–97 and CANNOT start with '99' (which is reserved for SAC Services).",
      "Opening stock cannot be assigned to a container-only godown (allow_direct_stock = false).",
    ],
  },

  services: {
    entityType: "services",
    dependencyOrder: 12,
    category: "catalog_pricing",
    titleEn: "Services Master (SAC)",
    titleHi: "सेवाएँ मास्टर (Services - SAC)",
    descriptionEn:
      "Non-stock services billed on invoices (AMC, Consulting, Freight, Job Work) with SAC 99xxxx & GST rules.",
    descriptionHi:
      "AMC, कंसल्टिंग, माल ढुलाई जैसी बिना-स्टॉक सेवाओं का SAC और GST मास्टर।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Service Name", "required", "e.g. Annual Maintenance Contract", "Unique service name.", 30),
      col("unit", "Billing Unit", "recommended", "e.g. HRS or NOS", "Hours, Days, Months, or Job unit.", 16, "companyUnits"),
      col("hsnSac", "SAC Code", "required", "6-digit 99xxxx (e.g. 998719)", "Mandatory Chapter 99 Services Accounting Code.", 18),
      col("gstRate", "GST Rate %", "required", "0 | 5 | 12 | 18 | 28", "Service GST rate.", 16, "gstRates"),
      col("sellingPrice", "Standard Fee (₹)", "optional", "Decimal >= 0", "Default billing rate.", 18),
    ],
    advancedColumns: [
      col("name", "Service Name", "required", "e.g. Software Consulting Retainer", "Unique service name.", 30),
      col("alias", "Alias", "optional", "Short code", "Optional lookup alias.", 16),
      col("group", "Group", "optional", "Stock/Service Group", "Optional classification group.", 20, "companyGroups"),
      col("category", "Category", "optional", "Category name", "Optional service category.", 18, "companyCategories"),
      col("unit", "Billing Unit", "recommended", "HRS | DAY | MTH | NOS", "Billing unit symbol.", 16, "companyUnits"),
      col("hsnSac", "SAC Code", "required", "6-digit starting with 99", "CBIC Chapter 99 SAC code.", 18),
      col("taxability", "GST Applicability", "recommended", "applicable | exempt | nil_rated | non_gst", "Taxability treatment.", 20, "taxability"),
      col("gstRate", "GST Rate %", "required", "0 | 5 | 12 | 18 | 28", "Combined GST % rate.", 14, "gstRates"),
      col("cessRate", "Cess %", "optional", "Decimal >= 0", "Compensation cess % if applicable.", 12),
      col("taxInclusive", "Fee Tax Inclusive", "optional", "Yes | No", "Standard fee includes GST.", 16, "yesNo"),
      col("reverseCharge", "Reverse Charge (RCM)", "optional", "Yes | No", "Yes for GTA / Legal / Import of Services under RCM.", 18, "yesNo"),
      col("itcEligibility", "ITC Eligibility", "optional", "eligible | ineligible_17_5 | exempt_supply", "ITC eligibility rule.", 20, "itcEligibility"),
      col("sellingPrice", "Standard Fee (₹)", "optional", "Decimal >= 0", "Default sales billing rate.", 16),
      col("openingRate", "Cost / Subcontract Rate", "optional", "Decimal >= 0", "Expected subcontractor/cost rate.", 18),
      col("description", "Invoice Description", "optional", "Scope of service", "Default invoice line description.", 28),
    ],
    basicSamples: [
      ["Annual Maintenance Contract (Plant)", "NOS", "998719", "18", "15000.00"],
      ["GST Advisory & Retainer", "NOS", "998222", "18", "8500.00"],
    ],
    advancedSamples: [
      ["Annual Maintenance Contract (Plant)", "AMC-PLT", "", "", "NOS", "998719", "applicable", "18", "0", "No", "No", "eligible", "15000.00", "9000.00", "Preventive quarterly plant servicing"],
      ["GTA Freight Services (RCM 5%)", "GTA-FRT", "", "", "NOS", "996511", "applicable", "5", "0", "No", "Yes", "eligible", "4500.00", "3800.00", "Goods Transport Agency road freight"],
    ],
    generalRules: [
      "Every Service row is stored with itemType = 'service' and zero physical inventory movements.",
      "SAC codes MUST begin with '99' per CBIC GST Notification.",
    ],
  },

  items: {
    entityType: "items",
    dependencyOrder: 13,
    category: "catalog_pricing",
    titleEn: "All Items (Mixed Goods & Services)",
    titleHi: "सभी आइटम (माल और सेवाएँ)",
    descriptionEn:
      "Combined catalog sheet supporting both Physical Goods and Services with full GST details.",
    descriptionHi:
      "माल और सेवा दोनों को एक साथ आयात करने के लिए संयुक्त शीट।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("name", "Item Name", "required", "e.g. Copper Winding Wire 1kg", "Unique item or service name.", 28),
      col("itemType", "Type", "recommended", "stock | service", "Use stock for physical goods, service for SAC services.", 14, "itemTypes"),
      col("group", "Stock Group", "optional", "Primary", "Stock Group name.", 20, "companyGroups"),
      col("unit", "Unit", "required", "PCS | KGS | HRS", "Primary UOM symbol.", 14, "companyUnits"),
      col("hsnSac", "HSN / SAC", "recommended", "HSN or 99xxxx SAC", "Goods HSN or Services 99xxxx SAC.", 16),
      col("gstRate", "GST Rate %", "recommended", "0 | 5 | 12 | 18 | 28 | 40", "Combined GST % rate.", 14, "gstRates"),
      col("openingQty", "Opening Qty", "optional", "0 for services", "Opening stock quantity.", 14),
      col("openingRate", "Opening / Cost Rate", "optional", "Decimal >= 0", "Purchase / opening rate.", 16),
      col("sellingPrice", "Selling Price", "optional", "Decimal >= 0", "Default sales rate.", 16),
    ],
    advancedColumns: [
      col("name", "Item Name", "required", "Unique name", "Product or service name.", 28),
      col("itemType", "Type", "required", "stock | service", "stock or service.", 14, "itemTypes"),
      col("sku", "SKU", "optional", "Unique SKU", "Optional SKU code.", 16),
      col("group", "Stock Group", "optional", "Group name", "Stock Group.", 20, "companyGroups"),
      col("category", "Stock Category", "optional", "Category", "Stock Category.", 18, "companyCategories"),
      col("unit", "Unit", "required", "PCS | KGS | HRS", "Primary Unit symbol.", 14, "companyUnits"),
      col("hsnSac", "HSN / SAC", "recommended", "HSN or 99xxxx", "HSN (goods) or 99xxxx (services).", 16),
      col("taxability", "Taxability", "optional", "applicable | exempt | nil_rated | non_gst", "GST taxability.", 18, "taxability"),
      col("gstRate", "GST Rate %", "recommended", "0..40", "Combined GST %.", 14, "gstRates"),
      col("cessRate", "Cess %", "optional", "Decimal >= 0", "Percentage cess.", 12),
      col("taxInclusive", "Sales Incl. Tax", "optional", "Yes | No", "Selling price includes tax.", 14, "yesNo"),
      col("godown", "Godown", "optional", "Direct godown", "Godown for opening balance.", 18, "companyGodowns"),
      col("openingQty", "Opening Qty", "optional", "Decimal >= 0", "Opening qty (0 for service).", 14),
      col("openingRate", "Opening / Cost Rate", "optional", "Decimal >= 0", "Cost rate.", 15),
      col("sellingPrice", "Selling Price", "optional", "Decimal >= 0", "Sales rate.", 15),
    ],
    basicSamples: [
      ["Copper Winding Wire", "stock", "Electricals & Lighting", "KGS", "85441190", "18", "50", "820.00", "960.00"],
      ["Motor Rewinding Service", "service", "Primary", "NOS", "998719", "18", "0", "0.00", "1800.00"],
    ],
    advancedSamples: [
      ["Copper Winding Wire", "stock", "CU-WIR-01", "Electricals & Lighting", "", "KGS", "85441190", "applicable", "18", "0", "No", "Mumbai Main Warehouse", "50", "820.00", "960.00"],
      ["Motor Rewinding Service", "service", "SRV-MTR-01", "Primary", "", "NOS", "998719", "applicable", "18", "0", "No", "", "0", "0.00", "1800.00"],
    ],
    generalRules: [
      "Prefer dedicated Stock Items (Goods) or Services templates unless migrating mixed legacy CSVs.",
    ],
  },

  price_lists: {
    entityType: "price_lists",
    dependencyOrder: 14,
    category: "catalog_pricing",
    titleEn: "Price Lists & Quantity Slabs",
    titleHi: "मूल्य सूची और छूट स्लैब (Price Lists)",
    descriptionEn:
      "Wholesale, Dealer, and Retail selling price levels per stock item.",
    descriptionHi:
      "थोक, डीलर और खुदरा ग्राहकों के लिए आइटम-वार मूल्य स्तर।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("priceLevel", "Price List Name", "required", "e.g. Wholesale Tier", "Price level / tier name.", 24),
      col("itemName", "Item Name", "required", "Exact Stock Item name", "Existing item or SKU.", 28),
      col("rate", "Rate (₹)", "required", "Decimal >= 0", "Special selling rate for this price list.", 16),
      col("discountPercent", "Discount %", "optional", "0 to 100", "Optional trade discount percentage.", 14),
    ],
    advancedColumns: [
      col("priceLevel", "Price List Name", "required", "e.g. Dealer B2B", "Price list tier name.", 24),
      col("itemName", "Item Name", "required", "Exact Stock Item name", "Existing item name.", 28),
      col("rate", "Rate (₹)", "required", "Decimal >= 0", "Tier unit rate.", 16),
      col("discountPercent", "Discount %", "optional", "0 to 100", "Optional default discount %.", 14),
      col("minQty", "From Qty", "optional", "Decimal >= 0", "Minimum quantity slab threshold.", 14),
      col("maxQty", "Less Than Qty", "optional", "Blank = unlimited", "Upper qty bound for slab.", 16),
      col("effectiveFrom", "Effective From", "optional", "YYYY-MM-DD", "Activation date.", 16),
    ],
    basicSamples: [
      ["Wholesale Tier", "Finolex FR PVC Cable 2.5 sqmm (90m)", "2320.00", "2.00"],
      ["Dealer Platinum", "Philips LED Batten 20W", "285.00", "5.00"],
    ],
    advancedSamples: [
      ["Wholesale Tier", "Finolex FR PVC Cable 2.5 sqmm (90m)", "2320.00", "2.00", "10", "50", "2026-04-01"],
      ["Dealer Platinum", "Philips LED Batten 20W", "285.00", "5.00", "20", "", "2026-04-01"],
    ],
    generalRules: [
      "Items referenced in Price Lists must already exist (import Goods/Services first).",
    ],
  },

  opening_stock: {
    entityType: "opening_stock",
    dependencyOrder: 15,
    category: "balances_vouchers",
    titleEn: "Opening Stock Balances",
    titleHi: "प्रारंभिक स्टॉक शेष (Opening Stock)",
    descriptionEn:
      "Godown-wise and batch-wise opening inventory quantities and valuation rates (syncs Stock-in-Hand).",
    descriptionHi:
      "गोदाम-वार और बैच-वार प्रारंभिक स्टॉक मात्रा और मूल्यांकन दरें।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("itemName", "Item Name", "required", "Exact Stock Item name", "Existing physical Goods item (services rejected).", 28),
      col("godownName", "Godown Name", "required", "Direct-stock godown", "Warehouse holding opening stock (container godowns rejected).", 24, "companyGodowns"),
      col("quantity", "Opening Qty", "required", "Decimal > 0", "Physical opening stock count.", 16),
      col("rate", "Opening Rate (₹)", "required", "Decimal >= 0", "Per-unit cost valuation rate.", 16),
    ],
    advancedColumns: [
      col("itemName", "Item Name", "required", "Exact Stock Item name", "Existing physical Goods item.", 28),
      col("godownName", "Godown Name", "required", "Direct-stock godown", "Target warehouse name.", 24, "companyGodowns"),
      col("quantity", "Opening Qty", "required", "Decimal > 0", "Opening stock quantity.", 16),
      col("rate", "Opening Rate (₹)", "required", "Decimal >= 0", "Per-unit valuation rate.", 16),
      col("batchName", "Batch / Lot No", "optional", "Optional batch code", "Required if batch tracking is enabled on the item.", 18),
      col("mfgDate", "Mfg Date", "optional", "YYYY-MM-DD", "Batch manufacture date.", 14),
      col("expiryDate", "Expiry Date", "optional", "YYYY-MM-DD", "Batch expiry date.", 14),
    ],
    basicSamples: [
      ["Finolex FR PVC Cable 2.5 sqmm (90m)", "Mumbai Main Warehouse", "40", "2100.00"],
      ["Philips LED Batten 20W", "Mumbai Main Warehouse", "120", "245.00"],
    ],
    advancedSamples: [
      ["Finolex FR PVC Cable 2.5 sqmm (90m)", "Bhiwandi Fulfillment", "40", "2100.00", "", "", ""],
      ["Philips LED Batten 20W", "Bhiwandi Fulfillment", "120", "245.00", "LOT-26-03", "2026-03-01", "2028-03-01"],
    ],
    generalRules: [
      "Opening stock posts balanced stock movements & updates Stock-in-Hand books automatically.",
      "Container-only godowns (`allow_direct_stock = false`) are blocked during preview validation.",
    ],
  },

  opening_balances: {
    entityType: "opening_balances",
    dependencyOrder: 16,
    category: "balances_vouchers",
    titleEn: "Ledger Opening Balances",
    titleHi: "खाता प्रारंभिक शेष (Opening Balances)",
    descriptionEn:
      "Opening Trial Balance entries across Ledgers and Parties with Dr/Cr validation.",
    descriptionHi:
      "Dr/Cr सत्यापन के साथ सभी खातों और पार्टियों का प्रारंभिक तलपट (Trial Balance)।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("accountName", "Account / Ledger Name", "required", "e.g. Capital Account", "Exact Ledger or Party name.", 28, "companyLedgers"),
      col("group", "Account Group", "optional", "e.g. Capital Account", "Used if creating missing ledger cleanly.", 22, "companyAccountGroups"),
      col("amount", "Amount (₹)", "required", "Decimal >= 0", "Non-negative balance amount.", 16),
      col("drCr", "Dr/Cr", "required", "Dr | Cr", "Debit or Credit side.", 12, "drCr"),
    ],
    advancedColumns: [
      col("accountName", "Account / Ledger Name", "required", "Exact Ledger name", "Ledger name.", 28, "companyLedgers"),
      col("group", "Account Group", "optional", "Account Group name", "Parent group.", 22, "companyAccountGroups"),
      col("amount", "Amount (₹)", "required", "Decimal >= 0", "Opening balance amount.", 16),
      col("drCr", "Dr/Cr", "required", "Dr | Cr", "Dr or Cr.", 12, "drCr"),
      col("asOfDate", "As Of Date", "optional", "YYYY-MM-DD", "Opening books date (usually 01-Apr).", 16),
      col("narration", "Narration", "optional", "Opening remark", "Audit trail narration.", 26),
    ],
    basicSamples: [
      ["Share Capital", "Capital Account", "1000000.00", "Cr"],
      ["HDFC Current A/c 4012", "Bank Accounts", "185000.00", "Dr"],
    ],
    advancedSamples: [
      ["Share Capital", "Capital Account", "1000000.00", "Cr", "2026-04-01", "Opening share capital"],
      ["HDFC Current A/c 4012", "Bank Accounts", "185000.00", "Dr", "2026-04-01", "Opening bank balance"],
    ],
    generalRules: [
      "Ensure total Debit opening balances equal total Credit opening balances to avoid an Opening Balance Difference.",
    ],
  },

  vouchers: {
    entityType: "vouchers",
    dependencyOrder: 17,
    category: "balances_vouchers",
    titleEn: "DayBook Invoices & Vouchers",
    titleHi: "दैनिक बिल और वाउचर (DayBook Vouchers)",
    descriptionEn:
      "Bulk Sales, Purchase, Receipt, Payment & Journal entries routed strictly through the accounting kernel.",
    descriptionHi:
      "बिक्री, खरीद, रसीद, भुगतान और जर्नल वाउचर का थोक आयात।",
    sheetTitle: "Data Entry",
    supportsDepth: true,
    basicColumns: [
      col("date", "Voucher Date", "required", "YYYY-MM-DD or DD/MM/YYYY", "Posting date inside an unlocked financial period.", 18),
      col("voucherType", "Voucher Type", "required", "sales | purchases | receipt | payment | journal", "Accounting voucher type.", 18, "voucherTypes"),
      col("voucherNumber", "Voucher No", "optional", "e.g. INV-2627-001", "Auto-numbered if omitted.", 18),
      col("partyLedger", "Party / Ledger", "required", "Exact Party or Ledger", "Customer / Supplier / Cash / Bank.", 26, "companyLedgers"),
      col("counterLedger", "Counter / Tax Ledger", "optional", "e.g. Sales A/c", "Opposite accounting ledger.", 24, "companyLedgers"),
      col("amount", "Total Amount (₹)", "required", "Decimal > 0", "Gross voucher amount.", 16),
      col("narration", "Narration", "optional", "Particulars", "Voucher narration.", 26),
    ],
    advancedColumns: [
      col("date", "Voucher Date", "required", "YYYY-MM-DD", "Transaction date.", 16),
      col("voucherType", "Voucher Type", "required", "sales | purchases | ...", "Voucher type.", 16, "voucherTypes"),
      col("voucherNumber", "Voucher No", "optional", "INV-2627-001", "Document number.", 18),
      col("partyLedger", "Party / Debit Ledger", "required", "Exact Party/Ledger", "Primary party or debit ledger.", 26, "companyLedgers"),
      col("counterLedger", "Counter / Credit Ledger", "required", "Exact Income/Expense ledger", "Opposite Sales/Purchase/Bank ledger.", 24, "companyLedgers"),
      col("taxableAmount", "Taxable Value (₹)", "optional", "Decimal >= 0", "Assessable value before GST.", 16),
      col("cgstAmount", "CGST (₹)", "optional", "Decimal >= 0", "Central GST amount.", 14),
      col("sgstAmount", "SGST (₹)", "optional", "Decimal >= 0", "State GST amount.", 14),
      col("igstAmount", "IGST (₹)", "optional", "Decimal >= 0", "Integrated GST amount.", 14),
      col("amount", "Gross Amount (₹)", "required", "Decimal > 0", "Total voucher amount.", 16),
      col("costCentre", "Cost Centre", "optional", "Cost Centre name", "Optional cost centre allocation.", 20, "companyCostCentres"),
      col("profitCentre", "Profit Centre", "optional", "Profit Centre name", "Optional profit centre.", 20, "companyProfitCentres"),
      col("narration", "Narration", "optional", "Audit particulars", "Voucher remarks.", 28),
    ],
    basicSamples: [
      ["2026-04-05", "sales", "INV-2627-001", "Shree Ganesh Enterprises", "Sales", "11800.00", "April invoice against PO-19"],
      ["2026-04-06", "receipt", "REC-2627-001", "Shree Ganesh Enterprises", "HDFC Current A/c 4012", "11800.00", "NEFT UTR 61029384"],
    ],
    advancedSamples: [
      ["2026-04-05", "sales", "INV-2627-001", "Shree Ganesh Enterprises", "Sales", "10000.00", "900.00", "900.00", "0.00", "11800.00", "Mumbai Sales Team", "B2B Distribution", "Taxable B2B supply"],
      ["2026-04-06", "receipt", "REC-2627-001", "Shree Ganesh Enterprises", "HDFC Current A/c 4012", "11800.00", "0.00", "0.00", "0.00", "11800.00", "", "", "NEFT payment received"],
    ],
    generalRules: [
      "All voucher entries pass through packages/kernel with double-entry invariant verification & idempotency keys.",
    ],
  },
};

export function listOrderedMasterCatalog(): MasterTemplateSpec[] {
  return Object.values(MASTER_IMPORT_CATALOG).sort(
    (a, b) => a.dependencyOrder - b.dependencyOrder,
  );
}
