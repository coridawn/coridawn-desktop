package simulator

// CompanyRecord represents a synthetic TallyPrime company in the simulator.
type CompanyRecord struct {
	Name       string
	TradeName  string
	GUID       string
	Address    string
	StateName  string
	GSTIN      string
	PAN        string
	BooksFrom       string // Tally D-M-YYYY, e.g. "1-4-2026"
	StartFrom       string // Tally D-M-YYYY
	LastVoucherDate string // Tally D-M-YYYY or YYYYMMDD
	Currency        string
	UseTaxUnit      bool // When true, omits GSTREGNUMBER on Company and serves via TaxUnit
}

// MasterRecord represents a generic synthetic master in the simulator.
type MasterRecord struct {
	Entity      string // Group, Unit, Currency, StockGroup, StockCategory, Godown, CostCentre, VoucherType, Ledger, PriceList, StockItem
	Name        string
	GUID        string
	MasterID    int64
	AlterID     int64
	Parent      string
	ExtraFields string // Additional XML child elements
}

// VoucherLine represents a single ledger line in a synthetic voucher.
type VoucherLine struct {
	LedgerName       string
	IsDeemedPositive bool
	Amount           string // Tally signed string, e.g. "-1000.00" (Dr) or "1000.00" (Cr)
}

// VoucherRecord represents a synthetic TallyPrime voucher in the simulator.
type VoucherRecord struct {
	GUID          string
	MasterID      int64
	AlterID       int64
	Date          string // YYYYMMDD
	TypeName      string
	Number        string
	RemoteID      string
	Narration     string
	PartyName     string
	IsInvoice     bool
	IsCancelled   bool
	IsOptional    bool
	IsPostDated   bool
	LedgerEntries []VoucherLine
}

// SyntheticCompanyAlpha is a 100% synthetic company fixture (zero real client data).
var SyntheticCompanyAlpha = CompanyRecord{
	Name:       "Synthetic Alpha Mfg Pvt Ltd",
	TradeName:  "Synthetic Alpha",
	GUID:       "11111111-1111-4111-8111-111111111111",
	Address:    "Plot 42, Synthetic Industrial Estate, Pune",
	StateName:  "Maharashtra",
	GSTIN:      "27SYNTH0000A1Z9",
	PAN:        "SYNTH0000A",
	BooksFrom:       "1-4-2026",
	StartFrom:       "1-4-2026",
	LastVoucherDate: "31-3-2027",
	Currency:        "INR",
	UseTaxUnit:      true,
}

// SyntheticCompanyBeta is a second synthetic company for wrong-company & multi-company tests.
var SyntheticCompanyBeta = CompanyRecord{
	Name:      "Synthetic Beta Services",
	TradeName: "Synthetic Beta",
	GUID:      "22222222-2222-4222-8222-222222222222",
	Address:   "Unit 9, Synthetic Tech Park, Bengaluru",
	StateName: "Karnataka",
	GSTIN:     "29SYNTH0000B1Z8",
	PAN:       "SYNTH0000B",
	BooksFrom: "1-4-2026",
	StartFrom: "1-4-2026",
	Currency:  "INR",
}

