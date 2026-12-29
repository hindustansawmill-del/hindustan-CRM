import {
  ArrowLeftRight,
  BookOpen,
  Boxes,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Cog,
  CreditCard,
  FileSpreadsheet,
  HandCoins,
  LayoutDashboard,
  ListOrdered,
  MessageCircle,
  PhoneCall,
  Receipt,
  Settings,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  phase: number;
}

export interface NavCategory {
  title: string;
  items: NavItem[];
}

export const NAV_CATEGORIES: NavCategory[] = [
  {
    title: 'Overview',
    items: [
      { label: 'Executive Dashboard', path: '/', icon: LayoutDashboard, phase: 1 },
      { label: 'Tasks', path: '/tasks', icon: ClipboardList, phase: 1 },
    ],
  },
  {
    title: 'Accounts (Tally)',
    items: [
      { label: 'Daily Invoices', path: '/accounts/daily-invoices', icon: FileSpreadsheet, phase: 4 },
      { label: 'Ledger (Customer Profiles)', path: '/accounts/ledger', icon: BookOpen, phase: 4 },
      { label: 'Follow-up', path: '/accounts/followups', icon: PhoneCall, phase: 4 },
      { label: 'Cash / Cashbook', path: '/accounts/cashbook', icon: Wallet, phase: 4 },
      { label: 'Daybook', path: '/accounts/daybook', icon: CalendarClock, phase: 4 },
      { label: 'Transactions', path: '/accounts/transactions', icon: ArrowLeftRight, phase: 4 },
    ],
  },
  {
    title: 'Controls & Comm',
    items: [
      { label: 'Salesperson Collections', path: '/crm/collections', icon: HandCoins, phase: 4 },
      { label: 'Credit Limits & Approvals', path: '/credit', icon: CreditCard, phase: 4 },
      { label: 'Payout Bills (Owner Approval)', path: '/bills', icon: Receipt, phase: 5 },
      { label: 'WhatsApp & Marketing', path: '/whatsapp', icon: MessageCircle, phase: 4 },
    ],
  },
  {
    title: 'Operations',
    items: [
      { label: 'Inventory & Stock', path: '/goods', icon: Boxes, phase: 2 },
      { label: 'Order Priority Queue', path: '/priority', icon: ListOrdered, phase: 2 },
      { label: 'Completed Priorities', path: '/priority/completed', icon: CheckSquare, phase: 2 },
    ],
  },
  {
    title: 'Admin',
    items: [
      { label: 'Organization Settings', path: '/settings', icon: Settings, phase: 1 },
      { label: 'Roles & Permissions', path: '/settings/roles', icon: Cog, phase: 1 },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_CATEGORIES.flatMap((c) => c.items);
