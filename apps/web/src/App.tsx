import React, { Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { AppShell } from '@/layouts/AppShell';
import { LoginPage } from '@/pages/LoginPage';

const DashboardPage = React.lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const TasksBoardPage = React.lazy(() =>
  import('@/pages/TasksBoardPage').then((m) => ({ default: m.TasksBoardPage }))
);
const DailyInvoicesPage = React.lazy(() =>
  import('@/pages/DailyInvoicesPage').then((m) => ({ default: m.DailyInvoicesPage }))
);
const LedgerPage = React.lazy(() =>
  import('@/pages/LedgerPage').then((m) => ({ default: m.LedgerPage }))
);
const PartyProfilePage = React.lazy(() =>
  import('@/pages/PartyProfilePage').then((m) => ({ default: m.PartyProfilePage }))
);
const InvoiceDetailPage = React.lazy(() =>
  import('@/pages/InvoiceDetailPage').then((m) => ({ default: m.InvoiceDetailPage }))
);
const FollowUpPage = React.lazy(() =>
  import('@/pages/FollowUpPage').then((m) => ({ default: m.FollowUpPage }))
);
const CashbookPage = React.lazy(() =>
  import('@/pages/CashbookPage').then((m) => ({ default: m.CashbookPage }))
);
const DaybookPage = React.lazy(() =>
  import('@/pages/DaybookPage').then((m) => ({ default: m.DaybookPage }))
);
const TransactionsPage = React.lazy(() =>
  import('@/pages/TransactionsPage').then((m) => ({ default: m.TransactionsPage }))
);
const SettingsPage = React.lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const SalespersonCollectionsPage = React.lazy(() =>
  import('@/pages/SalespersonCollectionsPage').then((m) => ({
    default: m.SalespersonCollectionsPage,
  }))
);
const BillApprovalsPage = React.lazy(() =>
  import('@/pages/BillApprovalsPage').then((m) => ({ default: m.BillApprovalsPage }))
);
const CreditControlPage = React.lazy(() =>
  import('@/pages/CreditControlPage').then((m) => ({ default: m.CreditControlPage }))
);
const WhatsAppCenterPage = React.lazy(() =>
  import('@/pages/WhatsAppCenterPage').then((m) => ({ default: m.WhatsAppCenterPage }))
);
const GoodsAndStockRequestsPage = React.lazy(() =>
  import('@/pages/GoodsAndStockRequestsPage').then((m) => ({
    default: m.GoodsAndStockRequestsPage,
  }))
);
const OrderPriorityPage = React.lazy(() =>
  import('@/pages/OrderPriorityPage').then((m) => ({
    default: m.OrderPriorityPage,
  }))
);
const CompletedPriorityPage = React.lazy(() =>
  import('@/pages/CompletedPriorityPage').then((m) => ({
    default: m.CompletedPriorityPage,
  }))
);
const PublicEnquiryPage = React.lazy(() =>
  import('@/pages/PublicEnquiryPage').then((m) => ({ default: m.PublicEnquiryPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, configured } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-ivory text-sm text-stoneMuted">
        Verifying session...
      </div>
    );
  }

  if (configured && !user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function PageFallback() {
  return (
    <div className="space-y-4">
      <div className="h-8 w-56 animate-pulse rounded bg-surface" />
      <div className="h-64 animate-pulse rounded-lg border border-[var(--color-border)] bg-surface" />
    </div>
  );
}

function RoleIndexRoute() {
  const { roles, rolesLoading } = useAuth();
  if (rolesLoading) return <PageFallback />;

  const isGeneralManagerOnly =
    roles.includes('general_manager') &&
    !roles.includes('owner') &&
    !roles.includes('super_admin');

  if (isGeneralManagerOnly) {
    return <Navigate to="/goods" replace />;
  }
  return <DashboardPage />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/enquiry" element={<PublicEnquiryPage />} />
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<RoleIndexRoute />} />
                <Route path="tasks" element={<TasksBoardPage />} />

                {/* Accounts (Tally-style) */}
                <Route path="accounts/daily-invoices" element={<DailyInvoicesPage />} />
                <Route path="accounts/ledger" element={<LedgerPage />} />
                <Route path="accounts/ledger/:partyKey" element={<PartyProfilePage />} />
                <Route path="accounts/invoices/:invoiceId" element={<InvoiceDetailPage />} />
                <Route path="accounts/followups" element={<FollowUpPage />} />
                <Route path="accounts/cashbook" element={<CashbookPage />} />
                <Route path="accounts/daybook" element={<DaybookPage />} />
                <Route path="accounts/transactions" element={<TransactionsPage />} />

                {/* Redirect legacy Customer 360° URL to Ledger */}
                <Route path="customers/360" element={<Navigate to="/accounts/ledger" replace />} />

                {/* Operations */}
                <Route path="goods" element={<GoodsAndStockRequestsPage />} />
                <Route path="priority" element={<OrderPriorityPage />} />
                <Route path="priority/completed" element={<CompletedPriorityPage />} />

                {/* Controls & Comm */}
                <Route path="crm/collections" element={<SalespersonCollectionsPage />} />
                <Route path="credit" element={<CreditControlPage />} />
                <Route path="bills" element={<BillApprovalsPage />} />
                <Route path="whatsapp" element={<WhatsAppCenterPage />} />

                {/* Admin */}
                <Route path="settings" element={<SettingsPage tab="general" />} />
                <Route path="settings/roles" element={<SettingsPage tab="roles" />} />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
