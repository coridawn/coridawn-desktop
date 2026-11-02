# Indisoftpro Icon Registry (`docs/ui/ICONS.md`)

Enforced by `U6` and `M1.distinct-icons` in `pnpm ui:lint`.

- **Rule 1**: Every concept has a unique icon. No two concepts share an icon.
- **Rule 2**: `SparklesIcon` (`Phosphor.SparkleIcon`) is used ONLY for `Ask AI` (assistant entry points). No sparkle on tiles, headers, or quick-start buttons.
- **Rule 3**: Sidebar group accent colours (`U6`):
  - **Money (`text-chart-5`, emerald)**: Sales, Purchases, Money in, Money out, Banking, Sale return, Purchase return, Cash and bank transfer
  - **Business (`text-chart-1`, blue)**: Home, Customers and suppliers, Customer, Supplier, Items, Stock, Godowns, Units
  - **Insights (`text-chart-2`, purple)**: Business overview, Reports, Did I make money?, Balance sheet, Cash flow, Ageing
  - **Automate (`text-chart-4`, amber)**: Automations, Repeat an entry, Reminders, Schedule
  - **Books (`text-muted-foreground`, neutral)**: All entries, Adjustment, Chart of accounts, GST, E-invoices, Imports, Activity, Company
  - **AI (`text-ai`, purple)**: Ask AI

## Concept to Icon Map (65 Distinct Concepts)

