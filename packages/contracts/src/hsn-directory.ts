export interface HsnDirectoryEntry {
  code: string;
  description: string;
  isService: boolean;
  gstRate: string;
  unit: string | null;
  category: string;
  notificationRef: string;
}

/**
 * Curated Indian CBIC HSN (Goods) & SAC (Services) quick directory.
 * Rates match CBIC Notification 01/2017-CT(Rate), 02/2017-CT(Rate),
 * 11/2017-CT(Rate), 12/2017-CT(Rate) and subsequent amendments.
 */
export const HSN_DIRECTORY: readonly HsnDirectoryEntry[] = [
  // Exempt / 0% Necessities & Services
  {
    code: "0401",
    description:
      "Fresh milk and cream, not concentrated nor containing added sugar",
    isService: false,
    gstRate: "0",
    unit: "LTR",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 02/2017-CT(Rate)",
  },
  {
    code: "1001",
    description: "Wheat and meslin (unbranded / non-prepackaged)",
    isService: false,
    gstRate: "0",
    unit: "KGS",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 02/2017-CT(Rate)",
  },
  {
    code: "4901",
    description: "Printed books, brochures, leaflets and educational textbooks",
    isService: false,
    gstRate: "0",
    unit: "PCS",
    category: "Office Supplies",
    notificationRef: "CBIC Notif 02/2017-CT(Rate)",
  },
  {
    code: "9992",
    description: "Education services by recognized educational institutions",
    isService: true,
    gstRate: "0",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 12/2017-CT(Rate) Sl 66",
  },
  {
    code: "9993",
    description:
      "Human health care services by clinical establishments & practitioners",
    isService: true,
    gstRate: "0",
    unit: null,
    category: "Health & Pharma",
    notificationRef: "CBIC Notif 12/2017-CT(Rate) Sl 74",
  },
  // 5% Goods & Services
  {
    code: "1006",
    description: "Rice (pre-packaged and labelled)",
    isService: false,
    gstRate: "5",
    unit: "KGS",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
  },
  {
    code: "1507",
    description: "Soya-bean and edible vegetable oils",
    isService: false,
    gstRate: "5",
    unit: "LTR",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
  },
  {
    code: "1701",
    description: "Cane or beet sugar and chemically pure sucrose",
    isService: false,
    gstRate: "5",
    unit: "KGS",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
  },
  {
    code: "3002",
    description: "Human blood, animal blood, sera and vaccines",
    isService: false,
    gstRate: "5",
    unit: "NOS",
    category: "Health & Pharma",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
  },
  {
    code: "5208",
    description:
      "Woven fabrics of cotton, containing 85% or more by weight of cotton",
    isService: false,
    gstRate: "5",
    unit: "MTR",
    category: "Apparel & Accessories",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
  },
  {
    code: "6109",
    description: "T-shirts, singlets and other vests, knitted or crocheted",
    isService: false,
    gstRate: "5",
    unit: "PCS",
    category: "Apparel & Accessories",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
  },
  {
    code: "996331",
    description:
      "Restaurant, cafe and eating facilities services (without ITC)",
    isService: true,
    gstRate: "5",
    unit: null,
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 7",
  },
  {
    code: "996511",
    description: "Road transport of goods / Goods Transport Agency (GTA)",
    isService: true,
    gstRate: "5",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 9",
  },
  // 12% Goods
  {
    code: "2009",
    description: "Fruit juices and vegetable juices, unfermented",
    isService: false,
    gstRate: "12",
    unit: "LTR",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch II",
  },
  {
    code: "3004",
    description:
      "Medicaments for therapeutic or prophylactic uses (tablets, syrups)",
    isService: false,
    gstRate: "12",
    unit: "BOX",
    category: "Health & Pharma",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch II",
  },
  {
    code: "4819",
    description:
      "Cartons, boxes, cases and corrugated packing containers of paperboard",
    isService: false,
    gstRate: "12",
    unit: "PCS",
    category: "Office Supplies",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch II",
  },
  {
    code: "6203",
    description:
      "Men's or boys' suits, jackets, blazers and trousers (above threshold)",
    isService: false,
    gstRate: "12",
    unit: "PCS",
    category: "Apparel & Accessories",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch II",
  },
  {
    code: "6403",
    description: "Footwear with outer soles of rubber, plastics or leather",
    isService: false,
    gstRate: "12",
    unit: "PRS",
    category: "Apparel & Accessories",
    notificationRef: "CBIC Notif 24/2018-CT(Rate)",
  },
  {
    code: "853950",
    description: "Light-emitting diode (LED) lamps",
    isService: false,
    gstRate: "12",
    unit: "PCS",
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch II",
  },
  // 18% Goods & Standard Business Services
  {
    code: "1905",
    description: "Bread, pastry, cakes, biscuits and bakery wares",
    isService: false,
    gstRate: "18",
    unit: "PKT",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "2201",
    description:
      "Packaged drinking water, mineral water and aerated waters (plain)",
    isService: false,
    gstRate: "18",
    unit: "BTL",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "3215",
    description:
      "Printing ink, writing or drawing ink, inkjet/laser refill ink and toners",
    isService: false,
    gstRate: "18",
    unit: "BTL",
    category: "Office Supplies",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "3304",
    description: "Beauty, skin-care and makeup preparations",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 41/2017-CT(Rate)",
  },
  {
    code: "3401",
    description: "Soap, organic surface-active bars, cakes or liquid wash",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Food, Beverages & FMCG",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "3923",
    description:
      "Plastic conveyance & packing articles, bottles, caps and closures",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "3926",
    description:
      "Articles of plastics including mobile covers, clips and washers",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "4802",
    description:
      "Uncoated writing, printing & copier paper (A4/A3 sheets, 70-80 GSM reams)",
    isService: false,
    gstRate: "18",
    unit: "NOS",
    category: "Office Supplies",
    notificationRef: "CBIC Notif 09/2025-CT(Rate) Sch II",
  },
  {
    code: "4817",
    description:
      "Envelopes, letter cards, plain postcards and correspondence cards of paper",
    isService: false,
    gstRate: "18",
    unit: "PKT",
    category: "Office Supplies",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "4820",
    description: "Registers, account books, notebooks, diaries and stationery",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Office Supplies",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "7214",
    description: "Iron or non-alloy steel bars and rods, TMT saria",
    isService: false,
    gstRate: "18",
    unit: "KGS",
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "7306",
    description: "Tubes, pipes and hollow profiles of iron or steel",
    isService: false,
    gstRate: "18",
    unit: "MTR",
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "7318",
    description: "Screws, bolts, nuts, rivets, washers and fasteners of steel",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "8413",
    description:
      "Pumps for liquids, whether or not fitted with a measuring device; liquid elevators",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "8443",
    description:
      "Printing machinery, inkjet/laser printers and toner cartridges",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Electronics & Computers",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "8471",
    description:
      "Computers, laptops, servers, keyboards and data storage units",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Electronics & Computers",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "8482",
    description: "Ball or roller bearings and precision bearing assemblies",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "8504",
    description:
      "Electrical transformers, UPS, inverters and static converters",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "850760",
    description:
      "Lithium-ion accumulators, rechargeable batteries and power banks",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Electronics & Computers",
    notificationRef: "CBIC Notif 18/2018-CT(Rate)",
  },
  {
    code: "8517",
    description: "Smartphones, telephone sets and networking routers/modems",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Electronics & Computers",
    notificationRef: "CBIC Notif 03/2020-CT(Rate)",
  },
  {
    code: "8528",
    description: "Computer monitors, projectors and display screens",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Electronics & Computers",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "8536",
    description: "Electrical switches, MCBs, relays, plugs and sockets",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "8544",
    description:
      "Insulated electric wires, copper cables and optical fibre cables",
    isService: false,
    gstRate: "18",
    unit: "MTR",
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "9403",
    description: "Office and home furniture, modular desks, chairs and racks",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Furniture & Decor",
    notificationRef: "CBIC Notif 41/2017-CT(Rate)",
  },
  {
    code: "9608",
    description:
      "Ball-point pens, felt-tipped markers, fountain pens and highlighters",
    isService: false,
    gstRate: "18",
    unit: "PCS",
    category: "Office Supplies",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
  },
  {
    code: "9954",
    description:
      "Construction, civil engineering and interior works contract services",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 3",
  },
  {
    code: "9971",
    description: "Financial, banking charges and related advisory services",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 15",
  },
  {
    code: "9972",
    description:
      "Real estate commercial renting, leasing and property management",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 16",
  },
  {
    code: "998211",
    description: "Legal advisory, representation and documentation services",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 20",
  },
  {
    code: "998222",
    description:
      "Accounting, auditing, GST compliance and bookkeeping services",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 20",
  },
  {
    code: "998311",
    description:
      "Management consulting, strategy and business advisory services",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 21",
  },
  {
    code: "998313",
    description: "IT software development, SaaS subscriptions and web design",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Electronics & Computers",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 21",
  },
  {
    code: "998314",
    description:
      "IT design, cloud infrastructure, hosting, implementation and support services",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Electronics & Computers",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 21",
  },
  {
    code: "998361",
    description: "Advertising, digital marketing and media campaign services",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 21",
  },
  {
    code: "9985",
    description:
      "Security agency, housekeeping, manpower and office support services",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 23",
  },
  {
    code: "9987",
    description:
      "Maintenance, AMC, repair and installation services (machinery/IT)",
    isService: true,
    gstRate: "18",
    unit: null,
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Sl 25",
  },
  // 28% Goods
  {
    code: "2523",
    description: "Portland cement, aluminous cement and hydraulic cements",
    isService: false,
    gstRate: "28",
    unit: "BAG",
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch IV",
  },
  {
    code: "8415",
    description: "Air conditioning machines and split/window AC units",
    isService: false,
    gstRate: "28",
    unit: "PCS",
    category: "Electricals & Hardware",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch IV",
  },
  {
    code: "8708",
    description:
      "Motor vehicle parts and accessories (brakes, gearboxes, clutches)",
    isService: false,
    gstRate: "28",
    unit: "PCS",
    category: "Business & Industrial",
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch IV",
  },
];

