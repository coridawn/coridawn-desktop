import { makeValidGstin } from "../framework/safety";
import { rupeesToPaise } from "../framework/prng";

export const ARANYA_LOGO_DATA_URI =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
      <rect width="64" height="64" rx="14" fill="#1F4E43"/>
      <path d="M32 13C26.5 20.5 23 27.5 23 34C23 39 27 43 32 43C37 43 41 39 41 34C41 27.5 37.5 20.5 32 13Z" stroke="#F4C95D" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M19 25C16.5 31.5 18 39 25 42M45 25C47.5 31.5 46 39 39 42" stroke="#F4C95D" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M21 48H43" stroke="#E8DFC5" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
  );

export type DemoPersonaRole =
  "owner" | "admin" | "accountant" | "staff" | "ca_auditor";

export interface DemoPersonaSpec {
  key: string;
  name: string;
  email: string;
  role: DemoPersonaRole;
  designation: string;
  restrictedToProductionSubtree?: boolean;
  defaultProfitCentreCode?: string;
}

export const DEMO_PERSONAS: readonly DemoPersonaSpec[] = [
  {
    key: "owner",
    name: "Arjun Mehta",
    email: "arjun.mehta@aranya.demo.example",
    role: "owner",
    designation: "Managing Director & Presenter",
  },
  {
    key: "ops_admin",
    name: "Kavita Rao",
    email: "kavita.rao@aranya.demo.example",
    role: "admin",
    designation: "Senior Manager - Operations (L2 PO Approver)",
  },
  {
    key: "purchase_l1",
    name: "Rohan Verma",
    email: "rohan.verma@aranya.demo.example",
    role: "accountant",
    designation: "Assistant Manager - Purchase (L1 PO Approver)",
  },
  {
    key: "senior_acc",
    name: "Priya Nair",
    email: "priya.nair@aranya.demo.example",
    role: "accountant",
    designation: "Senior Accountant - GL, GST & CPC",
  },
  {
    key: "sales_exec",
    name: "Vikram Singh",
    email: "vikram.singh@aranya.demo.example",
    role: "staff",
    designation: "Sales Executive - B2B & Corporate",
  },
  {
    key: "store_keeper",
    name: "Suresh Yadav",
    email: "suresh.yadav@aranya.demo.example",
    role: "staff",
    designation: "Store Keeper - Godowns & GRN",
  },
  {
    key: "prod_head",
    name: "Devendra Sharma",
    email: "devendra.sharma@aranya.demo.example",
    role: "staff",
    designation: "Production Head (Production Cost Centre Subtree)",
    restrictedToProductionSubtree: true,
  },
  {
    key: "ca_auditor",
    name: "CA Rajesh Gupta",
    email: "ca.rajesh.gupta@aranya.demo.example",
    role: "ca_auditor",
    designation: "External Statutory & Tax Auditor",
  },
];

export type GodownKey =
  "MANESAR_RM" | "GURUGRAM_FG" | "SHOWROOM" | "DELHI_DIST" | "QUARANTINE";

export const SHOWCASE_GODOWNS: ReadonlyArray<{
  key: GodownKey;
  name: string;
  parentName: string | null;
}> = [
  {
    key: "MANESAR_RM",
    name: "Factory Raw-Material Store",
    parentName: "IMT Manesar Plant",
  },
  {
    key: "GURUGRAM_FG",
    name: "Finished Goods Warehouse (Gurugram)",
    parentName: "Sector 29 Hub",
  },
  {
    key: "SHOWROOM",
    name: "Retail Showroom Stock",
    parentName: "Sector 29 Hub",
  },
  {
    key: "DELHI_DIST",
    name: "Delhi Distribution Godown",
    parentName: "Okhla Logistics Hub",
  },
  {
    key: "QUARANTINE",
    name: "Quarantine / Damaged",
    parentName: "IMT Manesar Plant",
  },
];

export type StockGroupKey =
  | "WOODEN_DECOR"
  | "BRASS_PUJA"
  | "CERAMIC_SERVEWARE"
  | "FESTIVE_HAMPERS"
  | "CORPORATE_GIFTS"
  | "WEDDING_RETURN"
  | "TRADING_GOODS"
  | "RAW_MATERIALS"
  | "PACKAGING"
  | "SERVICES";

export interface StockGroupDef {
  key: StockGroupKey;
  name: string;
  defaultCostCentreCode: string;
  defaultProfitCentreCode: string;
}

export const SHOWCASE_STOCK_GROUPS: readonly StockGroupDef[] = [
  {
    key: "WOODEN_DECOR",
    name: "Wooden Decor",
    defaultCostCentreCode: "CC-PROD-WOOD",
    defaultProfitCentreCode: "PC-B2B-CORP",
  },
  {
    key: "BRASS_PUJA",
    name: "Brass & Puja",
    defaultCostCentreCode: "CC-PROD-BRASS",
    defaultProfitCentreCode: "PC-D2C-SHOW",
  },
  {
    key: "CERAMIC_SERVEWARE",
    name: "Ceramic & Serveware",
    defaultCostCentreCode: "CC-PROD-FINISH",
    defaultProfitCentreCode: "PC-D2C-SHOW",
  },
  {
    key: "FESTIVE_HAMPERS",
    name: "Festive Hampers",
    defaultCostCentreCode: "CC-PROD-PACK",
    defaultProfitCentreCode: "PC-D2C-ONLINE",
  },
  {
    key: "CORPORATE_GIFTS",
    name: "Corporate Gift Sets",
    defaultCostCentreCode: "CC-SLS-CORP",
    defaultProfitCentreCode: "PC-B2B-CORP",
  },
  {
    key: "WEDDING_RETURN",
    name: "Wedding Return Gifts",
    defaultCostCentreCode: "CC-SLS-SHOW",
    defaultProfitCentreCode: "PC-D2C-SHOW",
  },
  {
    key: "TRADING_GOODS",
    name: "Trading Goods",
    defaultCostCentreCode: "CC-SLS-DIG",
    defaultProfitCentreCode: "PC-D2C-ONLINE",
  },
  {
    key: "RAW_MATERIALS",
    name: "Raw Materials",
    defaultCostCentreCode: "CC-PROD-WOOD",
    defaultProfitCentreCode: "PC-B2B-CORP",
  },
  {
    key: "PACKAGING",
    name: "Packaging",
    defaultCostCentreCode: "CC-PROD-PACK",
    defaultProfitCentreCode: "PC-D2C-ONLINE",
  },
  {
    key: "SERVICES",
    name: "Services",
    defaultCostCentreCode: "CC-SLS-CORP",
    defaultProfitCentreCode: "PC-B2B-CORP",
  },
];

export interface CatalogItemDef {
  sku: string;
  name: string;
  groupKey: StockGroupKey;
  unitSymbol: string;
  altUnit?: string | null;
  altConversion?: string | null;
  hsnSac: string;
  gstRate: string;
  buyingPrice: string;
  sellingPrice: string;
  mrp: string;
  reorderLevel: string | null;
  taxInclusive?: boolean;
  isSerialWise?: boolean;
  isBatchWise?: boolean;
  itemType: "stock" | "service";
  godownOpening?: Array<{
    godownKey: GodownKey;
    qty: string;
    rate: string;
  }>;
  bom?: Array<{ componentSku: string; qty: string; scrapPercent?: string }>;
  lowStockShowcase?: boolean;
  outOfStockTarget?: boolean;
}

