import { useEffect, useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ExternalLink, FileText, Search, Sparkles, UserCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ALL_NAV_ITEMS } from '@/layouts/navigation';
import { apiFetch } from '@/services/api';
import { useAppStore } from '@/stores/useAppStore';

interface GlobalSearchResponse {
  data: {
    invoices: Array<{
      id: string;
      external_order_id: string;
      customer_name: string;
      customer_phone: string;
      customer_gstin: string | null;
      voucher_type: string;
      sheet_mode: string;
      total_order_amount: number;
      vehicle_no: string | null;
      invoice_url: string | null;
    }>;
    customers: Array<{ id: string; name: string; phone: string; company_name: string | null }>;
    leads: Array<{ id: string; title: string; contact_name: string; contact_phone: string; stage: string }>;
  };
}

export function CommandPalette() {
  const { commandPaletteOpen, setCommandPaletteOpen } = useAppStore();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);

  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedQuery],
    queryFn: () =>
      apiFetch<GlobalSearchResponse>(`/search?q=${encodeURIComponent(debouncedQuery)}`),
    enabled: commandPaletteOpen && debouncedQuery.length >= 2,
    staleTime: 10_000,
  });

  const filteredNav = ALL_NAV_ITEMS.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  const invoices = searchQuery.data?.data?.invoices ?? [];
  const customers = searchQuery.data?.data?.customers ?? [];
  const leads = searchQuery.data?.data?.leads ?? [];

  const handleSelect = (path: string) => {
    setCommandPaletteOpen(false);
    setQuery('');
    navigate(path);
  };

  return (
    <Dialog.Root open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]" />
        <Dialog.Content
          aria-label="Global Search and Command Palette"
          className="fixed left-1/2 top-[12%] z-50 w-[94vw] max-w-xl -translate-x-1/2 rounded-lg border border-[var(--color-border)] bg-surface shadow-2xl"
        >
          <div className="flex items-center gap-2 border-b border-[var(--color-border)] px-3.5 py-2.5">
            <Search className="h-4 w-4 text-stoneMuted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search invoices, phone, GSTIN, vehicle #, BOE #, Form 29, or page..."
              className="w-full bg-transparent text-sm text-charcoal placeholder:text-stoneMuted focus:outline-none"
            />
            <kbd className="rounded border border-[var(--color-border)] px-1.5 py-0.5 text-[10px] font-medium text-stoneMuted">
              ESC
            </kbd>
          </div>
          <div className="max-h-96 overflow-y-auto p-2 space-y-3">
            {invoices.length > 0 && (
              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                  Calcy Invoices &amp; Sheets ({invoices.length})
                </div>
                {invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs hover:bg-ivory"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelect('/accounts/daily-invoices')}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-walnut" />
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-charcoal">
                          {inv.external_order_id} • {inv.customer_name}
                        </div>
                        <div className="truncate text-[11px] text-stoneMuted">
                          {inv.customer_phone}
                          {inv.customer_gstin ? ` • GST: ${inv.customer_gstin}` : ''}
                          {inv.vehicle_no ? ` • Veh: ${inv.vehicle_no}` : ''}
                        </div>
                      </div>
                    </button>
                    <div className="ml-2 flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-charcoal tabular-nums">
                        {formatINR(inv.total_order_amount)}
                      </span>
                      {inv.invoice_url && (
                        <a
                          href={inv.invoice_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="rounded p-1 text-walnut hover:bg-walnut/10"
                          title="Open in Calcy"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {customers.length > 0 && (
              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                  Customers ({customers.length})
                </div>
                {customers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelect('/accounts/ledger')}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs hover:bg-ivory"
                  >
                    <span className="flex items-center gap-2.5">
                      <UserCheck className="h-4 w-4 text-moss" />
                      <span className="font-medium text-charcoal">{c.name}</span>
                      <span className="text-[11px] text-stoneMuted">{c.phone}</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-stoneMuted" />
                  </button>
                ))}
              </div>
            )}

            {leads.length > 0 && (
              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                  Leads ({leads.length})
                </div>
                {leads.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => handleSelect('/leads')}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs hover:bg-ivory"
                  >
                    <span className="flex items-center gap-2.5">
                      <Sparkles className="h-4 w-4 text-sandstone" />
                      <span className="font-medium text-charcoal">{l.title}</span>
                      <span className="text-[11px] text-stoneMuted">{l.contact_name}</span>
                    </span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-stoneMuted">
                      {l.stage}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {filteredNav.length > 0 && (
              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stoneMuted">
                  Modules
                </div>
                {filteredNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.path}
                      onClick={() => handleSelect(item.path)}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm text-charcoal transition-colors hover:bg-ivory"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-walnut" />
                        <span>{item.label}</span>
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-stoneMuted" />
                    </button>
                  );
                })}
              </div>
            )}

            {filteredNav.length === 0 &&
              invoices.length === 0 &&
              customers.length === 0 &&
              leads.length === 0 && (
                <div className="py-6 text-center text-xs text-stoneMuted">
                  {searchQuery.isFetching ? 'Searching...' : 'No matching records or modules found.'}
                </div>
              )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
