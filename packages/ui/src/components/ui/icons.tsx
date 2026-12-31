/**
 * Coridawn icon wrapper (ADR-006 / U6):
 *  - UI chrome & stroke icons → 100% Hugeicons (@hugeicons/react + @hugeicons/core-free-icons, Stroke Rounded style, strokeWidth 2)
 *  - Non-chrome filled / duotone illustrations → isolated in icons/fill.tsx & icons/duotone.tsx
 *
 * All icons MUST be imported from @coridawn/ui/components/ui/icons.
 * Direct imports from @hugeicons/* or @phosphor-icons/* are prohibited by lint rule M1.no-direct-icon-imports.
 * SparklesIcon is reserved strictly for Ask AI entry points (U6).
 */

"use client";

import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { GOOGLE_BRAND_COLORS } from "@coridawn/config/theme/static-colors";

import {
  Activity,
  AlarmClockIcon as AlarmClockData,
  Analytics01Icon as BarChartData,
  ArrowDown01Icon as ArrowDownData,
  ArrowDownRight01Icon as ArrowDownRightData,
  ArrowLeft02Icon as ArrowLeft2,
  ArrowLeftDoubleIcon as ArrowLeftDoubleData,
  ArrowRight02Icon as ArrowRight2,
  ArrowExpand01Icon as ArrowExpandIconData,
  ArrowUp01Icon as ArrowUpData,
  ArrowUpRight01Icon as ArrowUpRightData,
  ArrowUpDownIcon as ArrowUpDownData,
  AttachmentIcon as PaperclipData,
  AudioWave01Icon as AudioWaveData,
  BankIcon as BankData,
  Bell,
  Bold,
  Bookmark,
  BookOpen01Icon as BookOpenData,
  Boxes,
  Building06Icon as BuildingData,
  CalculatorIcon as CalculatorData,
  Calendar,
  Call02Icon as PhoneData,
  CallEnd01Icon as CallEndData,
  ChartHistogramIcon as HistogramData,
  HistoryIcon as HistoryData,
  CheckIcon as CheckData,
  CheckmarkCircle01Icon as CheckCircleData,
  ChevronDoubleCloseIcon as ChevronsUpDownData,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleDashed,
  ArrowTurnBackwardIcon as CornerDownLeftData,
  CornerDownRightIcon as CornerDownRightData,
  CircleGaugeIcon as CircleGaugeData,
  ClipboardIcon as ClipboardData,
  Clock,
  ColumnInsertIcon as ColumnsData,
  Copy,
  Copy01Icon as Copy01IconData,
  ColorPickerIcon as ColorPickerData,
  CreditCardIcon as CreditCardData,
  Csv01Icon as CsvData,
  Delete02Icon as TrashData,
  DeliveryBox01Icon as DeliveryBoxData,
  DeliveryTruck01Icon as TruckData,
  DiscountTag01Icon as TagData,
  Download01Icon as DownloadData,
  DragDropVerticalIcon as GripVerticalData,
  PencilEdit02Icon as EditData,
  EyeIcon as EyeData,
  FileText,
  Filter,
  FlashIcon as FlashData,
  FunctionIcon as FunctionData,
  HashtagIcon as HashData,
  Heart,
  HelpCircleIcon as HelpCircleData,
  Home12Icon as HomeData,
  HorizontalResizeIcon as HorizontalResizeData,
  Image01Icon as ImageData,
  InboxDownloadIcon as InboxDownloadData,
  Info,
  Invoice01Icon as SalesInvoiceData,
  Invoice02Icon as SaleReturnData,
  Italic,
  Key01Icon as KeyData,
  KeyboardIcon as KeyboardData,
  Layers01Icon as LayersData,
  LayoutGrid,
  LifebuoyIcon as LifebuoyData,
  Link,
  ListTreeIcon as ListTreeData,
  LoaderCircleIcon,
  LockKeyhole as Lock,
  Logout05Icon as LogOut,
  Mail01Icon as MailData,
  MessageSquare,
  Mic01Icon as MicData,
  MicOff01Icon as MicOffData,
  Minus,
  MoneyReceive01Icon as MoneyInData,
  MoneySend01Icon as MoneyOutData,
  MoreHorizontal,
  Notification,
  PaletteIcon as PaletteData,
  Package01Icon as PackageData,
  PercentIcon as PercentData,
  LayoutAlignLeftIcon,
  Pdf01Icon as PdfData,
  PieChart01Icon as CircleHalfData,
  PieChart02Icon as PieChartData,
  Pin02Icon as Pin,
  PinOffIcon as PinOffData,
  Plus,
  AddCircleIcon as AddCircleData,
  PrinterIcon as PrinterData,
  QrCode01Icon as QrCodeData,
  RedoIcon as RedoData,
  Refresh01Icon as RefreshCwData,
  RepeatIcon as RepeatData,
  RupeeIcon as RupeeData,
  Scale,
  Search,
  SecurityCheckIcon as SecurityCheckData,
  AiSearch01Icon,
  SentIcon as SendData,
  Settings,
  Share01Icon as ShareData,
  ShoppingBag01Icon as PurchasesBagData,
  ShoppingCart02Icon as ShoppingCartData,
  SlidersHorizontalIcon as SlidersData,
  SortByDown01Icon as SortData,
  SquareArrowUpRightIcon as ExternalLinkData,
  Star,
  StartUp02Icon as RocketData,
  Store01Icon as StoreData,
  Table,
  TaxesIcon as TaxesData,
  TerminalIcon as TerminalData,
  TextAlignLeftIcon as TextAlignLeftData,
  TextFontIcon as TextFontData,
  ThumbsUp,
  ThumbsDown,
  Tick02Icon as Tick02IconData,
  TrendingUp,
  TriangleAlertIcon as TriangleAlertData,
  Underline,
  UndoIcon as UndoData,
  Upload01Icon as UploadData,
  User02Icon as UserData,
  UserMultiple02Icon as UsersData,
  UserRoundKeyIcon as UserRoundKeyData,
  View,
  ViewOffSlashIcon as ViewOffSlashData,
  CancelCircleIcon as CancelCircleData,
  Wallet,
  WarehouseIcon as WarehouseData,
  WhatsappIcon as WhatsappData,
  ImageAdd02Icon as ImageAddData,
  X,
  Xls01Icon as XlsData,
} from "@hugeicons/core-free-icons";