function buildItems(): CatalogItemDef[] {
  const items: CatalogItemDef[] = [];

  const fg = (
    sku: string,
    name: string,
    groupKey: StockGroupKey,
    hsnSac: string,
    gstRate: string,
    buy: number,
    sell: number,
    qtyMain: number,
    qtyShow: number,
    qtyDel: number,
    extra: Partial<CatalogItemDef> = {},
  ) => {
    const openings: Array<{ godownKey: GodownKey; qty: string; rate: string }> =
      [];
    if (qtyMain > 0) {
      openings.push({
        godownKey: "GURUGRAM_FG",
        qty: String(qtyMain),
        rate: buy.toFixed(2),
      });
    }
    if (qtyShow > 0) {
      openings.push({
        godownKey: "SHOWROOM",
        qty: String(qtyShow),
        rate: buy.toFixed(2),
      });
    }
    if (qtyDel > 0) {
      openings.push({
        godownKey: "DELHI_DIST",
        qty: String(qtyDel),
        rate: buy.toFixed(2),
      });
    }
    items.push({
      sku,
      name,
      groupKey,
      unitSymbol: extra.unitSymbol ?? "Nos",
      altUnit: extra.altUnit ?? null,
      altConversion: extra.altConversion ?? null,
      hsnSac,
      gstRate,
      buyingPrice: buy.toFixed(2),
      sellingPrice: sell.toFixed(2),
      mrp: Math.round(sell * 1.25).toFixed(2),
      reorderLevel: extra.reorderLevel ?? "12",
      taxInclusive: extra.taxInclusive ?? false,
      isSerialWise: extra.isSerialWise ?? false,
      isBatchWise: extra.isBatchWise ?? false,
      itemType: "stock",
      godownOpening: openings,
      bom: extra.bom,
      lowStockShowcase: extra.lowStockShowcase,
      outOfStockTarget: extra.outOfStockTarget,
    });
  };

  // 1. Wooden Decor (14 FG) — Cost sum target carefully balanced at end
  const woodDefs: Array<
    [
      string,
      string,
      number,
      number,
      number,
      number,
      number,
      Partial<CatalogItemDef>?,
    ]
  > = [
    ["WD-01", "Carved Sheesham Wall Panel", 1200, 2150, 22, 6, 8],
    ["WD-02", "Mango Wood Urli Bowl 12 Inch", 650, 1290, 28, 8, 10],
    ["WD-03", "Rosewood Jewelry Chest Brass Inlay", 1450, 2650, 16, 4, 6],
    ["WD-04", "Sheesham 9-Partition Spice Box", 480, 950, 35, 10, 12],
    ["WD-05", "Sculpted Elephant Pair Set", 850, 1590, 20, 6, 6],
    ["WD-06", "Teak Finish Puja Chowki 15x15", 720, 1350, 24, 6, 8],
    ["WD-07", "Acacia Wood Grazing Serving Board", 420, 840, 30, 10, 10],
    ["WD-08", "Hand-Turned Mango Candle Pillar Trio", 560, 1080, 22, 6, 8],
    ["WD-09", "Walnut Stained Desk Caddy & Clock Frame", 920, 1750, 18, 4, 4],
    ["WD-10", "Carved Jharokha Tea-Light Sconce", 1100, 1990, 16, 4, 4],
    ["WD-11", "Sheesham Coaster Set of 6 in Box", 290, 580, 40, 12, 12],
    ["WD-12", "Artisan Wooden Dry Fruit Four-Jar Tray", 780, 1490, 22, 6, 8],
    [
      "WD-13",
      "Carved Mango Wood Lotus Platter",
      510,
      990,
      4,
      0,
      0,
      { lowStockShowcase: true, reorderLevel: "18" },
    ],
    [
      "WD-14",
      "Vintage Sheesham Key & Mail Organiser",
      620,
      1180,
      3,
      0,
      0,
      { outOfStockTarget: true },
    ],
  ];
  for (const [s, n, b, sl, q1, q2, q3, ex] of woodDefs) {
    fg(s, n, "WOODEN_DECOR", "9403", "18.00", b, sl, q1, q2, q3, ex);
  }

  // 2. Brass & Puja (14 FG)
  const brassDefs: Array<
    [
      string,
      string,
      number,
      number,
      number,
      number,
      number,
      Partial<CatalogItemDef>?,
    ]
  > = [
    ["BR-01", "Moradabad Tall Brass Diya Stand", 950, 1790, 24, 6, 6],
    ["BR-02", "Panchdhatu Shankh Aarti Bell Set", 780, 1490, 22, 6, 6],
    ["BR-03", "Hammered Brass Urli 14 Inch", 1600, 2950, 15, 4, 5],
    ["BR-04", "Antique Filigree Tea-Light Lantern", 620, 1190, 28, 8, 8],
    ["BR-05", "Handcast Brass Ganesha Murti 6 Inch", 1350, 2490, 16, 5, 5],
    ["BR-06", "Moradabad Brass Puja Thali 9-Piece", 1150, 2190, 20, 5, 5],
    ["BR-07", "Engraved Brass Akhand Jyoti Oil Lamp", 540, 1050, 30, 8, 10],
    ["BR-08", "Antique Gold Incense & Dhoop Burner", 390, 790, 34, 10, 10],
    ["BR-09", "Hammered Copper-Brass Carafe Set", 1080, 1990, 18, 5, 5],
    ["BR-10", "Temple Craft Brass Kamakshi Deepam", 820, 1550, 20, 4, 6],
    ["BR-11", "Brass Toran Door Bell Chimes Pair", 460, 890, 26, 6, 8],
    ["BR-12", "Mini Brass Tortoise Vastu Bowl", 490, 940, 28, 8, 8],
    [
      "BR-13",
      "Jaipur Meenakari Brass Kumkum Box",
      360,
      720,
      5,
      0,
      0,
      { lowStockShowcase: true, reorderLevel: "20" },
    ],
    [
      "BR-14",
      "Heritage Brass Kalash & Coconut Vessel",
      740,
      1390,
      4,
      0,
      0,
      { outOfStockTarget: true },
    ],
  ];
  for (const [s, n, b, sl, q1, q2, q3, ex] of brassDefs) {
    fg(s, n, "BRASS_PUJA", "9403", "18.00", b, sl, q1, q2, q3, ex);
  }

  // 3. Ceramic & Serveware (10 FG)
  const cerDefs: Array<
    [
      string,
      string,
      number,
      number,
      number,
      number,
      number,
      Partial<CatalogItemDef>?,
    ]
  > = [
    [
      "CR-01",
      "Indigo Glazed Ceramic Kulhad Set of 6",
      440,
      890,
      32,
      10,
      10,
      { unitSymbol: "Box" },
    ],
    ["CR-02", "Terracotta Matte Wine & Water Chiller", 520, 990, 24, 6, 6],
    ["CR-03", "Stoneware Grazing Platter Obsidian Rim", 610, 1190, 26, 8, 8],
    [
      "CR-04",
      "Jaipur Blue-Artistry Dip Bowls (Set of 4)",
      380,
      760,
      30,
      8,
      10,
      { unitSymbol: "Box" },
    ],
    ["CR-05", "Fluted Ceramic Tea Kettle & 2 Cups", 790, 1540, 18, 5, 5],
    ["CR-06", "Hand-Glazed Terracotta Aroma Diffuser", 320, 640, 35, 10, 10],
    [
      "CR-07",
      "Speckled Stoneware Espresso Mug Quartet",
      560,
      1090,
      24,
      6,
      8,
      { unitSymbol: "Box" },
    ],
    ["CR-08", "Pastel Ceramic Oil & Vinegar Cruet Pair", 470, 920, 20, 6, 6],
    [
      "CR-09",
      "Matte Chalk Decorative Bud Vase Trio",
      410,
      820,
      4,
      0,
      0,
      { lowStockShowcase: true, reorderLevel: "15" },
    ],
    ["CR-10", "Celadon Glazed Sushi & Snack Boat", 590, 1140, 20, 4, 6],
  ];
  for (const [s, n, b, sl, q1, q2, q3, ex] of cerDefs) {
    fg(s, n, "CERAMIC_SERVEWARE", "9403", "18.00", b, sl, q1, q2, q3, ex);
  }

  // 4. Festive Hampers (12 FG)
  const hamDefs: Array<
    [
      string,
      string,
      string,
      number,
      number,
      number,
      number,
      number,
      Partial<CatalogItemDef>?,
    ]
  > = [
    [
      "HM-01",
      "Royal Diwali Sovereign Trunk Hamper",
      "9403",
      1950,
      3650,
      18,
      4,
      6,
      { altUnit: "Box", altConversion: "6" },
    ],
    ["HM-02", "Shubh Labh Silver-Brass Puja Box", "9403", 1420, 2690, 20, 5, 6],
    [
      "HM-03",
      "Luxury Dry-Fruit & Brass Tray Hamper",
      "1905",
      1650,
      3150,
      18,
      5,
      5,
      { altUnit: "Box", altConversion: "6" },
    ],
    [
      "HM-04",
      "Gourmet Cardamom & Almond Brass Bowl Kit",
      "1905",
      1180,
      2290,
      22,
      6,
      6,
    ],
    [
      "HM-05",
      "Diwali Urli Soy-Wax & Diya Gift Pack",
      "9403",
      980,
      1890,
      24,
      6,
      6,
    ],
    [
      "HM-06",
      "Rakhi Heritage Keepsake Wood & Sweets Box",
      "1905",
      890,
      1690,
      20,
      5,
      5,
    ],
    [
      "HM-07",
      "Navratri Kalash & Aromatic Incense Basket",
      "9403",
      1050,
      1990,
      18,
      4,
      6,
    ],
    [
      "HM-08",
      "Winter Solstice Chai Brass Kettle Trunk",
      "9403",
      1720,
      3290,
      14,
      4,
      4,
    ],
    [
      "HM-09",
      "Housewarming Griha Pravesh Hamper",
      "9403",
      1540,
      2890,
      16,
      4,
      4,
    ],
    [
      "HM-10",
      "Utsav Velvet Ribbon Dry Fruit Quartet",
      "1905",
      1120,
      2150,
      22,
      6,
      6,
    ],
    [
      "HM-11",
      "Saffron Honey & Carved Spoon Gift Chest",
      "1905",
      940,
      1790,
      24,
      6,
      6,
    ],
    [
      "HM-12",
      "Grand Celebration Brass Lantern & Cookies Crate",
      "1905",
      1380,
      2590,
      4,
      0,
      0,
      { lowStockShowcase: true, reorderLevel: "16" },
    ],
  ];
  for (const [s, n, hsn, b, sl, q1, q2, q3, ex] of hamDefs) {
    fg(s, n, "FESTIVE_HAMPERS", hsn, "18.00", b, sl, q1, q2, q3, ex);
  }

  // 5. Corporate Gift Sets (12 FG)
  const corpDefs: Array<
    [string, string, string, number, number, number, number, number]
  > = [
    [
      "CG-01",
      "Executive Leatherette Diary & Brass Pen Set",
      "4820",
      780,
      1490,
      30,
      6,
      8,
    ],
    [
      "CG-02",
      "Welcome Onboarding Desk Organiser Crate",
      "9403",
      1250,
      2390,
      22,
      4,
      6,
    ],
    [
      "CG-03",
      "Eco-Luxe Bamboo Tumbler & Notebook Duo",
      "4820",
      840,
      1590,
      26,
      6,
      6,
    ],
    [
      "CG-04",
      "Apex Brass Engraved Roller Pen Gift Case",
      "9608",
      620,
      1190,
      32,
      6,
      8,
    ],
    [
      "CG-05",
      "Signature Walnut Paperweight & Card Holder Set",
      "9403",
      710,
      1380,
      24,
      5,
      6,
    ],
    [
      "CG-06",
      "Boardroom Flask, Coaster & Diary Trio",
      "4820",
      1120,
      2150,
      20,
      4,
      6,
    ],
    [
      "CG-07",
      "Annual Milestone Brass Plaque & Trunk",
      "9403",
      1680,
      3190,
      14,
      3,
      4,
    ],
    [
      "CG-08",
      "Monogrammed Vegan-Leather Padfolio Set",
      "4820",
      960,
      1850,
      20,
      4,
      6,
    ],
    [
      "CG-09",
      "Craft Wood Wireless-Stand & Pen Box",
      "9403",
      1180,
      2250,
      18,
      4,
      4,
    ],
    [
      "CG-10",
      "Leadership Brass Clock & Fountain Pen Box",
      "9608",
      1590,
      2990,
      14,
      3,
      4,
    ],
    [
      "CG-11",
      "Green Summit Cotton Tote & Cork Diary Kit",
      "4820",
      690,
      1320,
      28,
      6,
      8,
    ],
    [
      "CG-12",
      "Founder Appreciation Engraved Brass Urli Crate",
      "9403",
      1850,
      3490,
      12,
      3,
      3,
    ],
  ];
  for (const [s, n, hsn, b, sl, q1, q2, q3] of corpDefs) {
    fg(s, n, "CORPORATE_GIFTS", hsn, "18.00", b, sl, q1, q2, q3);
  }

  // 6. Wedding Return Gifts (8 FG — note 5208 cotton 5%)
  const wedDefs: Array<
    [string, string, string, string, number, number, number, number, number]
  > = [
    [
      "WG-01",
      "Embroidered Cotton Potli & Thali Cover",
      "5208",
      "5.00",
      340,
      680,
      40,
      12,
      10,
    ],
    [
      "WG-02",
      "Satin Jewellery Keepsake Brass-Clasp Box",
      "9403",
      "18.00",
      520,
      990,
      28,
      8,
      8,
    ],
    [
      "WG-03",
      "Handwoven Block-Print Table Runner Gift Pair",
      "5208",
      "5.00",
      460,
      890,
      32,
      10,
      8,
    ],
    [
      "WG-04",
      "Silver-Toned Brass Kumkum & Rice Holder Duo",
      "9403",
      "18.00",
      410,
      790,
      34,
      10,
      8,
    ],
    [
      "WG-05",
      "Mogra Attar Votive & Brass Bowl Favor",
      "9403",
      "18.00",
      480,
      920,
      26,
      8,
      6,
    ],
    [
      "WG-06",
      "Heritage Cushion Cover & Scented Potpourri Bag",
      "5208",
      "5.00",
      510,
      980,
      24,
      8,
      6,
    ],
    [
      "WG-07",
      "Carved Mango Wood Sindoor & Bangle Tray",
      "9403",
      "18.00",
      560,
      1080,
      22,
      6,
      6,
    ],
    [
      "WG-08",
      "Jaipuri Brass Keyring & Silk Pouch Set",
      "3926",
      "18.00",
      290,
      580,
      40,
      12,
      10,
    ],
  ];
  for (const [s, n, hsn, rate, b, sl, q1, q2, q3] of wedDefs) {
    fg(s, n, "WEDDING_RETURN", hsn, rate, b, sl, q1, q2, q3);
  }

  // 7. Trading Goods (12 FG — incl. 2 Serial-tracked & 2 Batch-tracked)
  const trDefs: Array<
    [
      string,
      string,
      string,
      string,
      number,
      number,
      number,
      number,
      number,
      Partial<CatalogItemDef>?,
    ]
  > = [
    [
      "TR-01",
      "Brass Bluetooth Lantern Speaker",
      "8517",
      "18.00",
      1650,
      2990,
      16,
      4,
      4,
      { isSerialWise: true, taxInclusive: true },
    ],
    [
      "TR-02",
      "Digital Brass Desk Weather Clock",
      "850760",
      "18.00",
      1320,
      2490,
      18,
      4,
      4,
      { isSerialWise: true },
    ],
    [
      "TR-03",
      "Heritage Assam Chai & Almond Gift Tin",
      "1905",
      "18.00",
      480,
      940,
      30,
      8,
      8,
      { isBatchWise: true },
    ],
    [
      "TR-04",
      "Artisanal Rose & Cardamom Truffle Hamper",
      "1905",
      "18.00",
      620,
      1190,
      24,
      6,
      6,
      { isBatchWise: true },
    ],
    [
      "TR-05",
      "Botanical Cold-Process Neem & Saffron Soap Quartet",
      "3401",
      "18.00",
      390,
      780,
      34,
      8,
      10,
    ],
    [
      "TR-06",
      "Warm LED Rechargeable Brass Table Lamp",
      "850760",
      "18.00",
      1450,
      2750,
      16,
      4,
      4,
      { taxInclusive: true },
    ],
    [
      "TR-07",
      "Curated Filter Coffee & Brass Davara Kit",
      "1905",
      "18.00",
      690,
      1340,
      22,
      6,
      6,
    ],
    [
      "TR-08",
      "Natural Soy Wax Jasmine Reed Diffuser Set",
      "3401",
      "18.00",
      450,
      890,
      28,
      8,
      8,
    ],
    [
      "TR-09",
      "Bluetooth Brass Ambient Candle Speaker Mini",
      "8517",
      "18.00",
      1180,
      2190,
      16,
      4,
      4,
    ],
    [
      "TR-10",
      "Spiced Honey, Crunch Cookie & Ceramic Mug Combo",
      "1905",
      "18.00",
      540,
      1050,
      26,
      6,
      6,
    ],
    [
      "TR-11",
      "Sandalwood & Vetiver Essential Oil Trio",
      "3401",
      "18.00",
      510,
      990,
      5,
      0,
      0,
      { lowStockShowcase: true, reorderLevel: "18" },
    ],
    [
      "TR-12",
      "Copper Hammered Desk Hydration Flask 1L",
      "7318",
      "18.00",
      590,
      1150,
      2,
      0,
      0,
      { outOfStockTarget: true },
    ],
  ];
  for (const [s, n, hsn, rate, b, sl, q1, q2, q3, ex] of trDefs) {
    fg(s, n, "TRADING_GOODS", hsn, rate, b, sl, q1, q2, q3, ex);
  }

  // 8. Raw Materials (25 RM — stocked in MANESAR_RM)
  const rmDefs: Array<
    [string, string, string, string, string, number, number]
  > = [
    ["RM-01", "Seasoned Sheesham Wood Planks", "Mtr", "9403", "18.00", 650, 0], // opening qty computed to hit exact 26,10,000.00 total
    ["RM-02", "Kiln-Dried Mango Wood Blocks", "Mtr", "9403", "18.00", 420, 30],
    ["RM-03", "Solid Yellow Brass Ingots", "Kg", "7214", "18.00", 580, 45],
    ["RM-04", "Embossed Brass Sheet 24 Gauge", "Kg", "7214", "18.00", 640, 35],
    ["RM-05", "Pure Electrolytic Copper Rods", "Kg", "7214", "18.00", 720, 20],
    ["RM-06", "PU Matte Clear Wood Lacquer", "Ltr", "3926", "18.00", 380, 30],
    ["RM-07", "Antique Brass Patina Solution", "Ltr", "3926", "18.00", 460, 25],
    [
      "RM-08",
      "Crimson Loom Velvet Lining Fabric",
      "Mtr",
      "5208",
      "5.00",
      240,
      60,
    ],
    [
      "RM-09",
      "Indigo Handblock Woven Cotton Cloth",
      "Mtr",
      "5208",
      "5.00",
      190,
      70,
    ],
    [
      "RM-10",
      "Industrial PVA Woodcraft Adhesive",
      "Ltr",
      "3926",
      "18.00",
      290,
      35,
    ],
    ["RM-11", "Micro Brass Box Hinges 18mm", "Nos", "7318", "18.00", 28, 500],
    [
      "RM-12",
      "Magnetic Latch & Brass Screw Pack",
      "Nos",
      "7318",
      "18.00",
      34,
      400,
    ],
    ["RM-13", "Walnut Wood Stain Concentrate", "Ltr", "3926", "18.00", 410, 20],
    [
      "RM-14",
      "White Ball-Clay Ceramic Slip Mix",
      "Kg",
      "3926",
      "18.00",
      85,
      200,
    ],
    [
      "RM-15",
      "Lead-Free Cobalt Blue Ceramic Glaze",
      "Kg",
      "3926",
      "18.00",
      320,
      30,
    ],
    [
      "RM-16",
      "Natural Pure Soy Candle Wax Flakes",
      "Kg",
      "3401",
      "18.00",
      260,
      40,
    ],
    [
      "RM-17",
      "Brushed Stainless Flask Cores 500ml",
      "Nos",
      "7318",
      "18.00",
      210,
      40,
    ],
    [
      "RM-18",
      "Fine Brass Sandcasting Resin Binder",
      "Kg",
      "3926",
      "18.00",
      180,
      45,
    ],
    [
      "RM-19",
      "Laser Engraving Metal Marking Paste",
      "Ltr",
      "3926",
      "18.00",
      950,
      10,
    ],
    ["RM-20", "Natural Cork Base Sheet Rolls", "Mtr", "4802", "18.00", 220, 35],
    [
      "RM-21",
      "Satin Gold Tassels & Braided Cords",
      "Nos",
      "5208",
      "5.00",
      24,
      500,
    ],
    [
      "RM-22",
      "Tempered Borosilicate Lamp Chimneys",
      "Nos",
      "3926",
      "18.00",
      160,
      90,
    ],
    [
      "RM-23",
      "Aesthetic Brass Corner Brackets",
      "Nos",
      "7318",
      "18.00",
      32,
      450,
    ],
    [
      "RM-24",
      "Cotton Unbleached Canvas Dust Bags",
      "Nos",
      "5208",
      "5.00",
      48,
      300,
    ],
    [
      "RM-25",
      "Food-Grade Beeswax Timber Conditioner",
      "Ltr",
      "3401",
      "18.00",
      360,
      25,
    ],
  ];
  for (const [s, n, unit, hsn, rate, buy, q] of rmDefs) {
    items.push({
      sku: s,
      name: n,
      groupKey: "RAW_MATERIALS",
      unitSymbol: unit,
      hsnSac: hsn,
      gstRate: rate,
      buyingPrice: buy.toFixed(2),
      sellingPrice: Math.round(buy * 1.2).toFixed(2),
      mrp: Math.round(buy * 1.3).toFixed(2),
      reorderLevel: "20",
      itemType: "stock",
      godownOpening:
        q > 0
          ? [{ godownKey: "MANESAR_RM", qty: String(q), rate: buy.toFixed(2) }]
          : [],
    });
  }

  // 9. Packaging (10 PKG — stocked in MANESAR_RM)
  const pkgDefs: Array<
    [string, string, string, string, string, number, number]
  > = [
    [
      "PK-01",
      "Magnetic Rigid Kraft-Gold Gift Box",
      "Nos",
      "4802",
      "18.00",
      110,
      180,
    ],
    [
      "PK-02",
      "5-Ply Heavy Duty Dispatch Master Carton",
      "Nos",
      "4802",
      "18.00",
      65,
      240,
    ],
    [
      "PK-03",
      "Fluted Ceramic Die-Cut Insert Tray",
      "Nos",
      "4802",
      "18.00",
      32,
      300,
    ],
    [
      "PK-04",
      "Honeycomb Cushioned Kraft Wrap Roll 50m",
      "Mtr",
      "4802",
      "18.00",
      145,
      60,
    ],
    [
      "PK-05",
      "Branded Aranya Satin Ribbon Roll 25m",
      "Mtr",
      "3926",
      "18.00",
      95,
      80,
    ],
    [
      "PK-06",
      "Biodegradable Bubble Mailer Envelope",
      "Nos",
      "3923",
      "18.00",
      22,
      400,
    ],
    [
      "PK-07",
      "Printed Care-Card & Brass Care Sleeve",
      "Nos",
      "4820",
      "18.00",
      14,
      500,
    ],
    [
      "PK-08",
      "Fragile Branded BOPP Sealing Tape 65m",
      "Nos",
      "3923",
      "18.00",
      48,
      120,
    ],
    [
      "PK-09",
      "Vacuum Heat-Shrink Polymer Sleeve Roll",
      "Mtr",
      "3923",
      "18.00",
      75,
      70,
    ],
    [
      "PK-10",
      "Gold-Foil Embossed Warranty Booklet",
      "Nos",
      "4820",
      "18.00",
      26,
      320,
    ],
  ];
  for (const [s, n, unit, hsn, rate, buy, q] of pkgDefs) {
    items.push({
      sku: s,
      name: n,
      groupKey: "PACKAGING",
      unitSymbol: unit,
      hsnSac: hsn,
      gstRate: rate,
      buyingPrice: buy.toFixed(2),
      sellingPrice: Math.round(buy * 1.15).toFixed(2),
      mrp: Math.round(buy * 1.25).toFixed(2),
      reorderLevel: "30",
      itemType: "stock",
      godownOpening: [
        { godownKey: "MANESAR_RM", qty: String(q), rate: buy.toFixed(2) },
      ],
    });
  }

  // 10. Services (6 SAC — zero stock movements)
  const svcDefs: Array<[string, string, string, number]> = [
    ["SV-01", "Precision Laser Engraving & Monogramming", "998314", 350],
    ["SV-02", "Corporate Logo Brass Foil Printing", "998311", 450],
    ["SV-03", "Luxury Hamper Silk-Ribbon Gift Wrapping", "9987", 250],
    ["SV-04", "Custom Bespoke Hamper Prototype Design", "998314", 4500],
    ["SV-05", "Corporate Event Display & Stall Installation", "9987", 12500],
    ["SV-06", "Express Insured Doorstep Delivery Handling", "9987", 650],
  ];
  for (const [s, n, sac, sell] of svcDefs) {
    items.push({
      sku: s,
      name: n,
      groupKey: "SERVICES",
      unitSymbol: "Hrs",
      hsnSac: sac,
      gstRate: "18.00",
      buyingPrice: Math.round(sell * 0.4).toFixed(2),
      sellingPrice: sell.toFixed(2),
      mrp: sell.toFixed(2),
      reorderLevel: null,
      itemType: "service",
      godownOpening: [],
    });
  }

  // Compute current total opening stock paise and calibrate RM-01 opening qty @ exact paise to hit ₹26,10,000.00
  const TARGET_OPENING_STOCK_PAISE = rupeesToPaise("2610000.00");
  let currentPaise = 0;
  for (const item of items) {
    if (item.sku === "RM-01") continue;
    for (const op of item.godownOpening ?? []) {
      currentPaise += Math.round(Number(op.qty) * Number(op.rate) * 100);
    }
  }
  const rm01Item = items.find((i) => i.sku === "RM-01")!;
  const remPaise = TARGET_OPENING_STOCK_PAISE - currentPaise;
  if (remPaise <= 0) {
    throw new Error(
      `Calibration overflow: sum excl RM-01 is ${(currentPaise / 100).toFixed(2)} >= 2610000.00`,
    );
  }
  // With rate = 100.00 and qty = (remPaise / 10000).toFixed(4), qty * 100.00 equals remPaise / 100 EXACTLY to the paisa.
  const rm01Rate = "200.00";
  const rm01Qty = (remPaise / 20000).toFixed(4);
  if (Math.round(Number(rm01Qty) * Number(rm01Rate) * 100) !== remPaise) {
    throw new Error(`RM-01 precision mismatch for remPaise=${remPaise}`);
  }
  rm01Item.buyingPrice = rm01Rate;
  rm01Item.sellingPrice = "280.00";
  rm01Item.mrp = "320.00";
  rm01Item.godownOpening = [
    { godownKey: "MANESAR_RM", qty: rm01Qty, rate: rm01Rate },
  ];

  // Attach BOMs to hero FG items
  const bomMap: Record<
    string,
    Array<{ componentSku: string; qty: string; scrapPercent?: string }>
  > = {
    "WD-01": [
      { componentSku: "RM-01", qty: "1.2000", scrapPercent: "5.00" },
      { componentSku: "RM-06", qty: "0.2500" },
      { componentSku: "PK-01", qty: "1.0000" },
    ],
    "WD-02": [
      { componentSku: "RM-02", qty: "0.8000", scrapPercent: "4.00" },
      { componentSku: "RM-25", qty: "0.1000" },
      { componentSku: "PK-02", qty: "0.5000" },
    ],
    "BR-01": [
      { componentSku: "RM-03", qty: "1.1000", scrapPercent: "3.00" },
      { componentSku: "RM-07", qty: "0.1000" },
      { componentSku: "PK-01", qty: "1.0000" },
    ],
    "HM-01": [
      { componentSku: "RM-01", qty: "0.8000" },
      { componentSku: "RM-04", qty: "0.5000" },
      { componentSku: "PK-01", qty: "1.0000" },
      { componentSku: "PK-05", qty: "2.0000" },
    ],
    "CG-01": [
      { componentSku: "RM-20", qty: "0.4000" },
      { componentSku: "PK-01", qty: "1.0000" },
      { componentSku: "PK-10", qty: "1.0000" },
    ],
  };
  for (const item of items) {
    if (bomMap[item.sku]) {
      item.bom = bomMap[item.sku];
    }
  }

  return items;
}