export interface HsnContextHints {
  categoryHint?: string | null;
  groupHint?: string | null;
  unitHint?: string | null;
  supplyTypeHint?: "goods" | "services" | null;
}

export interface HsnSuggestionInput extends HsnContextHints {
  title?: string | null;
  description?: string | null;
  searchQuery?: string | null;
  limit?: number;
}

export interface HsnMatchSuggestion extends HsnDirectoryEntry {
  confidence: number;
  reason: string;
}

interface IndexedHsnEntry {
  entry: HsnDirectoryEntry;
  codeLower: string;
  descLower: string;
  catLower: string;
  unitLower: string | null;
  descTokens: ReadonlySet<string>;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "other",
  "all",
  "new",
  "item",
  "product",
  "service",
  "services",
  "goods",
  "of",
  "in",
  "on",
  "to",
  "by",
  "or",
]);

const SERVICE_UNIT_HINTS = new Set([
  "hr",
  "hrs",
  "hour",
  "hours",
  "day",
  "days",
  "month",
  "months",
  "year",
  "session",
  "visit",
  "job",
  "project",
]);

const GOODS_UNIT_HINTS = new Set([
  "nos",
  "no",
  "pcs",
  "pc",
  "piece",
  "pieces",
  "box",
  "boxes",
  "pkt",
  "pack",
  "packet",
  "kg",
  "kgs",
  "gm",
  "gms",
  "ltr",
  "ltrs",
  "ml",
  "mtr",
  "mtrs",
  "bag",
  "bags",
  "prs",
  "pair",
  "btl",
  "bottle",
  "ream",
  "reams",
  "rim",
  "set",
  "sets",
  "ctn",
  "carton",
]);