export type IconProps = React.SVGAttributes<SVGElement> & {
  size?: number | string;
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
};

function HugeIcon({
  icon,
  size = 20,
  className = "",
  weight: _weight,
  ...props
}: {
  icon: typeof Activity;
  size?: number | string;
  className?: string;
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
  [key: string]: unknown;
}) {
  const hasAccessibleName = Boolean(
    props["aria-label"] || props["aria-labelledby"] || props["title"],
  );
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      strokeWidth={2}
      className={className}
      aria-hidden={
        props["aria-hidden"] ?? (hasAccessibleName ? undefined : true)
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      {...(props as any)}
    />
  );
}

// Primary navigation & domain concept icons (U6 — 100% distinct)
export const HomeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={HomeData} data-icon-name="Home09Icon" {...props} />
);
export const GaugeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={CircleGaugeData}
    data-icon-name="CircleGaugeIcon"
    {...props}
  />
);
export const SalesIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={SalesInvoiceData} data-icon-name="Invoice01Icon" {...props} />
);
export const PurchasesIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={PurchasesBagData}
    data-icon-name="ShoppingBag01Icon"
    {...props}
  />
);
export const MoneyInIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={MoneyInData} data-icon-name="MoneyReceive01Icon" {...props} />
);
export const MoneyOutIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={MoneyOutData} data-icon-name="MoneySend01Icon" {...props} />
);
export const LandmarkIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={BankData} data-icon-name="BankIcon" {...props} />
);
export const UsersIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={UsersData} data-icon-name="UserMultiple02Icon" {...props} />
);
export const UserIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={UserData} data-icon-name="User02Icon" {...props} />
);
export const UserRoundKeyIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={UserRoundKeyData}
    data-icon-name="UserRoundKeyIcon"
    {...props}
  />
);
export const PaletteIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PaletteData} data-icon-name="PaletteIcon" {...props} />
);
export const PackageIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PackageData} data-icon-name="Package01Icon" {...props} />
);
export const WarehouseIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={WarehouseData} data-icon-name="WarehouseIcon" {...props} />
);
export const StoreIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={StoreData} data-icon-name="Store01Icon" {...props} />
);
export const BarChart3Icon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={BarChartData} data-icon-name="Analytics01Icon" {...props} />
);
export const ZapIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={FlashData} data-icon-name="FlashIcon" {...props} />
);
export const BookOpenIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={BookOpenData} data-icon-name="BookOpen01Icon" {...props} />
);
export const ListTreeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ListTreeData} data-icon-name="ListTreeIcon" {...props} />
);
export const TaxesIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TaxesData} data-icon-name="TaxesIcon" {...props} />
);
export const BellIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Bell} data-icon-name="Bell" {...props} />
);
export const SettingsIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Settings} data-icon-name="Settings" {...props} />
);
export const SlidersIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={SlidersData}
    data-icon-name="SlidersHorizontalIcon"
    {...props}
  />
);
export const LifebuoyIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={LifebuoyData} data-icon-name="LifebuoyIcon" {...props} />
);
export const HelpCircleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={HelpCircleData} data-icon-name="HelpCircleIcon" {...props} />
);
export const UploadIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={UploadData} data-icon-name="Upload01Icon" {...props} />
);
export const DownloadIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={DownloadData} data-icon-name="Download01Icon" {...props} />
);
export const PrinterIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PrinterData} data-icon-name="PrinterIcon" {...props} />
);
export const ShareIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ShareData} data-icon-name="Share01Icon" {...props} />
);
export const SendIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={SendData} data-icon-name="SentIcon" {...props} />
);
export const RepeatIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={RepeatData} data-icon-name="RepeatIcon" {...props} />
);
export const AlarmClockIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={AlarmClockData} data-icon-name="AlarmClockIcon" {...props} />
);
export const TrendingUpIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TrendingUp} data-icon-name="TrendingUp" {...props} />
);
export const TrendingDownIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={TrendingUp}
    data-icon-name="TrendingDown"
    style={{ transform: "scaleY(-1)" }}
    {...props}
  />
);
export const ScaleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Scale} data-icon-name="Scale" {...props} />
);
export const HistogramIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={HistogramData}
    data-icon-name="ChartHistogramIcon"
    {...props}
  />
);
export const HistoryIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={HistoryData} data-icon-name="HistoryIcon" {...props} />
);
export const ActivityIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Activity} data-icon-name="Activity" {...props} />
);
export const BuildingIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={BuildingData} data-icon-name="Building06Icon" {...props} />
);
export const CalculatorIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CalculatorData} data-icon-name="CalculatorIcon" {...props} />
);
export const QrCodeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={QrCodeData} data-icon-name="QrCode01Icon" {...props} />
);
export const TruckIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TruckData} data-icon-name="DeliveryTruck01Icon" {...props} />
);
export const DeliveryBoxIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={DeliveryBoxData}
    data-icon-name="DeliveryBox01Icon"
    {...props}
  />
);
export const FileTextIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={FileText} data-icon-name="FileText" {...props} />
);
export const ReceiptIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={SaleReturnData} data-icon-name="Invoice02Icon" {...props} />
);
export const ShoppingCartIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={ShoppingCartData}
    data-icon-name="ShoppingCart02Icon"
    {...props}
  />
);
export const WalletIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Wallet} data-icon-name="Wallet" {...props} />
);
export const CreditCardIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CreditCardData} data-icon-name="CreditCardIcon" {...props} />
);
export const IndianRupeeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={RupeeData} data-icon-name="RupeeIcon" {...props} />
);
export const TagIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TagData} data-icon-name="DiscountTag01Icon" {...props} />
);
export const PdfIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PdfData} data-icon-name="Pdf01Icon" {...props} />
);
export const SpreadsheetIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={XlsData} data-icon-name="Xls01Icon" {...props} />
);
export const CsvIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CsvData} data-icon-name="Csv01Icon" {...props} />
);
export const WhatsappIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={WhatsappData} data-icon-name="WhatsappIcon" {...props} />
);
export const MailIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={MailData} data-icon-name="Mail01Icon" {...props} />
);
export const PhoneIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PhoneData} data-icon-name="Call02Icon" {...props} />
);
export const SearchIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Search} data-icon-name="Search" {...props} />
);
export const SearchAIIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={AiSearch01Icon} data-icon-name="AiSearch01Icon" {...props} />
);
export const FilterIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Filter} data-icon-name="Filter" {...props} />
);
export const SortIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={SortData} data-icon-name="SortByDown01Icon" {...props} />
);
export const ColumnsIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ColumnsData} data-icon-name="ColumnInsertIcon" {...props} />
);
export const CalendarIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Calendar} data-icon-name="Calendar" {...props} />
);
export const ClockIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Clock} data-icon-name="Clock" {...props} />
);
export const StarIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Star} data-icon-name="Star" {...props} />
);
export const PieChartIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PieChartData} data-icon-name="PieChart01Icon" {...props} />
);
export const PinIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Pin} data-icon-name="Pin" {...props} />
);
export const UnpinIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PinOffData} data-icon-name="PinOffIcon" {...props} />
);
export const PinOffIcon = UnpinIcon;
export const EditIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={EditData} data-icon-name="Edit01Icon" {...props} />
);
export const TrashIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TrashData} data-icon-name="Delete02Icon" {...props} />
);
export const CopyIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Copy} data-icon-name="Copy" {...props} />
);
export const RocketIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={RocketData} data-icon-name="StartUp02Icon" {...props} />
);
export const TriangleAlertIcon = (props: IconProps) => (
  <HugeIcon
    icon={TriangleAlertData}
    data-icon-name="TriangleAlertIcon"
    {...props}
  />
);
export const InfoIcon = (props: IconProps) => (
  <HugeIcon icon={Info} data-icon-name="Info" {...props} />
);
export const MicIcon = (props: IconProps) => (
  <HugeIcon icon={MicData} data-icon-name="Mic01Icon" {...props} />
);
export const MicOffIcon = (props: IconProps) => (
  <HugeIcon icon={MicOffData} data-icon-name="MicOff01Icon" {...props} />
);
export const AudioWaveIcon = (props: IconProps) => (
  <HugeIcon icon={AudioWaveData} data-icon-name="AudioWave01Icon" {...props} />
);
export const CallEndIcon = (props: IconProps) => (
  <HugeIcon icon={CallEndData} data-icon-name="CallEnd01Icon" {...props} />
);

