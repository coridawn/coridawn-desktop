import Decimal from "decimal.js";
import { validateImportedReorderLevel } from "@coridawn/contracts";
import { normaliseHeader } from "@coridawn/services";
import { normalizeImportUnitRoleLabel } from "@coridawn/services/stock";
import { sanitizeImportedCell } from "./index";
import { applyRegistryToTargetFields } from "./registry-derived";

export type MappableEntityType =
  | "parties"
  | "items"
  | "goods"
  | "services"
  | "units"
  | "stock_groups"
  | "stock_categories"
  | "godowns"
  | "account_groups"
  | "ledgers"
  | "opening_balances"
  | "tax_hsn"
  | "price_lists"
  | "cost_centres"
  | "profit_centres"
  | "opening_stock"
  | "vouchers";

export type MappingConfidenceTier = "exact" | "high" | "suggested" | "unmapped";

export interface TargetFieldDefinition {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

export interface ColumnMappingSuggestion {
  sourceColumnIndex: number;
  sourceHeader: string;
  targetField: string | null;
  confidence: number;
  tier: MappingConfidenceTier;
  reason: string;
}

export interface AutoMappingResult {
  entityType: MappableEntityType;
  targetFields: TargetFieldDefinition[];
  suggestions: ColumnMappingSuggestion[];
  columnMap: Record<string, number>; // targetField -> sourceColumnIndex
  overallConfidence: number;
}

export interface TransformedImportRow {
  rowNumber: number;
  values: Record<string, string>;
  errors: string[];
  warnings: string[];
}

export interface TransformRowsResult {
  entityType: MappableEntityType;
  validRows: TransformedImportRow[];
  invalidRows: TransformedImportRow[];
  warnings: string[];
}

const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i;
const HSN_REGEX = /^\d{4}(?:\d{2})?(?:\d{2})?$/;
const PHONE_REGEX = /^(?:\+?91[-\s]?)?[6-9]\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX =
  /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{8})$/;
const MONEY_REGEX =
  /^[₹$]?\s*-?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,4})?(?:\s*(?:dr|cr)\.?)?$/i;
const UQC_REGEX =
  /^(?:PCS|NOS|KGS|KG|GMS|BOX|MTR|LTR|BAG|SET|PKT|DOZ|TON|QTL|SQM|SQF|UNT|BTL|CAN|ROL)$/i;
const DR_CR_REGEX = /^(?:dr|cr|debit|credit|d|c)\.?$/i;
const GST_SLAB_REGEX = /^(?:0|0\.25|3|5|12|18|28)(?:\.0+)?%?$/;

export const ENTITY_TARGET_FIELDS: Record<
  MappableEntityType,
  TargetFieldDefinition[]