/**
 * Curated Indian trade keyword + vernacular synonym weights mapped to CBIC HSN/SAC codes.
 * Evaluated synchronously in < 1 ms without network or LLM round-trips.
 */
const HSN_SYNONYM_WEIGHTS: Readonly<
  Record<string, readonly { code: string; weight: number }[]>
> = {
  // Paper, stationery & printing
  a4: [{ code: "4802", weight: 0.92 }],
  a3: [{ code: "4802", weight: 0.88 }],
  copier: [{ code: "4802", weight: 0.96 }],
  xerox: [{ code: "4802", weight: 0.86 }],
  paper: [
    { code: "4802", weight: 0.82 },
    { code: "4820", weight: 0.42 },
  ],
  gsm: [{ code: "4802", weight: 0.88 }],
  ream: [{ code: "4802", weight: 0.92 }],
  rim: [{ code: "4802", weight: 0.86 }],
  bond: [{ code: "4802", weight: 0.82 }],
  envelope: [{ code: "4817", weight: 0.96 }],
  envelopes: [{ code: "4817", weight: 0.96 }],
  lifafa: [{ code: "4817", weight: 0.9 }],
  postcard: [{ code: "4817", weight: 0.88 }],
  stationery: [
    { code: "4820", weight: 0.78 },
    { code: "4802", weight: 0.68 },
    { code: "9608", weight: 0.65 },
  ],
  notebook: [{ code: "4820", weight: 0.92 }],
  notebooks: [{ code: "4820", weight: 0.92 }],
  register: [{ code: "4820", weight: 0.92 }],
  diary: [{ code: "4820", weight: 0.9 }],
  ledger: [{ code: "4820", weight: 0.84 }],
  pad: [{ code: "4820", weight: 0.72 }],
  carton: [{ code: "4819", weight: 0.92 }],
  corrugated: [{ code: "4819", weight: 0.92 }],
  dabba: [{ code: "4819", weight: 0.8 }],
  box: [{ code: "4819", weight: 0.65 }],
  book: [{ code: "4901", weight: 0.9 }],
  books: [{ code: "4901", weight: 0.9 }],
  textbook: [{ code: "4901", weight: 0.94 }],
  pen: [{ code: "9608", weight: 0.94 }],
  pens: [{ code: "9608", weight: 0.94 }],
  ballpoint: [{ code: "9608", weight: 0.95 }],
  marker: [{ code: "9608", weight: 0.92 }],
  highlighter: [{ code: "9608", weight: 0.9 }],
  ink: [{ code: "3215", weight: 0.92 }],
  toner: [
    { code: "8443", weight: 0.88 },
    { code: "3215", weight: 0.76 },
  ],
  printer: [{ code: "8443", weight: 0.94 }],
  cartridge: [{ code: "8443", weight: 0.88 }],
  photocopier: [{ code: "8443", weight: 0.9 }],

  // Electronics & computers
  laptop: [{ code: "8471", weight: 0.96 }],
  computer: [{ code: "8471", weight: 0.94 }],
  desktop: [{ code: "8471", weight: 0.92 }],
  server: [{ code: "8471", weight: 0.9 }],
  keyboard: [{ code: "8471", weight: 0.86 }],
  ssd: [{ code: "8471", weight: 0.82 }],
  hdd: [{ code: "8471", weight: 0.82 }],
  phone: [{ code: "8517", weight: 0.92 }],
  mobile: [{ code: "8517", weight: 0.92 }],
  smartphone: [{ code: "8517", weight: 0.96 }],
  iphone: [{ code: "8517", weight: 0.95 }],
  router: [{ code: "8517", weight: 0.88 }],
  modem: [{ code: "8517", weight: 0.86 }],
  monitor: [{ code: "8528", weight: 0.94 }],
  display: [{ code: "8528", weight: 0.82 }],
  projector: [{ code: "8528", weight: 0.92 }],
  tv: [{ code: "8528", weight: 0.9 }],
  television: [{ code: "8528", weight: 0.9 }],
  battery: [{ code: "850760", weight: 0.92 }],
  lithium: [{ code: "850760", weight: 0.95 }],
  powerbank: [{ code: "850760", weight: 0.92 }],

  // Electricals & hardware
  wire: [{ code: "8544", weight: 0.94 }],
  cable: [{ code: "8544", weight: 0.94 }],
  taar: [{ code: "8544", weight: 0.88 }],
  copper: [{ code: "8544", weight: 0.72 }],
  fibre: [{ code: "8544", weight: 0.78 }],
  switch: [{ code: "8536", weight: 0.92 }],
  mcb: [{ code: "8536", weight: 0.95 }],
  socket: [{ code: "8536", weight: 0.9 }],
  relay: [{ code: "8536", weight: 0.88 }],
  fuse: [{ code: "8536", weight: 0.86 }],
  inverter: [{ code: "8504", weight: 0.94 }],
  ups: [{ code: "8504", weight: 0.92 }],
  transformer: [{ code: "8504", weight: 0.94 }],
  stabilizer: [{ code: "8504", weight: 0.86 }],
  led: [{ code: "853950", weight: 0.94 }],
  bulb: [{ code: "853950", weight: 0.92 }],
  lamp: [{ code: "853950", weight: 0.9 }],
  tubelight: [{ code: "853950", weight: 0.9 }],
  ac: [{ code: "8415", weight: 0.88 }],
  aircon: [{ code: "8415", weight: 0.92 }],
  hvac: [{ code: "8415", weight: 0.9 }],
  tmt: [{ code: "7214", weight: 0.96 }],
  saria: [{ code: "7214", weight: 0.96 }],
  steel: [{ code: "7214", weight: 0.82 }],
  rebar: [{ code: "7214", weight: 0.94 }],
  pipe: [{ code: "7306", weight: 0.92 }],
  tube: [{ code: "7306", weight: 0.82 }],
  screw: [{ code: "7318", weight: 0.94 }],
  bolt: [{ code: "7318", weight: 0.94 }],
  nut: [{ code: "7318", weight: 0.88 }],
  washer: [{ code: "7318", weight: 0.88 }],
  fastener: [{ code: "7318", weight: 0.92 }],
  cement: [{ code: "2523", weight: 0.96 }],
  portland: [{ code: "2523", weight: 0.95 }],
  pump: [{ code: "8413", weight: 0.92 }],
  bearing: [{ code: "8482", weight: 0.94 }],
  brake: [{ code: "8708", weight: 0.9 }],
  clutch: [{ code: "8708", weight: 0.9 }],
  gearbox: [{ code: "8708", weight: 0.92 }],
  plastic: [
    { code: "3923", weight: 0.72 },
    { code: "3926", weight: 0.72 },
  ],
  bottle: [{ code: "3923", weight: 0.8 }],
  chair: [{ code: "9403", weight: 0.92 }],
  desk: [{ code: "9403", weight: 0.92 }],
  table: [{ code: "9403", weight: 0.86 }],
  furniture: [{ code: "9403", weight: 0.95 }],
  rack: [{ code: "9403", weight: 0.84 }],
  almirah: [{ code: "9403", weight: 0.92 }],

  // Apparel, food & pharma
  tshirt: [{ code: "6109", weight: 0.96 }],
  shirt: [{ code: "6109", weight: 0.84 }],
  vest: [{ code: "6109", weight: 0.9 }],
  trouser: [{ code: "6203", weight: 0.94 }],
  jeans: [{ code: "6203", weight: 0.92 }],
  blazer: [{ code: "6203", weight: 0.94 }],
  jacket: [{ code: "6203", weight: 0.9 }],
  garment: [
    { code: "6109", weight: 0.78 },
    { code: "6203", weight: 0.78 },
  ],
  footwear: [{ code: "6403", weight: 0.95 }],
  shoe: [{ code: "6403", weight: 0.94 }],
  shoes: [{ code: "6403", weight: 0.94 }],
  sandal: [{ code: "6403", weight: 0.92 }],
  fabric: [{ code: "5208", weight: 0.92 }],
  cotton: [{ code: "5208", weight: 0.86 }],
  kapda: [{ code: "5208", weight: 0.9 }],
  cloth: [{ code: "5208", weight: 0.86 }],
  milk: [{ code: "0401", weight: 0.94 }],
  doodh: [{ code: "0401", weight: 0.92 }],
  wheat: [{ code: "1001", weight: 0.94 }],
  gehun: [{ code: "1001", weight: 0.92 }],
  rice: [{ code: "1006", weight: 0.94 }],
  chawal: [{ code: "1006", weight: 0.92 }],
  basmati: [{ code: "1006", weight: 0.92 }],
  oil: [{ code: "1507", weight: 0.84 }],
  tel: [{ code: "1507", weight: 0.84 }],
  sugar: [{ code: "1701", weight: 0.94 }],
  cheeni: [{ code: "1701", weight: 0.92 }],
  biscuit: [{ code: "1905", weight: 0.92 }],
  cake: [{ code: "1905", weight: 0.9 }],
  bread: [{ code: "1905", weight: 0.92 }],
  bakery: [{ code: "1905", weight: 0.9 }],
  juice: [{ code: "2009", weight: 0.94 }],
  water: [{ code: "2201", weight: 0.84 }],
  mineral: [{ code: "2201", weight: 0.84 }],
  soap: [{ code: "3401", weight: 0.94 }],
  sabun: [{ code: "3401", weight: 0.92 }],
  detergent: [{ code: "3401", weight: 0.84 }],
  cosmetic: [{ code: "3304", weight: 0.94 }],
  makeup: [{ code: "3304", weight: 0.94 }],
  skincare: [{ code: "3304", weight: 0.92 }],
  medicine: [{ code: "3004", weight: 0.95 }],
  tablet: [{ code: "3004", weight: 0.88 }],
  syrup: [{ code: "3004", weight: 0.9 }],
  dawa: [{ code: "3004", weight: 0.92 }],
  pharma: [{ code: "3004", weight: 0.9 }],
  vaccine: [{ code: "3002", weight: 0.95 }],

  // Services (SAC 99xx)
  consulting: [{ code: "998311", weight: 0.92 }],
  advisory: [{ code: "998311", weight: 0.88 }],
  software: [{ code: "998313", weight: 0.96 }],
  saas: [{ code: "998313", weight: 0.96 }],
  website: [{ code: "998313", weight: 0.9 }],
  cloud: [{ code: "998314", weight: 0.94 }],
  hosting: [{ code: "998314", weight: 0.92 }],
  implementation: [{ code: "998314", weight: 0.84 }],
  accounting: [{ code: "998222", weight: 0.96 }],
  audit: [{ code: "998222", weight: 0.94 }],
  bookkeeping: [{ code: "998222", weight: 0.95 }],
  legal: [{ code: "998211", weight: 0.95 }],
  advocate: [{ code: "998211", weight: 0.94 }],
  advertising: [{ code: "998361", weight: 0.94 }],
  marketing: [{ code: "998361", weight: 0.92 }],
  freight: [{ code: "996511", weight: 0.95 }],
  transport: [{ code: "996511", weight: 0.92 }],
  gta: [{ code: "996511", weight: 0.96 }],
  logistics: [{ code: "996511", weight: 0.9 }],
  courier: [{ code: "996511", weight: 0.82 }],
  rent: [{ code: "9972", weight: 0.94 }],
  lease: [{ code: "9972", weight: 0.92 }],
  construction: [{ code: "9954", weight: 0.94 }],
  contractor: [{ code: "9954", weight: 0.88 }],
  amc: [{ code: "9987", weight: 0.96 }],
  maintenance: [{ code: "9987", weight: 0.92 }],
  repair: [{ code: "9987", weight: 0.92 }],
  installation: [{ code: "9987", weight: 0.86 }],
  security: [{ code: "9985", weight: 0.9 }],
  housekeeping: [{ code: "9985", weight: 0.94 }],
  manpower: [{ code: "9985", weight: 0.94 }],
  restaurant: [{ code: "996331", weight: 0.94 }],
  catering: [{ code: "996331", weight: 0.92 }],
  training: [{ code: "9992", weight: 0.9 }],
  education: [{ code: "9992", weight: 0.94 }],
  clinic: [{ code: "9993", weight: 0.94 }],
  hospital: [{ code: "9993", weight: 0.94 }],
  banking: [{ code: "9971", weight: 0.92 }],
};

