import type {
  DocVoucherType,
  IsoDate,
  Money,
  Quantity,
} from "@coridawn/contracts";
import { D, formatMoney, formatQty } from "./decimal-config";

export interface FixtureTenant {
  companyId: string;
  userId: string;
  legalName: string;
  tradeName: string;
  gstin: string;
  stateCode: string;
  fyFrom: IsoDate;
  fyTo: IsoDate;
}

export interface FixtureLedger {
  id: string;
  name: string;
  nature: "asset" | "liability" | "equity" | "income" | "expense";
  reservedKey: string | null;
  openingBalance: Money;
  openingBalanceType: "Dr" | "Cr";
  partyType?: "debtor" | "creditor" | null;
  billWiseEnabled?: boolean;
}

export interface FixtureGodown {
  id: string;
  name: string;
  stateCode: string;
  city: string;
  isDefault: boolean;
  includeInStockReports: boolean;
}

export interface FixtureStockItem {
  id: string;
  name: string;
  sku: string;
  hsnSac: string;
  unitSymbol: string;
  altUnitSymbol: string | null;
  altUnitNumerator: string | null;
  altUnitDenominator: string | null;
  openingQuantity: Quantity;
  openingRate: Money;
  openingValue: Money;
  reorderLevel: Quantity | null;
  gstRatePct: Money;
}

export interface FixtureVoucherLine {
  id: string;
  accountId: string;
  debit: Money;
  credit: Money;
  isParty?: boolean;
  taxRatePct?: Money | null;
  taxBucketAmount?: Money | null;
}

export interface FixtureChargeLine {
  label: string;
  amount: Money;
}

export interface FixtureTaxBucket {
  ratePct: Money;
  cgst: Money;
  sgst: Money;
  igst: Money;
  cess: Money;
}

export interface FixtureVoucher {
  id: string;
  voucherType: DocVoucherType;
  voucherNumber: string;
  date: IsoDate;
  status: "draft" | "posted" | "reversed" | "amended";
  isCancelled: boolean;
  isOptional: boolean;
  isPostDated: boolean;
  totalAmount: Money;
  taxableSubtotal: Money;
  roundOff: Money;
  maxRoundOff: Money;
  lines: FixtureVoucherLine[];
  charges: FixtureChargeLine[];
  taxBuckets: FixtureTaxBucket[];
  lineTaxes: Array<{ ratePct: Money; taxAmount: Money }>;
}

export interface AccountingFixtureBundle {
  tenant: FixtureTenant;
  ledgers: FixtureLedger[];
  godowns: FixtureGodown[];
  items: FixtureStockItem[];
  vouchers: FixtureVoucher[];
}

function makeUuid(prefix: string, seq: number): string {
  const tail = String(seq).padStart(12, "0");
  return `${prefix}-1111-4111-8111-${tail}`;
}

/**
 * Deterministic in-memory fixture builder for accounting, inventory, CPC, and parity tests.
 */
export class FixturesBuilder {
  private seq = 1;
  private tenant: FixtureTenant = {
    companyId: "11111111-1111-4111-8111-000000000001",
    userId: "user-fixture-1",
    legalName: "Synthetic Proprietor",
    tradeName: "Synthetic Trading Co Pvt Ltd",
    gstin: "27AAJFN1234K1Z5",
    stateCode: "27",
    fyFrom: "2026-04-01",
    fyTo: "2027-03-31",
  };
  private readonly ledgers: FixtureLedger[] = [];
  private readonly godowns: FixtureGodown[] = [];
  private readonly items: FixtureStockItem[] = [];
  private readonly vouchers: FixtureVoucher[] = [];

  withTenant(overrides: Partial<FixtureTenant>): this {
    this.tenant = { ...this.tenant, ...overrides };
    return this;
  }