// UI chrome & helper icons
export const ArrowLeftIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowLeft2} {...props} />
);
export const ArrowRightIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowRight2} {...props} />
);
export const ArrowUpRightIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={ArrowUpRightData}
    data-icon-name="ArrowUpRight01Icon"
    {...props}
  />
);
export const ArrowDownRightIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={ArrowDownRightData}
    data-icon-name="ArrowDownRight01Icon"
    {...props}
  />
);
export const ArrowExpandIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowExpandIconData} {...props} />
);
export const ExpandCellIcon = ArrowExpandIcon;
export const AutoFitColumnsIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={HorizontalResizeData}
    data-icon-name="HorizontalResizeIcon"
    {...props}
  />
);
export const EyeOffIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={ViewOffSlashData}
    data-icon-name="ViewOffSlashIcon"
    {...props}
  />
);
export const TextIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TextFontData} data-icon-name="TextFontIcon" {...props} />
);
export const TextAlignLeftIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={TextAlignLeftData}
    data-icon-name="TextAlignLeftIcon"
    {...props}
  />
);
export const HashIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={HashData} data-icon-name="HashtagIcon" {...props} />
);
export const PercentIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PercentData} data-icon-name="PercentIcon" {...props} />
);
export const CircleHalfIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CircleHalfData} data-icon-name="PieChart01Icon" {...props} />
);
export const ImageIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ImageData} data-icon-name="Image01Icon" {...props} />
);
export const FunctionIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={FunctionData} data-icon-name="FunctionIcon" {...props} />
);
export const AddCircleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={AddCircleData} {...props} />
);
export const BoldIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Bold} {...props} />
);
export const BoxesIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Boxes} {...props} />
);
export const ChevronDownIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ChevronDown} {...props} />
);
export const ChevronLeftIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ChevronLeft} {...props} />
);
export const ChevronRightIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ChevronRight} {...props} />
);
export const ChevronUpIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ChevronUp} {...props} />
);
export const CornerDownRightIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CornerDownRightData} {...props} />
);
export const ArrowUpIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowUpData} data-icon-name="ArrowUp01Icon" {...props} />
);
export const ArrowDownIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowDownData} data-icon-name="ArrowDown01Icon" {...props} />
);
export const ChevronsUpDownIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={ChevronsUpDownData}
    style={{ transform: "rotate(90deg)" }}
    {...props}
  />
);
export const ChevronsLeftIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowLeftDoubleData} {...props} />
);
export const CircleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Circle} {...props} />
);
export const CircleDashedIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CircleDashed} {...props} />
);
export const Copy01Icon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Copy01IconData} {...props} />
);
export const ColorPickerIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ColorPickerData} {...props} />
);
export const HeartIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Heart} {...props} />
);
export const CornerDownLeftIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={CornerDownLeftData}
    data-icon-name="ArrowTurnBackwardIcon"
    {...props}
  />
);
export const ItalicIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Italic} {...props} />
);
export const LayoutGridIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={LayoutGrid} {...props} />
);
export const BookmarkIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Bookmark} data-icon-name="Bookmark" {...props} />
);
export const LinkIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Link} {...props} />
);
export const LockIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Lock} {...props} />
);
export const KeyIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={KeyData} {...props} />
);
export const LoaderIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={LoaderCircleIcon} {...props} />
);
export const LogOutIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={LogOut} {...props} />
);
export const MessageSquareIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={MessageSquare} {...props} />
);
export const MinusIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Minus} {...props} />
);
export const MoreHorizontalIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={MoreHorizontal} {...props} />
);
export const MoreHorizontal01Icon = (
  props: React.SVGAttributes<SVGElement>,
) => <HugeIcon icon={MoreHorizontal} {...props} />;
export const Notification03Icon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Notification} {...props} />
);
export const PanelLeftIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={LayoutAlignLeftIcon} {...props} />
);
export const PlusIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Plus} {...props} />
);
export const PlusCircleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={AddCircleData} {...props} />
);
export const RefreshCwIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={RefreshCwData} {...props} />
);
export const CheckIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CheckData} {...props} />
);
export const TableIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Table} {...props} />
);
export const TerminalIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TerminalData} {...props} />
);
export const Tick02Icon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Tick02IconData} {...props} />
);
export const TickIcon = Tick02Icon;
export const UnderlineIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Underline} {...props} />
);
export const ViewIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={View} {...props} />
);
export const ViewOffSlashIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ViewOffSlashData} {...props} />
);
export const CancelCircleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CancelCircleData} {...props} />
);
export const XIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={X} {...props} />
);
export const ArrowUpDownIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowUpDownData} {...props} />
);
export const PasteIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ClipboardData} {...props} />
);
export const EyeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={EyeData} {...props} />
);
export const RedoIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={RedoData} {...props} />
);
export const ExternalLinkIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ExternalLinkData} {...props} />
);
export const UndoIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={UndoData} {...props} />
);
export const PaperclipIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PaperclipData} {...props} />
);
export const ThumbsUpIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ThumbsUp} {...props} />
);
export const ThumbsDownIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ThumbsDown} {...props} />
);
export const ImageAdd02Icon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ImageAddData} {...props} />
);
export const ShieldCheckIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={SecurityCheckData}
    data-icon-name="SecurityCheckIcon"
    {...props}
  />
);
export const LayersIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={LayersData} data-icon-name="Layers01Icon" {...props} />
);
export const InboxDownloadIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={InboxDownloadData}
    data-icon-name="InboxDownloadIcon"
    {...props}
  />
);