// DefaultSyntheticMasters returns deterministic synthetic masters covering all 11 collections.
func DefaultSyntheticMasters() []MasterRecord {
	return []MasterRecord{
		// Groups (including &#4; Primary root sentinel)
		{Entity: "Group", Name: "Current Assets", GUID: "g-0001", MasterID: 1, AlterID: 10, Parent: "&#4; Primary", ExtraFields: "<ISREVENUE>No</ISREVENUE><AFFECTSGROSSPROFIT>No</AFFECTSGROSSPROFIT>"},
		{Entity: "Group", Name: "Current Liabilities", GUID: "g-0002", MasterID: 2, AlterID: 11, Parent: "&#4; Primary", ExtraFields: "<ISREVENUE>No</ISREVENUE><AFFECTSGROSSPROFIT>No</AFFECTSGROSSPROFIT>"},
		{Entity: "Group", Name: "Sales Accounts", GUID: "g-0003", MasterID: 3, AlterID: 12, Parent: "&#4; Primary", ExtraFields: "<ISREVENUE>Yes</ISREVENUE><AFFECTSGROSSPROFIT>Yes</AFFECTSGROSSPROFIT>"},
		{Entity: "Group", Name: "Indirect Expenses", GUID: "g-0004", MasterID: 4, AlterID: 13, Parent: "&#4; Primary", ExtraFields: "<ISREVENUE>Yes</ISREVENUE><AFFECTSGROSSPROFIT>No</AFFECTSGROSSPROFIT>"},
		{Entity: "Group", Name: "Cash-in-hand", GUID: "g-0005", MasterID: 5, AlterID: 14, Parent: "Current Assets"},
		{Entity: "Group", Name: "Sundry Debtors", GUID: "g-0006", MasterID: 6, AlterID: 15, Parent: "Current Assets"},
		{Entity: "Group", Name: "Sundry Creditors", GUID: "g-0007", MasterID: 7, AlterID: 16, Parent: "Current Liabilities"},

		// Units
		{Entity: "Unit", Name: "nos", GUID: "u-0001", MasterID: 20, AlterID: 20, ExtraFields: "<SYMBOL>nos</SYMBOL><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>0</DECIMALPLACES>"},
		{Entity: "Unit", Name: "Dz", GUID: "u-0002", MasterID: 21, AlterID: 21, ExtraFields: "<SYMBOL>Dz</SYMBOL><ISSIMPLEUNIT>No</ISSIMPLEUNIT><BASEUNITS>nos</BASEUNITS><ADDITIONALUNITS>Dz</ADDITIONALUNITS><CONVERSION>12</CONVERSION>"},

		// Currencies
		{Entity: "Currency", Name: "INR", GUID: "c-0001", MasterID: 30, AlterID: 30, ExtraFields: "<SYMBOL>₹</SYMBOL><FORMALNAME>Indian Rupees</FORMALNAME><DECIMALPLACES>2</DECIMALPLACES>"},

		// Stock Groups / Categories / Godowns / Cost Centres / Voucher Types
		{Entity: "StockGroup", Name: "Synthetic Hardware", GUID: "sg-0001", MasterID: 40, AlterID: 40, Parent: "&#4; Primary"},
		{Entity: "StockCategory", Name: "Standard Grade", GUID: "sc-0001", MasterID: 50, AlterID: 50, Parent: "&#4; Primary"},
		{Entity: "Godown", Name: "Main Synthetic Warehouse", GUID: "gd-0001", MasterID: 60, AlterID: 60, Parent: "&#4; Primary"},
		{Entity: "CostCentre", Name: "Operations", GUID: "cc-0001", MasterID: 70, AlterID: 70, Parent: "&#4; Primary"},
		{Entity: "VoucherType", Name: "Sales", GUID: "vt-0001", MasterID: 80, AlterID: 80, Parent: "Sales"},
		{Entity: "VoucherType", Name: "Receipt", GUID: "vt-0002", MasterID: 81, AlterID: 81, Parent: "Receipt"},

		// Ledgers (Tally debit-negative convention + Profit & Loss A/c root sentinel)
		{Entity: "Ledger", Name: "Cash", GUID: "l-0001", MasterID: 100, AlterID: 100, Parent: "Cash-in-hand", ExtraFields: "<OPENINGBALANCE>-10000.00</OPENINGBALANCE><CLOSINGBALANCE>-11180.00</CLOSINGBALANCE>"},
		{Entity: "Ledger", Name: "Synthetic Customer One", GUID: "l-0002", MasterID: 101, AlterID: 101, Parent: "Sundry Debtors", ExtraFields: "<OPENINGBALANCE>-5000.00</OPENINGBALANCE><CLOSINGBALANCE>-3820.00</CLOSINGBALANCE><PARTYGSTIN>27SYNTH0000C1Z7</PARTYGSTIN><LEDSTATENAME>Maharashtra</LEDSTATENAME><ISBILLWISEON>Yes</ISBILLWISEON><BILLALLOCATIONS.LIST><NAME>SYN-OB-1</NAME><BILLTYPE>New Ref</BILLTYPE><AMOUNT>-5000.00</AMOUNT></BILLALLOCATIONS.LIST>"},
		{Entity: "Ledger", Name: "Synthetic Supplier Two", GUID: "l-0003", MasterID: 102, AlterID: 102, Parent: "Sundry Creditors", ExtraFields: "<OPENINGBALANCE>4000.00</OPENINGBALANCE><CLOSINGBALANCE>4000.00</CLOSINGBALANCE>"},
		{Entity: "Ledger", Name: "Synthetic Sales", GUID: "l-0004", MasterID: 103, AlterID: 103, Parent: "Sales Accounts", ExtraFields: "<OPENINGBALANCE>0.00</OPENINGBALANCE><CLOSINGBALANCE>1180.00</CLOSINGBALANCE>"},
		{Entity: "Ledger", Name: "Synthetic Office Rent", GUID: "l-0005", MasterID: 104, AlterID: 105, Parent: "Indirect Expenses", ExtraFields: "<OPENINGBALANCE>0.00</OPENINGBALANCE><CLOSINGBALANCE>0.00</CLOSINGBALANCE>"},
		{Entity: "Ledger", Name: "Profit & Loss A/c", GUID: "l-0006", MasterID: 105, AlterID: 106, Parent: "&#4; Primary", ExtraFields: "<OPENINGBALANCE>0.00</OPENINGBALANCE><CLOSINGBALANCE>0.00</CLOSINGBALANCE>"},

		// Price List & Stock Item
		{Entity: "PriceList", Name: "Standard Selling", GUID: "pl-0001", MasterID: 120, AlterID: 120, ExtraFields: "<PRICELEVEL>Retail</PRICELEVEL>"},
		{Entity: "StockItem", Name: "Synthetic Widget A", GUID: "si-0001", MasterID: 130, AlterID: 130, Parent: "Synthetic Hardware", ExtraFields: "<CATEGORY>Standard Grade</CATEGORY><BASEUNITS>nos</BASEUNITS><HSNCODE>8471</HSNCODE><OPENINGBALANCE>10.0000 nos</OPENINGBALANCE><OPENINGRATE>100.00/nos</OPENINGRATE><OPENINGVALUE>-1000.00</OPENINGVALUE>"},
	}
}

