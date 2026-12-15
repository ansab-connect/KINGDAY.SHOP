import {
  BarChart3,
  BookOpenCheck,
  Calculator,
  Globe,
  FileSpreadsheet,
  HandCoins,
  HardHat,
  Inbox,
  Percent,
  Receipt,
  Route,
  Ruler,
  Scale,
  Store,
  ClipboardList,
  Wallet,
  Bike,
  Bot,
  BrainCircuit,
  Coins,
  Filter,
  GraduationCap,
  KanbanSquare,
  LayoutTemplate,
  MessageCircle,
  BellRing,
  Plug,
  ScrollText,
  ShoppingCart,
  Workflow,
  Contact as ContactIcon,
  Camera,
  Cog,
  Crown,
  ShieldCheck,
  SlidersHorizontal,
  Boxes,
  FileText,
  FolderTree,
  History,
  IdCard,
  IndianRupee,
  Info,
  Phone,
  ListTodo,
  LockKeyhole,
  Wrench,
  KeyRound,
  Megaphone,
  LayoutDashboard,
  Package,
  ReceiptText,
  Settings,
  Building2,
  DatabaseBackup,
  Activity,
  Database as DatabaseIcon,
  ShoppingBag,
  Tag,
  TicketPercent,
  Sparkles,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import { allows, type Module, type Permissions } from "@/features/auth/permissions";

export type AdminNavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Phase in which the module becomes fully functional. */
  phase?: number;
  /** Permission module that must allow "view". Pages and actions enforce the same server-side. */
  module: Module;
  /** Only Super Admins see this item. */
  superAdminOnly?: boolean;
};

export type AdminNavGroup = { label: string; items: AdminNavItem[] };