> = {
  parties: [
    {
      key: "name",
      label: "Party / Ledger Name",
      required: true,
      aliases: [
        "name",
        "partyname",
        "customername",
        "vendorname",
        "suppliername",
        "ledgername",
        "accountname",
        "accounthead",
        "businessname",
        "tradename",
        "legalname",
        "clientname",
        "buyername",
      ],
    },
    {
      key: "group",
      label: "Account Group",
      required: false,
      aliases: [
        "group",
        "accountgroup",
        "parent",
        "parentgroup",
        "under",
        "ledgergroup",
        "partytype",
        "category",
        "grouptype",
      ],
    },
    {
      key: "gstin",
      label: "GSTIN",
      required: false,
      aliases: [
        "gstin",
        "gstno",
        "gstnumber",
        "gstinno",
        "partygstin",
        "gstinuin",
        "gstregistrationno",
        "tin",
      ],
    },
    {
      key: "pan",
      label: "PAN",
      required: false,
      aliases: ["pan", "panno", "pannumber", "incometaxno", "itpan"],
    },
    {
      key: "phone",
      label: "Phone / Mobile",
      required: false,
      aliases: [
        "phone",
        "mobile",
        "mobileno",
        "mobilenumber",
        "contact",
        "contactno",
        "phoneno",
        "phonenumber",
        "telephone",
        "whatsapp",
      ],
    },
    {
      key: "email",
      label: "Email",
      required: false,
      aliases: ["email", "emailid", "emailaddress", "mail", "e-mail"],
    },
    {
      key: "state",
      label: "State / Place of Supply",
      required: false,
      aliases: [
        "state",
        "statename",
        "placeofsupply",
        "billingstate",
        "pos",
        "statecode",
      ],
    },
    {
      key: "address",
      label: "Address",
      required: false,
      aliases: [
        "address",
        "billingaddress",
        "street",
        "addressline1",
        "fulladdress",
        "city",
      ],
    },
    {
      key: "openingBalance",
      label: "Opening Balance",
      required: false,
      aliases: [
        "openingbalance",
        "opbal",
        "openingbal",
        "balance",
        "amount",
        "opbalance",
        "currentbalance",
        "receivable",
        "payable",
      ],
    },
    {
      key: "drCr",
      label: "Dr / Cr",
      required: false,
      aliases: [
        "drcr",
        "balancetype",
        "side",
        "type",
        "debitcredit",
        "dr/cr",
        "nature",
      ],
    },
    {
      key: "creditLimit",
      label: "Credit Limit",
      required: false,
      aliases: ["creditlimit", "maxcredit", "limit"],
    },
    {
      key: "creditDays",
      label: "Credit Days",
      required: false,
      aliases: ["creditdays", "paymentterms", "duedays", "creditperiod"],
    },
    {
      key: "partyType",
      label: "Party Type",
      required: false,
      aliases: ["partytype", "role", "relation"],
    },
    {
      key: "registrationType",
      label: "GST Registration Type",
      required: false,
      aliases: [
        "gstregistration",
        "registrationtype",
        "dealerstatus",
        "gsttype",
      ],
    },
    {
      key: "city",
      label: "City",
      required: false,
      aliases: ["city", "town", "place"],
    },
    {
      key: "pincode",
      label: "PIN Code",
      required: false,
      aliases: ["pincode", "pin", "postalcode", "zip"],
    },
  ],
  items: [
    {
      key: "name",
      label: "Item Name",
      required: true,
      aliases: [
        "name",
        "itemname",
        "productname",
        "stockitem",
        "item",
        "product",
        "description",
        "particulars",
        "stockitemname",
      ],
    },
    {
      key: "sku",
      label: "SKU / Item Code",
      required: false,
      aliases: [
        "sku",
        "skuitemcode",
        "itemcode",
        "productcode",
        "code",
        "partno",
        "partnumber",
      ],
    },
    {
      key: "alias",
      label: "Alias",
      required: false,
      aliases: ["alias", "shortname"],
    },
    {
      key: "brand",
      label: "Brand",
      required: false,
      aliases: ["brand", "make", "manufacturer"],
    },
    {
      key: "barcode",
      label: "Barcode",
      required: false,
      aliases: ["barcode", "ean", "upc", "gtin"],
    },
    {
      key: "group",
      label: "Stock Group",
      required: false,
      aliases: [
        "group",
        "stockgroup",
        "itemgroup",
        "parent",
        "under",
        "productgroup",
      ],
    },
    {
      key: "unit",
      label: "Unit (UOM)",
      required: false,
      aliases: [
        "unit",
        "uom",
        "baseunit",
        "unitname",
        "units",
        "measure",
        "uqc",
      ],
    },
    {
      key: "altUnit1",
      label: "Alternate Unit 1",
      required: false,
      aliases: ["alternateunit1", "altunit1", "alternateunit"],
    },
    {
      key: "altFactor1",
      label: "Alt 1 Factor",
      required: false,
      aliases: [
        "alt1factor",
        "altfactor1",
        "alt1factor1altbase",
        "factor1",
        "conversionfactor",
      ],
    },
    {
      key: "altRole1",
      label: "Alt 1 Used For",
      required: false,
      aliases: ["alt1usedfor", "altrole1", "alt1role"],
    },
    {
      key: "altUnit2",
      label: "Alternate Unit 2",
      required: false,
      aliases: ["alternateunit2", "altunit2"],
    },
    {
      key: "altFactor2",
      label: "Alt 2 Factor",
      required: false,
      aliases: ["alt2factor", "altfactor2", "alt2factor1altbase", "factor2"],
    },
    {
      key: "altRole2",
      label: "Alt 2 Used For",
      required: false,
      aliases: ["alt2usedfor", "altrole2", "alt2role"],
    },
    {
      key: "defaultPurchaseUnit",
      label: "Default Purchase Unit",
      required: false,
      aliases: ["defaultpurchaseunit", "purchaseunit"],
    },
    {
      key: "defaultSalesUnit",
      label: "Default Sales Unit",
      required: false,
      aliases: ["defaultsalesunit", "salesunit"],
    },
    {
      key: "hsnSac",
      label: "HSN / SAC Code",
      required: false,
      aliases: [
        "hsnsac",
        "hsn",
        "hsncode",
        "sac",
        "saccode",
        "hsnno",
        "tariffcode",
      ],
    },
    {
      key: "gstRate",
      label: "GST Rate (%)",
      required: false,
      aliases: [
        "gstrate",
        "gst",
        "taxrate",
        "taxpercentage",
        "rateofgst",
        "gst%",
        "igstrate",
        "tax%",
      ],
    },
    {
      key: "openingQty",
      label: "Opening Quantity",
      required: false,
      aliases: [
        "openingqty",
        "opqty",
        "openingquantity",
        "qty",
        "quantity",
        "stockqty",
        "initialstock",
        "currentstock",
      ],
    },
    {
      key: "openingRate",
      label: "Opening Rate",
      required: false,
      aliases: ["openingrate", "oprate", "purchaserate"],
    },
    {
      key: "buyingPrice",
      label: "Purchase Price",
      required: false,
      aliases: [
        "buyingprice",
        "purchaseprice",
        "buyprice",
        "standardcost",
        "costprice",
      ],
    },
    {
      key: "sellingPrice",
      label: "Selling Price / MRP",
      required: false,
      aliases: [
        "sellingprice",
        "saleprice",
        "salesrate",
        "rate",
        "price",
        "unitprice",
        "listprice",
      ],
    },
    {
      key: "itemType",
      label: "Type (Goods / Service)",
      required: false,
      aliases: ["type", "itemtype", "supplytype"],
    },
    {
      key: "category",
      label: "Stock Category",
      required: false,
      aliases: ["category", "stockcategory", "grade"],
    },
    {
      key: "reorderLevel",
      label: "Reorder Level",
      required: false,
      aliases: [
        "reorderlevel",
        "reorderpoint",
        "reordermin",
        "minstocklevel",
        "minimumlevel",
      ],
    },
    {
      key: "reorderMinOrderQty",
      label: "Min Order Qty",
      required: false,
      aliases: ["minorderqty", "moq", "reorderminorderqty", "minimumorderqty"],
    },
    {
      key: "reorderMaxOrderQty",
      label: "Max Order Qty",
      required: false,
      aliases: [
        "maxorderqty",
        "reordermaxorderqty",
        "maxordercap",
        "reordermax",
        "maxstocklevel",
      ],
    },
    {
      key: "batchTracking",
      label: "Batch Tracking",
      required: false,
      aliases: ["batchtracking", "isbatchwise", "trackbatches"],
    },
    {
      key: "expiryTracking",
      label: "Expiry Tracking",
      required: false,
      aliases: ["expirytracking", "trackexpiry"],
    },
    {
      key: "shelfLifeDays",
      label: "Shelf Life (Days)",
      required: false,
      aliases: ["shelflifedays", "shelflife"],
    },
    {
      key: "expiryAlertDays",
      label: "Expiry Alert (Days)",
      required: false,
      aliases: ["expiryalertdays", "expiryalert"],
    },
    {
      key: "openingBatch",
      label: "Opening Batch",
      required: false,
      aliases: ["openingbatch", "batchno", "batchname", "batch"],
    },
    {
      key: "openingMfgDate",
      label: "Mfg Date",
      required: false,
      aliases: ["mfgdate", "manufacturingdate", "openingmfgdate"],
    },
    {
      key: "openingExpiryDate",
      label: "Expiry Date",
      required: false,
      aliases: ["expirydate", "expdate", "openingexpirydate"],
    },
    {
      key: "taxability",
      label: "Taxability",
      required: false,
      aliases: ["taxability", "gstapplicability", "applicability"],
    },
    {
      key: "cessRate",
      label: "Cess %",
      required: false,
      aliases: ["cess", "cessrate", "cess%"],
    },
    {
      key: "taxInclusive",
      label: "Sales Incl. Tax",
      required: false,
      aliases: [
        "salesincltax",
        "salesrateincltax",
        "taxinclusive",
        "inclusiveoftax",
      ],
    },
    {
      key: "reverseCharge",
      label: "Reverse Charge (RCM)",
      required: false,
      aliases: ["reversechargercm", "reversecharge", "rcm"],
    },
    {
      key: "itcEligibility",
      label: "ITC Eligibility",
      required: false,
      aliases: ["itceligibility", "itc"],
    },
    {
      key: "defaultCostCentre",
      label: "Default Cost Centre",
      required: false,
      aliases: [
        "defaultcostcentre",
        "costcentre",
        "defaultcostcenter",
        "costcenter",
        "costcentrecode",
        "costcentercode",
        "cc",
        "department",
        "cpc",
      ],
    },
    {
      key: "defaultProfitCentre",
      label: "Default Profit Centre",
      required: false,
      aliases: [
        "defaultprofitcentre",
        "profitcentre",
        "defaultprofitcenter",
        "profitcenter",
        "profitcentrecode",
        "profitcentercode",
        "pc",
        "branchprofitcentre",
      ],
    },
    {
      key: "mrp",
      label: "MRP",
      required: false,
      aliases: ["mrp", "maxretailprice"],
    },
    {
      key: "description",
      label: "Description",
      required: false,
      aliases: ["description", "notes"],
    },
    {
      key: "godown",
      label: "Godown",
      required: false,
      aliases: ["godown", "warehouse", "location", "store"],
    },
  ],
  opening_balances: [
    {
      key: "accountName",
      label: "Account / Ledger Name",
      required: true,
      aliases: [
        "accountname",
        "ledgername",
        "name",
        "account",
        "ledger",
        "particulars",
        "accounthead",
      ],
    },
    {
      key: "group",
      label: "Account Group",
      required: false,
      aliases: [
        "group",
        "accountgroup",
        "parent",
        "parentgroup",
        "under",
        "category",
      ],
    },
    {
      key: "amount",
      label: "Opening Balance Amount",
      required: true,
      aliases: [
        "amount",
        "openingbalance",
        "opbal",
        "balance",
        "openingbal",
        "netbalance",
        "closingbalance",
      ],
    },
    {
      key: "drCr",
      label: "Dr / Cr",
      required: false,
      aliases: ["drcr", "balancetype", "side", "type", "debitcredit", "dr/cr"],
    },
  ],
  vouchers: [
    {
      key: "date",
      label: "Voucher Date",
      required: true,
      aliases: [
        "date",
        "voucherdate",
        "invoicedate",
        "billdate",
        "txndate",
        "entrydate",
        "vchdate",
      ],
    },
    {
      key: "voucherNumber",
      label: "Voucher / Invoice No",
      required: false,
      aliases: [
        "vouchernumber",
        "voucherno",
        "vchno",
        "invoiceno",
        "invoicenumber",
        "billno",
        "billnumber",
        "refno",
        "docno",
      ],
    },
    {
      key: "voucherType",
      label: "Voucher Type",
      required: false,
      aliases: [
        "vouchertype",
        "vchtype",
        "type",
        "transactiontype",
        "entrytype",
        "doctype",
      ],
    },
    {
      key: "partyName",
      label: "Party / Account Name",
      required: true,
      aliases: [
        "partyname",
        "party",
        "partyledger",
        "partydebitledger",
        "partyaccount",
        "customername",
        "vendorname",
        "ledgername",
        "accountname",
        "particulars",
        "debitaccount",
      ],
    },
    {
      key: "counterAccountName",
      label: "Counter / Sales / Purchase Ledger",
      required: false,
      aliases: [
        "counteraccount",
        "counterledger",
        "countertaxledger",
        "countercreditledger",
        "salesledger",
        "purchaseledger",
        "creditaccount",
        "accounthead",
        "ledger",
      ],
    },
    {
      key: "amount",
      label: "Amount",
      required: true,
      aliases: [
        "amount",
        "total",
        "totalamount",
        "netamount",
        "invoiceamount",
        "billamount",
        "value",
        "grossamount",
      ],
    },
    {
      key: "narration",
      label: "Narration / Remarks",
      required: false,
      aliases: [
        "narration",
        "remarks",
        "description",
        "notes",
        "memo",
        "comment",
      ],
    },
  ],
  units: [
    {
      key: "name",
      label: "Unit Name",
      required: true,
      aliases: ["unitname", "name", "formalname"],
    },
    {
      key: "symbol",
      label: "Symbol",
      required: true,
      aliases: ["symbol", "code", "unitsymbol", "uom"],
    },
    {
      key: "uqc",
      label: "GST UQC",
      required: false,
      aliases: ["gstuqc", "uqc", "uqccode"],
    },
    {
      key: "unitType",
      label: "Unit Type",
      required: false,
      aliases: ["unittype", "type"],
    },
    {
      key: "decimalPlaces",
      label: "Decimal Places",
      required: false,
      aliases: ["decimalplaces", "decimals", "precision"],
    },
    {
      key: "baseUnit",
      label: "Base Unit Symbol",
      required: false,
      aliases: ["baseunitsymbol", "baseunit", "primaryunit"],
    },
    {
      key: "conversion",
      label: "Conversion Factor",
      required: false,
      aliases: ["conversionfactor", "conversion", "multiplier"],
    },
    {
      key: "secondaryUnit",
      label: "Secondary Unit Symbol",
      required: false,
      aliases: ["secondaryunitsymbol", "secondaryunit", "additionalunit"],
    },
    {
      key: "isActive",
      label: "Active",
      required: false,
      aliases: ["active", "isactive"],
    },
  ],
  account_groups: [
    {
      key: "name",
      label: "Group Name",
      required: true,
      aliases: ["groupname", "name", "accountgroup"],
    },
    {
      key: "parentName",
      label: "Parent Group",
      required: false,
      aliases: ["parentgroup", "parent", "under", "parentname"],
    },
    {
      key: "nature",
      label: "Nature",
      required: false,
      aliases: ["nature", "accountnature", "rootnature"],
    },
    {
      key: "code",
      label: "Group Code",
      required: false,
      aliases: ["groupcode", "code"],
    },
    {
      key: "affectsGrossProfit",
      label: "Affects Gross Profit",
      required: false,
      aliases: ["affectsgrossprofit", "grossprofit"],
    },
    {
      key: "isActive",
      label: "Active",
      required: false,
      aliases: ["active", "isactive"],
    },
  ],
  stock_groups: [
    {
      key: "name",
      label: "Group Name",
      required: true,
      aliases: ["groupname", "name", "stockgroup"],
    },
    {
      key: "parentName",
      label: "Parent Group",
      required: false,
      aliases: ["parentgroup", "parent", "under", "parentname"],
    },
    {
      key: "alias",
      label: "Alias",
      required: false,
      aliases: ["alias", "code"],
    },
    {
      key: "shouldQuantitiesBeAdded",
      label: "Qty Added",
      required: false,
      aliases: ["qtyadded", "shouldquantitiesbeadded", "addquantities"],
    },
    {
      key: "defaultHsnSac",
      label: "Default HSN/SAC",
      required: false,
      aliases: ["defaulthsnsac", "hsn", "sac", "hsnsac"],
    },
    {
      key: "defaultGstTaxability",
      label: "Default Taxability",
      required: false,
      aliases: ["defaulttaxability", "defaultgsttaxability", "taxability"],
    },
    {
      key: "defaultGstRate",
      label: "Default GST %",
      required: false,
      aliases: ["defaultgst", "defaultgstrate", "gst%"],
    },
    {
      key: "defaultValuationMethod",
      label: "Valuation Method",
      required: false,
      aliases: ["valuationmethod", "defaultvaluationmethod"],
    },
    {
      key: "isActive",
      label: "Active",
      required: false,
      aliases: ["active", "isactive"],
    },
  ],
  stock_categories: [
    {
      key: "name",
      label: "Category Name",
      required: true,
      aliases: ["categoryname", "name", "stockcategory"],
    },
    {
      key: "parentName",
      label: "Parent Category",
      required: false,
      aliases: ["parentcategory", "parent", "under", "parentname"],
    },
    {
      key: "alias",
      label: "Alias",
      required: false,
      aliases: ["alias", "code"],
    },
    {
      key: "description",
      label: "Description",
      required: false,
      aliases: ["description", "notes"],
    },
    {
      key: "isActive",
      label: "Active",
      required: false,
      aliases: ["active", "isactive"],
    },
  ],
  godowns: [
    {
      key: "name",
      label: "Godown Name",
      required: true,
      aliases: ["godownname", "warehousename", "name", "location"],
    },
    {
      key: "code",
      label: "Code",
      required: false,
      aliases: ["code", "godowncode", "warehousecode"],
    },
    { key: "alias", label: "Alias", required: false, aliases: ["alias"] },
    {
      key: "parentName",
      label: "Parent Godown",
      required: false,
      aliases: ["parentgodown", "parent", "under", "parentname"],
    },
    {
      key: "godownType",
      label: "Godown Type",
      required: false,
      aliases: ["godowntype", "type", "classification"],
    },
    {
      key: "allowDirectStock",
      label: "Allow Direct Stock",
      required: false,
      aliases: ["allowdirectstock", "directstock"],
    },
    {
      key: "includeInStockReports",
      label: "Include in Reports",
      required: false,
      aliases: ["includeinreports", "includeinstockreports"],
    },
    {
      key: "includeInAvailableStock",
      label: "Sellable Stock",
      required: false,
      aliases: ["sellablestock", "includeinavailablestock"],
    },
    {
      key: "rollupToParentReports",
      label: "Rollup to Parent",
      required: false,
      aliases: ["rolluptoparent", "rolluptoparentreports"],
    },
    {
      key: "isDefault",
      label: "Default Godown",
      required: false,
      aliases: ["defaultgodown", "isdefault"],
    },
    {
      key: "branchGstin",
      label: "Branch GSTIN",
      required: false,
      aliases: ["branchgstin", "gstin"],
    },
    {
      key: "address",
      label: "Address",
      required: false,
      aliases: ["address", "street"],
    },
    { key: "city", label: "City", required: false, aliases: ["city", "town"] },
    {
      key: "stateCode",
      label: "State Code",
      required: false,
      aliases: ["statecode", "gststatecode"],
    },
    {
      key: "pincode",
      label: "PIN Code",
      required: false,
      aliases: ["pincode", "pin"],
    },
    {
      key: "managerName",
      label: "Manager Name",
      required: false,
      aliases: ["managername", "manager", "incharge"],
    },
    {
      key: "contactPhone",
      label: "Contact Phone",
      required: false,
      aliases: ["contactphone", "phone", "mobile"],
    },
    {
      key: "isActive",
      label: "Active",
      required: false,
      aliases: ["active", "isactive"],
    },
  ],
  ledgers: [
    {
      key: "name",
      label: "Ledger Name",
      required: true,
      aliases: ["ledgername", "accountname", "name"],
    },
    {
      key: "group",
      label: "Account Group",
      required: true,
      aliases: ["accountgroup", "group", "parentgroup", "under"],
    },
    {
      key: "code",
      label: "Ledger Code",
      required: false,
      aliases: ["ledgercode", "code"],
    },
    {
      key: "openingBalance",
      label: "Opening Balance",
      required: false,
      aliases: ["openingbalance", "opbal", "balance", "amount"],
    },
    {
      key: "drCr",
      label: "Dr/Cr",
      required: false,
      aliases: ["drcr", "side", "balancetype"],
    },
    {
      key: "gstin",
      label: "GSTIN",
      required: false,
      aliases: ["gstin", "gstno"],
    },
    {
      key: "state",
      label: "State",
      required: false,
      aliases: ["state", "placeofsupply"],
    },
    {
      key: "isActive",
      label: "Active",
      required: false,
      aliases: ["active", "isactive"],
    },
  ],
  tax_hsn: [
    {
      key: "code",
      label: "HSN / SAC Code",
      required: true,
      aliases: ["hsnsaccode", "hsnsac", "hsn", "sac", "code"],
    },
    {
      key: "description",
      label: "Description",
      required: true,
      aliases: ["description", "tariffdescription", "particulars"],
    },
    {
      key: "supplyType",
      label: "Supply Type",
      required: true,
      aliases: ["supplytype", "type"],
    },
    {
      key: "gstRate",
      label: "GST Rate %",
      required: true,
      aliases: ["gstrate", "gst%", "rate", "taxrate"],
    },
    {
      key: "cessRate",
      label: "Cess %",
      required: false,
      aliases: ["cess%", "cessrate", "cess"],
    },
    {
      key: "effectiveFrom",
      label: "Effective From",
      required: false,
      aliases: ["effectivefrom", "date"],
    },
    {
      key: "isExempt",
      label: "Exempt",
      required: false,
      aliases: ["exempt", "isexempt"],
    },
    {
      key: "isNilRated",
      label: "Nil Rated",
      required: false,
      aliases: ["nilrated", "isnilrated"],
    },
  ],
  cost_centres: [
    {
      key: "name",
      label: "Cost Centre Name",
      required: true,
      aliases: [
        "costcentrename",
        "name",
        "costcentre",
        "costcentername",
        "costcenter",
        "centrename",
      ],
    },
    {
      key: "profitCentreName",
      label: "Profit Centre",
      required: false,
      aliases: [
        "profitcentre",
        "profitcentrename",
        "defaultprofitcentre",
        "profitcentrecode",
        "profitcenter",
        "profitcentername",
        "defaultprofitcenter",
        "pc",
        "division",
        "profitcentres",
      ],
    },
    {
      key: "categoryName",
      label: "Cost Category",
      required: false,
      aliases: ["costcategory", "categoryname", "category", "costcategoryname"],
    },
    {
      key: "parentName",
      label: "Parent Cost Centre",
      required: false,
      aliases: [
        "parentcostcentre",
        "parent",
        "parentname",
        "parentcentre",
        "parentcode",
        "parentcostcenter",
        "under",
      ],
    },
    {
      key: "code",
      label: "Code",
      required: false,
      aliases: ["code", "costcentrecode", "centrecode", "shortcode"],
    },
    {
      key: "alias",
      label: "Alias",
      required: false,
      aliases: ["alias", "alternatename", "altname"],
    },
    {
      key: "type",
      label: "Type",
      required: false,
      aliases: ["type", "costcentretype", "centretype", "classification"],
    },
    {
      key: "status",
      label: "Status",
      required: false,
      aliases: ["status", "centrestatus", "state"],
    },
    {
      key: "isActive",
      label: "Active",
      required: false,
      aliases: ["active", "isactive"],
    },
    {
      key: "validFrom",
      label: "Valid From",
      required: false,
      aliases: ["validfrom", "effectivefrom", "startdate", "fromdate"],
    },
    {
      key: "validTo",
      label: "Valid To",
      required: false,
      aliases: ["validto", "effectiveto", "enddate", "todate"],
    },
    {
      key: "budgetControlMode",
      label: "Budget Control Mode",
      required: false,
      aliases: [
        "budgetcontrolmode",
        "budgetcontrol",
        "controlmode",
        "budgetpolicy",
      ],
    },
    {
      key: "sortOrder",
      label: "Sort Order",
      required: false,
      aliases: ["sortorder", "order", "displayorder", "seq", "sequence"],
    },
    {
      key: "ownerEmail",
      label: "Owner Email",
      required: false,
      aliases: [
        "owneremail",
        "manageremail",
        "manager",
        "owner",
        "incharge",
        "responsibleemail",
      ],
    },
    {
      key: "notes",
      label: "Notes",
      required: false,
      aliases: ["notes", "description", "remarks", "narration", "memo"],
    },
  ],
  profit_centres: [
    {
      key: "name",
      label: "Profit Centre Name",
      required: true,
      aliases: ["profitcentrename", "name", "profitcentre"],
    },
    {
      key: "parentName",
      label: "Parent Profit Centre",
      required: false,
      aliases: ["parentprofitcentre", "parent", "parentname"],
    },
    { key: "code", label: "Code", required: false, aliases: ["code"] },
    {
      key: "isActive",
      label: "Active",
      required: false,
      aliases: ["active", "isactive"],
    },
  ],
  goods: [
    {
      key: "name",
      label: "Item Name",
      required: true,
      aliases: ["itemname", "name", "productname", "title", "stockitem"],
    },
    {
      key: "sku",
      label: "SKU / Item Code",
      required: false,
      aliases: [
        "skuitemcode",
        "sku",
        "skupartno",
        "partno",
        "itemcode",
        "code",
        "partnumber",
      ],
    },
    { key: "alias", label: "Alias", required: false, aliases: ["alias"] },
    {
      key: "group",
      label: "Stock Group",
      required: false,
      aliases: ["stockgroup", "group", "under"],
    },
    {
      key: "category",
      label: "Stock Category",
      required: false,
      aliases: ["stockcategory", "category"],
    },
    {
      key: "brand",
      label: "Brand",
      required: false,
      aliases: ["brand", "make", "manufacturer"],
    },
    {
      key: "unit",
      label: "Primary Unit",
      required: true,
      aliases: ["primaryunit", "unit", "uom", "baseunit"],
    },
    {
      key: "altUnit1",
      label: "Alternate Unit 1",
      required: false,
      aliases: ["alternateunit1", "altunit1"],
    },
    {
      key: "altFactor1",
      label: "Alt 1 Factor",
      required: false,
      aliases: [
        "alt1factor",
        "altfactor1",
        "alt1factor1altbase",
        "factor1",
        "conversionfactor",
      ],
    },
    {
      key: "altRole1",
      label: "Alt 1 Used For",
      required: false,
      aliases: ["alt1usedfor", "altrole1", "alt1role"],
    },
    {
      key: "altUnit2",
      label: "Alternate Unit 2",
      required: false,
      aliases: ["alternateunit2", "altunit2"],
    },
    {
      key: "altFactor2",
      label: "Alt 2 Factor",
      required: false,
      aliases: ["alt2factor", "altfactor2", "alt2factor1altbase", "factor2"],
    },
    {
      key: "altRole2",
      label: "Alt 2 Used For",
      required: false,
      aliases: ["alt2usedfor", "altrole2", "alt2role"],
    },
    {
      key: "defaultPurchaseUnit",
      label: "Default Purchase Unit",
      required: false,
      aliases: ["defaultpurchaseunit", "purchaseunit"],
    },
    {
      key: "defaultSalesUnit",
      label: "Default Sales Unit",
      required: false,
      aliases: ["defaultsalesunit", "salesunit"],
    },
    {
      key: "alternateUnit",
      label: "Alternate Unit",
      required: false,
      aliases: ["alternateunit", "altunit"],
    },
    {
      key: "altUnitNumerator",
      label: "Alt Numerator",
      required: false,
      aliases: ["altnumerator", "altnumeratorprimaryqty"],
    },
    {
      key: "altUnitDenominator",
      label: "Alt Denominator",
      required: false,
      aliases: ["altdenominator", "altdenominatoraltqty"],
    },
    {
      key: "hsnSac",
      label: "HSN Code",
      required: false,
      aliases: ["hsncode", "hsn", "hsnsac"],
    },
    {
      key: "taxability",
      label: "GST Applicability",
      required: false,
      aliases: ["gstapplicability", "taxability"],
    },
    {
      key: "gstRate",
      label: "GST Rate %",
      required: false,
      aliases: ["gstrate", "gst%", "gst"],
    },
    {
      key: "cessRate",
      label: "Cess %",
      required: false,
      aliases: ["cess%", "cessrate", "cess"],
    },
    {
      key: "cessPerUnitRupees",
      label: "Cess / Unit (₹)",
      required: false,
      aliases: ["cessunit", "cessperunit"],
    },
    {
      key: "taxInclusive",
      label: "Sales Incl. Tax",
      required: false,
      aliases: ["salesincltax", "taxinclusive"],
    },
    {
      key: "isTaxInclusivePurchase",
      label: "Purchase Incl. Tax",
      required: false,
      aliases: ["purchaseincltax", "istaxinclusivepurchase"],
    },
    {
      key: "reverseCharge",
      label: "Reverse Charge (RCM)",
      required: false,
      aliases: ["reversechargercm", "reversecharge", "rcm"],
    },
    {
      key: "itcEligibility",
      label: "ITC Eligibility",
      required: false,
      aliases: ["itceligibility", "itc"],
    },
    {
      key: "sellingPrice",
      label: "Selling Price",
      required: false,
      aliases: ["sellingprice", "salesrate", "saleprice"],
    },
    {
      key: "openingRate",
      label: "Purchase / Cost",
      required: false,
      aliases: ["purchasecost", "purchasecostrate", "openingrate", "cost"],
    },
    { key: "mrp", label: "MRP (₹)", required: false, aliases: ["mrp"] },
    {
      key: "barcode",
      label: "Barcode",
      required: false,
      aliases: ["barcode", "ean"],
    },
    {
      key: "valuationMethod",
      label: "Valuation Method",
      required: false,
      aliases: ["valuationmethod", "valuation"],
    },
    {
      key: "godown",
      label: "Godown",
      required: false,
      aliases: ["godown", "warehouse", "location"],
    },
    {
      key: "openingQty",
      label: "Opening Qty",
      required: false,
      aliases: ["openingqty", "qty", "openingquantity"],
    },
    {
      key: "reorderLevel",
      label: "Reorder Level",
      required: false,
      aliases: ["reorderlevel", "reorderpoint"],
    },
    {
      key: "trailingMonthlyUsage",
      label: "Trailing Monthly Usage",
      required: false,
      aliases: ["trailingmonthlyusage", "monthlyusage", "avgmonthlyusage"],
    },
    {
      key: "reorderMinOrderQty",
      label: "Min Order Qty",
      required: false,
      aliases: ["minorderqty", "moq", "reorderminorderqty", "minimumorderqty"],
    },
    {
      key: "reorderMaxOrderQty",
      label: "Max Order Qty",
      required: false,
      aliases: ["maxorderqty", "reordermaxorderqty", "maxordercap"],
    },
    {
      key: "reorderMin",
      label: "Reorder Min",
      required: false,
      aliases: ["reordermin", "minstock", "minlevel"],
    },
    {
      key: "reorderMax",
      label: "Reorder Max",
      required: false,
      aliases: ["reordermax", "maxstock", "maxlevel"],
    },
    {
      key: "isBatchWise",
      label: "Track Batches",
      required: false,
      aliases: ["trackbatches", "isbatchwise", "batchtracking"],
    },
    {
      key: "trackExpiry",
      label: "Track Expiry",
      required: false,
      aliases: ["trackexpiry", "expirytracking"],
    },
    {
      key: "shelfLifeDays",
      label: "Shelf Life (Days)",
      required: false,
      aliases: ["shelflifedays", "shelflife"],
    },
    {
      key: "expiryAlertDays",
      label: "Expiry Alert (Days)",
      required: false,
      aliases: ["expiryalertdays", "expiryalert"],
    },
    {
      key: "openingBatch",
      label: "Opening Batch",
      required: false,
      aliases: ["openingbatch", "batchno", "batchname", "batch"],
    },
    {
      key: "openingMfgDate",
      label: "Mfg Date",
      required: false,
      aliases: ["mfgdate", "manufacturingdate", "openingmfgdate"],
    },
    {
      key: "openingExpiryDate",
      label: "Expiry Date",
      required: false,
      aliases: ["expirydate", "expdate", "openingexpirydate"],
    },
    {
      key: "isSerialWise",
      label: "Track Serials",
      required: false,
      aliases: ["trackserials", "isserialwise"],
    },
    {
      key: "allowNegativeStock",
      label: "Allow Negative",
      required: false,
      aliases: ["allownegative", "allownegativestock"],
    },
  ],
  services: [
    {
      key: "name",
      label: "Service Name",
      required: true,
      aliases: ["servicename", "name", "description"],
    },
    {
      key: "alias",
      label: "Alias",
      required: false,
      aliases: ["alias", "code"],
    },
    {
      key: "group",
      label: "Group",
      required: false,
      aliases: ["group", "stockgroup"],
    },
    {
      key: "category",
      label: "Category",
      required: false,
      aliases: ["category", "stockcategory"],
    },
    {
      key: "unit",
      label: "Billing Unit",
      required: false,
      aliases: ["billingunit", "unit", "uom"],
    },
    {
      key: "hsnSac",
      label: "SAC Code",
      required: true,
      aliases: ["saccode", "sac", "hsnsac"],
    },
    {
      key: "taxability",
      label: "GST Applicability",
      required: false,
      aliases: ["gstapplicability", "taxability"],
    },
    {
      key: "gstRate",
      label: "GST Rate %",
      required: true,
      aliases: ["gstrate", "gst%", "gst"],
    },
    {
      key: "cessRate",
      label: "Cess %",
      required: false,
      aliases: ["cess%", "cessrate"],
    },
    {
      key: "taxInclusive",
      label: "Fee Tax Inclusive",
      required: false,
      aliases: ["feetaxinclusive", "taxinclusive"],
    },
    {
      key: "reverseCharge",
      label: "Reverse Charge (RCM)",
      required: false,
      aliases: ["reversechargercm", "reversecharge", "rcm"],
    },
    {
      key: "itcEligibility",
      label: "ITC Eligibility",
      required: false,
      aliases: ["itceligibility", "itc"],
    },
    {
      key: "sellingPrice",
      label: "Standard Fee (₹)",
      required: false,
      aliases: ["standardfee", "sellingprice", "rate", "fee"],
    },
    {
      key: "openingRate",
      label: "Cost / Subcontract Rate",
      required: false,
      aliases: ["costsubcontractrate", "openingrate", "cost"],
    },
    {
      key: "description",
      label: "Invoice Description",
      required: false,
      aliases: ["invoicedescription", "description", "notes"],
    },
  ],
  price_lists: [
    {
      key: "priceLevel",
      label: "Price List Name",
      required: true,
      aliases: ["pricelistname", "pricelevel", "tier"],
    },
    {
      key: "itemName",
      label: "Item Name",
      required: true,
      aliases: ["itemname", "sku", "productname"],
    },
    {
      key: "rate",
      label: "Rate (₹)",
      required: true,
      aliases: ["rate", "price", "sellingrate"],
    },
    {
      key: "discountPercent",
      label: "Discount %",
      required: false,
      aliases: ["discount%", "discountpercent", "discount"],
    },
    {
      key: "minQty",
      label: "From Qty",
      required: false,
      aliases: ["fromqty", "minqty"],
    },
    {
      key: "maxQty",
      label: "Less Than Qty",
      required: false,
      aliases: ["lessthanqty", "maxqty"],
    },
    {
      key: "effectiveFrom",
      label: "Effective From",
      required: false,
      aliases: ["effectivefrom", "date"],
    },
  ],
  opening_stock: [
    {
      key: "itemName",
      label: "Item Name",
      required: true,
      aliases: ["itemname", "stockitem", "productname"],
    },
    {
      key: "godownName",
      label: "Godown Name",
      required: true,
      aliases: ["godownname", "godown", "warehouse"],
    },
    {
      key: "quantity",
      label: "Opening Qty",
      required: true,
      aliases: ["openingqty", "quantity", "qty"],
    },
    {
      key: "rate",
      label: "Opening Rate (₹)",
      required: true,
      aliases: ["openingrate", "rate", "costrate"],
    },
    {
      key: "batchName",
      label: "Batch / Lot No",
      required: false,
      aliases: ["batchlotno", "batchname", "batch"],
    },
    {
      key: "mfgDate",
      label: "Mfg Date",
      required: false,
      aliases: ["mfgdate", "manufacturedate"],
    },
    {
      key: "expiryDate",
      label: "Expiry Date",
      required: false,
      aliases: ["expirydate", "expdate"],
    },
  ],
};