// DefaultSyntheticVouchers returns deterministic synthetic vouchers.
func DefaultSyntheticVouchers() []VoucherRecord {
	return []VoucherRecord{
		{
			GUID:      "v-0001",
			MasterID:  200,
			AlterID:   200,
			Date:      "20260405",
			TypeName:  "Sales",
			Number:    "SYN-SL-001",
			PartyName: "Synthetic Customer One",
			Narration: "Synthetic goods sale",
			IsInvoice: true,
			LedgerEntries: []VoucherLine{
				{LedgerName: "Synthetic Customer One", IsDeemedPositive: true, Amount: "-1180.00"},
				{LedgerName: "Synthetic Sales", IsDeemedPositive: false, Amount: "1180.00"},
			},
		},
		{
			GUID:      "v-0002",
			MasterID:  201,
			AlterID:   201,
			Date:      "20260410",
			TypeName:  "Receipt",
			Number:    "SYN-RC-001",
			PartyName: "Synthetic Customer One",
			Narration: "Synthetic payment received",
			LedgerEntries: []VoucherLine{
				{LedgerName: "Cash", IsDeemedPositive: true, Amount: "-1180.00"},
				{LedgerName: "Synthetic Customer One", IsDeemedPositive: false, Amount: "1180.00"},
			},
		},
		{
			GUID:        "v-0003",
			MasterID:    202,
			AlterID:     202,
			Date:        "20260412",
			TypeName:    "Sales",
			Number:      "SYN-SL-002",
			PartyName:   "Synthetic Customer One",
			Narration:   "Cancelled synthetic invoice",
			IsCancelled: true,
			LedgerEntries: []VoucherLine{
				{LedgerName: "Synthetic Customer One", IsDeemedPositive: true, Amount: "-500.00"},
				{LedgerName: "Synthetic Sales", IsDeemedPositive: false, Amount: "500.00"},
			},
		},
	}
}