const baseNav: AdminNavGroup[] = [
  {
    label: "Main",
    items: [{ title: "Overview", href: "/admin", icon: LayoutDashboard, module: "overview" }],
  },
  {
    label: "Super Admin",
    items: [
      { title: "Control Centre", href: "/super-admin", icon: Crown, module: "users", superAdminOnly: true },
      { title: "Admin Accounts", href: "/super-admin/admins", icon: ShieldCheck, module: "users", superAdminOnly: true },
      { title: "Permissions", href: "/super-admin/permissions", icon: KeyRound, module: "users", superAdminOnly: true },
      { title: "System Settings", href: "/super-admin/settings", icon: SlidersHorizontal, module: "settings", superAdminOnly: true },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { title: "Products", href: "/admin/products", icon: Package, module: "products", phase: 5 },
      { title: "Categories", href: "/admin/categories", icon: FolderTree, module: "categories", phase: 5 },
      { title: "Bicycles", href: "/admin/bicycles", icon: Bike, module: "categories" },
      { title: "Brands", href: "/admin/brands", icon: Tag, module: "brands", phase: 5 },
      { title: "Warranties", href: "/admin/warranties", icon: ShieldCheck, module: "products" },
      { title: "Inventory", href: "/admin/inventory", icon: Boxes, module: "inventory", phase: 6 },
    ],
  },
  {
    label: "Sales & Billing",
    items: [
      { title: "Orders", href: "/admin/orders", icon: ShoppingBag, module: "orders", phase: 9 },
      // Sale bill / Purchase ask first: GST or Estimate.
      { title: "Sale Bill", href: "/admin/sale-bills", icon: ReceiptText, module: "orders" },
      { title: "Purchase", href: "/admin/purchase-bills", icon: ClipboardList, module: "purchases" },
      { title: "All Purchases", href: "/admin/purchases", icon: ClipboardList, module: "purchases" },
      { title: "Customers", href: "/admin/customers", icon: Users, module: "customers", phase: 7 },
      { title: "Party Accounts", href: "/admin/parties", icon: BookOpenCheck, module: "accounts" },
      { title: "Banks & Cash", href: "/admin/accounts/banks", icon: Wallet, module: "accounts" },
      { title: "Coupons", href: "/admin/coupons", icon: TicketPercent, module: "coupons" },
      { title: "Affiliates", href: "/admin/affiliates", icon: HandCoins, module: "coupons" },
      { title: "Promotions", href: "/admin/promotions", icon: Megaphone, module: "customers" },
    ],
  },
  {
    // GST books: everything billed with GST (MOTHERBITS TECHNOLOGIES LLP).
    label: "GST",
    items: [
      { title: "GST Stock", href: "/admin/purchases/gst-stock", icon: Package, module: "purchases" },
      { title: "GST Purchase Register", href: "/admin/accounts/gst-purchases", icon: BookOpenCheck, module: "accounts" },
      { title: "GST Expenses", href: "/admin/expenses?type=gst", icon: Wallet, module: "expenses" },
      { title: "GST Returns", href: "/admin/accounts/gst", icon: FileSpreadsheet, module: "accounts" },
    ],
  },
  {
    // Estimation books: estimate bills only, never in GST reports.
    label: "Estimation",
    items: [
      { title: "Estimation Sales", href: "/admin/accounts/estimate-sales", icon: Calculator, module: "orders" },
      { title: "Estimation Expenses", href: "/admin/expenses?type=estimate", icon: Wallet, module: "expenses" },
    ],
  },
  {
    label: "Website",
    items: [
      { title: "About Us", href: "/admin/website/about", icon: Info, module: "cms" },
      { title: "Contact Settings", href: "/admin/website/contact", icon: Phone, module: "cms" },
      { title: "Policies", href: "/admin/website/policies", icon: FileText, module: "cms" },
      { title: "Top Bar Messages", href: "/admin/announcements", icon: Megaphone, module: "cms" },
      { title: "Royal Moments", href: "/admin/instagram", icon: Camera, module: "cms" },
      { title: "Little Kings & Queens", href: "/admin/little-royals", icon: Crown, module: "cms" },
      { title: "Season & Theme", href: "/admin/themes", icon: Sparkles, module: "cms" },
    ],
  },
  {
    // One BEST FIT section (bookings → work orders → invoices). Other BEST FIT pages stay
    // reachable from links on these pages (settings tabs, booking page); nothing was deleted.
    label: "BEST FIT Service",
    items: [
      { title: "Service Bookings", href: "/admin/service", icon: Wrench, module: "service" },
      { title: "Unassigned Services", href: "/admin/best-fit", icon: Inbox, module: "best_fit" },
      { title: "Work Orders", href: "/admin/best-fit/work-orders", icon: ClipboardList, module: "best_fit" },
      { title: "Technicians", href: "/admin/best-fit/technicians", icon: HardHat, module: "best_fit" },
      { title: "Route Planning", href: "/admin/best-fit/routes", icon: Route, module: "best_fit" },
      { title: "Service Invoices", href: "/admin/service/invoices", icon: ReceiptText, module: "service" },
      { title: "Inspection Pre-Invoices", href: "/admin/service/pre-invoices", icon: FileText, module: "service" },
      { title: "Spare Parts", href: "/admin/spare-parts", icon: Cog, module: "spare_parts" },
      { title: "Nearby Service Centre", href: "/admin/service/centres", icon: Store, module: "service" },
      { title: "Website Statistics", href: "/admin/best-fit/website-stats", icon: Globe, module: "best_fit" },
      { title: "Inspection Charges (km)", href: "/admin/service/slabs", icon: Ruler, module: "best_fit" },
      { title: "Service Settings", href: "/admin/service/catalog", icon: SlidersHorizontal, module: "service" },
      { title: "Technician Pay Settings", href: "/admin/best-fit/commissions", icon: Percent, module: "best_fit" },
      { title: "Technician Invoices", href: "/admin/best-fit/technician-invoices", icon: FileText, module: "accounts" },
    ],
  },
  {
    label: "Team",
    items: [
      { title: "Staff Management", href: "/admin/staff", icon: IdCard, module: "staff" },
      { title: "Task Management", href: "/admin/tasks", icon: ListTodo, module: "staff" },
      { title: "Salary & Payroll", href: "/admin/payroll", icon: IndianRupee, module: "payroll" },
    ],
  },
  {
    label: "Accounts",
    items: [
      { title: "Accounts Dashboard", href: "/admin/accounts", icon: LayoutDashboard, module: "accounts" },
      { title: "Travel Settlement", href: "/admin/accounts/settlement", icon: HandCoins, module: "accounts" },
      { title: "Technician Payments", href: "/admin/accounts/technician-payments", icon: HandCoins, module: "accounts" },
      { title: "Reclaim Invoices", href: "/admin/accounts/reclaims", icon: Receipt, module: "accounts" },
      { title: "Payment History", href: "/admin/accounts/payments", icon: History, module: "accounts" },
      { title: "All Expenses", href: "/admin/expenses", icon: Wallet, module: "expenses" },
      { title: "Profit & Loss", href: "/admin/accounts/profit-loss", icon: Scale, module: "accounts" },
    ],
  },
  {
    // AI WhatsApp sales system (migration 0059). Every page checks the "whatsapp" permission.
    label: "AI Management",
    items: [
      { title: "AI Overview", href: "/admin/ai-management", icon: Bot, module: "whatsapp" },
      { title: "WhatsApp Inbox", href: "/admin/ai-management/inbox", icon: MessageCircle, module: "whatsapp" },
      { title: "AI Agent Settings", href: "/admin/ai-management/agent", icon: BrainCircuit, module: "whatsapp" },
      { title: "AI Training Center", href: "/admin/ai-management/training", icon: GraduationCap, module: "whatsapp" },
      { title: "WhatsApp Orders", href: "/admin/ai-management/orders", icon: ShoppingCart, module: "whatsapp" },
      { title: "Product Intelligence", href: "/admin/ai-management/products", icon: Package, module: "whatsapp" },
      { title: "Message Templates", href: "/admin/ai-management/templates", icon: LayoutTemplate, module: "whatsapp" },
      { title: "Customer CRM", href: "/admin/ai-management/crm", icon: ContactIcon, module: "whatsapp" },
      { title: "Lead Management", href: "/admin/ai-management/leads", icon: KanbanSquare, module: "whatsapp" },
      { title: "Sales Funnel", href: "/admin/ai-management/funnel", icon: Filter, module: "whatsapp" },
      { title: "Main Number Alerts", href: "/admin/ai-management/notifications", icon: BellRing, module: "whatsapp" },
      { title: "Automation Center", href: "/admin/ai-management/automations", icon: Workflow, module: "whatsapp" },
      { title: "Abandoned Cart", href: "/admin/ai-management/abandoned-cart", icon: ShoppingCart, module: "whatsapp" },
      { title: "AI Staff", href: "/admin/ai-management/staff", icon: Users, module: "whatsapp" },
      { title: "AI Analytics", href: "/admin/ai-management/analytics", icon: BarChart3, module: "whatsapp" },
      { title: "Token Usage", href: "/admin/ai-management/usage", icon: Coins, module: "whatsapp" },
      { title: "API Settings", href: "/admin/ai-management/api", icon: Plug, module: "whatsapp", superAdminOnly: true },
      { title: "System Logs", href: "/admin/ai-management/logs", icon: ScrollText, module: "whatsapp" },
    ],
  },
  {
    label: "Insights",
    items: [
      { title: "Analytics", href: "/admin/analytics", icon: BarChart3, module: "analytics", phase: 10 },
      { title: "AI Analyst", href: "/admin/ai", icon: Bot, module: "analytics" },
      { title: "Reports", href: "/admin/reports", icon: FileText, module: "reports", phase: 10 },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Users & Roles", href: "/admin/users", icon: UserCog, module: "users" },
      { title: "Password Resets", href: "/admin/password-resets", icon: LockKeyhole, module: "password_resets" },
      { title: "Audit Logs", href: "/admin/audit-log", icon: History, module: "audit" },
      { title: "Company Details", href: "/admin/settings/company", icon: Building2, module: "settings", superAdminOnly: true },
      { title: "Backup", href: "/admin/settings/backup", icon: DatabaseBackup, module: "settings", superAdminOnly: true },
      { title: "System Health", href: "/admin/settings/health", icon: Activity, module: "settings", superAdminOnly: true },
      { title: "Data", href: "/admin/settings/data", icon: DatabaseIcon, module: "settings", superAdminOnly: true },
      { title: "Settings", href: "/admin/settings", icon: Settings, phase: 4, module: "settings" },
    ],
  },
];