export const GoogleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <svg viewBox="0 0 366 372" xmlns="http://www.w3.org/2000/svg" {...props}>
    <path
      d="M125.9 10.2c40.2-13.9 85.3-13.6 125.3 1.1 22.2 8.2 42.5 21 59.9 37.1-5.8 6.3-12.1 12.2-18.1 18.3l-34.2 34.2c-11.3-10.8-25.1-19-40.1-23.6-17.6-5.3-36.6-6.1-54.6-2.2-21 4.5-40.5 15.5-55.6 30.9-12.2 12.3-21.4 27.5-27 43.9-20.3-15.8-40.6-31.5-61-47.3 21.5-43 60.1-76.9 105.4-92.4z"
      id="Shape"
      fill={GOOGLE_BRAND_COLORS.red}
    />
    <path
      d="M20.6 102.4c20.3 15.8 40.6 31.5 61 47.3-8 23.3-8 49.2 0 72.4-20.3 15.8-40.6 31.6-60.9 47.3C1.9 232.7-3.8 189.6 4.4 149.2c3.3-16.2 8.7-32 16.2-46.8z"
      id="Shape"
      fill={GOOGLE_BRAND_COLORS.yellow}
    />
    <path
      d="M361.7 151.1c5.8 32.7 4.5 66.8-4.7 98.8-8.5 29.3-24.6 56.5-47.1 77.2l-59.1-45.9c19.5-13.1 33.3-34.3 37.2-57.5H186.6c.1-24.2.1-48.4.1-72.6h175z"
      id="Shape"
      fill={GOOGLE_BRAND_COLORS.blue}
    />
    <path
      d="M81.4 222.2c7.8 22.9 22.8 43.2 42.6 57.1 12.4 8.7 26.6 14.9 41.4 17.9 14.6 3 29.7 2.6 44.4.1 14.6-2.6 28.7-7.9 41-16.2l59.1 45.9c-21.3 19.7-48 33.1-76.2 39.6-31.2 7.1-64.2 7.3-95.2-1-24.6-6.5-47.7-18.2-67.6-34.1-20.9-16.6-38.3-38-50.4-62 20.3-15.7 40.6-31.5 60.9-47.3z"
      fill={GOOGLE_BRAND_COLORS.green}
    />
  </svg>
);

export const GripVerticalIcon = (props: IconProps) => (
  <HugeIcon
    icon={GripVerticalData}
    data-icon-name="DragDropVerticalIcon"
    {...props}
  />
);

export const KeyboardIcon = (props: IconProps) => (
  <HugeIcon icon={KeyboardData} data-icon-name="KeyboardIcon" {...props} />
);

export const ClipboardIcon = PasteIcon;

// Hugeicons status/toast icons
export const CheckCircleIcon = (props: IconProps) => (
  <HugeIcon
    icon={CheckCircleData}
    data-icon-name="CheckmarkCircle01Icon"
    {...props}
  />
);

// ================================================================
//                       Filled Hugeicons
// ================================================================

export type SvgIconProps = React.SVGProps<SVGSVGElement> & {
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
};

function SvgBase({ weight: _weight, ...props }: SvgIconProps) {
  const hasAccessibleName = Boolean(
    props["aria-label"] || props["aria-labelledby"],
  );
  return (
    <svg
      aria-hidden={
        props["aria-hidden"] ?? (hasAccessibleName ? undefined : true)
      }
      {...props}
    />
  );
}

/** Bulk rounded fire icon with translucent outer flame and solid inner core */
export const FireIcon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    {...props}
  >
    <path
      opacity="0.4"
      d="M12 22C7.58 22 4 18.42 4 14C4 10.6 6.1 8.1 7.8 6.2C9.16 4.68 9.8 3.7 9.85 2.6C9.88 1.98 10.65 1.85 11.2 2.25C13.51 3.93 14.65 5.8 14.7 9.2C14.72 10.25 15.1 10.75 15.65 10.75C16.2 10.75 16.52 10.2 16.75 9.15C16.91 8.41 17.55 8.15 18.2 9.05C19.3 10.58 20 12.1 20 14C20 18.42 16.42 22 12 22Z"
    />
    <path d="M11.9 19.3C9.45 19.3 7.85 17.55 7.85 15.1C7.85 13.05 9.05 11.4 10.5 10.55C11.15 10.17 11.78 10.3 11.8 11.05C11.85 13 13.2 14.35 15.25 13.7C16.03 13.45 16.38 14 16.25 14.9C15.91 17.24 14.35 19.3 11.9 19.3Z" />
  </SvgBase>
);