| Concept                 | Icon Component      | Underlying Library Icon  | Colour Group                     |
| ----------------------- | ------------------- | ------------------------ | -------------------------------- |
| Home                    | `HomeIcon`          | `Home09Icon`             | Business (`text-chart-1`)        |
| Business overview       | `GaugeIcon`         | `CircleGaugeIcon`        | Insights (`text-chart-2`)        |
| Sales                   | `SalesIcon`         | `Invoice01Icon`          | Money (`text-chart-5`)           |
| Purchases               | `PurchasesIcon`     | `ShoppingBag01Icon`      | Money (`text-chart-5`)           |
| Money in                | `MoneyInIcon`       | `MoneyReceive01Icon`     | Money (`text-chart-5`)           |
| Money out               | `MoneyOutIcon`      | `MoneySend01Icon`        | Money (`text-chart-5`)           |
| Banking                 | `LandmarkIcon`      | `BankIcon`               | Money (`text-chart-5`)           |
| Customers and suppliers | `UsersIcon`         | `UserMultiple02Icon`     | Business (`text-chart-1`)        |
| Single party            | `UserIcon`          | `User02Icon`             | Business (`text-chart-1`)        |
| Items                   | `PackageIcon`       | `Package01Icon`          | Business (`text-chart-1`)        |
| Stock                   | `WarehouseIcon`     | `WarehouseIcon`          | Business (`text-chart-1`)        |
| Godowns and stores      | `StoreIcon`         | `Store01Icon`            | Business (`text-chart-1`)        |
| Reports                 | `BarChart3Icon`     | `Analytics01Icon`        | Insights (`text-chart-2`)        |
| Automations             | `ZapIcon`           | `FlashIcon`              | Automate (`text-chart-4`)        |
| All entries             | `BookOpenIcon`      | `BookOpen01Icon`         | Books (`text-muted-foreground`)  |
| Chart of accounts       | `ListTreeIcon`      | `ListTreeIcon`           | Books (`text-muted-foreground`)  |
| GST and taxes           | `TaxesIcon`         | `TaxesIcon`              | Books (`text-muted-foreground`)  |
| Notifications           | `BellIcon`          | `Bell`                   | Shell (`text-muted-foreground`)  |
| Settings                | `SettingsIcon`      | `Settings`               | Shell (`text-muted-foreground`)  |
| Help and support        | `LifebuoyIcon`      | `LifebuoyIcon`           | Shell (`text-muted-foreground`)  |
| Ask AI                  | `SparklesIcon`      | `Phosphor.SparkleIcon`   | AI (`text-ai`)                   |
| Import data             | `UploadIcon`        | `Upload01Icon`           | Action (`text-foreground`)       |
| Export data             | `DownloadIcon`      | `Download01Icon`         | Action (`text-foreground`)       |
| Print document          | `PrinterIcon`       | `PrinterIcon`            | Action (`text-foreground`)       |
| Share link              | `ShareIcon`         | `Share01Icon`            | Action (`text-foreground`)       |
| Send message            | `SendIcon`          | `SentIcon`               | Action (`text-foreground`)       |
| Warning alert           | `TriangleAlertIcon` | `TriangleAlertIcon`      | Status (`text-warning`)          |
| Approved status         | `CheckCircle2Icon`  | `Phosphor.SealCheckIcon` | Status (`text-success`)          |
| Information notice      | `InfoIcon`          | `Info`                   | Status (`text-info`)             |
| Repeat an entry         | `RepeatIcon`        | `RepeatIcon`             | Automate (`text-chart-4`)        |
| Payment reminder        | `AlarmClockIcon`    | `AlarmClockIcon`         | Automate (`text-chart-4`)        |
| Profit and loss         | `TrendingUpIcon`    | `TrendingUp`             | Insights (`text-chart-2`)        |
| Balance sheet           | `ScaleIcon`         | `Scale`                  | Insights (`text-chart-2`)        |
| Cash flow               | `HistogramIcon`     | `ChartHistogramIcon`     | Insights (`text-chart-2`)        |
| Activity log            | `ActivityIcon`      | `Activity`               | Books (`text-muted-foreground`)  |
| Company profile         | `BuildingIcon`      | `Building06Icon`         | Books (`text-muted-foreground`)  |
| Tax calculation         | `CalculatorIcon`    | `CalculatorIcon`         | Books (`text-muted-foreground`)  |
| E-invoice QR            | `QrCodeIcon`        | `QrCode01Icon`           | Books (`text-muted-foreground`)  |
| Delivery challan        | `TruckIcon`         | `DeliveryTruck01Icon`    | Business (`text-chart-1`)        |
| Quotation               | `FileTextIcon`      | `FileText`               | Money (`text-chart-5`)           |
| Sale return             | `ReceiptIcon`       | `Invoice02Icon`          | Money (`text-chart-5`)           |
| Purchase return         | `ShoppingCartIcon`  | `ShoppingCart02Icon`     | Money (`text-chart-5`)           |
| Cash and bank Wallet    | `WalletIcon`        | `Wallet`                 | Money (`text-chart-5`)           |
| Card payment            | `CreditCardIcon`    | `CreditCardIcon`         | Money (`text-chart-5`)           |
| Indian Rupee            | `IndianRupeeIcon`   | `RupeeIcon`              | Money (`text-chart-5`)           |
| Discount offer          | `TagIcon`           | `DiscountTag01Icon`      | Money (`text-chart-5`)           |
| PDF document            | `PdfIcon`           | `Pdf01Icon`              | Action (`text-foreground`)       |
| Excel spreadsheet       | `SpreadsheetIcon`   | `Xls01Icon`              | Action (`text-foreground`)       |
| CSV file                | `CsvIcon`           | `Csv01Icon`              | Action (`text-foreground`)       |
| WhatsApp share          | `WhatsappIcon`      | `WhatsappIcon`           | Action (`text-success`)          |
| Email message           | `MailIcon`          | `Mail01Icon`             | Action (`text-foreground`)       |
| Phone call              | `PhoneIcon`         | `Call02Icon`             | Action (`text-foreground`)       |
| Search query            | `SearchIcon`        | `Search`                 | Action (`text-muted-foreground`) |
| Filter list             | `FilterIcon`        | `Filter`                 | Action (`text-muted-foreground`) |
| Sort rows               | `SortIcon`          | `SortByDown01Icon`       | Action (`text-muted-foreground`) |
| Table columns           | `ColumnsIcon`       | `ColumnInsertIcon`       | Action (`text-muted-foreground`) |
| Date calendar           | `CalendarIcon`      | `Calendar`               | Action (`text-muted-foreground`) |
| Time history            | `ClockIcon`         | `Clock`                  | Action (`text-muted-foreground`) |
| Star favourite          | `StarIcon`          | `Star`                   | Action (`text-warning`)          |
| Pin item                | `PinIcon`           | `Pin`                    | Action (`text-muted-foreground`) |
| Unpin item              | `UnpinIcon`         | `PinOffIcon`             | Action (`text-muted-foreground`) |
| Edit record             | `EditIcon`          | `Edit01Icon`             | Action (`text-muted-foreground`) |
| Delete record           | `TrashIcon`         | `Delete02Icon`           | Action (`text-destructive`)      |
| Copy value              | `CopyIcon`          | `Copy`                   | Action (`text-muted-foreground`) |
| Quick start             | `RocketIcon`        | `StartUp02Icon`          | Action (`text-primary`)          |
