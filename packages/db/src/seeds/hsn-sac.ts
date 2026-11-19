import type { Sql } from "postgres";

export interface HsnSacSeedItem {
  code: string;
  description: string;
  unit: string | null;
  isService: boolean;
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
  cessRate: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  notificationRef: string;
  category: string;
}

export const OFFICIAL_HSN_SAC_SEED: readonly HsnSacSeedItem[] = [
  // --- ELECTRICAL & ELECTRONICS (Chapter 84, 85) ---
  {
    code: "8544",
    description:
      "Insulated electric wire, cables and other electric conductors",
    unit: "MTR",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Electricals & Hardware",
  },
  {
    code: "8517",
    description:
      "Telephone sets, smartphones and other apparatus for transmission of voice or images",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2020-04-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 03/2020-CT(Rate) 39th GST Council",
    category: "Electronics & Computers",
  },
  {
    code: "8471",
    description:
      "Automatic data processing machines, laptops, computers, storage units and keyboards",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Electronics & Computers",
  },
  {
    code: "8504",
    description:
      "Electrical transformers, static converters (inverters, rectifiers) and inductors",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Electricals & Hardware",
  },
  {
    code: "850760",
    description:
      "Lithium-ion accumulators, rechargeable batteries and power banks",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2018-07-27",
    effectiveTo: null,
    notificationRef: "CBIC Notif 18/2018-CT(Rate)",
    category: "Electronics & Computers",
  },
  {
    code: "8536",
    description:
      "Electrical apparatus for switching or protecting electrical circuits (switches, relays, fuses, MCBs)",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Electricals & Hardware",
  },
  {
    code: "8528",
    description: "Monitors and projectors; television reception apparatus",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2019-01-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 24/2018-CT(Rate) 31st GST Council",
    category: "Electronics & Computers",
  },
  {
    code: "8413",
    description:
      "Pumps for liquids, whether or not fitted with a measuring device; liquid elevators",
    unit: "NOS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Business & Industrial",
  },
  {
    code: "8415",
    description:
      "Air conditioning machines comprising a motor-driven fan and elements for changing temperature",
    unit: "PCS",
    isService: false,
    cgstRate: "14.00",
    sgstRate: "14.00",
    igstRate: "28.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch IV",
    category: "Electricals & Hardware",
  },

  // --- PLASTICS & PACKAGING (Chapter 39, 48) ---
  {
    code: "3926",
    description:
      "Other articles of plastics (phone cases, clips, covers, fasteners, washers, office desktop items)",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Business & Industrial",
  },
  {
    code: "3923",
    description:
      "Articles for conveyance or packing of goods of plastics; stoppers, lids, caps and other closures",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Business & Industrial",
  },
  {
    code: "4802",
    description:
      "Uncoated paper and paperboard used for writing, printing, copier and A4/A3 sheets",
    unit: "NOS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2025-09-22",
    effectiveTo: null,
    notificationRef: "CBIC Notif 09/2025-CT(Rate) Sch II",
    category: "Office Supplies",
  },
  {
    code: "4817",
    description:
      "Envelopes, letter cards, plain postcards and correspondence cards of paper",
    unit: "PKT",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Office Supplies",
  },
  {
    code: "3215",
    description:
      "Printing ink, writing or drawing ink, inkjet/laser cartridge inks and toners",
    unit: "BTL",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Office Supplies",
  },
  {
    code: "9608",
    description:
      "Ball-point pens, felt-tipped pens, markers, fountain pens and highlighters",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Office Supplies",
  },
  {
    code: "4819",
    description:
      "Cartons, boxes, cases, bags and other packing containers of paper or paperboard",
    unit: "PCS",
    isService: false,
    cgstRate: "6.00",
    sgstRate: "6.00",
    igstRate: "12.00",
    cessRate: "0.00",
    effectiveFrom: "2021-10-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 08/2021-CT(Rate) 45th GST Council",
    category: "Office Supplies",
  },
  {
    code: "4820",
    description:
      "Registers, account books, note books, order books, receipt books, letter pads, diaries",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2022-07-18",
    effectiveTo: null,
    notificationRef: "CBIC Notif 06/2022-CT(Rate) 47th GST Council",
    category: "Office Supplies",
  },

  // --- METALS & HARDWARE (Chapter 72, 73, 76) ---
  {
    code: "7214",
    description:
      "Other bars and rods of iron or non-alloy steel, hot-rolled, twisted (TMT steel bars / saria)",
    unit: "KGS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Electricals & Hardware",
  },
  {
    code: "7318",
    description:
      "Screws, bolts, nuts, coach screws, screw hooks, rivets, cotters, washers of iron or steel",
    unit: "KGS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Electricals & Hardware",
  },
  {
    code: "7306",
    description:
      "Other tubes, pipes and hollow profiles (for example, open seam or welded, riveted) of iron or steel",
    unit: "MTR",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Electricals & Hardware",
  },

  // --- APPAREL & TEXTILES (Chapter 52, 61, 62, 64) ---
  {
    code: "5208",
    description:
      "Woven fabrics of cotton, containing 85% or more by weight of cotton",
    unit: "MTR",
    isService: false,
    cgstRate: "2.50",
    sgstRate: "2.50",
    igstRate: "5.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
    category: "Apparel & Accessories",
  },
  {
    code: "6109",
    description:
      "T-shirts, singlets and other vests, knitted or crocheted (Cotton / synthetic)",
    unit: "PCS",
    isService: false,
    cgstRate: "2.50",
    sgstRate: "2.50",
    igstRate: "5.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
    category: "Apparel & Accessories",
  },
  {
    code: "6203",
    description:
      "Men's or boys' suits, jackets, blazers, trousers, bib and brace overalls, breeches and shorts",
    unit: "PCS",
    isService: false,
    cgstRate: "6.00",
    sgstRate: "6.00",
    igstRate: "12.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch II",
    category: "Apparel & Accessories",
  },
  {
    code: "6403",
    description:
      "Footwear with outer soles of rubber, plastics, leather or composition leather and uppers of leather",
    unit: "PRS",
    isService: false,
    cgstRate: "6.00",
    sgstRate: "6.00",
    igstRate: "12.00",
    cessRate: "0.00",
    effectiveFrom: "2022-01-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 14/2021-CT(Rate) 45th GST Council",
    category: "Apparel & Accessories",
  },

  // --- PHARMA & HEALTHCARE (Chapter 30) ---
  {
    code: "3004",
    description:
      "Medicaments consisting of mixed or unmixed products for therapeutic or prophylactic uses",
    unit: "BOX",
    isService: false,
    cgstRate: "6.00",
    sgstRate: "6.00",
    igstRate: "12.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch II",
    category: "Health & Pharma",
  },
  {
    code: "3002",
    description:
      "Human blood, animal blood, sera, vaccines, toxins, cultures of micro-organisms",
    unit: "VLS",
    isService: false,
    cgstRate: "2.50",
    sgstRate: "2.50",
    igstRate: "5.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch I",
    category: "Health & Pharma",
  },

  // --- FOOD & FMCG (Chapter 10, 17, 19, 21, 33, 34) ---
  {
    code: "1006",
    description: "Rice (pre-packaged and labelled)",
    unit: "KGS",
    isService: false,
    cgstRate: "2.50",
    sgstRate: "2.50",
    igstRate: "5.00",
    cessRate: "0.00",
    effectiveFrom: "2022-07-18",
    effectiveTo: null,
    notificationRef: "CBIC Notif 06/2022-CT(Rate) 47th GST Council",
    category: "Food, Beverages & FMCG",
  },
  {
    code: "1905",
    description:
      "Bread, pastry, cakes, biscuits and other bakers' wares; empty cachets for pharma, communion wafers",
    unit: "KGS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Food, Beverages & FMCG",
  },
  {
    code: "3401",
    description:
      "Soap; organic surface-active products and preparations for use as soap, bars, cakes or liquid",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 01/2017-CT(Rate) Sch III",
    category: "Food, Beverages & FMCG",
  },

  // --- FURNITURE & DECOR (Chapter 94) ---
  {
    code: "9403",
    description:
      "Other furniture and parts thereof (wooden, metal, plastic office and home furniture, chairs, desks)",
    unit: "PCS",
    isService: false,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-11-15",
    effectiveTo: null,
    notificationRef: "CBIC Notif 41/2017-CT(Rate) 23rd GST Council",
    category: "Furniture & Decor",
  },

  // --- SERVICES (SAC Chapter 99) ---
  {
    code: "998311",
    description:
      "Management consulting and management services including strategy, financial and HR advisory",
    unit: null,
    isService: true,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Item (ii)",
    category: "Business & Industrial",
  },
  {
    code: "998313",
    description:
      "Information technology (IT) design and development services, software development and SaaS",
    unit: null,
    isService: true,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Item (ii)",
    category: "Electronics & Computers",
  },
  {
    code: "998314",
    description:
      "IT design, cloud infrastructure, hosting, implementation and support services",
    unit: null,
    isService: true,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Item (ii)",
    category: "Electronics & Computers",
  },
  {
    code: "998222",
    description:
      "Accounting, auditing and bookkeeping services, financial statement preparation",
    unit: null,
    isService: true,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Item (ii)",
    category: "Business & Industrial",
  },
  {
    code: "998211",
    description:
      "Legal advisory and representation services concerning criminal, civil and commercial law",
    unit: null,
    isService: true,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef:
      "CBIC Notif 11/2017-CT(Rate) (Reverse Charge under 13/2017)",
    category: "Business & Industrial",
  },
  {
    code: "9954",
    description:
      "General construction services of civil engineering works, commercial and residential buildings",
    unit: null,
    isService: true,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 11/2017-CT(Rate) as amended",
    category: "Electricals & Hardware",
  },
  {
    code: "996331",
    description:
      "Services provided by restaurants, cafes and similar eating facilities including takeaways (no ITC)",
    unit: null,
    isService: true,
    cgstRate: "2.50",
    sgstRate: "2.50",
    igstRate: "5.00",
    cessRate: "0.00",
    effectiveFrom: "2017-11-15",
    effectiveTo: null,
    notificationRef: "CBIC Notif 46/2017-CT(Rate) 23rd GST Council",
    category: "Food, Beverages & FMCG",
  },
  {
    code: "996511",
    description:
      "Road transport services of goods including goods transport agency (GTA)",
    unit: null,
    isService: true,
    cgstRate: "2.50",
    sgstRate: "2.50",
    igstRate: "5.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 11/2017-CT(Rate) Item (iii)",
    category: "Business & Industrial",
  },
  {
    code: "9987",
    description:
      "Maintenance, repair and installation services of fabricated metal products, machinery and equipment",
    unit: null,
    isService: true,
    cgstRate: "9.00",
    sgstRate: "9.00",
    igstRate: "18.00",
    cessRate: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
    notificationRef: "CBIC Notif 11/2017-CT(Rate)",
    category: "Electricals & Hardware",
  },
] as const;