/** Fewer, bigger menu sections (related groups shown together). */
const MERGE: Record<string, string> = {
  "Super Admin": "Admin & System", System: "Admin & System",
  Accounts: "Accounts & GST", GST: "Accounts & GST", Estimation: "Accounts & GST",
  Team: "Team & Reports", Insights: "Team & Reports",
};
/** Sections hidden from the menu (pages and data stay; remove the label here to show it again). */
export const HIDDEN_GROUPS = new Set(["AI Management"]);
export const adminNav: AdminNavGroup[] = baseNav.filter((g) => !HIDDEN_GROUPS.has(g.label)).reduce<AdminNavGroup[]>((out, g) => {
  const label = MERGE[g.label] ?? g.label;
  const hit = out.find((x) => x.label === label);
  if (hit) hit.items.push(...g.items);
  else out.push({ label, items: [...g.items] });
  return out;
}, []);

/** Nav filtered to what the user may open. `null` = local preview (everything). */
export function navFor(permissions: Permissions | null, isSuperAdmin = false): AdminNavGroup[] {
  return adminNav
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => permissions === null || ((!i.superAdminOnly || isSuperAdmin) && allows(permissions, i.module, "view"))),
    }))
    .filter((g) => g.items.length > 0);
}

export const adminNavFlat = adminNav.flatMap((g) => g.items);
