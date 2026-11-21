# Demo Data Dictionary

## 1. Showcase Company Identity (`aranya-crafts`)

- **Legal Name**: Aranya Crafts & Gifting Private Limited (`pvt_ltd`)
- **State / GSTIN**: Haryana (`06`) — Mod-36 checksum-valid synthetic GSTIN
- **Books Begin**: Prior FY start (`2025-04-01` for `--as-of=2026-11-21`)
- **Period Lock**: Locked up to Prior FY end (`2026-03-31`) via `closeFiscalYearAndCarryForward`

## 2. Personas (8 Synthetic `.demo.example` Accounts)

| Key            | Name            | Email                                 | Role         | Focus                                   |
| :------------- | :-------------- | :------------------------------------ | :----------- | :-------------------------------------- |
| `owner`        | Arjun Mehta     | `arjun.mehta@aranya.demo.example`     | `owner`      | Full access, L3 PO approver (`> ₹2.5L`) |
| `ops_admin`    | Kavita Rao      | `kavita.rao@aranya.demo.example`      | `admin`      | Operations, L2 PO approver              |
| `purchase_l1`  | Rohan Verma     | `rohan.verma@aranya.demo.example`     | `accountant` | Purchase L1 creator                     |
| `senior_acc`   | Priya Nair      | `priya.nair@aranya.demo.example`      | `accountant` | GL, GST, Bank, CPC allocations          |
| `sales_exec`   | Vikram Singh    | `vikram.singh@aranya.demo.example`    | `staff`      | Sales & customer collections            |
| `store_keeper` | Suresh Yadav    | `suresh.yadav@aranya.demo.example`    | `staff`      | Godowns, GRN, BOM, Stock counts         |
| `prod_head`    | Devendra Sharma | `devendra.sharma@aranya.demo.example` | `staff`      | Restricted to `CC-PROD*` (11 nodes)     |
| `ca_auditor`   | CA Rajesh Gupta | `ca.rajesh.gupta@aranya.demo.example` | `ca_auditor` | Read-only financial & audit review      |

## 3. Masters & Dimensions

- **Godowns (5)**: `MANESAR_RM`, `GURUGRAM_FG`, `SHOWROOM`, `DELHI_DIST`, `QUARANTINE`
- **Stock Groups (10)** & **Items (123)**: Wooden Decor (14), Brass & Puja (14), Ceramic (10), Festive Hampers (12), Corporate Gifts (12), Wedding Return (8), Trading Goods (12 incl. 2 serial `TR-01/TR-02`, 2 batch `TR-03/TR-04`, low-stock `TR-11`, out-of-stock `TR-12`), Raw Materials (25), Packaging (10), Services (6)
- **Parties (65)**: 45 Customers + 20 Suppliers (incl. MSME Small, 194C/194I TDS, SEZ, Composition, Unregistered, Cancelled GSTIN, Not Found GSTIN)
- **Profit Centres (13)**: 12 custom (`PC-D2C-*`, `PC-B2B-*`) + 1 system `Unassigned`
- **Cost Centres (31)**: 26 Primary Department centres (incl. 11 under `CC-PROD`) + 5 Secondary Campaign/Project centres (`PRJ-*`)
- **PO Release Slabs (4)**: `<= ₹5,000` Auto; `₹5,000.01–₹50,000` L1 (`accountant`); `₹50,000.01–₹2,50,000` L1+L2 (`admin`); `> ₹2,50,000` L1+L2+L3 (`owner`), `allowSelfApproval: false`