export async function seedHsnSacMaster(sql: Sql): Promise<void> {
  for (const item of OFFICIAL_HSN_SAC_SEED) {
    await sql`
      INSERT INTO hsn_sac_master (
        code, description, unit, is_service,
        cgst_rate, sgst_rate, igst_rate, cess_rate,
        effective_from, effective_to, notification_ref, is_active
      )
      VALUES (
        ${item.code}, ${item.description}, ${item.unit}, ${item.isService},
        ${item.cgstRate}, ${item.sgstRate}, ${item.igstRate}, ${item.cessRate},
        ${item.effectiveFrom}, ${item.effectiveTo}, ${item.notificationRef}, true
      )
      ON CONFLICT (code, effective_from) DO UPDATE SET
        description = EXCLUDED.description,
        unit = EXCLUDED.unit,
        is_service = EXCLUDED.is_service,
        cgst_rate = EXCLUDED.cgst_rate,
        sgst_rate = EXCLUDED.sgst_rate,
        igst_rate = EXCLUDED.igst_rate,
        cess_rate = EXCLUDED.cess_rate,
        notification_ref = EXCLUDED.notification_ref,
        is_active = true,
        updated_at = NOW()
    `;

    // Also populate gst_rate_schedule
    await sql`
      INSERT INTO gst_rate_schedule (
        hsn_sac_prefix, description, is_service,
        cgst_rate, sgst_rate, igst_rate, cess_rate,
        effective_from, effective_to, notification_ref, verified
      )
      VALUES (
        ${item.code}, ${item.description}, ${item.isService},
        ${item.cgstRate}, ${item.sgstRate}, ${item.igstRate}, ${item.cessRate},
        ${item.effectiveFrom}, ${item.effectiveTo}, ${item.notificationRef}, true
      )
      ON CONFLICT DO NOTHING
    `;
  }
}