export const SHOWCASE_ITEMS: readonly CatalogItemDef[] = buildItems();

export interface ShowcasePartyDef {
  key: string;
  name: string;
  side: "debtor" | "creditor";
  stateCode: string;
  gstin: string | null;
  gstinStatus?: "Active" | "Cancelled" | "Not Found" | "Unregistered";
  gstTaxpayerType?: string;
  constitution?: string;
  creditLimit?: string | null;
  creditPeriodDays?: number;
  msmeNumber?: string | null;
  msmeCategory?: "micro" | "small" | "medium" | null;
  defaultTdsSection?: string | null;
  defaultCostCentreCode?: string | null;
  defaultProfitCentreCode?: string | null;
  channelType?:
    "corporate" | "distributor" | "marketplace" | "sez" | "supplier";
  openingBills?: Array<{ billName: string; amount: string; dueDate: string }>;
}

const CUST_TEMPLATES: Array<{
  key: string;
  name: string;
  stateCode: string;
  panPrefix: string;
  channel: "corporate" | "distributor" | "marketplace" | "sez";
  pc: string;
  cc: string;
  creditLimit?: string;
  creditDays?: number;
  gstinMode?: "active" | "cancelled" | "not_found";
  openingBills?: Array<{ billName: string; amount: string; dueDate: string }>;
}> = [
  {
    key: "C01",
    name: "Apex Finserv India Pvt Ltd",
    stateCode: "06",
    panPrefix: "AAACA1101",
    channel: "corporate",
    pc: "PC-B2B-CORP",
    cc: "CC-SLS-CORP",
    creditLimit: "800000.00",
    creditDays: 30,
    openingBills: [
      {
        billName: "OB-INV/24-25/882",
        amount: "260000.00",
        dueDate: "2025-04-12",
      },
      {
        billName: "OB-INV/24-25/915",
        amount: "192000.00",
        dueDate: "2025-04-28",
      },
    ],
  },
  {
    key: "C02",
    name: "Meridian Tech Parks Pvt Ltd",
    stateCode: "29",
    panPrefix: "AABCM1102",
    channel: "corporate",
    pc: "PC-B2B-CORP",
    cc: "CC-SLS-CORP",
    creditLimit: "1200000.00",
    creditDays: 45,
    openingBills: [
      {
        billName: "OB-INV/24-25/904",
        amount: "310000.00",
        dueDate: "2025-04-22",
      },
    ],
  },
  {
    key: "C03",
    name: "Veda Boutique Emporium",
    stateCode: "07",
    panPrefix: "AACFV1103",
    channel: "distributor",
    pc: "PC-B2B-DIST",
    cc: "CC-SLS-SHOW",
    creditLimit: "350000.00",
    creditDays: 30,
    gstinMode: "cancelled",
  },
  {
    key: "C04",
    name: "Kaveri Craft Gallery",
    stateCode: "29",
    panPrefix: "AADCK1104",
    channel: "distributor",
    pc: "PC-B2B-DIST",
    cc: "CC-SLS-SHOW",
    creditLimit: "400000.00",
    creditDays: 30,
    gstinMode: "not_found",
  },
  {
    key: "C05",
    name: "Vanguard Global SEZ Solutions LLP",
    stateCode: "06",
    panPrefix: "AABFV1105",
    channel: "sez",
    pc: "PC-B2B-CORP",
    cc: "CC-SLS-CORP",
    creditLimit: "1500000.00",
    creditDays: 45,
    openingBills: [
      {
        billName: "OB-INV/24-25/921",
        amount: "275000.00",
        dueDate: "2025-05-05",
      },
    ],
  },
  {
    key: "C06",
    name: "Saffron Hospitality Group Pvt Ltd",
    stateCode: "27",
    panPrefix: "AAECS1106",
    channel: "corporate",
    pc: "PC-B2B-CORP",
    cc: "CC-SLS-CORP",
    creditLimit: "900000.00",
    creditDays: 30,
    openingBills: [
      {
        billName: "OB-INV/24-25/899",
        amount: "245000.00",
        dueDate: "2025-04-18",
      },
      {
        billName: "OB-INV/24-25/929",
        amount: "85000.00",
        dueDate: "2025-05-02",
      },
    ],
  },
  {
    key: "C07",
    name: "Indus Architecture Studios Pvt Ltd",
    stateCode: "07",
    panPrefix: "AADCI1107",
    channel: "corporate",
    pc: "PC-B2B-CORP",
    cc: "CC-SLS-CORP",
    creditLimit: "600000.00",
    creditDays: 30,
    openingBills: [
      {
        billName: "OB-INV/24-25/911",
        amount: "95000.00",
        dueDate: "2025-04-25",
      },
    ],
  },
  {
    key: "C08",
    name: "Rajdhani Decor Emporium",
    stateCode: "07",
    panPrefix: "AAECR1108",
    channel: "distributor",
    pc: "PC-B2B-DIST",
    cc: "CC-SLS-CORP",
    creditLimit: "750000.00",
    creditDays: 30,
  },
  {
    key: "C09",
    name: "Deccan Heritage Stores Pvt Ltd",
    stateCode: "29",
    panPrefix: "AAACD1109",
    channel: "distributor",
    pc: "PC-B2B-DIST",
    cc: "CC-SLS-CORP",
    creditLimit: "700000.00",
    creditDays: 30,
  },
  {
    key: "C10",
    name: "Marwar Lifestyle Palace",
    stateCode: "08",
    panPrefix: "AABCM1110",
    channel: "distributor",
    pc: "PC-B2B-DIST",
    cc: "CC-SLS-CORP",
    creditLimit: "500000.00",
    creditDays: 30,
  },
  {
    key: "C11",
    name: "DemoOnlineMart Marketplace",
    stateCode: "29",
    panPrefix: "AAACD1111",
    channel: "marketplace",
    pc: "PC-D2C-ONLINE",
    cc: "CC-SLS-DIG",
    creditLimit: "2000000.00",
    creditDays: 15,
  },
  {
    key: "C12",
    name: "DemoCorp Gifting Portal",
    stateCode: "27",
    panPrefix: "AABCD1112",
    channel: "marketplace",
    pc: "PC-D2C-ONLINE",
    cc: "CC-SLS-DIG",
    creditLimit: "1500000.00",
    creditDays: 15,
  },
];