const indexCache = new WeakMap<
  readonly HsnDirectoryEntry[],
  readonly IndexedHsnEntry[]
>();

function tokenize(text: string | null | undefined): string[] {
  if (!text) return [];
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/);
  const out: string[] = [];
  for (const tok of raw) {
    if (!tok || tok.length < 2 || STOP_WORDS.has(tok)) continue;
    out.push(tok);
    if (tok.length > 4 && tok.endsWith("s") && !tok.endsWith("ss")) {
      out.push(tok.slice(0, -1));
    }
  }
  return Array.from(new Set(out));
}

function getIndexedDirectory(
  directory: readonly HsnDirectoryEntry[],
): readonly IndexedHsnEntry[] {
  const cached = indexCache.get(directory);
  if (cached) return cached;
  const built = directory.map((entry) => ({
    entry,
    codeLower: entry.code.toLowerCase(),
    descLower: entry.description.toLowerCase(),
    catLower: entry.category.toLowerCase(),
    unitLower: entry.unit ? entry.unit.toLowerCase() : null,
    descTokens: new Set(tokenize(`${entry.description} ${entry.category}`)),
  }));
  indexCache.set(directory, built);
  return built;
}

export function findHsnEntry(
  code: string | null | undefined,
  directory: readonly HsnDirectoryEntry[] = HSN_DIRECTORY,
): HsnDirectoryEntry | undefined {
  const clean = (code ?? "").trim();
  if (!clean) return undefined;
  return directory.find((entry) => entry.code === clean);
}