/** Filled checkmark inside circle */
export const CheckCircle2Icon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    {...props}
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2Zm4.585 7.311a1 1 0 0 0-1.17-1.622Q11.82 10.62 9.976 13.362L8.707 12.093a1 1 0 0 0-1.414 1.414l2.2 2.2a1 1 0 0 0 1.578-.216q2.092-3.711 5.514-6.18Z"
    />
  </SvgBase>
);

/** Filled info/warning circle with lowercase "i" cutout */
export const WarningCircleIcon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    {...props}
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2Zm0 4.75a1.05 1.05 0 1 0 0 2.1 1.05 1.05 0 0 0 0-2.1Zm0 3.8a1.05 1.05 0 0 0-1.05 1.05v4.6a1.05 1.05 0 1 0 2.1 0v-4.6A1.05 1.05 0 0 0 12 10.55Z"
    />
  </SvgBase>
);

/** Filled rounded triangle with lowercase "i" cutout */
export const AlertTriangleIcon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    {...props}
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M9.37 4.2c1.17-2.03 4.09-2.03 5.26 0l7.14 12.37c1.17 2.03-.29 4.58-2.63 4.58H4.86c-2.34 0-3.8-2.55-2.63-4.58L9.37 4.2ZM12 8.35a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm0 3.6a1 1 0 0 0-1 1v4a1 1 0 1 0 2 0v-4a1 1 0 0 0-1-1Z"
    />
  </SvgBase>
);

/** 6-segment rounded dashed circle */
export const CircleDashed2Icon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M9.702 2.782A9.5 9.5 0 0 1 14.298 2.782" />
    <path d="M18.834 5.401A9.5 9.5 0 0 1 21.132 9.381" />
    <path d="M21.132 14.619A9.5 9.5 0 0 1 18.834 18.599" />
    <path d="M14.298 21.218A9.5 9.5 0 0 1 9.702 21.218" />
    <path d="M5.166 18.599A9.5 9.5 0 0 1 2.868 14.619" />
    <path d="M2.868 9.381A9.5 9.5 0 0 1 5.166 5.401" />
  </SvgBase>
);

/** Soft-cornered filled 5-point star */
export const StarFilledIcon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    {...props}
  >
    <path d="M11.154 3.247Q12 1.7 12.846 3.247L14.892 6.986Q15.527 8.146 16.827 8.391L21.014 9.181Q22.747 9.508 21.537 10.791L18.613 13.892Q17.706 14.854 17.874 16.166L18.417 20.393Q18.642 22.142 17.048 21.388L13.196 19.566Q12 19 10.804 19.566L6.952 21.388Q5.358 22.142 5.583 20.393L6.126 16.166Q6.294 14.854 5.387 13.892L2.463 10.791Q1.253 9.508 2.986 9.181L7.173 8.391Q8.473 8.146 9.108 6.986Z" />
  </SvgBase>
);

/** 3-element filled sparkles (chunky rounded 4-point star + top-right plus + bottom-left dot) */
export const SparklesIcon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    {...props}
  >
    <path d="M11 3.3C12 3.3 12.65 3.95 12.85 5.05C13.75 10 14 10.25 18.95 11.15C20.05 11.35 20.7 12 20.7 13C20.7 14 20.05 14.65 18.95 14.85C14 15.75 13.75 16 12.85 20.95C12.65 22.05 12 22.7 11 22.7C10 22.7 9.35 22.05 9.15 20.95C8.25 16 8 15.75 3.05 14.85C1.95 14.65 1.3 14 1.3 13C1.3 12 1.95 11.35 3.05 11.15C8 10.25 8.25 10 9.15 5.05C9.35 3.95 10 3.3 11 3.3Z" />
    <path d="M18.25 2.45a1.05 1.05 0 0 1 2.1 0v.8q0 .5.5.5h.8a1.05 1.05 0 0 1 0 2.1h-.8q-.5 0-.5.5v.8a1.05 1.05 0 0 1-2.1 0v-.8q0-.5-.5-.5h-.8a1.05 1.05 0 0 1 0-2.1h.8q.5 0 .5-.5Z" />
    <circle cx="3.4" cy="20.6" r="1.95" />
  </SvgBase>
);

/** Dual 4-point filled AI sparkles (top-right large + bottom-left small) */
export const AiSparklesIcon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    {...props}
  >
    <path d="M14.8 1.5C15.15 1.5 15.35 1.7 15.45 2.15C16.45 6.65 17.25 7.45 21.75 8.45C22.2 8.55 22.4 8.75 22.4 9.1C22.4 9.45 22.2 9.65 21.75 9.75C17.25 10.75 16.45 11.55 15.45 16.05C15.35 16.5 15.15 16.7 14.8 16.7C14.45 16.7 14.25 16.5 14.15 16.05C13.15 11.55 12.35 10.75 7.85 9.75C7.4 9.65 7.2 9.45 7.2 9.1C7.2 8.75 7.4 8.55 7.85 8.45C12.35 7.45 13.15 6.65 14.15 2.15C14.25 1.7 14.45 1.5 14.8 1.5Z" />
    <path d="M7 11.4C7.3 11.4 7.48 11.58 7.56 11.94C8.28 15.18 8.82 15.72 12.06 16.44C12.42 16.52 12.6 16.7 12.6 17C12.6 17.3 12.42 17.48 12.06 17.56C8.82 18.28 8.28 18.82 7.56 22.06C7.48 22.42 7.3 22.6 7 22.6C6.7 22.6 6.52 22.42 6.44 22.06C5.72 18.82 5.18 18.28 1.94 17.56C1.58 17.48 1.4 17.3 1.4 17C1.4 16.7 1.58 16.52 1.94 16.44C5.18 15.72 5.72 15.18 6.44 11.94C6.52 11.58 6.7 11.4 7 11.4Z" />
  </SvgBase>
);

/** 270-degree circular loading spinner arc */
export const Loader2Icon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M21.5 12A9.5 9.5 0 1 1 12 2.5" />
  </SvgBase>
);

/** Filled lightbulb with bottom stem slot and two base bars */
export const LightbulbIcon = (props: SvgIconProps) => (
  <SvgBase
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    {...props}
  >
    <path d="M11 16H7q-.4 0-.7-.29a8.25 8.25 0 1 1 11.4 0q-.3.29-.7.29h-4v-5a1 1 0 0 0-2 0v5Z" />
    <rect x="7.75" y="17.25" width="8.5" height="2" rx="1" />
    <rect x="9.25" y="20.5" width="5.5" height="2" rx="1" />
  </SvgBase>
);