  addStandardLedgers(): this {
    if (this.ledgers.length > 0) return this;
    this.ledgers.push(
      {
        id: makeUuid("10000000", 1),
        name: "Stock-in-Hand",
        nature: "asset",
        reservedKey: "stock_in_hand",
        openingBalance: "0.00",
        openingBalanceType: "Dr",
      },
      {
        id: makeUuid("10000000", 2),
        name: "Stock Opening Balance",
        nature: "equity",
        reservedKey: "opening_balance_equity",
        openingBalance: "0.00",
        openingBalanceType: "Cr",
      },
      {
        id: makeUuid("10000000", 3),
        name: "Sales Accounts",
        nature: "income",
        reservedKey: "sales_accounts",
        openingBalance: "0.00",
        openingBalanceType: "Cr",
      },
      {
        id: makeUuid("10000000", 4),
        name: "Purchase Accounts",
        nature: "expense",
        reservedKey: "purchase_accounts",
        openingBalance: "0.00",
        openingBalanceType: "Dr",
      },
      {
        id: makeUuid("10000000", 5),
        name: "Output CGST",
        nature: "liability",
        reservedKey: "duties_taxes",
        openingBalance: "0.00",
        openingBalanceType: "Cr",
      },
      {
        id: makeUuid("10000000", 6),
        name: "Output SGST",
        nature: "liability",
        reservedKey: "duties_taxes",
        openingBalance: "0.00",
        openingBalanceType: "Cr",
      },
      {
        id: makeUuid("10000000", 7),
        name: "Round Off",
        nature: "expense",
        reservedKey: "round_off",
        openingBalance: "0.00",
        openingBalanceType: "Dr",
      },
      {
        id: makeUuid("10000000", 8),
        name: "Acme Customer Pvt Ltd",
        nature: "asset",
        reservedKey: "sundry_debtors",
        openingBalance: "0.00",
        openingBalanceType: "Dr",
        partyType: "debtor",
        billWiseEnabled: true,
      },
      {
        id: makeUuid("10000000", 9),
        name: "Bharat Supplier Co",
        nature: "liability",
        reservedKey: "sundry_creditors",
        openingBalance: "0.00",
        openingBalanceType: "Cr",
        partyType: "creditor",
        billWiseEnabled: true,
      },
      {
        id: makeUuid("10000000", 10),
        name: "Cash in Hand",
        nature: "asset",
        reservedKey: "cash_in_hand",
        openingBalance: "0.00",
        openingBalanceType: "Dr",
      },
    );
    return this;
  }

  addLedger(ledger: Omit<FixtureLedger, "id"> & { id?: string }): this {
    const id = ledger.id ?? makeUuid("10000000", this.seq++);
    this.ledgers.push({ ...ledger, id });
    return this;
  }

  addGodown(godown: Partial<FixtureGodown> & { name: string }): this {
    const id = godown.id ?? makeUuid("20000000", this.seq++);
    this.godowns.push({
      id,
      name: godown.name,
      stateCode: godown.stateCode ?? this.tenant.stateCode,
      city: godown.city ?? "Mumbai",
      isDefault: godown.isDefault ?? this.godowns.length === 0,
      includeInStockReports: godown.includeInStockReports ?? true,
    });
    return this;
  }

  addItem(item: Partial<FixtureStockItem> & { name: string }): this {
    const id = item.id ?? makeUuid("30000000", this.seq++);
    const qty = formatQty(item.openingQuantity ?? "0");
    const rate = formatMoney(item.openingRate ?? "0");
    const value =
      item.openingValue !== undefined
        ? formatMoney(item.openingValue)
        : formatMoney(D(qty).times(D(rate)));

    this.items.push({
      id,
      name: item.name,
      sku: item.sku ?? `SKU-${this.seq}`,
      hsnSac: item.hsnSac ?? "7214",
      unitSymbol: item.unitSymbol ?? "Pcs",
      altUnitSymbol: item.altUnitSymbol ?? null,
      altUnitNumerator: item.altUnitNumerator ?? null,
      altUnitDenominator: item.altUnitDenominator ?? null,
      openingQuantity: qty,
      openingRate: rate,
      openingValue: value,
      reorderLevel:
        item.reorderLevel !== undefined ? item.reorderLevel : "5.0000",
      gstRatePct: formatMoney(item.gstRatePct ?? "18.00"),
    });
    return this;
  }