applyRegistryToTargetFields(ENTITY_TARGET_FIELDS);

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1).fill(0);

  for (let i = 0; i < a.length; i += 1) {
    curr[0] = i + 1;
    for (let j = 0; j < b.length; j += 1) {
      const cost = a[i] === b[j] ? 0 : 1;
      curr[j + 1] = Math.min(
        (curr[j] ?? 0) + 1,
        (prev[j + 1] ?? 0) + 1,
        (prev[j] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j] ?? 0;
    }
  }
  return prev[b.length] ?? a.length;
}

function tokenizeHeader(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function computeFuzzyHeaderScore(
  rawHeader: string,
  normHeader: string,
  field: TargetFieldDefinition,
): number {
  if (!normHeader) return 0;
  const headerTokens = tokenizeHeader(rawHeader);
  let best = 0;

  for (const alias of field.aliases) {
    if (normHeader === alias) return 1.0;

    // Substring containment when alias is >= 4 chars
    if (
      alias.length >= 4 &&
      (normHeader.includes(alias) || alias.includes(normHeader))
    ) {
      const ratio =
        Math.min(normHeader.length, alias.length) /
        Math.max(normHeader.length, alias.length);
      best = Math.max(best, 0.78 + ratio * 0.16);
    }

    // Normalized Levenshtein similarity
    const maxLen = Math.max(normHeader.length, alias.length);
    if (maxLen > 0) {
      const dist = levenshteinDistance(normHeader, alias);
      const sim = 1 - dist / maxLen;
      if (sim >= 0.72) {
        best = Math.max(best, sim * 0.92);
      }
    }

    // Token overlap
    if (headerTokens.includes(alias)) {
      best = Math.max(best, 0.86);
    }
  }

  return Math.min(0.94, best);
}

/**
 * Signal 3: Profiles up to 20 non-empty sample values in a column to infer accounting field types
 * even when headers are completely generic (`Col1`, `Field_A`, etc.).
 */
function computeValuePatternScore(
  colSamples: string[],
  fieldKey: string,
  rawHeader: string,
): number {
  const nonEmpty = colSamples
    .map((v) => v.trim())
    .filter((v) => v !== "")
    .slice(0, 20);
  if (nonEmpty.length === 0) return 0;

  const matchRate = (re: RegExp) =>
    nonEmpty.filter((v) => re.test(v)).length / nonEmpty.length;

  switch (fieldKey) {
    case "gstin": {
      const rate = matchRate(GSTIN_REGEX);
      return rate >= 0.5 ? 0.7 + rate * 0.15 : 0;
    }
    case "pan": {
      const rate = matchRate(PAN_REGEX);
      return rate >= 0.5 ? 0.68 + rate * 0.15 : 0;
    }
    case "hsnSac": {
      const rate = matchRate(HSN_REGEX);
      return rate >= 0.6 ? 0.68 + rate * 0.14 : 0;
    }
    case "phone": {
      const rate = matchRate(PHONE_REGEX);
      return rate >= 0.5 ? 0.68 + rate * 0.15 : 0;
    }
    case "email": {
      const rate = matchRate(EMAIL_REGEX);
      return rate >= 0.5 ? 0.7 + rate * 0.15 : 0;
    }
    case "date": {
      const rate = matchRate(DATE_REGEX);
      return rate >= 0.6 ? 0.68 + rate * 0.15 : 0;
    }
    case "unit": {
      const rate = matchRate(UQC_REGEX);
      return rate >= 0.5 ? 0.68 + rate * 0.15 : 0;
    }
    case "drCr": {
      const rate = matchRate(DR_CR_REGEX);
      return rate >= 0.6 ? 0.7 + rate * 0.15 : 0;
    }
    case "gstRate": {
      const rate = matchRate(GST_SLAB_REGEX);
      const headerHint = /gst|tax|%/i.test(rawHeader) ? 0.1 : 0;
      return rate >= 0.7 ? 0.65 + rate * 0.1 + headerHint : 0;
    }
    case "openingBalance":
    case "amount":
    case "sellingPrice":
    case "openingRate": {
      const rate = matchRate(MONEY_REGEX);
      if (rate < 0.7) return 0;
      return 0.65 + rate * 0.08;
    }
    default:
      return 0;
  }
}

export class FieldMappingEngine {
  static autoMapColumns(params: {
    entityType: MappableEntityType;
    headers: string[];
    sampleRows: string[][];
    presetMap?: Record<string, string>; // sourceNormalizedHeader -> targetFieldKey
  }): AutoMappingResult {
    const targetFields = ENTITY_TARGET_FIELDS[params.entityType];
    const normalisedHeaders = params.headers.map(normaliseHeader);

    type CandidateMatch = {
      colIdx: number;
      fieldKey: string;
      score: number;
      tier: MappingConfidenceTier;
      reason: string;
    };

    const candidates: CandidateMatch[] = [];

    for (let colIdx = 0; colIdx < params.headers.length; colIdx += 1) {
      const rawHeader = params.headers[colIdx] ?? "";
      const normHeader = normalisedHeaders[colIdx] ?? "";
      const colSamples = params.sampleRows.map((r) => r[colIdx] ?? "");

      // Check saved company preset first
      const presetTarget = params.presetMap?.[normHeader];
      if (presetTarget && targetFields.some((f) => f.key === presetTarget)) {
        candidates.push({
          colIdx,
          fieldKey: presetTarget,
          score: 1.0,
          tier: "exact",
          reason: "Saved mapping preset",
        });
        continue;
      }

      for (const field of targetFields) {
        // Signal 1: Exact normalized header alias match
        if (normHeader && field.aliases.includes(normHeader)) {
          candidates.push({
            colIdx,
            fieldKey: field.key,
            // Preserve legacy "MRP" -> sellingPrice fuzzy match when no dedicated Selling Price column is present
            score: field.key === "mrp" && normHeader === "mrp" ? 0.72 : 1.0,
            tier:
              field.key === "mrp" && normHeader === "mrp" ? "high" : "exact",
            reason: `Exact header match (${field.label})`,
          });
          continue;
        }

        // Signal 2: Fuzzy token overlap & Levenshtein distance
        const fuzzyScore = computeFuzzyHeaderScore(
          rawHeader,
          normHeader,
          field,
        );

        // Signal 3: Value pattern profiling across sample rows
        const patternScore = computeValuePatternScore(
          colSamples,
          field.key,
          rawHeader,
        );

        if (fuzzyScore >= 0.75) {
          const combined = Math.min(
            0.94,
            fuzzyScore + (patternScore > 0 ? 0.04 : 0),
          );
          candidates.push({
            colIdx,
            fieldKey: field.key,
            score: combined,
            tier: "high",
            reason: `Header similarity (${Math.round(combined * 100)}%)`,
          });
        } else if (patternScore >= 0.65) {
          candidates.push({
            colIdx,
            fieldKey: field.key,
            score: patternScore,
            tier: "suggested",
            reason: `Detected ${field.label} value pattern`,
          });
        }
      }
    }

    // Greedy highest-score bipartite assignment (one target field per source column)
    candidates.sort((a, b) => b.score - a.score);
    const assignedCols = new Set<number>();
    const assignedFields = new Set<string>();
    const matchByCol = new Map<number, CandidateMatch>();
    const columnMap: Record<string, number> = {};

    for (const cand of candidates) {
      if (assignedCols.has(cand.colIdx) || assignedFields.has(cand.fieldKey)) {
        continue;
      }
      assignedCols.add(cand.colIdx);
      assignedFields.add(cand.fieldKey);
      matchByCol.set(cand.colIdx, cand);
      columnMap[cand.fieldKey] = cand.colIdx;
    }

    const suggestions: ColumnMappingSuggestion[] = params.headers.map(
      (header, colIdx) => {
        const match = matchByCol.get(colIdx);
        if (!match) {
          return {
            sourceColumnIndex: colIdx,
            sourceHeader: header,
            targetField: null,
            confidence: 0,
            tier: "unmapped",
            reason: "No matching field detected",
          };
        }
        return {
          sourceColumnIndex: colIdx,
          sourceHeader: header,
          targetField: match.fieldKey,
          confidence: Number(match.score.toFixed(2)),
          tier: match.tier,
          reason: match.reason,
        };
      },
    );

    const mappedScores = suggestions
      .filter((s) => s.targetField !== null)
      .map((s) => s.confidence);
    const overallConfidence =
      mappedScores.length > 0
        ? Number(
            (
              mappedScores.reduce((acc, v) => acc + v, 0) / mappedScores.length
            ).toFixed(2),
          )
        : 0;

    return {
      entityType: params.entityType,
      targetFields,
      suggestions,
      columnMap,
      overallConfidence,
    };
  }

  static transformRows(params: {
    entityType: MappableEntityType;
    rows: string[][];
    columnMap: Record<string, number>;
  }): TransformRowsResult {
    const targetFields = ENTITY_TARGET_FIELDS[params.entityType];
    const validRows: TransformedImportRow[] = [];
    const invalidRows: TransformedImportRow[] = [];
    const warnings: string[] = [];

    const normalizeDecimal = (raw: string, decimals = 2): string => {
      const cleaned = sanitizeImportedCell(raw)
        .replace(/[₹$,\s]/g, "")
        .replace(/(?:dr|cr)\.?$/i, "");
      if (!cleaned) return new Decimal(0).toFixed(decimals);
      try {
        return new Decimal(cleaned).abs().toFixed(decimals);
      } catch {
        return new Decimal(0).toFixed(decimals);
      }
    };

    const inferSide = (rawSide: string, rawAmount: string): "Dr" | "Cr" => {
      const side = rawSide.trim().toLowerCase();
      if (side === "cr" || side === "credit" || side === "c") return "Cr";
      if (side === "dr" || side === "debit" || side === "d") return "Dr";
      if (/\bcr\.?$/i.test(rawAmount.trim())) return "Cr";
      return "Dr";
    };

    for (let i = 0; i < params.rows.length; i += 1) {
      const row = params.rows[i]!;
      const rowNumber = i + 2;
      const values: Record<string, string> = {};
      const rowErrors: string[] = [];
      const rowWarnings: string[] = [];

      for (const field of targetFields) {
        const colIdx = params.columnMap[field.key];
        const rawCell =
          colIdx !== undefined && colIdx >= 0 ? (row[colIdx] ?? "") : "";
        values[field.key] = sanitizeImportedCell(rawCell);
      }

      // Skip completely empty rows or residual template format hint rows
      if (
        Object.values(values).every((v) => v === "") ||
        row.some((cell) => cell.trim().startsWith("↳ "))
      ) {
        continue;
      }

      for (const field of targetFields) {
        if (field.required && !values[field.key]) {
          rowErrors.push(`Missing required field "${field.label}"`);
        }
      }

      if (params.entityType === "parties") {
        const rawBalCol = params.columnMap["openingBalance"];
        const rawBal =
          rawBalCol !== undefined && rawBalCol >= 0
            ? (row[rawBalCol] ?? "")
            : "";
        values["openingBalance"] = normalizeDecimal(
          values["openingBalance"] ?? "",
          2,
        );
        values["drCr"] = inferSide(values["drCr"] ?? "", rawBal);
        if (values["gstin"]) {
          values["gstin"] = values["gstin"].toUpperCase();
          if (!GSTIN_REGEX.test(values["gstin"])) {
            rowWarnings.push(
              `Row ${rowNumber}: GSTIN "${values["gstin"]}" is not a standard 15-char Indian GSTIN.`,
            );
          }
        }
        if (values["pan"]) {
          values["pan"] = values["pan"].toUpperCase();
        }
      } else if (
        params.entityType === "items" ||
        params.entityType === "goods" ||
        params.entityType === "services"
      ) {
        const isServiceEntity =
          params.entityType === "services" ||
          (values["itemType"] ?? "").toLowerCase() === "service";
        values["itemType"] = isServiceEntity ? "service" : "stock";
        values["group"] = values["group"] || "Primary";
        values["unit"] = (
          values["unit"] || (isServiceEntity ? "HRS" : "NOS")
        ).toUpperCase();
        values["gstRate"] = normalizeDecimal(
          (values["gstRate"] ?? "0").replace(/%/g, ""),
          2,
        );
        if (values["cessRate"] !== undefined) {
          values["cessRate"] = normalizeDecimal(
            (values["cessRate"] ?? "0").replace(/%/g, ""),
            2,
          );
        }
        values["openingQty"] = isServiceEntity
          ? "0.0000"
          : normalizeDecimal(values["openingQty"] ?? "0", 4);
        values["openingRate"] = normalizeDecimal(
          values["openingRate"] ?? "0",
          2,
        );
        if (values["buyingPrice"]?.trim()) {
          values["buyingPrice"] = normalizeDecimal(values["buyingPrice"], 2);
        }
        values["sellingPrice"] = normalizeDecimal(
          values["sellingPrice"] ?? "0",
          2,
        );
        const hsn = (values["hsnSac"] ?? "").trim();
        if (!isServiceEntity && hsn.startsWith("99")) {
          rowErrors.push(
            `Row ${rowNumber}: Goods cannot use Services SAC code "${hsn}" starting with 99.`,
          );
        }
        if (isServiceEntity && hsn && !hsn.startsWith("99")) {
          rowErrors.push(
            `Row ${rowNumber}: Service SAC code "${hsn}" must start with 99.`,
          );
        }
        const baseUpper = (values["unit"] ?? "").trim().toUpperCase();
        const seenAlts = new Set<string>();
        const parsedInlineAlts: Array<{ sym: string; role: string }> = [];
        for (const [uKey, fKey, rKey, label] of [
          ["altUnit1", "altFactor1", "altRole1", "Alt 1 Factor"],
          ["altUnit2", "altFactor2", "altRole2", "Alt 2 Factor"],
        ] as const) {
          const altU = (values[uKey] ?? "").trim();
          const altF = (values[fKey] ?? "").trim();
          const altRoleNorm = normalizeImportUnitRoleLabel(values[rKey]);
          if (values[rKey] !== undefined && (altU || values[rKey]?.trim())) {
            values[rKey] = altRoleNorm;
          }
          if (altU || altF) {
            if (!altU || !altF) {
              rowErrors.push(
                `Row ${rowNumber}: Both ${label} and Alternate Unit must be provided together.`,
              );
            } else {
              const altUpper = altU.toUpperCase();
              if (baseUpper && altUpper === baseUpper) {
                rowErrors.push(
                  `Row ${rowNumber}: Alternate unit "${altU}" cannot match Base unit "${values["unit"]}".`,
                );
              } else if (seenAlts.has(altUpper)) {
                rowErrors.push(
                  `Row ${rowNumber}: Duplicate alternate unit "${altU}" on the same item.`,
                );
              } else {
                seenAlts.add(altUpper);
                parsedInlineAlts.push({ sym: altUpper, role: altRoleNorm });
              }
              try {
                const dec = new Decimal(altF);
                if (!dec.isFinite() || dec.lte(0) || dec.decimalPlaces() > 6) {
                  rowErrors.push(
                    `Row ${rowNumber}: ${label} must be > 0 with at most 6 decimal places.`,
                  );
                } else {
                  values[fKey] = dec.toFixed(6);
                }
              } catch {
                rowErrors.push(
                  `Row ${rowNumber}: ${label} "${altF}" is not a valid decimal.`,
                );
              }
            }
          }
        }
        const defPurUpper = (values["defaultPurchaseUnit"] ?? "")
          .trim()
          .toUpperCase();
        if (defPurUpper) {
          values["defaultPurchaseUnit"] = defPurUpper;
          const matchedPur = parsedInlineAlts.find(
            (a) => a.sym === defPurUpper,
          );
          if (
            matchedPur &&
            matchedPur.role !== "both" &&
            matchedPur.role !== "purchase"
          ) {
            rowErrors.push(
              `Row ${rowNumber}: Default purchase unit "${defPurUpper}" cannot use an alternate unit restricted to "${matchedPur.role}".`,
            );
          }
        }
        const defSalesUpper = (values["defaultSalesUnit"] ?? "")
          .trim()
          .toUpperCase();
        if (defSalesUpper) {
          values["defaultSalesUnit"] = defSalesUpper;
          const matchedSales = parsedInlineAlts.find(
            (a) => a.sym === defSalesUpper,
          );
          if (
            matchedSales &&
            matchedSales.role !== "both" &&
            matchedSales.role !== "sales"
          ) {
            rowErrors.push(
              `Row ${rowNumber}: Default sales unit "${defSalesUpper}" cannot use an alternate unit restricted to "${matchedSales.role}".`,
            );
          }
        }
        const reorderRaw = (
          values["reorderLevel"] ??
          values["reorderMin"] ??
          ""
        ).trim();
        if (reorderRaw) {
          const reorderCheck = validateImportedReorderLevel({
            reorderLevel: reorderRaw,
            baseUnitSymbol: values["baseUnit"] || values["unit"] || null,
            altUnitSymbols: [values["altUnit1"], values["altUnit2"]].filter(
              Boolean,
            ),
            trailing12MonthMonthlyUsage: values["trailingMonthlyUsage"] || null,
          });
          if (!reorderCheck.valid && reorderCheck.error) {
            rowErrors.push(`Row ${rowNumber}: ${reorderCheck.error}`);
          } else if (reorderCheck.warning) {
            rowWarnings.push(`Row ${rowNumber}: ${reorderCheck.warning}`);
          }
        }
        const minOrderRaw = (values["reorderMinOrderQty"] ?? "").trim();
        const maxOrderRaw = (
          values["reorderMaxOrderQty"] ??
          values["reorderMax"] ??
          ""
        ).trim();
        if (minOrderRaw && maxOrderRaw) {
          try {
            const minDec = new Decimal(minOrderRaw);
            const maxDec = new Decimal(maxOrderRaw);
            if (minDec.isFinite() && maxDec.isFinite() && maxDec.lt(minDec)) {
              rowErrors.push(
                `Row ${rowNumber}: Max order qty (${maxOrderRaw}) cannot be less than Min order qty (${minOrderRaw}).`,
              );
            }
          } catch {
            // Non-numeric handled downstream
          }
        }
        const mfgRaw = (values["openingMfgDate"] ?? "").trim();
        const expRaw = (values["openingExpiryDate"] ?? "").trim();
        if (
          mfgRaw &&
          expRaw &&
          /^\d{4}-\d{2}-\d{2}$/.test(mfgRaw) &&
          /^\d{4}-\d{2}-\d{2}$/.test(expRaw) &&
          expRaw < mfgRaw
        ) {
          rowErrors.push(
            `Row ${rowNumber}: Expiry date (${expRaw}) cannot be earlier than Mfg date (${mfgRaw}).`,
          );
        }
      } else if (params.entityType === "units") {
        values["symbol"] = (
          values["symbol"] ||
          values["name"] ||
          ""
        ).toUpperCase();
        const rawUqc = (values["uqc"] || "OTH").trim().toUpperCase();
        values["uqc"] = (rawUqc.split(/[-\s]/)[0] || "OTH").slice(0, 8);
        values["unitType"] =
          (values["unitType"] ?? "simple").toLowerCase() === "compound"
            ? "compound"
            : "simple";
        const dp = Number.parseInt(values["decimalPlaces"] || "2", 10);
        if (Number.isNaN(dp) || dp < 0 || dp > 4) {
          rowErrors.push(
            `Row ${rowNumber}: Decimal Places must be an integer 0..4.`,
          );
        } else {
          values["decimalPlaces"] = String(dp);
        }
        if (values["unitType"] === "compound") {
          const conv = Number(values["conversion"] || "0");
          if (!values["baseUnit"] || !values["secondaryUnit"] || !(conv > 0)) {
            rowErrors.push(
              `Row ${rowNumber}: Compound unit requires Base Unit Symbol, Conversion > 0, and Secondary Unit Symbol.`,
            );
          }
        }
      } else if (params.entityType === "godowns") {
        const gType = (values["godownType"] || "standard").toLowerCase();
        values["godownType"] = gType;
        if (gType === "sub_godown_group") {
          values["allowDirectStock"] = "No";
        }
        if (
          values["stateCode"] &&
          !/^\d{2}$/.test(values["stateCode"].trim())
        ) {
          rowWarnings.push(
            `Row ${rowNumber}: State Code "${values["stateCode"]}" should be a 2-digit Indian GST state code.`,
          );
        }
        if (values["pincode"] && !/^\d{6}$/.test(values["pincode"].trim())) {
          rowWarnings.push(
            `Row ${rowNumber}: PIN Code "${values["pincode"]}" is not 6 digits.`,
          );
        }
      } else if (params.entityType === "cost_centres") {
        const CC_TYPE_ALIASES: Record<string, string> = {
          sales: "selling",
          admin: "administration",
        };
        const VALID_CC_TYPES = new Set([
          "production",
          "service",
          "administration",
          "selling",
          "project",
          "other",
        ]);
        const VALID_CENTRE_STATUSES = new Set(["active", "blocked", "closed"]);
        const BUDGET_MODE_ALIASES: Record<string, string> = {
          none: "off",
          soft_warn: "warn",
          hard_block: "block",
        };
        const VALID_BUDGET_MODES = new Set(["off", "warn", "block"]);

        if (values["code"]) {
          values["code"] = values["code"].trim().toUpperCase();
          if (values["code"].length > 32) {
            rowErrors.push(
              `Row ${rowNumber}: Code "${values["code"]}" exceeds 32 characters.`,
            );
          }
        }
        const rawTypeRaw = (values["type"] ?? "").trim().toLowerCase();
        const rawType = CC_TYPE_ALIASES[rawTypeRaw] ?? rawTypeRaw;
        if (rawType) {
          if (!VALID_CC_TYPES.has(rawType)) {
            rowErrors.push(
              `Row ${rowNumber}: Invalid Type "${values["type"]}". Expected production, service, administration, selling, project, or other.`,
            );
          } else {
            values["type"] = rawType;
          }
        } else {
          values["type"] = "other";
        }

        const rawStatus = (values["status"] ?? "").trim().toLowerCase();
        const rawActive = (values["isActive"] ?? "").trim().toLowerCase();
        if (rawStatus) {
          if (
            rawStatus === "yes" ||
            rawStatus === "true" ||
            rawStatus === "1"
          ) {
            values["status"] = "active";
          } else if (
            rawStatus === "no" ||
            rawStatus === "false" ||
            rawStatus === "0"
          ) {
            values["status"] = "closed";
          } else if (VALID_CENTRE_STATUSES.has(rawStatus)) {
            values["status"] = rawStatus;
          } else {
            rowErrors.push(
              `Row ${rowNumber}: Invalid Status "${values["status"]}". Expected active, blocked, or closed.`,
            );
          }
        } else if (rawActive) {
          if (
            rawActive === "no" ||
            rawActive === "false" ||
            rawActive === "0" ||
            rawActive === "closed"
          ) {
            values["status"] = "closed";
          } else if (rawActive === "blocked") {
            values["status"] = "blocked";
          } else {
            values["status"] = "active";
          }
        } else {
          values["status"] = "active";
        }

        const normalizeDateField = (
          key: "validFrom" | "validTo",
          label: string,
        ) => {
          const raw = (values[key] ?? "").trim();
          if (!raw) return;
          if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
            values[key] = raw;
            return;
          }
          const dmyMatch = raw.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
          if (dmyMatch) {
            values[key] = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
            return;
          }
          rowErrors.push(
            `Row ${rowNumber}: Invalid ${label} "${raw}". Use YYYY-MM-DD.`,
          );
        };
        normalizeDateField("validFrom", "Valid From");
        normalizeDateField("validTo", "Valid To");
        if (
          values["validFrom"] &&
          values["validTo"] &&
          /^\d{4}-\d{2}-\d{2}$/.test(values["validFrom"]) &&
          /^\d{4}-\d{2}-\d{2}$/.test(values["validTo"]) &&
          values["validTo"] < values["validFrom"]
        ) {
          rowErrors.push(
            `Row ${rowNumber}: Valid To (${values["validTo"]}) cannot be earlier than Valid From (${values["validFrom"]}).`,
          );
        }

        const rawBudgetRaw = (values["budgetControlMode"] ?? "")
          .trim()
          .toLowerCase()
          .replace(/[\s-]+/g, "_");
        const rawBudgetMode = BUDGET_MODE_ALIASES[rawBudgetRaw] ?? rawBudgetRaw;
        if (rawBudgetMode) {
          if (!VALID_BUDGET_MODES.has(rawBudgetMode)) {
            rowErrors.push(
              `Row ${rowNumber}: Invalid Budget Control Mode "${values["budgetControlMode"]}". Expected off, warn, or block.`,
            );
          } else {
            values["budgetControlMode"] = rawBudgetMode;
          }
        }

        const rawSort = (values["sortOrder"] ?? "").trim();
        if (rawSort) {
          if (!/^\d+$/.test(rawSort)) {
            rowErrors.push(
              `Row ${rowNumber}: Sort Order "${rawSort}" must be an integer between 0 and 9999.`,
            );
          } else {
            const n = Number.parseInt(rawSort, 10);
            if (n < 0 || n > 9999) {
              rowErrors.push(
                `Row ${rowNumber}: Sort Order "${rawSort}" must be between 0 and 9999.`,
              );
            } else {
              values["sortOrder"] = String(n);
            }
          }
        }

        const rawOwnerEmail = (values["ownerEmail"] ?? "").trim();
        if (
          rawOwnerEmail &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawOwnerEmail)
        ) {
          rowErrors.push(
            `Row ${rowNumber}: Owner Email "${rawOwnerEmail}" is not a valid email address.`,
          );
        } else if (rawOwnerEmail) {
          values["ownerEmail"] = rawOwnerEmail.toLowerCase();
        }
      } else if (params.entityType === "ledgers") {
        const rawBal = values["openingBalance"] ?? "0";
        values["openingBalance"] = normalizeDecimal(rawBal, 2);
        values["drCr"] = inferSide(values["drCr"] ?? "", rawBal);
      } else if (params.entityType === "tax_hsn") {
        const code = (values["code"] ?? "").trim();
        const isServ = (values["supplyType"] ?? "")
          .toLowerCase()
          .startsWith("serv");
        values["supplyType"] = isServ ? "services" : "goods";
        values["gstRate"] = normalizeDecimal(
          (values["gstRate"] ?? "0").replace(/%/g, ""),
          2,
        );
        if (isServ && !code.startsWith("99")) {
          rowErrors.push(
            `Row ${rowNumber}: Service SAC code "${code}" must start with 99.`,
          );
        }
        if (!isServ && code.startsWith("99")) {
          rowErrors.push(
            `Row ${rowNumber}: Goods HSN code "${code}" cannot start with 99.`,
          );
        }
      } else if (params.entityType === "price_lists") {
        values["rate"] = normalizeDecimal(values["rate"] ?? "0", 2);
        values["discountPercent"] = normalizeDecimal(
          values["discountPercent"] ?? "0",
          2,
        );
      } else if (params.entityType === "opening_stock") {
        values["quantity"] = normalizeDecimal(values["quantity"] ?? "0", 4);
        values["rate"] = normalizeDecimal(values["rate"] ?? "0", 2);
        if (new Decimal(values["quantity"]!).lte(0)) {
          rowErrors.push(
            `Row ${rowNumber}: Opening Qty must be greater than 0.`,
          );
        }
      } else if (params.entityType === "opening_balances") {
        const rawAmtCol = params.columnMap["amount"];
        const rawAmt =
          rawAmtCol !== undefined && rawAmtCol >= 0
            ? (row[rawAmtCol] ?? "")
            : "";
        values["amount"] = normalizeDecimal(values["amount"] ?? "0", 2);
        values["drCr"] = inferSide(values["drCr"] ?? "", rawAmt);
      } else if (params.entityType === "vouchers") {
        values["amount"] = normalizeDecimal(values["amount"] ?? "0", 2);
        values["voucherType"] = (
          values["voucherType"] || "sales"
        ).toLowerCase();
      }

      warnings.push(...rowWarnings);
      const item: TransformedImportRow = {
        rowNumber,
        values,
        errors: rowErrors,
        warnings: rowWarnings,
      };
      if (rowErrors.length > 0) {
        invalidRows.push(item);
      } else {
        validRows.push(item);
      }
    }

    return {
      entityType: params.entityType,
      validRows,
      invalidRows,
      warnings,
    };
  }
}
