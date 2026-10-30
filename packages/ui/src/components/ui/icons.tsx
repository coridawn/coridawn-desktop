/**
 * Indisoftpro icon wrapper (ADR-006):
 *  - Stroke icons  → Hugeicons  (@hugeicons/react + @hugeicons/core-free-icons, Stroke Rounded style)
 *  - Filled / duotone → Phosphor (@phosphor-icons/react, fill/duotone weights)
 *
 * All icons must be imported from @indisoftpro/ui/components/ui/icons.
 * Direct imports from @hugeicons/* or @phosphor-icons/* are prohibited by lint rule.
 *
 * Usage:
 *   import { BarChart3Icon, ChevronDownIcon } from "@indisoftpro/ui/components/ui/icons";
 *   <BarChart3Icon className="..." />
 *   <ChevronDownIcon className="..." />
 *
 * Icons use HugeiconsIcon wrapper which accepts data from @hugeicons/core-free-icons.
 * Stroke width is set to 1.5 (standard) to match 14px text density from UI spec.
 */

"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import * as Phosphor from "@phosphor-icons/react";

// Hugeicons icon data (from @hugeicons/core-free-icons)
import {
  Activity,
  ArrowRight,
  Analytics01Icon as BarChart,
  Bell,
  BookOpen,
  Bold,
  Boxes,
  Building06Icon as Building,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDoubleCloseIcon as ChevronsUpDown,
  Circle,
  Clock,
  Copy,
  Copy01Icon as Copy01IconData,
  FileText,
  Filter,
  CircleGaugeIcon as CircleGauge,
  Heart,
  Home09Icon as Home,
  Info,
  Italic,
  Landmark,
  LayoutGrid,
  Link,
  Lock,
  LogOut,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Notification,
  PanelLeft,
  Pin,
  Plus,
  Refresh01Icon as RefreshCw,
  StartUp02Icon as Rocket,
  Scale,
  Search,
  Settings,
  ShoppingCart02Icon as ShoppingCart,
  ShoppingBag,
  Star,
  Table,
  TerminalIcon as Terminal,
  CheckIcon as Check,
  Tick02Icon as Tick02IconData,
  TrendingUp,
  TriangleAlertIcon as TriangleAlertData,
  Underline,
  User02Icon as User,
  UserMultiple02Icon as Users,
  View,
  ViewOffSlashIcon as ViewOffSlashData,
  Wallet,
  X,
  ArrowUpDownIcon as ArrowUpDown,
  AttachmentIcon as Paperclip,
  CalculatorIcon as Calculator,
  ClipboardIcon as Clipboard,
  ColumnInsertIcon as Columns,
  Delete02Icon as Trash,
  Download01Icon as Download,
  Edit01Icon as Edit,
  EyeIcon as Eye,
  Package01Icon as Package,
  PinOffIcon as PinOff,
  RedoIcon as Redo,
  RupeeIcon as Rupee,
  SquareArrowUpRightIcon as ExternalLink,
  UndoIcon as Undo,
} from "@hugeicons/core-free-icons";

// Icon wrapper for Hugeicons icons
function HugeIcon({
  icon,
  size = 20,
  className = "",
  ...props
}: {
  icon: typeof Activity;
  size?: number;
  className?: string;
  [key: string]: unknown;
}) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      strokeWidth={1.5}
      className={className}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      {...(props as any)}
    />
  );
}

// Re-export icons as React components
export const ActivityIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Activity} {...props} />
);
export const ArrowRightIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowRight} {...props} />
);
export const BarChart3Icon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={BarChart} {...props} />
);
export const BellIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Bell} {...props} />
);
export const BookOpenIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={BookOpen} {...props} />
);
export const BoldIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Bold} {...props} />
);
export const BoxesIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Boxes} {...props} />
);
export const BuildingIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Building} {...props} />
);
export const CalendarIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Calendar} {...props} />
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
export const ChevronsUpDownIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon
    icon={ChevronsUpDown}
    style={{ transform: "rotate(90deg)" }}
    {...props}
  />
);
export const CircleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Circle} {...props} />
);
export const ClockIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Clock} {...props} />
);
export const CopyIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Copy} {...props} />
);
export const Copy01Icon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Copy01IconData} {...props} />
);
export const FileTextIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={FileText} {...props} />
);
export const FilterIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Filter} {...props} />
);
export const GaugeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={CircleGauge} {...props} />
);
export const HeartIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Heart} {...props} />
);
export const HomeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Home} {...props} />
);
export const InfoIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Info} {...props} />
);
export const ItalicIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Italic} {...props} />
);
export const LandmarkIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Landmark} {...props} />
);
export const LayoutGridIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={LayoutGrid} {...props} />
);
export const LinkIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Link} {...props} />
);
export const LockIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Lock} {...props} />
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
  <HugeIcon icon={PanelLeft} {...props} />
);
export const PinIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Pin} {...props} />
);
export const PlusIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Plus} {...props} />
);
export const RefreshCwIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={RefreshCw} {...props} />
);
export const RocketIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Rocket} {...props} />
);
export const ScaleIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Scale} {...props} />
);
export const SearchIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Search} {...props} />
);
export const SettingsIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Settings} {...props} />
);
export const ShoppingCartIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ShoppingCart} {...props} />
);
export const ReceiptIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ShoppingBag} {...props} />
);
export const StarIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Star} {...props} />
);
export const CheckIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Check} {...props} />
);
export const TableIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Table} {...props} />
);
export const TerminalIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Terminal} {...props} />
);
export const Tick02Icon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Tick02IconData} {...props} />
);
export const TrendingUpIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TrendingUp} {...props} />
);
export const TriangleAlertIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={TriangleAlertData} {...props} />
);
export const UnderlineIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Underline} {...props} />
);
export const UserIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={User} {...props} />
);
export const UsersIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Users} {...props} />
);
export const ViewIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={View} {...props} />
);
export const ViewOffSlashIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ViewOffSlashData} {...props} />
);
export const WalletIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Wallet} {...props} />
);
export const XIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={X} {...props} />
);

export const ArrowUpDownIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ArrowUpDown} {...props} />
);
export const CalculatorIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Calculator} {...props} />
);
export const PasteIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Clipboard} {...props} />
);
export const ColumnsIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Columns} {...props} />
);
export const TrashIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Trash} {...props} />
);
export const DownloadIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Download} {...props} />
);
export const EditIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Edit} {...props} />
);
export const EyeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Eye} {...props} />
);
export const PackageIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Package} {...props} />
);
export const UnpinIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={PinOff} {...props} />
);
export const RedoIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Redo} {...props} />
);
export const IndianRupeeIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Rupee} {...props} />
);
export const ExternalLinkIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={ExternalLink} {...props} />
);
export const UndoIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Undo} {...props} />
);
export const PaperclipIcon = (props: React.SVGAttributes<SVGElement>) => (
  <HugeIcon icon={Paperclip} {...props} />
);

// Phosphor icons for filled/duotone styles (used sparingly)
export const CheckCircle2Icon = Phosphor.SealCheckIcon;
export const SparklesIcon = Phosphor.SparkleIcon;
export const Loader2Icon = Phosphor.SpinnerIcon;
export const AlertTriangleIcon = Phosphor.WarningIcon;
export { PasteIcon as ClipboardIcon };