const EXTRA_CUSTOMER_NAMES: Array<
  [string, string, "corporate" | "distributor"]
> = [
  ["NorthStar Consulting Partners LLP", "06", "corporate"],
  ["Crestview Wealth Advisory Ltd", "27", "corporate"],
  ["Orion Biopharma India Pvt Ltd", "24", "corporate"],
  ["Solstice Resorts & Palaces Ltd", "08", "corporate"],
  ["Veridian FinTech Systems Pvt Ltd", "29", "corporate"],
  ["Prana Wellness Retreats Pvt Ltd", "06", "corporate"],
  ["Azure Cloudworks India Pvt Ltd", "33", "corporate"],
  ["Kalinga Heritage Craft Mart", "19", "distributor"],
  ["Narmada Artisans Wholesale House", "24", "distributor"],
  ["Sahyadri Living Spaces LLP", "27", "corporate"],
  ["Lotus Suites & Convention Hotels", "07", "corporate"],
  ["Dakshina Home Accents Depot", "33", "distributor"],
  ["Surya Infrastructure Group Ltd", "06", "corporate"],
  ["Kesar Boutique Curations", "08", "distributor"],
  ["Navkar Corporate Mobility Ltd", "24", "corporate"],
  ["Zeta Semiconductor India Pvt Ltd", "29", "corporate"],
  ["Vistara Heritage Weddings LLP", "07", "corporate"],
  ["Bengal Artisan Emporium", "19", "distributor"],
  ["Crown Atelier Design Studio", "27", "corporate"],
  ["Amaltas Garden Cafe & Retail", "06", "distributor"],
  ["Nile Advisory Services Pvt Ltd", "07", "corporate"],
  ["Evara Executive Suites Ltd", "29", "corporate"],
  ["Tamarind Decor & Events LLP", "06", "corporate"],
  ["Chinar Hospitality Collectives", "07", "corporate"],
  ["Malabar Craft House Pvt Ltd", "33", "distributor"],
  ["Rann Festival Curations", "24", "distributor"],
  ["Aravali Realty Developers Ltd", "06", "corporate"],
  ["Citadel Legal Associates LLP", "07", "corporate"],
  ["Kaveri Riverdale Hotels Ltd", "29", "corporate"],
  ["Summit Capital Markets Pvt Ltd", "27", "corporate"],
  ["Banyan Tree Gifting Guild", "19", "distributor"],
  ["Harit Sustainability Ventures", "06", "corporate"],
  ["Royal Orchid Residences Ltd", "08", "corporate"],
];