export const Stroke = {
  ArrowDown: ArrowDownIcon,
  Check: Tick02Icon,
  ColorPicker: ColorPickerIcon,
  Copy: Copy01Icon,
};

export type IconColorGroup =
  | "money"
  | "business"
  | "insights"
  | "automate"
  | "books"
  | "ai"
  | "shell"
  | "action"
  | "status";

export const ICON_GROUP_CLASSES: Record<
  IconColorGroup,
  { text: string; bgSoft: string; label: string }
> = {
  money: {
    text: "text-chart-5",
    bgSoft: "bg-chart-5/12 text-chart-5",
    label: "Money (Green)",
  },
  business: {
    text: "text-chart-1",
    bgSoft: "bg-chart-1/12 text-chart-1",
    label: "Business (Blue)",
  },
  insights: {
    text: "text-chart-2",
    bgSoft: "bg-chart-2/12 text-chart-2",
    label: "Insights (Purple)",
  },
  automate: {
    text: "text-chart-4",
    bgSoft: "bg-chart-4/15 text-chart-4",
    label: "Automate (Amber)",
  },
  books: {
    text: "text-muted-foreground",
    bgSoft: "bg-tint text-foreground",
    label: "Books (Neutral)",
  },
  ai: {
    text: "text-ai",
    bgSoft: "bg-ai-surface text-ai",
    label: "Assistant (AI Purple)",
  },
  shell: {
    text: "text-muted-foreground",
    bgSoft: "bg-tint text-muted-foreground",
    label: "Shell & Footer",
  },
  action: {
    text: "text-foreground",
    bgSoft: "bg-tint text-foreground",
    label: "Actions & Files",
  },
  status: {
    text: "text-warning",
    bgSoft: "bg-warning/15 text-warning-foreground",
    label: "Status & Alerts",
  },
};

export interface ConceptIconEntry {
  id: string;
  concept: string;
  exportName: string;
  libraryIcon: string;
  group: IconColorGroup;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Component: React.ComponentType<any>;
}