  addBalancedSalesVoucher(params?: {
    voucherNumber?: string;
    date?: IsoDate;
    taxableAmount?: Money;
    gstRatePct?: Money;
    roundOff?: Money;
    chargesAmount?: Money;
  }): this {
    this.addStandardLedgers();
    const id = makeUuid("40000000", this.seq++);
    const taxable = D(params?.taxableAmount ?? "1000.00");
    const gstRate = D(params?.gstRatePct ?? "18.00");
    const charges = D(params?.chargesAmount ?? "0.00");
    const halfRate = gstRate.div(2);
    const cgst = taxable.times(halfRate).div(100).toDecimalPlaces(2, 4);
    const sgst = taxable.times(halfRate).div(100).toDecimalPlaces(2, 4);
    const totalTax = cgst.plus(sgst);
    const roundOff = D(params?.roundOff ?? "0.00");
    const grandTotal = taxable.plus(charges).plus(totalTax).plus(roundOff);

    const customer = this.ledgers.find((l) => l.partyType === "debtor")!;
    const sales = this.ledgers.find((l) => l.reservedKey === "sales_accounts")!;
    const outCgst = this.ledgers.find((l) => l.name === "Output CGST")!;
    const outSgst = this.ledgers.find((l) => l.name === "Output SGST")!;
    const roundLedger = this.ledgers.find(
      (l) => l.reservedKey === "round_off",
    )!;

    const lines: FixtureVoucherLine[] = [
      {
        id: makeUuid("41000000", this.seq++),
        accountId: customer.id,
        debit: formatMoney(grandTotal),
        credit: "0.00",
        isParty: true,
      },
      {
        id: makeUuid("41000000", this.seq++),
        accountId: sales.id,
        debit: "0.00",
        credit: formatMoney(taxable.plus(charges)),
      },
      {
        id: makeUuid("41000000", this.seq++),
        accountId: outCgst.id,
        debit: "0.00",
        credit: formatMoney(cgst),
      },
      {
        id: makeUuid("41000000", this.seq++),
        accountId: outSgst.id,
        debit: "0.00",
        credit: formatMoney(sgst),
      },
    ];

    if (!roundOff.isZero()) {
      lines.push({
        id: makeUuid("41000000", this.seq++),
        accountId: roundLedger.id,
        debit: roundOff.isNegative() ? formatMoney(roundOff.abs()) : "0.00",
        credit: roundOff.gt(0) ? formatMoney(roundOff) : "0.00",
      });
    }

    this.vouchers.push({
      id,
      voucherType: "sales",
      voucherNumber:
        params?.voucherNumber ??
        `INV/26-27/${String(this.vouchers.length + 1).padStart(4, "0")}`,
      date: params?.date ?? "2026-05-01",
      status: "posted",
      isCancelled: false,
      isOptional: false,
      isPostDated: false,
      totalAmount: formatMoney(grandTotal),
      taxableSubtotal: formatMoney(taxable),
      roundOff: formatMoney(roundOff),
      maxRoundOff: "1.00",
      lines,
      charges: charges.gt(0)
        ? [{ label: "Freight", amount: formatMoney(charges) }]
        : [],
      taxBuckets: [
        {
          ratePct: formatMoney(gstRate),
          cgst: formatMoney(cgst),
          sgst: formatMoney(sgst),
          igst: "0.00",
          cess: "0.00",
        },
      ],
      lineTaxes: [
        {
          ratePct: formatMoney(gstRate),
          taxAmount: formatMoney(totalTax),
        },
      ],
    });
    return this;
  }

  addVoucher(voucher: FixtureVoucher): this {
    this.vouchers.push(voucher);
    return this;
  }

  build(): AccountingFixtureBundle {
    this.addStandardLedgers();
    if (this.godowns.length === 0) {
      this.addGodown({ name: "Main Location", isDefault: true });
    }
    if (this.items.length === 0) {
      this.addItem({
        name: "Steel Rod 10mm",
        openingQuantity: "10.0000",
        openingRate: "100.00",
      });
    }
    return {
      tenant: this.tenant,
      ledgers: [...this.ledgers],
      godowns: [...this.godowns],
      items: [...this.items],
      vouchers: [...this.vouchers],
    };
  }
}

export function createAccountingFixture(): AccountingFixtureBundle {
  return new FixturesBuilder()
    .addStandardLedgers()
    .addGodown({
      name: "Main Location",
      city: "Mumbai",
      stateCode: "27",
      isDefault: true,
    })
    .addItem({
      name: "Steel Rod 10mm",
      openingQuantity: "10.0000",
      openingRate: "100.00",
    })
    .addBalancedSalesVoucher()
    .build();
}