/**
 * Universal fast synchronous HSN/SAC classifier and search ranker.
 * Uses code prefix matching, CBIC synonym tables, multi-token overlap,
 * and surrounding form hints (category, group, unit, supply type).
 */
export function suggestHsnMatches(
  input: HsnSuggestionInput,
  directory: readonly HsnDirectoryEntry[] = HSN_DIRECTORY,
): HsnMatchSuggestion[] {
  const indexed = getIndexedDirectory(directory);
  const limit = Math.max(1, Math.min(input.limit ?? 8, 50));

  const queryTrim = (input.searchQuery ?? "").trim().toLowerCase();
  const titleTrim = (input.title ?? "").trim().toLowerCase();
  const descTrim = (input.description ?? "").trim().toLowerCase();
  const categoryTrim = (input.categoryHint ?? "").trim().toLowerCase();
  const groupTrim = (input.groupHint ?? "").trim().toLowerCase();
  const unitTrim = (input.unitHint ?? "").trim().toLowerCase();

  const numericQuery = queryTrim.replace(/[^0-9]/g, "");
  const queryTokens = tokenize(queryTrim);
  const primaryTokens = tokenize(`${titleTrim} ${descTrim}`);
  const contextTokens = tokenize(`${categoryTrim} ${groupTrim}`);

  const impliedSupplyType: "goods" | "services" | null =
    input.supplyTypeHint ??
    (unitTrim && SERVICE_UNIT_HINTS.has(unitTrim)
      ? "services"
      : unitTrim && GOODS_UNIT_HINTS.has(unitTrim)
        ? "goods"
        : null);

  // If there is no text query or context at all, return top curated defaults boosted by hints
  const hasAnySignal =
    queryTrim.length > 0 ||
    primaryTokens.length > 0 ||
    contextTokens.length > 0 ||
    impliedSupplyType !== null;

  const results: HsnMatchSuggestion[] = [];

  for (const item of indexed) {
    let score = 0;
    const matchedWords: string[] = [];
    let matchedViaCode = false;

    // 1. Direct HSN/SAC code match from search input
    if (numericQuery.length > 0 && item.codeLower.startsWith(numericQuery)) {
      score += item.codeLower === numericQuery ? 1.0 : 0.9;
      matchedViaCode = true;
    } else if (queryTrim.length > 0 && item.codeLower.includes(queryTrim)) {
      score += 0.82;
      matchedViaCode = true;
    }

    // 2. Synonym table match (primary tokens + search tokens)
    const activeTokens =
      queryTokens.length > 0
        ? [...queryTokens, ...primaryTokens]
        : primaryTokens;
    let bestSynonym = 0;
    let synonymHits = 0;
    for (const tok of activeTokens) {
      const weights = HSN_SYNONYM_WEIGHTS[tok];
      if (!weights) continue;
      for (const hit of weights) {
        if (hit.code === item.entry.code) {
          synonymHits += 1;
          bestSynonym = Math.max(bestSynonym, hit.weight);
          if (!matchedWords.includes(tok)) matchedWords.push(tok);
        }
      }
    }
    if (bestSynonym > 0) {
      score = Math.max(
        score,
        Math.min(
          0.97,
          bestSynonym * 0.82 + Math.min(synonymHits - 1, 3) * 0.05,
        ),
      );
    }

    // 3. Phrase / substring bonus against description
    if (queryTrim.length >= 2 && item.descLower.includes(queryTrim)) {
      score += 0.32;
    }
    if (titleTrim.length >= 3 && item.descLower.includes(titleTrim)) {
      score += 0.35;
    }

    // 4. Token overlap with description & category
    let descHits = 0;
    for (const tok of activeTokens) {
      if (item.descTokens.has(tok) || item.descLower.includes(tok)) {
        descHits += 1;
        if (!matchedWords.includes(tok)) matchedWords.push(tok);
      }
    }
    if (descHits > 0) {
      score += Math.min(0.55, descHits * 0.19);
    }

    // 5. Secondary context hints (category / stock group)
    let ctxHits = 0;
    for (const tok of contextTokens) {
      if (item.catLower.includes(tok) || item.descTokens.has(tok)) {
        ctxHits += 1;
      }
    }
    if (ctxHits > 0) {
      score += Math.min(0.14, ctxHits * 0.07);
    }

    // 6. Supply type & unit compatibility bonus
    if (impliedSupplyType === "services") {
      score += item.entry.isService ? (hasAnySignal ? 0.14 : 0.3) : -0.15;
    } else if (impliedSupplyType === "goods") {
      score += !item.entry.isService ? (hasAnySignal ? 0.06 : 0.2) : -0.12;
    }

    if (unitTrim && item.unitLower && item.unitLower === unitTrim) {
      score += 0.06;
    }

    // When filtering interactively in a combobox with zero signals matched, keep baseline directory order
    if (!hasAnySignal) {
      score = Math.max(0.1, score);
    }

    if (score > 0.12 || (!hasAnySignal && results.length < limit)) {
      const clamped = Number(Math.min(0.98, Math.max(0.05, score)).toFixed(2));
      const reason = matchedViaCode
        ? `Code match for "${input.searchQuery?.trim()}"`
        : matchedWords.length > 0
          ? `Matched ${matchedWords
              .slice(0, 3)
              .map((w) => `"${w}"`)
              .join(
                ", ",
              )} -> ${item.entry.isService ? "SAC" : "HSN"} ${item.entry.code}`
          : ctxHits > 0
            ? `Aligned with ${input.categoryHint || input.groupHint} (${item.entry.category})`
            : item.entry.category;

      results.push({
        ...item.entry,
        confidence: clamped,
        reason,
      });
    }
  }

  results.sort(
    (a, b) => b.confidence - a.confidence || a.code.localeCompare(b.code),
  );
  return results.slice(0, limit);
}
