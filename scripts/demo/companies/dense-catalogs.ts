import { calculateGstinChecksum } from "../../../packages/tax/src/index";
import type { DemoCompanyKey } from "./types";

function validGstin(prefix14: string): string {
  const clean = prefix14.trim().toUpperCase().slice(0, 14);
  return `${clean}${calculateGstinChecksum(clean)}`;
}

export interface CityCoord {
  city: string;
  stateCode: string;
  pincode: string;
  lat: string;
  lng: string;
}

export const INDIA_ROOFTOP_COORDS: Record<string, CityCoord> = {
  mumbai: { city: "Mumbai", stateCode: "27", pincode: "400013", lat: "19.002010", lng: "72.842310" },
  pune: { city: "Pune", stateCode: "27", pincode: "411004", lat: "18.520430", lng: "73.856744" },
  nagpur: { city: "Nagpur", stateCode: "27", pincode: "440010", lat: "21.145800", lng: "79.088155" },
  ahmedabad: { city: "Ahmedabad", stateCode: "24", pincode: "380015", lat: "23.022505", lng: "72.571362" },
  rajkot: { city: "Rajkot", stateCode: "24", pincode: "360002", lat: "22.303894", lng: "70.802160" },
  surat: { city: "Surat", stateCode: "24", pincode: "395003", lat: "21.170240", lng: "72.831062" },
  delhi: { city: "New Delhi", stateCode: "07", pincode: "110001", lat: "28.631451", lng: "77.216667" },
  gurugram: { city: "Gurugram", stateCode: "06", pincode: "122002", lat: "28.459497", lng: "77.026638" },
  noida: { city: "Noida", stateCode: "09", pincode: "201301", lat: "28.535516", lng: "77.391029" },
  bengaluru: { city: "Bengaluru", stateCode: "29", pincode: "560001", lat: "12.971599", lng: "77.594566" },
  chennai: { city: "Chennai", stateCode: "33", pincode: "600002", lat: "13.082680", lng: "80.270718" },
};

export interface DensePartySeed {
  key: string;
  name: string;
  role: "customer" | "supplier" | "both";
  cityKey: keyof typeof INDIA_ROOFTOP_COORDS;
  gstinPrefix14: string | null;
  registrationType: "regular" | "composition" | "unregistered" | "export";
  creditPeriodDays: number;
  creditLimit: string;
  msmeNumber?: string;
  msmeCategory?: "micro" | "small" | "medium";
  tdsSection?: string;
  addressLine: string;
  phone: string;
  email: string;
  remarks?: string;
  healthState: "healthy" | "approaching" | "overdue";
}

export interface DenseItemSeed {
  sku: string;
  name: string;
  itemType: "stock" | "service" | "non_stock";
  groupName: string;
  categoryName: string;
  hsnSac: string;
  gstRate: string;
  baseUnit: string;
  altUnit?: { name: string; symbol: string; uqc: string; factor: string };
  mrp?: string;
  sellingPrice: string;
  buyingPrice: string;
  reorderLevel: string;
  stockHealth: "healthy" | "low" | "out";
  openingQty: string;
  isBatchWise?: boolean;
  trackExpiry?: boolean;
  shelfLifeDays?: number;
  barcode?: string;
  brand?: string;
  cessRate?: string;
}

export interface DenseCompanyCatalog {
  companyKey: DemoCompanyKey;
  companyCoordKey: keyof typeof INDIA_ROOFTOP_COORDS;
  segments: ReadonlyArray<{ code: string; name: string; description: string }>;
  profitCentres: ReadonlyArray<{ code: string; name: string; segmentCode: string }>;
  costCentres: ReadonlyArray<{
    code: string;
    name: string;
    type: "production" | "service" | "administration" | "selling" | "project" | "other";
    pcCode: string;
  }>;
  stockGroups: ReadonlyArray<{ name: string; defaultHsn: string; defaultGst: string }>;
  stockCategories: ReadonlyArray<{ name: string; description: string }>;
  banks: ReadonlyArray<{
    name: string;
    bankName: string;
    last4: string;
    ifsc: string;
    openingBalance: string;
  }>;
  bankRules: ReadonlyArray<{ pattern: string; targetAccountHint: string }>;
  parties: DensePartySeed[];
  items: DenseItemSeed[];
  bomLines?: ReadonlyArray<{
    parentSku: string;
    componentSku: string;
    qty: string;
    scrapPct: string;
    unit: string;
  }>;
  automations: ReadonlyArray<{
    name: string;
    kind: "recurring_entry" | "reminder_sweep";
    status: "active" | "paused";
    mode: "draft" | "post";
    cronDesc: string;
    daysAfterDue?: number;
  }>;
  captureDocs: ReadonlyArray<{
    fileName: string;
    kind: "purchase_bill" | "expense_receipt" | "invoice";
    status: "ready" | "needs_review" | "confirmed";
    vendorName: string;
    vendorGstin: string;
    invoiceNo: string;
    taxable: string;
    gst: string;
    total: string;
    confidence: string;
    riskFlag?: string;
  }>;
  customDocTypes: ReadonlyArray<{
    code: string;
    name: string;
    description: string;
    category: "accounting" | "inventory" | "memo";
    baseVoucherType: "journal" | "payment" | "sales" | "purchase";
    prefix: string;
    fields: ReadonlyArray<{ key: string; label: string; type: string; colSpan: number }>;
  }>;
  aiNotes: ReadonlyArray<{ text: string; source: string }>;
  aiChats: ReadonlyArray<{
    title: string;
    userPrompt: string;
    assistantReply: string;
    toolName: string;
    todoItems?: ReadonlyArray<{ label: string; status: "done" | "in_progress" | "pending" }>;
  }>;
  stagedDrafts: ReadonlyArray<{
    entityType: "purchase_bill" | "stock_item" | "journal";
    label: string;
    summary: string;
    routeHint: string;
    payload: Record<string, unknown>;
  }>;
  workTasks: ReadonlyArray<{
    title: string;
    description: string;
    status: "todo" | "doing" | "review" | "done";
    priority: "low" | "medium" | "high" | "urgent";
    daysFromToday: number;
    labels: string[];
    comment?: string;
  }>;
  score: {
    overall: number;
    band: string;
    pillars: Record<string, { score: number; label: string }>;
    opportunities: Array<{ title: string; impact: string; href: string }>;
  };
}

export function buildPartyGstin(p: DensePartySeed): string | null {
  if (!p.gstinPrefix14) return null;
  return validGstin(p.gstinPrefix14);
}