export const CONCEPT_ICONS: ConceptIconEntry[] = [
  {
    id: "home",
    concept: "Home",
    exportName: "HomeIcon",
    libraryIcon: "Home09Icon",
    group: "business",
    Component: HomeIcon,
  },
  {
    id: "business-overview",
    concept: "Business overview",
    exportName: "GaugeIcon",
    libraryIcon: "CircleGaugeIcon",
    group: "insights",
    Component: GaugeIcon,
  },
  {
    id: "sales",
    concept: "Sales",
    exportName: "SalesIcon",
    libraryIcon: "Invoice01Icon",
    group: "money",
    Component: SalesIcon,
  },
  {
    id: "purchases",
    concept: "Purchases",
    exportName: "PurchasesIcon",
    libraryIcon: "ShoppingBag01Icon",
    group: "money",
    Component: PurchasesIcon,
  },
  {
    id: "money-in",
    concept: "Money in",
    exportName: "MoneyInIcon",
    libraryIcon: "MoneyReceive01Icon",
    group: "money",
    Component: MoneyInIcon,
  },
  {
    id: "money-out",
    concept: "Money out",
    exportName: "MoneyOutIcon",
    libraryIcon: "MoneySend01Icon",
    group: "money",
    Component: MoneyOutIcon,
  },
  {
    id: "banking",
    concept: "Banking",
    exportName: "LandmarkIcon",
    libraryIcon: "BankIcon",
    group: "money",
    Component: LandmarkIcon,
  },
  {
    id: "parties",
    concept: "Customers & Suppliers",
    exportName: "UsersIcon",
    libraryIcon: "UserMultiple02Icon",
    group: "business",
    Component: UsersIcon,
  },
  {
    id: "single-party",
    concept: "Single party",
    exportName: "UserIcon",
    libraryIcon: "User02Icon",
    group: "business",
    Component: UserIcon,
  },
  {
    id: "items",
    concept: "Items",
    exportName: "PackageIcon",
    libraryIcon: "Package01Icon",
    group: "business",
    Component: PackageIcon,
  },
  {
    id: "stock",
    concept: "Stock",
    exportName: "WarehouseIcon",
    libraryIcon: "WarehouseIcon",
    group: "business",
    Component: WarehouseIcon,
  },
  {
    id: "godowns",
    concept: "Godowns and stores",
    exportName: "StoreIcon",
    libraryIcon: "Store01Icon",
    group: "business",
    Component: StoreIcon,
  },
  {
    id: "reports",
    concept: "Reports",
    exportName: "BarChart3Icon",
    libraryIcon: "Analytics01Icon",
    group: "insights",
    Component: BarChart3Icon,
  },
  {
    id: "automations",
    concept: "Automations",
    exportName: "ZapIcon",
    libraryIcon: "FlashIcon",
    group: "automate",
    Component: ZapIcon,
  },
  {
    id: "all-entries",
    concept: "All entries",
    exportName: "BookOpenIcon",
    libraryIcon: "BookOpen01Icon",
    group: "books",
    Component: BookOpenIcon,
  },
  {
    id: "chart-of-accounts",
    concept: "Chart of accounts",
    exportName: "ListTreeIcon",
    libraryIcon: "ListTreeIcon",
    group: "books",
    Component: ListTreeIcon,
  },
  {
    id: "gst",
    concept: "GST and taxes",
    exportName: "TaxesIcon",
    libraryIcon: "TaxesIcon",
    group: "books",
    Component: TaxesIcon,
  },
  {
    id: "notifications",
    concept: "Notifications",
    exportName: "BellIcon",
    libraryIcon: "Bell",
    group: "shell",
    Component: BellIcon,
  },
  {
    id: "settings",
    concept: "Settings",
    exportName: "SettingsIcon",
    libraryIcon: "Settings",
    group: "shell",
    Component: SettingsIcon,
  },
  {
    id: "help",
    concept: "Help and support",
    exportName: "LifebuoyIcon",
    libraryIcon: "LifebuoyIcon",
    group: "shell",
    Component: LifebuoyIcon,
  },
  {
    id: "ask-ai",
    concept: "Ask AI",
    exportName: "SparklesIcon",
    libraryIcon: "SparklesIcon",
    group: "ai",
    Component: SparklesIcon,
  },
  {
    id: "import",
    concept: "Import data",
    exportName: "UploadIcon",
    libraryIcon: "Upload01Icon",
    group: "action",
    Component: UploadIcon,
  },
  {
    id: "export",
    concept: "Export data",
    exportName: "DownloadIcon",
    libraryIcon: "Download01Icon",
    group: "action",
    Component: DownloadIcon,
  },
  {
    id: "print",
    concept: "Print document",
    exportName: "PrinterIcon",
    libraryIcon: "PrinterIcon",
    group: "action",
    Component: PrinterIcon,
  },
  {
    id: "share",
    concept: "Share link",
    exportName: "ShareIcon",
    libraryIcon: "Share01Icon",
    group: "action",
    Component: ShareIcon,
  },
  {
    id: "send",
    concept: "Send message",
    exportName: "SendIcon",
    libraryIcon: "SentIcon",
    group: "action",
    Component: SendIcon,
  },
  {
    id: "warning",
    concept: "Warning alert",
    exportName: "TriangleAlertIcon",
    libraryIcon: "TriangleAlertIcon",
    group: "status",
    Component: TriangleAlertIcon,
  },
  {
    id: "approved",
    concept: "Approved status",
    exportName: "CheckCircle2Icon",
    libraryIcon: "CheckmarkCircle02Icon",
    group: "status",
    Component: CheckCircle2Icon,
  },
  {
    id: "info",
    concept: "Information notice",
    exportName: "InfoIcon",
    libraryIcon: "Info",
    group: "status",
    Component: InfoIcon,
  },
  {
    id: "repeat-entry",
    concept: "Repeat an entry",
    exportName: "RepeatIcon",
    libraryIcon: "RepeatIcon",
    group: "automate",
    Component: RepeatIcon,
  },
  {
    id: "reminder",
    concept: "Payment reminder",
    exportName: "AlarmClockIcon",
    libraryIcon: "AlarmClockIcon",
    group: "automate",
    Component: AlarmClockIcon,
  },
  {
    id: "profit-loss",
    concept: "Profit and loss",
    exportName: "TrendingUpIcon",
    libraryIcon: "TrendingUp",
    group: "insights",
    Component: TrendingUpIcon,
  },
  {
    id: "balance-sheet",
    concept: "Balance sheet",
    exportName: "ScaleIcon",
    libraryIcon: "Scale",
    group: "insights",
    Component: ScaleIcon,
  },
  {
    id: "cash-flow",
    concept: "Cash flow",
    exportName: "HistogramIcon",
    libraryIcon: "ChartHistogramIcon",
    group: "insights",
    Component: HistogramIcon,
  },
  {
    id: "activity",
    concept: "Activity log",
    exportName: "ActivityIcon",
    libraryIcon: "Activity",
    group: "books",
    Component: ActivityIcon,
  },
  {
    id: "company",
    concept: "Company profile",
    exportName: "BuildingIcon",
    libraryIcon: "Building06Icon",
    group: "books",
    Component: BuildingIcon,
  },
  {
    id: "tax-calc",
    concept: "Tax calculation",
    exportName: "CalculatorIcon",
    libraryIcon: "CalculatorIcon",
    group: "books",
    Component: CalculatorIcon,
  },
  {
    id: "e-invoice-qr",
    concept: "E-invoice QR",
    exportName: "QrCodeIcon",
    libraryIcon: "QrCode01Icon",
    group: "books",
    Component: QrCodeIcon,
  },
  {
    id: "delivery-challan",
    concept: "Delivery challan",
    exportName: "TruckIcon",
    libraryIcon: "DeliveryTruck01Icon",
    group: "business",
    Component: TruckIcon,
  },
  {
    id: "quotation",
    concept: "Quotation",
    exportName: "FileTextIcon",
    libraryIcon: "FileText",
    group: "money",
    Component: FileTextIcon,
  },
  {
    id: "sale-return",
    concept: "Sale return",
    exportName: "ReceiptIcon",
    libraryIcon: "Invoice02Icon",
    group: "money",
    Component: ReceiptIcon,
  },
  {
    id: "purchase-return",
    concept: "Purchase return",
    exportName: "ShoppingCartIcon",
    libraryIcon: "ShoppingCart02Icon",
    group: "money",
    Component: ShoppingCartIcon,
  },
  {
    id: "wallet",
    concept: "Cash and bank Wallet",
    exportName: "WalletIcon",
    libraryIcon: "Wallet",
    group: "money",
    Component: WalletIcon,
  },
  {
    id: "card-payment",
    concept: "Card payment",
    exportName: "CreditCardIcon",
    libraryIcon: "CreditCardIcon",
    group: "money",
    Component: CreditCardIcon,
  },
  {
    id: "rupee",
    concept: "Indian Rupee",
    exportName: "IndianRupeeIcon",
    libraryIcon: "RupeeIcon",
    group: "money",
    Component: IndianRupeeIcon,
  },
  {
    id: "discount",
    concept: "Discount offer",
    exportName: "TagIcon",
    libraryIcon: "DiscountTag01Icon",
    group: "money",
    Component: TagIcon,
  },
  {
    id: "pdf",
    concept: "PDF document",
    exportName: "PdfIcon",
    libraryIcon: "Pdf01Icon",
    group: "action",
    Component: PdfIcon,
  },
  {
    id: "excel",
    concept: "Excel spreadsheet",
    exportName: "SpreadsheetIcon",
    libraryIcon: "Xls01Icon",
    group: "action",
    Component: SpreadsheetIcon,
  },
  {
    id: "csv",
    concept: "CSV file",
    exportName: "CsvIcon",
    libraryIcon: "Csv01Icon",
    group: "action",
    Component: CsvIcon,
  },
  {
    id: "whatsapp",
    concept: "WhatsApp share",
    exportName: "WhatsappIcon",
    libraryIcon: "WhatsappIcon",
    group: "action",
    Component: WhatsappIcon,
  },
  {
    id: "email",
    concept: "Email message",
    exportName: "MailIcon",
    libraryIcon: "Mail01Icon",
    group: "action",
    Component: MailIcon,
  },
  {
    id: "phone",
    concept: "Phone call",
    exportName: "PhoneIcon",
    libraryIcon: "Call02Icon",
    group: "action",
    Component: PhoneIcon,
  },
  {
    id: "search",
    concept: "Search query",
    exportName: "SearchIcon",
    libraryIcon: "Search",
    group: "action",
    Component: SearchIcon,
  },
  {
    id: "filter",
    concept: "Filter list",
    exportName: "FilterIcon",
    libraryIcon: "Filter",
    group: "action",
    Component: FilterIcon,
  },
  {
    id: "sort",
    concept: "Sort rows",
    exportName: "SortIcon",
    libraryIcon: "SortByDown01Icon",
    group: "action",
    Component: SortIcon,
  },
  {
    id: "columns",
    concept: "Table columns",
    exportName: "ColumnsIcon",
    libraryIcon: "ColumnInsertIcon",
    group: "action",
    Component: ColumnsIcon,
  },
  {
    id: "calendar",
    concept: "Date calendar",
    exportName: "CalendarIcon",
    libraryIcon: "Calendar",
    group: "action",
    Component: CalendarIcon,
  },
  {
    id: "clock",
    concept: "Time history",
    exportName: "ClockIcon",
    libraryIcon: "Clock",
    group: "action",
    Component: ClockIcon,
  },
  {
    id: "star",
    concept: "Star favourite",
    exportName: "StarIcon",
    libraryIcon: "Star",
    group: "action",
    Component: StarIcon,
  },
  {
    id: "pin",
    concept: "Pin item",
    exportName: "PinIcon",
    libraryIcon: "Pin",
    group: "action",
    Component: PinIcon,
  },
  {
    id: "unpin",
    concept: "Unpin item",
    exportName: "UnpinIcon",
    libraryIcon: "PinOffIcon",
    group: "action",
    Component: UnpinIcon,
  },
  {
    id: "edit",
    concept: "Edit record",
    exportName: "EditIcon",
    libraryIcon: "Edit01Icon",
    group: "action",
    Component: EditIcon,
  },
  {
    id: "delete",
    concept: "Delete record",
    exportName: "TrashIcon",
    libraryIcon: "Delete02Icon",
    group: "action",
    Component: TrashIcon,
  },
  {
    id: "copy",
    concept: "Copy value",
    exportName: "CopyIcon",
    libraryIcon: "Copy",
    group: "action",
    Component: CopyIcon,
  },
  {
    id: "quick-start",
    concept: "Quick start",
    exportName: "RocketIcon",
    libraryIcon: "StartUp02Icon",
    group: "action",
    Component: RocketIcon,
  },
];