function buildParties(): ShowcasePartyDef[] {
  const parties: ShowcasePartyDef[] = [];

  for (const t of CUST_TEMPLATES) {
    const pan = `${t.panPrefix}${String.fromCharCode(65 + (Number(t.key.slice(1)) % 26))}`;
    const gstin = makeValidGstin(`${t.stateCode}${pan}1Z`);
    parties.push({
      key: t.key,
      name: t.name,
      side: "debtor",
      stateCode: t.stateCode,
      gstin,
      gstinStatus:
        t.gstinMode === "cancelled"
          ? "Cancelled"
          : t.gstinMode === "not_found"
            ? "Not Found"
            : "Active",
      gstTaxpayerType: t.channel === "sez" ? "SEZ" : "Regular",
      constitution: t.name.includes("LLP")
        ? "Limited Liability Partnership (LLP)"
        : "Private Limited Company",
      creditLimit: t.creditLimit ?? "500000.00",
      creditPeriodDays: t.creditDays ?? 30,
      defaultCostCentreCode: t.cc,
      defaultProfitCentreCode: t.pc,
      channelType: t.channel,
      openingBills: t.openingBills,
    });
  }

  EXTRA_CUSTOMER_NAMES.forEach(([name, stateCode, channel], idx) => {
    const num = 13 + idx;
    const code = String(1100 + num);
    const pan = `AAFCX${code}${String.fromCharCode(65 + (num % 26))}`;
    const gstin = makeValidGstin(`${stateCode}${pan}1Z`);
    parties.push({
      key: `C${num}`,
      name,
      side: "debtor",
      stateCode,
      gstin,
      gstinStatus: "Active",
      gstTaxpayerType: "Regular",
      constitution: name.includes("LLP")
        ? "Limited Liability Partnership (LLP)"
        : "Private Limited Company",
      creditLimit: channel === "corporate" ? "600000.00" : "450000.00",
      creditPeriodDays: 30,
      defaultCostCentreCode:
        channel === "corporate" ? "CC-SLS-CORP" : "CC-SLS-SHOW",
      defaultProfitCentreCode:
        channel === "corporate" ? "PC-B2B-CORP" : "PC-B2B-DIST",
      channelType: channel,
    });
  });

  // 20 Suppliers
  const suppliers: Array<{
    key: string;
    name: string;
    stateCode: string;
    panPrefix: string;
    unregistered?: boolean;
    cancelled?: boolean;
    composition?: boolean;
    msme?: string;
    msmeCat?: "micro" | "small";
    tds?: string;
    cc: string;
    pc: string;
    creditDays: number;
    openingBills?: Array<{ billName: string; amount: string; dueDate: string }>;
  }> = [
    {
      key: "S01",
      name: "Satpura Hardwood Mill",
      stateCode: "06",
      panPrefix: "AAACS2101",
      cc: "CC-PROD-WOOD",
      pc: "PC-B2B-CORP",
      creditDays: 45,
      openingBills: [
        {
          billName: "OB-MILL/24-25/410",
          amount: "285000.00",
          dueDate: "2025-04-20",
        },
      ],
    },
    {
      key: "S02",
      name: "Kansara Brass Casting Foundry",
      stateCode: "09",
      panPrefix: "AABCK2102",
      cc: "CC-PROD-BRASS",
      pc: "PC-B2B-CORP",
      creditDays: 45,
      openingBills: [
        {
          billName: "OB-BRS/24-25/119",
          amount: "240000.00",
          dueDate: "2025-04-16",
        },
      ],
    },
    {
      key: "S03",
      name: "Brij Glaze Ceramics",
      stateCode: "09",
      panPrefix: "AACCB2103",
      cc: "CC-PROD-FINISH",
      pc: "PC-D2C-SHOW",
      creditDays: 30,
      openingBills: [
        {
          billName: "OB-CER/24-25/091",
          amount: "135000.00",
          dueDate: "2025-04-10",
        },
      ],
    },
    {
      key: "S04",
      name: "Surya Paperboard Packaging",
      stateCode: "06",
      panPrefix: "AADCS2104",
      msme: "UDYAM-HR-05-0011223",
      msmeCat: "small",
      cc: "CC-PROD-PACK",
      pc: "PC-D2C-ONLINE",
      creditDays: 45,
      openingBills: [
        {
          billName: "OB-PKG/24-25/318",
          amount: "165000.00",
          dueDate: "2025-04-14",
        },
      ],
    },
    {
      key: "S05",
      name: "Demo Freight Carriers",
      stateCode: "06",
      panPrefix: "AAECD2105",
      tds: "194C",
      cc: "CC-LOG-OUT",
      pc: "PC-D2C-ONLINE",
      creditDays: 30,
      openingBills: [
        {
          billName: "OB-FRT/24-25/702",
          amount: "115000.00",
          dueDate: "2025-04-24",
        },
      ],
    },
    {
      key: "S06",
      name: "Dakshin Grid Power",
      stateCode: "06",
      panPrefix: "AAFCD2106",
      cc: "CC-PROD-BRASS",
      pc: "PC-B2B-CORP",
      creditDays: 15,
    },
    {
      key: "S07",
      name: "Manesar Industrial Estates LLP",
      stateCode: "06",
      panPrefix: "AABFM2107",
      tds: "194I",
      cc: "CC-ADM-HR",
      pc: "PC-B2B-CORP",
      creditDays: 10,
    },
    {
      key: "S08",
      name: "Demo Ads Platform India",
      stateCode: "27",
      panPrefix: "AAACD2108",
      tds: "194C",
      cc: "CC-SLS-DIG",
      pc: "PC-D2C-ONLINE",
      creditDays: 30,
    },
    {
      key: "S09",
      name: "CloudBook SaaS India Pvt Ltd",
      stateCode: "29",
      panPrefix: "AAACC2109",
      tds: "194J",
      cc: "CC-ADM-IT",
      pc: "PC-D2C-ONLINE",
      creditDays: 30,
    },
    {
      key: "S10",
      name: "Haryana Brass Hardware Co",
      stateCode: "06",
      panPrefix: "AABCH2110",
      composition: true,
      cc: "CC-PROD-WOOD",
      pc: "PC-B2B-CORP",
      creditDays: 30,
    },
    {
      key: "S11",
      name: "Kutch Artisans Samiti",
      stateCode: "24",
      panPrefix: "AAATK2111",
      unregistered: true,
      cc: "CC-PROD-FINISH",
      pc: "PC-D2C-SHOW",
      creditDays: 15,
    },
    {
      key: "S12",
      name: "Old Craft Finishing Co",
      stateCode: "07",
      panPrefix: "AADCO2112",
      cancelled: true,
      cc: "CC-PROD-FINISH",
      pc: "PC-B2B-CORP",
      creditDays: 30,
    },
    {
      key: "S13",
      name: "Aroma Gourmet Roasters Pvt Ltd",
      stateCode: "29",
      panPrefix: "AABCA2113",
      msme: "UDYAM-KA-02-0044512",
      msmeCat: "micro",
      cc: "CC-PROD-PACK",
      pc: "PC-D2C-ONLINE",
      creditDays: 30,
    },
    {
      key: "S14",
      name: "Aura Sonic Electronics India Ltd",
      stateCode: "27",
      panPrefix: "AAACA2114",
      cc: "CC-SLS-DIG",
      pc: "PC-D2C-ONLINE",
      creditDays: 45,
    },
    {
      key: "S15",
      name: "Jaipur Looms & Fabrics Co",
      stateCode: "08",
      panPrefix: "AABCJ2115",
      cc: "CC-PROD-FINISH",
      pc: "PC-D2C-SHOW",
      creditDays: 30,
    },
    {
      key: "S16",
      name: "Shiva Coatings & Lacquers Ltd",
      stateCode: "06",
      panPrefix: "AAACS2116",
      cc: "CC-PROD-WOOD",
      pc: "PC-B2B-CORP",
      creditDays: 30,
    },
    {
      key: "S17",
      name: "Veda Botanicals & Soaps",
      stateCode: "06",
      panPrefix: "AABCV2117",
      msme: "UDYAM-HR-04-0077810",
      msmeCat: "micro",
      cc: "CC-SLS-SHOW",
      pc: "PC-D2C-SHOW",
      creditDays: 30,
    },
    {
      key: "S18",
      name: "Arora Fine Paper & Diaries",
      stateCode: "07",
      panPrefix: "AABCA2118",
      cc: "CC-SLS-CORP",
      pc: "PC-B2B-CORP",
      creditDays: 30,
    },
    {
      key: "S19",
      name: "Kshitij Security & Facility",
      stateCode: "06",
      panPrefix: "AAACK2119",
      tds: "194C",
      cc: "CC-ADM-HR",
      pc: "PC-B2B-CORP",
      creditDays: 30,
    },
    {
      key: "S20",
      name: "Agarwal Chawla & Co CA",
      stateCode: "06",
      panPrefix: "AABFA2120",
      tds: "194J",
      cc: "CC-ADM-FIN",
      pc: "PC-B2B-CORP",
      creditDays: 30,
    },
  ];

  for (const s of suppliers) {
    const pan = `${s.panPrefix}${String.fromCharCode(65 + (Number(s.key.slice(1)) % 26))}`;
    const gstin = s.unregistered
      ? null
      : makeValidGstin(`${s.stateCode}${pan}1Z`);
    parties.push({
      key: s.key,
      name: s.name,
      side: "creditor",
      stateCode: s.stateCode,
      gstin,
      gstinStatus: s.unregistered
        ? "Unregistered"
        : s.cancelled
          ? "Cancelled"
          : "Active",
      gstTaxpayerType: s.composition ? "Composition" : "Regular",
      constitution: s.name.includes("LLP")
        ? "Limited Liability Partnership (LLP)"
        : "Private Limited Company",
      msmeNumber: s.msme ?? null,
      msmeCategory: s.msmeCat ?? null,
      defaultTdsSection: s.tds ?? null,
      creditLimit: null,
      creditPeriodDays: s.creditDays,
      defaultCostCentreCode: s.cc,
      defaultProfitCentreCode: s.pc,
      channelType: "supplier",
      openingBills: s.openingBills,
    });
  }

  return parties;
}

export const SHOWCASE_PARTIES: readonly ShowcasePartyDef[] = buildParties();

export const SPARE_PRESENTER_GSTINS: readonly string[] = [
  makeValidGstin("06AABCS9901A1Z"),
  makeValidGstin("07AABCS9902B1Z"),
  makeValidGstin("27AABCS9903C1Z"),
  makeValidGstin("29AABCS9904D1Z"),
  makeValidGstin("08AABCS9905E1Z"),
];