export const DENSE_COMPANY_CATALOGS: Record<DemoCompanyKey, DenseCompanyCatalog> = {
  // =========================================================================
  // COMPANY #1: APEX PRECISION DISTRIBUTORS PVT. LTD. (MH 27 — FMCG & B2B)
  // =========================================================================
  fmcg_distributor: {
    companyKey: "fmcg_distributor",
    companyCoordKey: "mumbai",
    segments: [
      { code: "SEG-GT", name: "General Trade", description: "Regional kirana & wholesale distribution" },
      { code: "SEG-MT", name: "Modern Trade & HoReCa", description: "Supermarkets, institutional & hotel chains" },
    ],
    profitCentres: [
      { code: "PC-MUM", name: "Mumbai Metro", segmentCode: "SEG-GT" },
      { code: "PC-PUN", name: "Pune & West MH", segmentCode: "SEG-GT" },
      { code: "PC-NGP", name: "Vidarbha & HoReCa", segmentCode: "SEG-MT" },
    ],
    costCentres: [
      { code: "CC-MUM-WH", name: "Mumbai Central Hub", type: "selling", pcCode: "PC-MUM" },
      { code: "CC-PUN-WH", name: "Pune Regional Depot", type: "selling", pcCode: "PC-PUN" },
      { code: "CC-NGP-CLD", name: "Nagpur Cold Storage", type: "production", pcCode: "PC-NGP" },
      { code: "CC-FLT-LOG", name: "Fleet & Cold-Chain Logistics", type: "selling", pcCode: "PC-MUM" },
      { code: "CC-ADM-HO", name: "Corporate Admin (Mumbai)", type: "administration", pcCode: "PC-MUM" },
    ],
    stockGroups: [
      { name: "Breakfast & Staples", defaultHsn: "1904", defaultGst: "5" },
      { name: "Beverages & Juices", defaultHsn: "2202", defaultGst: "12" },
      { name: "Personal & Home Care", defaultHsn: "3401", defaultGst: "18" },
      { name: "Distribution Services", defaultHsn: "9967", defaultGst: "18" },
    ],
    stockCategories: [
      { name: "Fast Moving (A)", description: "High velocity SKUs, weekly replenishment" },
      { name: "Seasonal / Cold Chain", description: "Batch & expiry sensitive lines" },
      { name: "Institutional Bulk", description: "Carton & case packs for HoReCa" },
    ],
    banks: [
      { name: "HDFC Bank Current (Mumbai)", bankName: "HDFC Bank", last4: "4821", ifsc: "HDFC0000240", openingBalance: "1485000.00" },
      { name: "ICICI Collections OD", bankName: "ICICI Bank", last4: "7710", ifsc: "ICIC0000011", openingBalance: "620000.00" },
    ],
    bankRules: [
      { pattern: "NEFT", targetAccountHint: "Sales" },
      { pattern: "UPI", targetAccountHint: "Sales" },
      { pattern: "TCI FREIGHT", targetAccountHint: "Freight" },
      { pattern: "RENT", targetAccountHint: "Rent" },
    ],
    parties: [
      // Customers (16)
      { key: "c-sahayadri", name: "Sahyadri Supermart LLP", role: "customer", cityKey: "mumbai", gstinPrefix14: "27AABCS4410K1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "500000.00", addressLine: "Lower Parel West", phone: "+919820112201", email: "ap@sahyadrisupermart.in", remarks: "Prefers morning delivery before 9 AM; always attach e-Invoice QR on gate pass.", healthState: "healthy" },
      { key: "c-deccan", name: "Deccan Fresh Grocers Pvt. Ltd.", role: "customer", cityKey: "pune", gstinPrefix14: "27AABCD2281M1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "400000.00", addressLine: "FC Road, Shivajinagar", phone: "+919822112202", email: "accounts@deccanfresh.in", remarks: "Approaching credit limit — confirm receipt before releasing next carton dispatch.", healthState: "approaching" },
      { key: "c-vidarbha", name: "Vidarbha Wholesale Mart", role: "customer", cityKey: "nagpur", gstinPrefix14: "27AABCV3109N1Z", registrationType: "regular", creditPeriodDays: 45, creditLimit: "350000.00", addressLine: "Itwari Wholesale Grain Market", phone: "+919823112203", email: "billing@vidarbhamart.in", remarks: "Two invoices overdue >45 days; WhatsApp payment follow-up scheduled.", healthState: "overdue" },
      { key: "c-malabar", name: "Malabar Bay Hospitality", role: "customer", cityKey: "mumbai", gstinPrefix14: "27AABCM6612P1Z", registrationType: "regular", creditPeriodDays: 21, creditLimit: "300000.00", addressLine: "Nariman Point", phone: "+919820112204", email: "finance@malabarbay.in", healthState: "healthy" },
      { key: "c-sahyogi", name: "Sahyogi Kirana Chain", role: "customer", cityKey: "pune", gstinPrefix14: "27AABCS8823R1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "250000.00", addressLine: "Kothrud Depot Road", phone: "+919822112205", email: "pay@sahyogikirana.in", healthState: "healthy" },
      { key: "c-karnataka", name: "Nandi Retail Distributors", role: "customer", cityKey: "bengaluru", gstinPrefix14: "29AABCN5501D1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "600000.00", addressLine: "Yeshwantpur APMC Yard", phone: "+919845112206", email: "ap@nandiretail.in", healthState: "approaching" },
      { key: "c-gujarat", name: "Sabarmati Mart Pvt. Ltd.", role: "customer", cityKey: "ahmedabad", gstinPrefix14: "24AABCS9120F1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "450000.00", addressLine: "SG Highway, Prahlad Nagar", phone: "+919825112207", email: "accounts@sabarmatimart.in", healthState: "healthy" },
      { key: "c-chennai", name: "Coromandel Provision House", role: "customer", cityKey: "chennai", gstinPrefix14: "33AABCC1094G1Z", registrationType: "regular", creditPeriodDays: 45, creditLimit: "400000.00", addressLine: "T. Nagar, Anna Salai", phone: "+919840112208", email: "finance@coromandelprovisions.in", healthState: "overdue" },
      { key: "c-kalyan", name: "Kalyan Daily Needs", role: "customer", cityKey: "mumbai", gstinPrefix14: null, registrationType: "unregistered", creditPeriodDays: 15, creditLimit: "75000.00", addressLine: "Kalyan West Station Road", phone: "+919820112209", email: "kalyandaily@example.in", healthState: "healthy" },
      { key: "c-orange", name: "Orange City Bakers", role: "customer", cityKey: "nagpur", gstinPrefix14: "27AABCO7741H1Z", registrationType: "composition", creditPeriodDays: 15, creditLimit: "120000.00", addressLine: "Dharampeth Main Road", phone: "+919823112210", email: "orders@orangecitybakers.in", healthState: "healthy" },
      { key: "c-konkan", name: "Konkan Coastal Hypermarket", role: "customer", cityKey: "mumbai", gstinPrefix14: "27AABCK4312J1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "380000.00", addressLine: "Vashi Sector 17", phone: "+919820112211", email: "payables@konkanhyper.in", healthState: "healthy" },
      { key: "c-pashan", name: "Pashan Organic Corner", role: "customer", cityKey: "pune", gstinPrefix14: "27AABCP3388K1Z", registrationType: "regular", creditPeriodDays: 21, creditLimit: "150000.00", addressLine: "Baner-Pashan Link Road", phone: "+919822112212", email: "billing@pashanorganic.in", healthState: "healthy" },
      { key: "c-delhi", name: "Indraprastha Retail Mart", role: "customer", cityKey: "delhi", gstinPrefix14: "07AABCI5542L1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "500000.00", addressLine: "Connaught Place Inner Circle", phone: "+919811112213", email: "ap@indraprasthamart.in", healthState: "approaching" },
      { key: "c-surat", name: "Tapi Valley Grocers", role: "customer", cityKey: "surat", gstinPrefix14: "24AABCT6621M1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "260000.00", addressLine: "Adajan Gam Main Road", phone: "+919825112214", email: "accounts@tapivalley.in", healthState: "healthy" },
      // Suppliers (12)
      { key: "s-surya", name: "Surya Agro Foods Pvt. Ltd.", role: "supplier", cityKey: "pune", gstinPrefix14: "27AABCS2011Q1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "800000.00", msmeNumber: "UDYAM-MH-26-0041209", msmeCategory: "medium", addressLine: "Chakan Industrial Area Phase II", phone: "+919822223301", email: "dispatch@suryaagro.in", remarks: "Primary oats & cereals manufacturer; verify GSTR-2B credit note before monthly settlement.", healthState: "healthy" },
      { key: "s-western", name: "Western Beverage Packers", role: "supplier", cityKey: "mumbai", gstinPrefix14: "27AABCW5523R1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "650000.00", addressLine: "TTC Industrial Area, Turbhe", phone: "+919820223302", email: "billing@westernbev.in", healthState: "healthy" },
      { key: "s-purehome", name: "PureHome Botanicals LLP", role: "supplier", cityKey: "ahmedabad", gstinPrefix14: "24AABCP7719S1Z", registrationType: "regular", creditPeriodDays: 45, creditLimit: "500000.00", msmeNumber: "UDYAM-GJ-01-0098412", msmeCategory: "small", addressLine: "Sanand GIDC Estate", phone: "+919825223303", email: "sales@purehomebotanicals.in", healthState: "approaching" },
      { key: "s-tci", name: "TCI Cold-Chain Logistics", role: "supplier", cityKey: "gurugram", gstinPrefix14: "06AABCT8841T1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "300000.00", tdsSection: "194C", addressLine: "Cyber City Phase III", phone: "+919810223304", email: "freight@tcicold.in", healthState: "healthy" },
      { key: "s-kaveri", name: "Kaveri Dairy Co-op", role: "supplier", cityKey: "bengaluru", gstinPrefix14: "29AABCK9912U1Z", registrationType: "regular", creditPeriodDays: 15, creditLimit: "450000.00", addressLine: "Hosur Road Dairy Complex", phone: "+919845223305", email: "orders@kaveridairy.in", healthState: "overdue" },
      { key: "s-nagpurpkg", name: "Vidarbha Packaging Cartons", role: "supplier", cityKey: "nagpur", gstinPrefix14: "27AABCV1023V1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "200000.00", msmeNumber: "UDYAM-MH-20-0033814", msmeCategory: "micro", addressLine: "Hingna MIDC", phone: "+919823223306", email: "billing@vidarbhapkg.in", healthState: "healthy" },
      { key: "s-metro-oil", name: "Metro Edible Oils India", role: "supplier", cityKey: "mumbai", gstinPrefix14: "27AABCM4418W1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "900000.00", addressLine: "JNPT Logistics Park", phone: "+919820223307", email: "ar@metrooils.in", healthState: "healthy" },
      { key: "s-herbal", name: "Narmada Herbal Extracts", role: "supplier", cityKey: "surat", gstinPrefix14: "24AABCN6190X1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "280000.00", addressLine: "Sachin GIDC", phone: "+919825223308", email: "accounts@narmadaherbal.in", healthState: "healthy" },
      { key: "b-apex-partner", name: "Bharat Institutional Traders", role: "both", cityKey: "pune", gstinPrefix14: "27AABCB8120Y1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "400000.00", addressLine: "Hadapsar Industrial Estate", phone: "+919822223309", email: "ledger@bharattraders.in", healthState: "healthy" },
      { key: "b-swastik", name: "Swastik Hospitality Supplies", role: "both", cityKey: "mumbai", gstinPrefix14: "27AABCS3094Z1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "320000.00", addressLine: "Andheri East MIDC", phone: "+919820223310", email: "finance@swastiksupplies.in", healthState: "healthy" },
    ],
    items: [
      { sku: "FMCG-OAT-500", name: "Rolled Oats 500g Pouch", itemType: "stock", groupName: "Breakfast & Staples", categoryName: "Fast Moving (A)", hsnSac: "1904", gstRate: "5", baseUnit: "PCS", altUnit: { name: "Carton", symbol: "CTN", uqc: "CTN", factor: "24" }, mrp: "160.00", sellingPrice: "132.00", buyingPrice: "98.00", reorderLevel: "80", stockHealth: "healthy", openingQty: "420", isBatchWise: true, trackExpiry: true, shelfLifeDays: 270, barcode: "8901058851014", brand: "Surya Fresh" },
      { sku: "FMCG-JUC-1L", name: "Cold-Pressed Mango Juice 1L", itemType: "stock", groupName: "Beverages & Juices", categoryName: "Seasonal / Cold Chain", hsnSac: "2202", gstRate: "12", baseUnit: "BTL", altUnit: { name: "Case", symbol: "CASE", uqc: "CAS", factor: "12" }, mrp: "180.00", sellingPrice: "145.00", buyingPrice: "105.00", reorderLevel: "60", stockHealth: "low", openingQty: "42", isBatchWise: true, trackExpiry: true, shelfLifeDays: 90, barcode: "8901058852028", brand: "Kaveri Gold" },
      { sku: "FMCG-SOP-125", name: "Ayurvedic Neem Soap 125g", itemType: "stock", groupName: "Personal & Home Care", categoryName: "Fast Moving (A)", hsnSac: "3401", gstRate: "18", baseUnit: "PCS", altUnit: { name: "Box", symbol: "BOX", uqc: "BOX", factor: "10" }, mrp: "65.00", sellingPrice: "52.00", buyingPrice: "36.00", reorderLevel: "150", stockHealth: "healthy", openingQty: "680", isBatchWise: true, trackExpiry: true, shelfLifeDays: 730, barcode: "8901058853032", brand: "PureHome" },
      { sku: "FMCG-OIL-1L", name: "Groundnut Filtered Oil 1L", itemType: "stock", groupName: "Breakfast & Staples", categoryName: "Institutional Bulk", hsnSac: "1508", gstRate: "5", baseUnit: "BTL", altUnit: { name: "Case", symbol: "CASE", uqc: "CAS", factor: "12" }, mrp: "245.00", sellingPrice: "212.00", buyingPrice: "178.00", reorderLevel: "50", stockHealth: "healthy", openingQty: "240", isBatchWise: true, trackExpiry: true, shelfLifeDays: 365, barcode: "8901058854046", brand: "Metro Oils" },
      { sku: "FMCG-DET-1KG", name: "Bio-Enzyme Detergent 1kg", itemType: "stock", groupName: "Personal & Home Care", categoryName: "Fast Moving (A)", hsnSac: "3402", gstRate: "18", baseUnit: "PCS", altUnit: { name: "Carton", symbol: "CTN", uqc: "CTN", factor: "20" }, mrp: "210.00", sellingPrice: "172.00", buyingPrice: "128.00", reorderLevel: "75", stockHealth: "out", openingQty: "0", isBatchWise: false, trackExpiry: false, barcode: "8901058855050", brand: "PureHome" },
      { sku: "FMCG-TEA-250", name: "Assam CTC Leaf Tea 250g", itemType: "stock", groupName: "Beverages & Juices", categoryName: "Fast Moving (A)", hsnSac: "0902", gstRate: "5", baseUnit: "PCS", mrp: "145.00", sellingPrice: "118.00", buyingPrice: "89.00", reorderLevel: "90", stockHealth: "healthy", openingQty: "310", isBatchWise: true, trackExpiry: true, shelfLifeDays: 365, barcode: "8901058856064", brand: "Surya Fresh" },
      { sku: "FMCG-COF-200", name: "Filter Coffee Roast 200g", itemType: "stock", groupName: "Beverages & Juices", categoryName: "Seasonal / Cold Chain", hsnSac: "0901", gstRate: "5", baseUnit: "PCS", mrp: "265.00", sellingPrice: "225.00", buyingPrice: "168.00", reorderLevel: "40", stockHealth: "low", openingQty: "18", isBatchWise: true, trackExpiry: true, shelfLifeDays: 180, barcode: "8901058857078", brand: "Kaveri Gold" },
      { sku: "FMCG-COL-500", name: "Aerated Cola Syrup 500ml", itemType: "stock", groupName: "Beverages & Juices", categoryName: "Institutional Bulk", hsnSac: "2202", gstRate: "28", cessRate: "12", baseUnit: "BTL", mrp: "190.00", sellingPrice: "152.00", buyingPrice: "112.00", reorderLevel: "30", stockHealth: "healthy", openingQty: "145", isBatchWise: true, trackExpiry: true, shelfLifeDays: 180, barcode: "8901058858082", brand: "Western Fizz" },
      { sku: "FMCG-MUES-400", name: "Millet Fruit Muesli 400g", itemType: "stock", groupName: "Breakfast & Staples", categoryName: "Seasonal / Cold Chain", hsnSac: "1904", gstRate: "12", baseUnit: "PCS", mrp: "280.00", sellingPrice: "230.00", buyingPrice: "172.00", reorderLevel: "35", stockHealth: "healthy", openingQty: "95", isBatchWise: true, trackExpiry: true, shelfLifeDays: 240, barcode: "8901058859096", brand: "Surya Fresh" },
      { sku: "FMCG-CLN-5L", name: "Commercial Floor Cleaner 5L", itemType: "stock", groupName: "Personal & Home Care", categoryName: "Institutional Bulk", hsnSac: "3402", gstRate: "18", baseUnit: "NOS", mrp: "690.00", sellingPrice: "540.00", buyingPrice: "390.00", reorderLevel: "25", stockHealth: "out", openingQty: "0", isBatchWise: false, trackExpiry: false, barcode: "8901058860108", brand: "PureHome" },
      { sku: "SRV-CLD-DEL", name: "Cold-Chain Dispatch Fee", itemType: "service", groupName: "Distribution Services", categoryName: "Institutional Bulk", hsnSac: "996791", gstRate: "18", baseUnit: "NOS", sellingPrice: "1800.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "NS-PALLET", name: "Wooden Pallet Returnable Deposit", itemType: "non_stock", groupName: "Distribution Services", categoryName: "Institutional Bulk", hsnSac: "4415", gstRate: "0", baseUnit: "NOS", sellingPrice: "850.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
    ],
    automations: [
      { name: "Overdue dealer WhatsApp reminder (30+ days)", kind: "reminder_sweep", status: "active", mode: "draft", cronDesc: "Every Monday 09:00 IST", daysAfterDue: 30 },
      { name: "Low-stock FMCG reorder PO alert", kind: "recurring_entry", status: "active", mode: "draft", cronDesc: "Daily 08:30 IST" },
      { name: "GSTR-2B ITC mismatch weekly digest", kind: "reminder_sweep", status: "active", mode: "draft", cronDesc: "Every Friday 17:00 IST", daysAfterDue: 7 },
      { name: "Nagpur depot cold-storage rent accrual", kind: "recurring_entry", status: "active", mode: "draft", cronDesc: "Monthly on 1st" },
      { name: "Seasonal scheme discount review", kind: "reminder_sweep", status: "paused", mode: "draft", cronDesc: "Quarterly", daysAfterDue: 45 },
    ],
    captureDocs: [
      { fileName: "surya-agro-inv-4821.pdf", kind: "purchase_bill", status: "ready", vendorName: "Surya Agro Foods Pvt. Ltd.", vendorGstin: validGstin("27AABCS2011Q1Z"), invoiceNo: "SAF/26-27/4821", taxable: "148000.00", gst: "7400.00", total: "155400.00", confidence: "0.97" },
      { fileName: "tci-freight-cold-nov.jpg", kind: "purchase_bill", status: "needs_review", vendorName: "TCI Cold-Chain Logistics", vendorGstin: validGstin("06AABCT8841T1Z"), invoiceNo: "TCI/GGN/9912", taxable: "42500.00", gst: "2125.00", total: "44625.00", confidence: "0.84", riskFlag: "GTA RCM / 194C applicability check recommended" },
      { fileName: "hpcl-diesel-fleet-bill.jpg", kind: "expense_receipt", status: "ready", vendorName: "HPCL Fleet Station Turbhe", vendorGstin: validGstin("27AAACH1118B1Z"), invoiceNo: "HP-TB-4410", taxable: "18400.00", gst: "0.00", total: "18400.00", confidence: "0.93", riskFlag: "Non-GST fuel supply — keep outside ITC" },
      { fileName: "purehome-soap-lot-19.pdf", kind: "purchase_bill", status: "confirmed", vendorName: "PureHome Botanicals LLP", vendorGstin: validGstin("24AABCP7719S1Z"), invoiceNo: "PHB/26/1019", taxable: "96000.00", gst: "17280.00", total: "113280.00", confidence: "0.98" },
      { fileName: "nagpur-cartons-pack.pdf", kind: "purchase_bill", status: "needs_review", vendorName: "Vidarbha Packaging Cartons", vendorGstin: validGstin("27AABCV1023V1Z"), invoiceNo: "VPC/26-27/304", taxable: "28500.00", gst: "5130.00", total: "33630.00", confidence: "0.88", riskFlag: "MSME Micro supplier — pay within 45 days (Sec 43B(h))" },
    ],
    customDocTypes: [
      { code: "IGDN", name: "Inter-Godown Dispatch Note", description: "Cold-chain batch transfer challan between Mumbai, Pune & Nagpur hubs.", category: "inventory", baseVoucherType: "journal", prefix: "IGDN", fields: [{ key: "from_godown", label: "Source Hub", type: "text", colSpan: 6 }, { key: "to_godown", label: "Destination Depot", type: "text", colSpan: 6 }, { key: "vehicle_temp", label: "Reefer Temp (°C)", type: "number", colSpan: 4 }, { key: "batch_no", label: "Batch Reference", type: "text", colSpan: 8 }] },
      { code: "DRCN", name: "Dealer Scheme Claim Note", description: "Quarterly volume rebate settlement working sheet for general trade dealers.", category: "memo", baseVoucherType: "journal", prefix: "SCH", fields: [{ key: "dealer_name", label: "Dealer Name", type: "party_picker", colSpan: 6 }, { key: "slab_pct", label: "Achieved Slab (%)", type: "number", colSpan: 3 }, { key: "amount", label: "Claim Amount (₹)", type: "currency", colSpan: 3 }] },
    ],
    aiNotes: [
      { text: "Default dispatch godown for Mumbai Metro orders is Mumbai Central Hub.", source: "Operations policy" },
      { text: "All cold-pressed juice batches expiring within 30 days should be routed to HoReCa clearance pricing.", source: "Inventory review" },
      { text: "Use HDFC Bank Current (4821) for B2B supplier NEFT settlements above ₹50,000.", source: "Treasury rule" },
      { text: "Always verify GSTR-2B status before finalizing ITC claims on new interstate suppliers.", source: "CA advisory" },
      { text: "Flag any dealer exceeding 80% of credit limit before confirming a new sales order.", source: "Credit policy" },
    ],
    aiChats: [
      {
        title: "Expiring batches & GSTR-2B mismatch review",
        userPrompt: "Check expiring FMCG batches in the next 30 days and summarize our GSTR-2B ITC mismatches.",
        assistantReply: "I checked live inventory and GSTR-2B reconciliation for **Apex Precision Distributors Pvt. Ltd.**\n\n- **Expiring within 30 days:** 4 batches across *Cold-Pressed Mango Juice 1L* and *Filter Coffee Roast 200g*.\n- **Already expired:** 2 batches quarantined in *Nagpur Cold Storage* (value ₹21,400.00).\n- **GSTR-2B ITC at risk:** 5 mismatches totaling **₹31,240.00** (missing in books, missing in 2B, tax diff, and ineligible Sec 17(5) credit).",
        toolName: "get_gst_summary",
        todoItems: [
          { label: "Flag 2 expired batches for write-off journal", status: "done" },
          { label: "Send GSTR-2B follow-up to 3 suppliers", status: "in_progress" },
          { label: "Approve draft clearance offer for expiring juice", status: "pending" },
        ],
      },
      {
        title: "Dealer credit risk & collections plan",
        userPrompt: "Which dealers are overdue or approaching credit limits this month?",
        assistantReply: "**Vidarbha Wholesale Mart** and **Coromandel Provision House** have invoices overdue beyond 45 days. **Deccan Fresh Grocers** and **Indraprastha Retail Mart** are above 80% of their credit limit. I recommend holding fresh dispatch until part receipts are recorded.",
        toolName: "get_receivables",
      },
      {
        title: "Mumbai vs Pune margin comparison",
        userPrompt: "Compare Profit Centre performance across Mumbai Metro, Pune & West MH, and Vidarbha & HoReCa.",
        assistantReply: "**Mumbai Metro** leads gross margin with fast-moving staples and soaps, while **Vidarbha & HoReCa** carries higher cold-chain logistics overhead. Check the CPC P&L Matrix for monthly budget variances.",
        toolName: "cpc_pnl_comparison",
      },
    ],
    stagedDrafts: [
      { entityType: "purchase_bill", label: "Draft Bill — Surya Agro Foods (OCR #4821)", summary: "SAF/26-27/4821 · ₹1,55,400.00 (incl. 5% GST) · Extracted 97%", routeHint: "/purchases/bills", payload: { supplierName: "Surya Agro Foods Pvt. Ltd.", invoiceNo: "SAF/26-27/4821", taxableAmount: "148000.00", gstAmount: "7400.00", totalAmount: "155400.00" } },
      { entityType: "stock_item", label: "Millet Energy Bar 45g (Pack of 12)", summary: "HSN 1904 · GST 12% · Base PCS / Alt BOX (12)", routeHint: "/items", payload: { name: "Millet Energy Bar 45g", itemType: "stock", hsnSac: "1904", gstRate: "12", unitSymbol: "PCS", sellingPrice: "48.00", buyingPrice: "34.00" } },
    ],
    workTasks: [
      { title: "Clear 2 expired juice batches in Nagpur Cold Storage", description: "Quarantine expired lots and pass stock write-off journal after GM sign-off.", status: "todo", priority: "urgent", daysFromToday: 1, labels: ["inventory", "expiry"], comment: "Batch MNG-EXP-01 & MNG-EXP-02 flagged on physical check." },
      { title: "Reconcile 5 GSTR-2B ITC mismatches (₹31,240)", description: "Follow up with Surya Agro & Kaveri Dairy on missing supplier invoices before GSTR-3B filing.", status: "doing", priority: "high", daysFromToday: 3, labels: ["gst", "gstr-2b"] },
      { title: "Collect ₹1.8L overdue from Vidarbha Wholesale Mart", description: "Two invoices past 45 days; escalate before next carton dispatch.", status: "todo", priority: "high", daysFromToday: 0, labels: ["receivables", "urgent"] },
      { title: "Match 7 unmatched HDFC & ICICI bank statement lines", description: "Confirm NEFT/UPI customer receipts and freight auto-debit.", status: "review", priority: "medium", daysFromToday: 2, labels: ["banking"] },
      { title: "Reorder Bio-Enzyme Detergent 1kg (Out of Stock)", description: "Current stock is 0; raise PO for 20 cartons (400 pcs).", status: "todo", priority: "high", daysFromToday: 1, labels: ["stock", "po"] },
      { title: "Review Q3 Mumbai Metro vs Pune CPC budget variance", description: "Fleet logistics ran 8.4% over budget due to diesel spike.", status: "done", priority: "low", daysFromToday: -4, labels: ["cpc"] },
    ],
    score: {
      overall: 84,
      band: "strong",
      pillars: {
        books: { score: 92, label: "Double-Entry Hygiene" },
        gst: { score: 78, label: "GST & GSTR-2B Readiness" },
        cash: { score: 80, label: "Receivables & Banking" },
        inventory: { score: 86, label: "Stock & Batch Control" },
      },
      opportunities: [
        { title: "Resolve 5 GSTR-2B mismatches to protect ₹31,240 ITC", impact: "+6 pts", href: "/gst/compliance" },
        { title: "Restock 2 out-of-stock SKUs to prevent missed dealer orders", impact: "+4 pts", href: "/items" },
        { title: "Reconcile 7 pending bank statement lines", impact: "+3 pts", href: "/banking/reconcile" },
      ],
    },
  },

  // =========================================================================
  // COMPANY #2: KORA PRECISION COMPONENTS PVT. LTD. (GJ 24 — Manufacturing)
  // =========================================================================
  manufacturing_sme: {
    companyKey: "manufacturing_sme",
    companyCoordKey: "rajkot",
    segments: [
      { code: "SEG-OEM", name: "Automotive & OEM", description: "Tier-1 turned components & assemblies" },
      { code: "SEG-EXP", name: "Export & Aftermarket", description: "Zero-rated LUT exports & replacement spares" },
    ],
    profitCentres: [
      { code: "PC-AUTO", name: "Automotive OEM", segmentCode: "SEG-OEM" },
      { code: "PC-EXP", name: "Export Precision", segmentCode: "SEG-EXP" },
      { code: "PC-AFT", name: "Aftermarket Spares", segmentCode: "SEG-EXP" },
    ],
    costCentres: [
      { code: "CC-CNC", name: "CNC Turning Bay", type: "production", pcCode: "PC-AUTO" },
      { code: "CC-HT", name: "Heat Treatment", type: "production", pcCode: "PC-AUTO" },
      { code: "CC-QA", name: "Quality Lab & CMM", type: "production", pcCode: "PC-EXP" },
      { code: "CC-ADM", name: "Factory Admin (Rajkot)", type: "administration", pcCode: "PC-AFT" },
    ],
    stockGroups: [
      { name: "Raw Materials", defaultHsn: "7228", defaultGst: "18" },
      { name: "Sub-Assemblies & Tooling", defaultHsn: "8207", defaultGst: "18" },
      { name: "Finished Precision Parts", defaultHsn: "8483", defaultGst: "18" },
      { name: "Packaging & Scrap", defaultHsn: "4819", defaultGst: "12" },
    ],
    stockCategories: [
      { name: "OEM Critical", description: "Zero-defect serialized/batch steel & brass parts" },
      { name: "Export Grade", description: "VCI anti-rust packed assemblies" },
      { name: "Consumables & Inserts", description: "Carbide tooling & cutting oils" },
    ],
    banks: [
      { name: "Axis Bank CC (Rajkot GIDC)", bankName: "Axis Bank", last4: "3319", ifsc: "UTIB0000188", openingBalance: "2150000.00" },
      { name: "SBI Export EEFC (USD/INR)", bankName: "State Bank of India", last4: "9042", ifsc: "SBIN0004120", openingBalance: "940000.00" },
    ],
    bankRules: [
      { pattern: "DGVCL", targetAccountHint: "Power" },
      { pattern: "NEFT", targetAccountHint: "Sales" },
      { pattern: "EXPORT", targetAccountHint: "Sales" },
    ],
    parties: [
      { key: "c-bharat-auto", name: "Bharat Drivetrain OEM Ltd.", role: "customer", cityKey: "pune", gstinPrefix14: "27AABCB1940A1Z", registrationType: "regular", creditPeriodDays: 45, creditLimit: "1800000.00", addressLine: "Pimpri Chinchwad MIDC", phone: "+919822334401", email: "ap@bharatdrivetrain.in", remarks: "3-way PO + QC test certificate required on every dispatch.", healthState: "healthy" },
      { key: "c-saurashtra", name: "Saurashtra Hydraulics Pvt. Ltd.", role: "customer", cityKey: "rajkot", gstinPrefix14: "24AABCS2810B1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "900000.00", addressLine: "Metoda GIDC Gate 2", phone: "+919824334402", email: "accounts@saurashtrahyd.in", healthState: "approaching" },
      { key: "c-chennai-motors", name: "Madras Mobility Assemblies", role: "customer", cityKey: "chennai", gstinPrefix14: "33AABCM4402C1Z", registrationType: "regular", creditPeriodDays: 60, creditLimit: "1400000.00", addressLine: "Sriperumbudur SIPCOT", phone: "+919840334403", email: "payables@madrasmobility.in", healthState: "overdue" },
      { key: "c-nordic-exp", name: "NordicValve GmbH (Export LUT)", role: "customer", cityKey: "ahmedabad", gstinPrefix14: null, registrationType: "export", creditPeriodDays: 45, creditLimit: "2500000.00", addressLine: "Stuttgart DE — Zero-Rated Export under LUT", phone: "+49711000001", email: "ap@nordicvalve.example", remarks: "Zero-rated export supply under LUT ARN AD240326001294.", healthState: "healthy" },
      { key: "c-guj-spares", name: "Gujrat Spares Syndicate", role: "customer", cityKey: "ahmedabad", gstinPrefix14: "24AABCG5112D1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "550000.00", addressLine: "Naroda GIDC Phase IV", phone: "+919825334405", email: "billing@gujratspares.in", healthState: "healthy" },
      { key: "c-deccan-pump", name: "Deccan Pump Systems", role: "customer", cityKey: "bengaluru", gstinPrefix14: "29AABCD7714E1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "750000.00", addressLine: "Peenya Industrial Area", phone: "+919845334406", email: "finance@deccanpumps.in", healthState: "healthy" },
      { key: "c-noida-ev", name: "Yamuna EV Powertrains", role: "customer", cityKey: "noida", gstinPrefix14: "09AABCY8821F1Z", registrationType: "regular", creditPeriodDays: 45, creditLimit: "1100000.00", addressLine: "Sector 63 Industrial Belt", phone: "+919811334407", email: "ap@yamunaev.in", healthState: "approaching" },
      // MSME Suppliers (critical for 43B(h) compliance!)
      { key: "s-shree-steel", name: "Shree Alloy Steel Works", role: "supplier", cityKey: "rajkot", gstinPrefix14: "24AABCS1120G1Z", registrationType: "regular", creditPeriodDays: 45, creditLimit: "1200000.00", msmeNumber: "UDYAM-GJ-17-0012041", msmeCategory: "small", addressLine: "Shapar-Veraval Industrial Zone", phone: "+919824445501", email: "dispatch@shreealloysteel.in", remarks: "MSME Small — strictly track 45-day Sec 43B(h) due date!", healthState: "overdue" },
      { key: "s-kutch-brass", name: "Kutch Brass Extrusions LLP", role: "supplier", cityKey: "surat", gstinPrefix14: "24AABCK2294H1Z", registrationType: "regular", creditPeriodDays: 45, creditLimit: "850000.00", msmeNumber: "UDYAM-GJ-22-0048812", msmeCategory: "micro", addressLine: "GIDC Pandesara", phone: "+919825445502", email: "billing@kutchbrass.in", remarks: "MSME Micro — bill due within 5 days for 43B(h) deduction.", healthState: "approaching" },
      { key: "s-precision-tools", name: "Precision Carbide Inserts", role: "supplier", cityKey: "ahmedabad", gstinPrefix14: "24AABCP3381J1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "400000.00", msmeNumber: "UDYAM-GJ-01-0071209", msmeCategory: "micro", addressLine: "Vatva GIDC", phone: "+919825445503", email: "sales@precisioncarbide.in", healthState: "overdue" },
      { key: "s-heat-tech", name: "Western Heat-Tech Services", role: "supplier", cityKey: "pune", gstinPrefix14: "27AABCW4412K1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "500000.00", tdsSection: "194C", addressLine: "Bhosari MIDC", phone: "+919822445504", email: "accounts@westernheat.in", healthState: "healthy" },
      { key: "s-apex-corrug", name: "VCI Export Packaging Pvt. Ltd.", role: "supplier", cityKey: "mumbai", gstinPrefix14: "27AABCV5519L1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "300000.00", addressLine: "Bhiwandi Logistics Hub", phone: "+919820445505", email: "orders@vciexportpkg.in", healthState: "healthy" },
      { key: "s-metro-freight", name: "Gujarat Heavy Freight Corp", role: "supplier", cityKey: "ahmedabad", gstinPrefix14: "24AABCG6623M1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "350000.00", tdsSection: "194C", addressLine: "Aslali Transport Nagar", phone: "+919825445506", email: "billing@gjheavyfreight.in", healthState: "healthy" },
      { key: "b-toolroom", name: "Kamdhenu Die & Tooling", role: "both", cityKey: "rajkot", gstinPrefix14: "24AABCK7714N1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "400000.00", addressLine: "Aji GIDC Phase II", phone: "+919824445507", email: "finance@kamdhenutools.in", healthState: "healthy" },
    ],
    items: [
      { sku: "RM-STEEL-20", name: "EN8 Alloy Steel Rod 20mm", itemType: "stock", groupName: "Raw Materials", categoryName: "OEM Critical", hsnSac: "7228", gstRate: "18", baseUnit: "KG", altUnit: { name: "Bundle", symbol: "BDL", uqc: "BDL", factor: "50" }, sellingPrice: "96.00", buyingPrice: "78.00", reorderLevel: "500", stockHealth: "healthy", openingQty: "2400", isBatchWise: true, trackExpiry: false, brand: "Shree Alloy" },
      { sku: "RM-BRASS-16", name: "CZ121 Brass Hex Billet 16mm", itemType: "stock", groupName: "Raw Materials", categoryName: "Export Grade", hsnSac: "7407", gstRate: "18", baseUnit: "KG", sellingPrice: "590.00", buyingPrice: "515.00", reorderLevel: "120", stockHealth: "low", openingQty: "85", isBatchWise: true, trackExpiry: false, brand: "Kutch Brass" },
      { sku: "RM-INSERT-CN", name: "CNMG Carbide Turning Insert", itemType: "stock", groupName: "Sub-Assemblies & Tooling", categoryName: "Consumables & Inserts", hsnSac: "8209", gstRate: "18", baseUnit: "NOS", altUnit: { name: "Box", symbol: "BOX", uqc: "BOX", factor: "10" }, sellingPrice: "420.00", buyingPrice: "310.00", reorderLevel: "80", stockHealth: "out", openingQty: "0", brand: "Precision Carbide" },
      { sku: "RM-CARTON-EX", name: "VCI Export Carton (5-Ply)", itemType: "stock", groupName: "Packaging & Scrap", categoryName: "Export Grade", hsnSac: "4819", gstRate: "12", baseUnit: "NOS", sellingPrice: "85.00", buyingPrice: "62.00", reorderLevel: "200", stockHealth: "healthy", openingQty: "840" },
      { sku: "SA-COLLAR-01", name: "Turned Steel Collar Blank (Sub-Assy)", itemType: "stock", groupName: "Sub-Assemblies & Tooling", categoryName: "OEM Critical", hsnSac: "8483", gstRate: "18", baseUnit: "NOS", sellingPrice: "185.00", buyingPrice: "142.00", reorderLevel: "150", stockHealth: "healthy", openingQty: "410" },
      { sku: "FG-SHAFT-100", name: "CNC Precision Drive Shaft A1", itemType: "stock", groupName: "Finished Precision Parts", categoryName: "OEM Critical", hsnSac: "8483", gstRate: "18", baseUnit: "NOS", sellingPrice: "640.00", buyingPrice: "415.00", reorderLevel: "100", stockHealth: "healthy", openingQty: "260" },
      { sku: "FG-VALVE-B2", name: "Hydraulic Brass Valve Body B2", itemType: "stock", groupName: "Finished Precision Parts", categoryName: "Export Grade", hsnSac: "8481", gstRate: "18", baseUnit: "NOS", sellingPrice: "920.00", buyingPrice: "620.00", reorderLevel: "60", stockHealth: "low", openingQty: "34" },
      { sku: "FG-FLANGE-EV", name: "EV Hub Coupling Flange", itemType: "stock", groupName: "Finished Precision Parts", categoryName: "OEM Critical", hsnSac: "8708", gstRate: "28", baseUnit: "NOS", sellingPrice: "1180.00", buyingPrice: "780.00", reorderLevel: "40", stockHealth: "healthy", openingQty: "140" },
      { sku: "SRV-JOB-HT", name: "Heat Treatment Job-Work Charge", itemType: "service", groupName: "Sub-Assemblies & Tooling", categoryName: "OEM Critical", hsnSac: "998898", gstRate: "12", baseUnit: "KG", sellingPrice: "28.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "SCRAP-STEEL", name: "EN8 Turning Scrap (By-Product)", itemType: "non_stock", groupName: "Packaging & Scrap", categoryName: "Consumables & Inserts", hsnSac: "7204", gstRate: "18", baseUnit: "KG", sellingPrice: "34.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
    ],
    bomLines: [
      { parentSku: "FG-SHAFT-100", componentSku: "RM-STEEL-20", qty: "2.4000", scrapPct: "4.50", unit: "KG" },
      { parentSku: "FG-SHAFT-100", componentSku: "SA-COLLAR-01", qty: "1.0000", scrapPct: "0.00", unit: "NOS" },
      { parentSku: "FG-SHAFT-100", componentSku: "RM-CARTON-EX", qty: "0.1000", scrapPct: "0.00", unit: "NOS" },
      { parentSku: "FG-VALVE-B2", componentSku: "RM-BRASS-16", qty: "0.8500", scrapPct: "3.00", unit: "KG" },
      { parentSku: "FG-VALVE-B2", componentSku: "RM-CARTON-EX", qty: "0.2000", scrapPct: "0.00", unit: "NOS" },
    ],
    automations: [
      { name: "MSME 43B(h) 38-day payment warning", kind: "reminder_sweep", status: "active", mode: "draft", cronDesc: "Daily 08:00 IST", daysAfterDue: 38 },
      { name: "Pending PO approval escalation (>₹50k)", kind: "reminder_sweep", status: "active", mode: "draft", cronDesc: "Every 6 hours", daysAfterDue: 1 },
      { name: "Raw material low-stock MRP alert", kind: "recurring_entry", status: "active", mode: "draft", cronDesc: "Daily 09:00 IST" },
      { name: "CNC machine depreciation monthly journal", kind: "recurring_entry", status: "active", mode: "draft", cronDesc: "Month-end" },
      { name: "Export LUT renewal reminder", kind: "reminder_sweep", status: "paused", mode: "draft", cronDesc: "Every March 1st", daysAfterDue: 30 },
    ],
    captureDocs: [
      { fileName: "shree-alloy-steel-412.pdf", kind: "purchase_bill", status: "ready", vendorName: "Shree Alloy Steel Works", vendorGstin: validGstin("24AABCS1120G1Z"), invoiceNo: "SAS/26-27/412", taxable: "218400.00", gst: "39312.00", total: "257712.00", confidence: "0.96", riskFlag: "MSME Small — 45-day Sec 43B(h) timer active" },
      { fileName: "kutch-brass-billets-88.pdf", kind: "purchase_bill", status: "needs_review", vendorName: "Kutch Brass Extrusions LLP", vendorGstin: validGstin("24AABCK2294H1Z"), invoiceNo: "KBE/26/0088", taxable: "103000.00", gst: "18540.00", total: "121540.00", confidence: "0.87", riskFlag: "Rate variance +2.8% vs PO-KPC-26-014" },
      { fileName: "western-heat-jobwork.jpg", kind: "purchase_bill", status: "confirmed", vendorName: "Western Heat-Tech Services", vendorGstin: validGstin("27AABCW4412K1Z"), invoiceNo: "WH/JW/209", taxable: "38500.00", gst: "4620.00", total: "43120.00", confidence: "0.94" },
      { fileName: "carbide-inserts-bill.pdf", kind: "purchase_bill", status: "ready", vendorName: "Precision Carbide Inserts", vendorGstin: validGstin("24AABCP3381J1Z"), invoiceNo: "PCI/26-27/701", taxable: "31000.00", gst: "5580.00", total: "36580.00", confidence: "0.95", riskFlag: "MSME Micro — overdue risk" },
    ],
    customDocTypes: [
      { code: "QRM", name: "Quality Rejection Memo", description: "Incoming GRN rejection note linked to supplier debit note & scrap bay.", category: "inventory", baseVoucherType: "journal", prefix: "QRM", fields: [{ key: "grn_no", label: "GRN Number", type: "text", colSpan: 4 }, { key: "rejected_qty", label: "Rejected Qty", type: "number", colSpan: 4 }, { key: "defect_code", label: "CMM Defect Code", type: "text", colSpan: 4 }] },
      { code: "JCST", name: "CNC Production Job Card", description: "Shift-wise BOM consumption, scrap % and heat-treatment tracking card.", category: "memo", baseVoucherType: "journal", prefix: "JOB", fields: [{ key: "part_sku", label: "Finished SKU", type: "text", colSpan: 6 }, { key: "planned_qty", label: "Planned Qty", type: "number", colSpan: 3 }, { key: "scrap_pct", label: "Actual Scrap %", type: "number", colSpan: 3 }] },
    ],
    aiNotes: [
      { text: "Always enforce 3-way match (PO -> GRN -> Bill) before approving raw material invoices above ₹50,000.", source: "Procurement SOP" },
      { text: "Prioritize MSME Udyam suppliers (Shree Alloy, Kutch Brass, Precision Carbide) before Day 40 to protect Sec 43B(h) deduction.", source: "Tax policy" },
      { text: "NordicValve GmbH exports are zero-rated under LUT; never apply IGST.", source: "Export compliance" },
      { text: "CNC Turning Bay scrap above 5% triggers a Quality Lab review task.", source: "Plant manager rule" },
      { text: "Post heat-treatment job-work invoices under Cost Centre Heat Treatment with TDS 194C check.", source: "Cost accounting rule" },
    ],
    aiChats: [
      {
        title: "MSME 43B(h) 45-day payment risk",
        userPrompt: "Which MSME Udyam supplier bills are overdue or approaching the 45-day limit?",
        assistantReply: "I flagged **2 overdue (>45 days)** and **1 approaching (39 days)** MSME bills totaling **₹3,94,200.00**:\n\n- **Shree Alloy Steel Works** (Small): overdue 49 days — risks disallowance under **Section 43B(h)** if unpaid past FY close.\n- **Precision Carbide Inserts** (Micro): overdue 46 days.\n- **Kutch Brass Extrusions** (Micro): 39 days — pay within 6 days.",
        toolName: "get_payables",
        todoItems: [
          { label: "Stage NEFT payment batch for 3 MSME bills", status: "done" },
          { label: "Verify Axis Bank CC available balance", status: "in_progress" },
          { label: "Download Udyam certificates for audit file", status: "pending" },
        ],
      },
      {
        title: "PO -> GRN -> Bill 3-way match exceptions",
        userPrompt: "Show any PO/GRN/Bill variances this quarter.",
        assistantReply: "One **rate variance (+2.8%)** on **Kutch Brass Extrusions LLP** (`PO-KPC-26-014`) and one **short-receipt qty variance** on **Shree Alloy Steel Works** (`GRN-KPC-26-009`). Both are marked for Procurement review.",
        toolName: "search_accounting_records",
      },
    ],
    stagedDrafts: [
      { entityType: "purchase_bill", label: "Draft Bill — Shree Alloy Steel (SAS/26-27/412)", summary: "₹2,57,712.00 · 3-way match ready · MSME 43B(h) tracked", routeHint: "/purchases/bills", payload: { supplierName: "Shree Alloy Steel Works", invoiceNo: "SAS/26-27/412", taxableAmount: "218400.00", gstAmount: "39312.00", totalAmount: "257712.00" } },
      { entityType: "journal", label: "CNC Bay Scrap & Overhead Absorption", summary: "₹42,600.00 · Dr WIP / Cr Factory Overhead (Balanced)", routeHint: "/vouchers", payload: { narration: "Monthly CNC scrap & heat-treatment overhead absorption", debit: "42600.00", credit: "42600.00" } },
    ],
    workTasks: [
      { title: "Clear 2 overdue MSME 43B(h) bills (>45 days)", description: "Shree Alloy Steel & Precision Carbide — protect Income Tax deduction.", status: "todo", priority: "urgent", daysFromToday: 0, labels: ["msme", "43b-h", "urgent"], comment: "CA flagged both bills in Q3 compliance review." },
      { title: "Approve pending PO for CNMG Carbide Inserts (Out of Stock)", description: "₹62,000 PO awaiting Plant Director release approval.", status: "review", priority: "high", daysFromToday: 1, labels: ["po", "approval"] },
      { title: "Investigate Kutch Brass +2.8% rate variance", description: "Compare PO-KPC-26-014 against supplier bill KBE/26/0088.", status: "doing", priority: "high", daysFromToday: 2, labels: ["3-way-match"] },
      { title: "Verify NordicValve LUT export shipping bill", description: "Attach EGM reference for zero-rated GSTR-1 Table 6A.", status: "todo", priority: "medium", daysFromToday: 4, labels: ["gst", "export"] },
      { title: "Complete CNC Turning Bay monthly scrap report", description: "Target scrap <4.5% across EN8 alloy steel shaft runs.", status: "done", priority: "low", daysFromToday: -3, labels: ["bom", "cpc"] },
    ],
    score: {
      overall: 81,
      band: "good",
      pillars: {
        books: { score: 90, label: "Double-Entry & BOM" },
        gst: { score: 85, label: "GST / LUT Exports" },
        cash: { score: 71, label: "MSME 43B(h) & Payables" },
        inventory: { score: 79, label: "3-Way Match & Raw Mat" },
      },
      opportunities: [
        { title: "Settle 2 overdue MSME bills to stay 43B(h) compliant", impact: "+8 pts", href: "/gst/compliance" },
        { title: "Approve pending PO for out-of-stock carbide inserts", impact: "+5 pts", href: "/purchases/orders" },
        { title: "Resolve Kutch Brass 3-way match rate variance", impact: "+3 pts", href: "/purchases/three-way-match" },
      ],
    },
  },

  // =========================================================================
  // COMPANY #3: VERMA & CO. ADVISORY LLP (DL 07 — GST Services, TDS & RCM)
  // =========================================================================
  services_agency: {
    companyKey: "services_agency",
    companyCoordKey: "delhi",
    segments: [
      { code: "SEG-TAX", name: "Tax & Regulatory", description: "GST compliance, litigation & transfer pricing" },
      { code: "SEG-CFO", name: "Audit & Virtual CFO", description: "Statutory audits, MIS & FP&A retainers" },
    ],
    profitCentres: [
      { code: "PC-GST", name: "Tax & GST Practice", segmentCode: "SEG-TAX" },
      { code: "PC-AUD", name: "Audit & Assurance", segmentCode: "SEG-CFO" },
      { code: "PC-ADV", name: "Corporate Advisory", segmentCode: "SEG-CFO" },
    ],
    costCentres: [
      { code: "CC-LIT", name: "GST Litigation Desk", type: "project", pcCode: "PC-GST" },
      { code: "CC-STAT", name: "Statutory Audit Team", type: "service", pcCode: "PC-AUD" },
      { code: "CC-VCFO", name: "Virtual CFO Retainers", type: "service", pcCode: "PC-ADV" },
      { code: "CC-OPS", name: "Delhi Office Admin", type: "administration", pcCode: "PC-ADV" },
    ],
    stockGroups: [
      { name: "Tax & GST Advisory", defaultHsn: "9982", defaultGst: "18" },
      { name: "Audit & Assurance", defaultHsn: "998221", defaultGst: "18" },
      { name: "Virtual CFO & Retainers", defaultHsn: "998311", defaultGst: "18" },
    ],
    stockCategories: [
      { name: "Recurring Retainer", description: "Monthly automated retainer billing" },
      { name: "Fixed-Fee Engagement", description: "Milestone-based advisory projects" },
      { name: "Out-of-Pocket", description: "Reimbursable statutory & travel charges" },
    ],
    banks: [
      { name: "Kotak Mahindra Current (CP Delhi)", bankName: "Kotak Mahindra Bank", last4: "6190", ifsc: "KKBK0000172", openingBalance: "1820000.00" },
      { name: "HDFC Advisory Reserve", bankName: "HDFC Bank", last4: "2208", ifsc: "HDFC0000003", openingBalance: "1240000.00" },
    ],
    bankRules: [
      { pattern: "AWS", targetAccountHint: "Software" },
      { pattern: "RETAINER", targetAccountHint: "Sales" },
      { pattern: "TDS", targetAccountHint: "TDS" },
      { pattern: "CHAMBERS", targetAccountHint: "Legal" },
    ],
    parties: [
      { key: "c-meridian", name: "Meridian Fintech Pvt. Ltd.", role: "customer", cityKey: "gurugram", gstinPrefix14: "06AABCM1040P1Z", registrationType: "regular", creditPeriodDays: 15, creditLimit: "1000000.00", addressLine: "DLF CyberHub Tower B", phone: "+919810556601", email: "ap@meridianfintech.in", remarks: "Monthly Virtual CFO retainer billed on 1st of every month.", healthState: "healthy" },
      { key: "c-delhiteck", name: "Capital Cloud Systems Ltd.", role: "customer", cityKey: "delhi", gstinPrefix14: "07AABCC2189Q1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "1200000.00", addressLine: "Okhla Phase III", phone: "+919811556602", email: "finance@capitalcloud.in", healthState: "approaching" },
      { key: "c-noida-pharma", name: "Sankalp Lifesciences Pvt. Ltd.", role: "customer", cityKey: "noida", gstinPrefix14: "09AABCS3302R1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "850000.00", addressLine: "Sector 125 Expressway", phone: "+919811556603", email: "billing@sankalplife.in", healthState: "overdue" },
      { key: "c-mumbai-d2c", name: "Verve Consumer Brands", role: "customer", cityKey: "mumbai", gstinPrefix14: "27AABCV4418S1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "900000.00", addressLine: "Bandra Kurla Complex", phone: "+919820556604", email: "ap@vervebrands.in", healthState: "healthy" },
      { key: "c-blr-saas", name: "Kalyx SaaS Technologies", role: "customer", cityKey: "bengaluru", gstinPrefix14: "29AABCK5520T1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "1500000.00", addressLine: "Indiranagar 100 Feet Road", phone: "+919845556605", email: "finance@kalyxsaas.in", healthState: "healthy" },
      { key: "c-pune-mfg", name: "Sahyadri Precision LLP", role: "customer", cityKey: "pune", gstinPrefix14: "27AABCS6619U1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "600000.00", addressLine: "Hinjewadi Phase I", phone: "+919822556606", email: "accounts@sahyadriprec.in", healthState: "healthy" },
      // Suppliers with TDS 194J, 194C, 194I, 194H & RCM Advocate/SaaS
      { key: "s-adv-kapoor", name: "Chambers of Sr. Adv. R. Kapoor", role: "supplier", cityKey: "delhi", gstinPrefix14: null, registrationType: "unregistered", creditPeriodDays: 15, creditLimit: "500000.00", tdsSection: "194J", addressLine: "Supreme Court Bar Chambers", phone: "+919811667701", email: "office@kapoorchambers.in", remarks: "Legal services attract Reverse Charge (RCM 18%) + TDS 194J (10%).", healthState: "healthy" },
      { key: "s-cp-estates", name: "Connaught Plaza Estates Pvt. Ltd.", role: "supplier", cityKey: "delhi", gstinPrefix14: "07AABCC7712V1Z", registrationType: "regular", creditPeriodDays: 15, creditLimit: "600000.00", tdsSection: "194I", addressLine: "Barakhamba Road, CP", phone: "+919811667702", email: "lease@cpestates.in", remarks: "Office lease rent — deduct TDS u/s 194I @ 10% every month.", healthState: "healthy" },
      { key: "s-aws-import", name: "AWS Cloud Singapore Pte. Ltd.", role: "supplier", cityKey: "delhi", gstinPrefix14: null, registrationType: "export", creditPeriodDays: 30, creditLimit: "400000.00", addressLine: "Import of Services — RCM 18% IGST", phone: "+6567890001", email: "billing@aws-example.com", remarks: "Import of SaaS/Cloud — report IGST under RCM in GSTR-3B Table 3.1(d).", healthState: "healthy" },
      { key: "s-research-co", name: "LexData Research Contractors", role: "supplier", cityKey: "gurugram", gstinPrefix14: "06AABCL8823W1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "300000.00", tdsSection: "194C", msmeNumber: "UDYAM-HR-05-0021904", msmeCategory: "micro", addressLine: "Udyog Vihar Phase IV", phone: "+919810667704", email: "accounts@lexdata.in", healthState: "approaching" },
      { key: "s-growth-comm", name: "BridgePartners Referral LLP", role: "supplier", cityKey: "mumbai", gstinPrefix14: "27AABCB9914X1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "250000.00", tdsSection: "194H", addressLine: "Nariman Point", phone: "+919820667705", email: "billing@bridgepartners.in", healthState: "overdue" },
      { key: "s-tech-equip", name: "Delhi Enterprise IT Solutions", role: "supplier", cityKey: "delhi", gstinPrefix14: "07AABCD1029Y1Z", registrationType: "regular", creditPeriodDays: 30, creditLimit: "450000.00", addressLine: "Nehru Place IT Market", phone: "+919811667706", email: "sales@delhientit.in", healthState: "healthy" },
    ],
    items: [
      { sku: "SAC-GST-RET", name: "GST Monthly Compliance Retainer", itemType: "service", groupName: "Tax & GST Advisory", categoryName: "Recurring Retainer", hsnSac: "998231", gstRate: "18", baseUnit: "NOS", sellingPrice: "45000.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "SAC-GST-LIT", name: "GST Appeal & Notice Representation", itemType: "service", groupName: "Tax & GST Advisory", categoryName: "Fixed-Fee Engagement", hsnSac: "998232", gstRate: "18", baseUnit: "HRS", sellingPrice: "8500.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "SAC-STAT-AUD", name: "Statutory & Tax Audit Engagement", itemType: "service", groupName: "Audit & Assurance", categoryName: "Fixed-Fee Engagement", hsnSac: "998221", gstRate: "18", baseUnit: "NOS", sellingPrice: "180000.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "SAC-VCFO-MO", name: "Virtual CFO & Board MIS Retainer", itemType: "service", groupName: "Virtual CFO & Retainers", categoryName: "Recurring Retainer", hsnSac: "998311", gstRate: "18", baseUnit: "NOS", sellingPrice: "125000.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "SAC-TP-STDY", name: "Transfer Pricing Benchmarking Study", itemType: "service", groupName: "Tax & GST Advisory", categoryName: "Fixed-Fee Engagement", hsnSac: "998233", gstRate: "18", baseUnit: "NOS", sellingPrice: "140000.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "SAC-ROC-FIL", name: "Annual ROC & LLP Filing Package", itemType: "service", groupName: "Audit & Assurance", categoryName: "Recurring Retainer", hsnSac: "998223", gstRate: "18", baseUnit: "NOS", sellingPrice: "28000.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "SAC-EXEMPT-EDU", name: "Statutory Training Workshop (Exempt)", itemType: "service", groupName: "Virtual CFO & Retainers", categoryName: "Fixed-Fee Engagement", hsnSac: "999293", gstRate: "0", baseUnit: "NOS", sellingPrice: "35000.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
      { sku: "NS-GOVT-FEE", name: "Pure-Agent Govt Filing Reimbursement", itemType: "non_stock", groupName: "Tax & GST Advisory", categoryName: "Out-of-Pocket", hsnSac: "998231", gstRate: "0", baseUnit: "NOS", sellingPrice: "5000.00", buyingPrice: "0.00", reorderLevel: "0", stockHealth: "healthy", openingQty: "0" },
    ],
    automations: [
      { name: "Monthly Virtual CFO retainer auto-draft", kind: "recurring_entry", status: "active", mode: "draft", cronDesc: "1st of every month 07:00 IST" },
      { name: "TDS challan payment reminder (7th of month)", kind: "reminder_sweep", status: "active", mode: "draft", cronDesc: "Monthly on 4th", daysAfterDue: 3 },
      { name: "RCM self-invoice monthly check", kind: "recurring_entry", status: "active", mode: "draft", cronDesc: "Month-end 18:00 IST" },
      { name: "Fixed asset depreciation & SaaS amortization", kind: "recurring_entry", status: "active", mode: "draft", cronDesc: "Month-end" },
      { name: "Overdue client fee reminder (21+ days)", kind: "reminder_sweep", status: "active", mode: "draft", cronDesc: "Every Tuesday 10:00 IST", daysAfterDue: 21 },
    ],
    captureDocs: [
      { fileName: "kapoor-chambers-rcm-legal.pdf", kind: "purchase_bill", status: "ready", vendorName: "Chambers of Sr. Adv. R. Kapoor", vendorGstin: "UNREGISTERED", invoiceNo: "RK/26-27/114", taxable: "75000.00", gst: "13500.00", total: "75000.00", confidence: "0.96", riskFlag: "RCM 18% GST payable + TDS u/s 194J (10%) required" },
      { fileName: "aws-cloud-singapore-dec.pdf", kind: "purchase_bill", status: "ready", vendorName: "AWS Cloud Singapore Pte. Ltd.", vendorGstin: "IMPORT-OIDAR", invoiceNo: "AWS-SG-261209", taxable: "38000.00", gst: "6840.00", total: "38000.00", confidence: "0.95", riskFlag: "Import of Services — report RCM IGST in GSTR-3B 3.1(d)" },
      { fileName: "cp-estates-rent-dec.pdf", kind: "purchase_bill", status: "needs_review", vendorName: "Connaught Plaza Estates Pvt. Ltd.", vendorGstin: validGstin("07AABCC7712V1Z"), invoiceNo: "CPE/RENT/26-12", taxable: "145000.00", gst: "26100.00", total: "171100.00", confidence: "0.92", riskFlag: "Deduct TDS u/s 194I @ 10% (₹14,500) before NEFT" },
      { fileName: "dell-laptops-fixed-asset.pdf", kind: "purchase_bill", status: "confirmed", vendorName: "Delhi Enterprise IT Solutions", vendorGstin: validGstin("07AABCD1029Y1Z"), invoiceNo: "DEIT/26/894", taxable: "184000.00", gst: "33120.00", total: "217120.00", confidence: "0.98" },
      { fileName: "uber-client-visit-receipt.jpg", kind: "expense_receipt", status: "needs_review", vendorName: "Uber India Systems", vendorGstin: validGstin("07AABCU4410K1Z"), invoiceNo: "UBR-DL-9981", taxable: "1850.00", gst: "92.50", total: "1942.50", confidence: "0.86" },
    ],
    customDocTypes: [
      { code: "ELWO", name: "Engagement Letter / Retainer WO", description: "Client scope, fee schedule, SAC code, and partner approval memo.", category: "memo", baseVoucherType: "sales", prefix: "ELW", fields: [{ key: "client_name", label: "Client Legal Name", type: "party_picker", colSpan: 6 }, { key: "practice_pc", label: "Practice Area", type: "text", colSpan: 6 }, { key: "retainer_fee", label: "Monthly Fee (₹)", type: "currency", colSpan: 4 }, { key: "sac_code", label: "SAC Code", type: "text", colSpan: 4 }, { key: "tenure_mo", label: "Tenure (Months)", type: "number", colSpan: 4 }] },
      { code: "PERF", name: "Partner Expense Reimbursement", description: "Out-of-pocket client travel, court filing fees & partner approval form.", category: "accounting", baseVoucherType: "payment", prefix: "PER", fields: [{ key: "partner_name", label: "Partner Name", type: "text", colSpan: 6 }, { key: "engagement_cc", label: "Engagement Code", type: "text", colSpan: 6 }, { key: "amount", label: "Reimbursement Amount (₹)", type: "currency", colSpan: 6 }, { key: "billable", label: "Rebillable to Client", type: "checkbox", colSpan: 6 }] },
    ],
    aiNotes: [
      { text: "Legal/advocate bills from unregistered chambers always attract RCM 18% GST + TDS 194J @ 10%.", source: "Managing Partner" },
      { text: "Office rent paid to Connaught Plaza Estates requires TDS u/s 194I @ 10%.", source: "TDS policy" },
      { text: "AWS Cloud Singapore invoices are Import of Services — self-assess IGST @ 18% under RCM.", source: "GST compliance" },
      { text: "Any partner expense reimbursement above ₹25,000 requires maker-checker sign-off.", source: "Approval rule" },
      { text: "Map Virtual CFO retainer revenue to Profit Centre Corporate Advisory.", source: "CPC rule" },
    ],
    aiChats: [
      {
        title: "December TDS & RCM compliance checklist",
        userPrompt: "Prepare our TDS (194J/194C/194I/194H) and RCM liability summary for this month.",
        assistantReply: "Here is your live compliance snapshot for **Verma & Co. Advisory LLP**:\n\n- **TDS Payable:** `194J` (Adv. Kapoor — 10%), `194I` (CP Estates Rent — 10%), `194C` (LexData — 2%), and `194H` (BridgePartners — 5%).\n- **RCM Liability:** ₹20,340.00 across *Advocate Legal Services* (₹13,500) and *AWS Cloud Import* (₹6,840) — eligible for matching ITC post-payment.\n- **3 staged drafts** are ready for Partner review.",
        toolName: "get_gst_summary",
        todoItems: [
          { label: "Review staged RCM self-invoice for Adv. Kapoor", status: "done" },
          { label: "Confirm TDS challan payment before 7th", status: "in_progress" },
          { label: "Post December depreciation & SaaS amortization", status: "pending" },
        ],
      },
      {
        title: "Practice profitability & budget variance",
        userPrompt: "Compare realization across Tax & GST Practice, Audit & Assurance, and Corporate Advisory.",
        assistantReply: "**Corporate Advisory (Virtual CFO)** leads recurring margin at 68%, while **Tax & GST Practice** shows strong Q3 litigation realizations slightly offset by senior counsel RCM costs.",
        toolName: "cpc_pnl_comparison",
      },
      {
        title: "OCR inbox triage",
        userPrompt: "What bills in Capture Inbox need Partner review?",
        assistantReply: "There are **4 pending OCR bills**: *Adv. R. Kapoor* (RCM+194J), *AWS Singapore* (Import RCM), *CP Estates* (194I rent), and *Uber India*. Two are already staged as drafts.",
        toolName: "search_accounting_records",
      },
    ],
    stagedDrafts: [
      { entityType: "purchase_bill", label: "Draft RCM Bill — Adv. R. Kapoor (RK/26-27/114)", summary: "₹75,000 + RCM ₹13,500 · TDS 194J ₹7,500 · Net ₹67,500", routeHint: "/purchases/bills", payload: { supplierName: "Chambers of Sr. Adv. R. Kapoor", invoiceNo: "RK/26-27/114", taxableAmount: "75000.00", rcmGst: "13500.00", tdsSection: "194J", tdsAmount: "7500.00" } },
      { entityType: "purchase_bill", label: "Draft Import RCM — AWS Singapore (Dec)", summary: "₹38,000 + IGST RCM ₹6,840 · GSTR-3B Table 3.1(d)", routeHint: "/purchases/bills", payload: { supplierName: "AWS Cloud Singapore Pte. Ltd.", invoiceNo: "AWS-SG-261209", taxableAmount: "38000.00", rcmIgst: "6840.00" } },
      { entityType: "journal", label: "Monthly Fixed Asset Depreciation & SaaS Amort.", summary: "₹28,500.00 · Dr Depreciation/Amort · Cr Accum. Depr/Prepaid", routeHint: "/vouchers", payload: { narration: "Monthly depreciation on laptops & office interiors + prepaid SaaS amortization", debit: "28500.00", credit: "28500.00" } },
    ],
    workTasks: [
      { title: "Review 3 staged AI drafts (RCM Legal, AWS Import, Depreciation)", description: "Partner sign-off required before posting to December books.", status: "review", priority: "urgent", daysFromToday: 0, labels: ["ai-drafts", "rcm"] },
      { title: "Remit TDS challan (194J / 194I / 194C / 194H)", description: "Due by 7th of next month to avoid Sec 201(1A) interest.", status: "todo", priority: "high", daysFromToday: 3, labels: ["tds", "statutory"] },
      { title: "Follow up overdue invoice with Sankalp Lifesciences", description: "GST Litigation phase-2 invoice overdue 34 days.", status: "doing", priority: "high", daysFromToday: 1, labels: ["receivables"] },
      { title: "Reconcile 6 Kotak & HDFC bank statement entries", description: "Auto-match Virtual CFO retainers and flag AWS forex debit.", status: "todo", priority: "medium", daysFromToday: 2, labels: ["banking"] },
      { title: "Approve Engagement Letter template in Document Studio", description: "Review new ELWO custom fields before onboarding Q4 clients.", status: "done", priority: "low", daysFromToday: -2, labels: ["doc-studio"] },
    ],
    score: {
      overall: 89,
      band: "strong",
      pillars: {
        books: { score: 94, label: "Accrual & Depreciation" },
        gst: { score: 90, label: "GST / RCM & SAC" },
        cash: { score: 85, label: "Retainer Cash Flow" },
        inventory: { score: 87, label: "TDS & Compliance" },
      },
      opportunities: [
        { title: "Approve 3 staged RCM & depreciation drafts", impact: "+4 pts", href: "/assistant" },
        { title: "Reconcile 6 unmatched Kotak & HDFC bank lines", impact: "+3 pts", href: "/banking/reconcile" },
        { title: "Collect overdue fee from Sankalp Lifesciences", impact: "+2 pts", href: "/sales/invoices" },
      ],
    },
  },
};