export const ENTITY_ICONS = {
  home: HomeIcon,
  dashboard: GaugeIcon,
  salesInvoice: SalesIcon,
  salesOrder: ShoppingCartIcon,
  deliveryNote: TruckIcon,
  creditNote: ReceiptIcon,
  purchaseBill: PurchasesIcon,
  purchaseOrder: ClipboardIcon,
  goodsReceiptGrn: DeliveryBoxIcon,
  debitNote: ReceiptIcon,
  paymentReceived: MoneyInIcon,
  paymentMade: MoneyOutIcon,
  settleBills: RepeatIcon,
  banking: LandmarkIcon,
  parties: UsersIcon,
  items: PackageIcon,
  stockGodown: WarehouseIcon,
  reports: BarChart3Icon,
  billwiseAgeing: ClockIcon,
  aiAssistant: SparklesIcon,
  automation: ZapIcon,
  allTransactions: BookOpenIcon,
  chartOfAccounts: ListTreeIcon,
  gstTax: TaxesIcon,
  importData: UploadIcon,
  costAllocation: ArrowUpDownIcon,
  settings: SettingsIcon,
  booksSettings: BookOpenIcon,
  themeSettings: PaletteIcon,
} as const;

export const ACTION_ICONS = {
  view: EyeIcon,
  confirm: CheckIcon,
  warning: TriangleAlertIcon,
  search: SearchIcon,
  searchAi: SearchAIIcon,
  create: PlusIcon,
  edit: EditIcon,
  delete: TrashIcon,
  print: PrinterIcon,
  download: DownloadIcon,
  upload: UploadIcon,
  share: ShareIcon,
  pin: PinIcon,
  unpin: UnpinIcon,
  dragHandle: GripVerticalIcon,
} as const;

export const NAV_ICONS = {
  home: HomeIcon,
  sales: SalesIcon,
  purchases: PurchasesIcon,
  banking: LandmarkIcon,
  parties: UsersIcon,
  items: PackageIcon,
  stock: WarehouseIcon,
  inventory: WarehouseIcon,
  reports: BarChart3Icon,
  automation: ZapIcon,
  dashboard: GaugeIcon,
  entries: BookOpenIcon,
  accounts: ListTreeIcon,
  gst: TaxesIcon,
  imports: UploadIcon,
  activity: ActivityIcon,
  settings: SettingsIcon,
  building: BuildingIcon,
  books: BookOpenIcon,
  printer: PrinterIcon,
  message: MessageSquareIcon,
  users: UsersIcon,
  wallet: WalletIcon,
  download: DownloadIcon,
  sparkles: SparklesIcon,
  sliders: SlidersIcon,
  code: TerminalIcon,
  plus: PlusIcon,
  bell: BellIcon,
  briefcase: BuildingIcon,
  "file-text": FileTextIcon,
  package: PackageIcon,
  receipt: ReceiptIcon,
  "credit-card": CreditCardIcon,
  "arrow-left-right": ArrowUpDownIcon,
  moon: PaletteIcon,
  "panel-left": PanelLeftIcon,
  "money-in": MoneyInIcon,
  "money-out": MoneyOutIcon,
  bill: ShoppingCartIcon,
  store: StoreIcon,
  clipboard: ClipboardIcon,
  truck: TruckIcon,
  table: TableIcon,
  "delivery-box": DeliveryBoxIcon,
  repeat: RepeatIcon,
  clock: ClockIcon,
  tag: TagIcon,
  user: UserIcon,
  cart: ShoppingCartIcon,
  calculator: CalculatorIcon,
  undo: UndoIcon,
  boxes: BoxesIcon,
} as const;
