import { cn } from '@hindustan-erp/ui';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/BrandLogo';
import { CommandPalette } from '@/components/CommandPalette';
import { useAuth } from '@/hooks/useAuth';
import { ALL_NAV_ITEMS, NAV_CATEGORIES } from '@/layouts/navigation';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export function AppShell() {
  const {
    sidebarCollapsed,
    mobileMenuOpen,
    selectedBranchId,
    theme,
    toggleSidebar,
    setMobileMenuOpen,
    setCommandPaletteOpen,
    setSelectedBranchId,
    toggleTheme,
  } = useAppStore();
  const { user, roles, rolesLoading, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();

  const taskBadgeQuery = useQuery({
    queryKey: ['tasks-badge'],
    queryFn: () =>
      apiFetch<{ data: { pendingCount: number; overdueCount: number; reviewCount: number } }>(
        '/tasks/badge-count'
      ),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
  const pendingTaskCount = taskBadgeQuery.data?.data?.pendingCount ?? 0;
  const overdueTaskCount = taskBadgeQuery.data?.data?.overdueCount ?? 0;

  const branchesQuery = useQuery({
    queryKey: ['branches'],
    queryFn: () => apiFetch<{ data: BranchOption[] }>('/organization/branches'),
    staleTime: 5 * 60_000,
  });

  const branchOptions = [
    { id: 'all', label: 'All Branches' },
    ...(branchesQuery.data?.data ?? []).map((b) => ({
      id: b.id,
      label: `${b.code} • ${b.name}`,
    })),
  ];

  // Role-based sidebar filtering — hide unwanted links per role, keep Tasks in ALL roles!
  const isOwnerOrAdmin = roles.includes('owner') || roles.includes('super_admin');
  const isAccountant = roles.includes('accountant');
  const isGeneralManager = roles.includes('general_manager');
  const isSales = roles.includes('sales_executive');

  const allowedPaths = (() => {
    if (rolesLoading) return new Set<string>(); // render clean skeleton while loading
    if (isOwnerOrAdmin) return null; // full access ONLY for verified Owner / Super Admin
    const set = new Set<string>(['/tasks']);
    if (isAccountant) {
      set.add('/');
      set.add('/accounts/daily-invoices');
      set.add('/accounts/ledger');
      set.add('/accounts/followups');
      set.add('/accounts/cashbook');
      set.add('/accounts/daybook');
      set.add('/accounts/transactions');
      set.add('/crm/collections');
      set.add('/credit');
      set.add('/bills');
    }
    if (isGeneralManager) {
      set.add('/accounts/daily-invoices');
      set.add('/accounts/ledger');
      set.add('/goods');
      set.add('/priority');
      set.add('/priority/completed');
    }
    if (isSales) {
      set.add('/accounts/daily-invoices');
      set.add('/accounts/ledger');
      set.add('/accounts/followups');
      set.add('/crm/collections');
    }
    if (!isAccountant && !isGeneralManager && !isSales) {
      set.add('/');
    }
    return set;
  })();

  const visibleCategories = allowedPaths
    ? NAV_CATEGORIES.map((cat) => ({
        ...cat,
        items: cat.items.filter((item) => allowedPaths.has(item.path)),
      })).filter((cat) => cat.items.length > 0)
    : NAV_CATEGORIES;

  const currentNav = ALL_NAV_ITEMS.find((i) => i.path === location.pathname);

  const sidebarContent = (collapsed: boolean) => (
    <div className="flex h-full flex-col border-r border-white/10 bg-[#27282C]/80 backdrop-blur-2xl backdrop-saturate-150">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 px-3.5">
        <BrandLogo collapsed={collapsed} />
        <button
          onClick={toggleSidebar}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden rounded-lg p-1.5 text-stoneMuted transition-colors hover:bg-white/10 hover:text-charcoal lg:inline-flex"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Primary">
        {rolesLoading ? (
          <div className="space-y-2 px-1">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-8 animate-pulse rounded-lg bg-white/10" />
            ))}
          </div>
        ) : (
        visibleCategories.map((category) => (
          <div key={category.title}>
            {!collapsed && (
              <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted/80">
                {category.title}
              </div>
            )}
            <ul className="space-y-1">
              {category.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      onClick={() => setMobileMenuOpen(false)}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-all',
                          isActive
                            ? 'border border-white/20 bg-gradient-to-r from-[#594F4F] to-[#45ADA8] text-white shadow-[0_4px_16px_rgba(0,0,0,0.35)] backdrop-blur-md'
                            : 'text-charcoal/80 hover:bg-white/10 hover:text-[#E5FCC2]',
                          collapsed && 'justify-center px-2'
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && (
                        <>
                          <span className="truncate flex-1">{item.label}</span>
                          {item.path === '/tasks' && pendingTaskCount > 0 && (
                            <span
                              className={cn(
                                'ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                                overdueTaskCount > 0
                                  ? 'bg-crimson text-white'
                                  : 'bg-walnut text-white'
                              )}
                            >
                              {pendingTaskCount}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
        )}
      </nav>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-transparent text-charcoal">
      <CommandPalette />

      {/* Desktop Collapsible Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: sidebarCollapsed ? 68 : 256 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: 'easeInOut' }}
        className="hidden shrink-0 lg:block"
      >
        {sidebarContent(sidebarCollapsed)}
      </motion.aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw]">
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3.5 rounded-md p-1 text-stoneMuted hover:bg-ivory"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent(false)}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#27282C]/80 px-4 backdrop-blur-2xl backdrop-saturate-150 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md p-1.5 text-stoneMuted hover:bg-ivory lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
              <span className="hidden text-stoneMuted sm:inline">Hindustan Saw Mill</span>
              <span className="hidden text-stoneMuted sm:inline">/</span>
              <span className="font-semibold text-charcoal">
                {currentNav?.label ?? 'Workspace'}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search Trigger */}
            <button
              onClick={() => setCommandPaletteOpen(true)}
              className="flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-ivory/70 px-3 py-1.5 text-xs text-stoneMuted transition-colors hover:border-sandstone hover:text-charcoal"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Search modules or records...</span>
              <kbd className="hidden rounded border border-[var(--color-border)] bg-surface px-1.5 py-0.5 text-[10px] font-medium sm:inline">
                Ctrl K
              </kbd>
            </button>

            {/* Branch Selector */}
            <div className="hidden items-center gap-1.5 rounded-md border border-[var(--color-border)] bg-ivory/70 px-2.5 py-1.5 text-xs md:flex">
              <Building2 className="h-3.5 w-3.5 text-walnut" />
              <select
                aria-label="Select branch"
                value={selectedBranchId ?? 'all'}
                onChange={(e) =>
                  setSelectedBranchId(e.target.value === 'all' ? null : e.target.value)
                }
                className="bg-transparent font-medium text-charcoal focus:outline-none"
              >
                {branchOptions.map((b) => (
                  <option key={b.id} value={b.id} className="bg-surface text-charcoal">
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              aria-label="Toggle light and dark theme"
              className="rounded-md border border-[var(--color-border)] p-2 text-stoneMuted hover:bg-ivory hover:text-charcoal"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {/* Live Task Notifications Bell */}
            <button
              type="button"
              onClick={() => navigate('/tasks')}
              aria-label={`Tasks notifications (${pendingTaskCount} pending)`}
              title={
                pendingTaskCount > 0
                  ? `${pendingTaskCount} open task${pendingTaskCount === 1 ? '' : 's'}${overdueTaskCount > 0 ? ` (${overdueTaskCount} overdue)` : ''}`
                  : 'Tasks'
              }
              className="relative rounded-md border border-[var(--color-border)] p-2 text-stoneMuted hover:bg-ivory hover:text-charcoal"
            >
              <Bell className="h-4 w-4" />
              {pendingTaskCount > 0 && (
                <span
                  className={cn(
                    'absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white tabular-nums',
                    overdueTaskCount > 0 ? 'bg-crimson' : 'bg-moss'
                  )}
                >
                  {pendingTaskCount > 99 ? '99+' : pendingTaskCount}
                </span>
              )}
            </button>

            {/* User Profile Menu */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  aria-label="User menu"
                  className="flex items-center gap-2 rounded-md border border-[var(--color-border)] px-2.5 py-1.5 text-xs font-medium text-charcoal hover:bg-ivory"
                >
                  <User className="h-3.5 w-3.5 text-walnut" />
                  <span className="hidden max-w-[120px] truncate sm:inline">
                    {user?.email ?? 'Operator'}
                  </span>
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 w-48 rounded-md border border-[var(--color-border)] bg-surface p-1 shadow-lg"
                >
                  <div className="border-b border-[var(--color-border)] px-2.5 py-2 text-xs text-stoneMuted">
                    Signed in as
                    <div className="truncate font-medium text-charcoal">
                      {user?.email ?? 'Demo Session'}
                    </div>
                  </div>
                  <DropdownMenu.Item
                    onSelect={() => signOut()}
                    className="mt-1 flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-xs font-medium text-crimson outline-none hover:bg-ivory"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
