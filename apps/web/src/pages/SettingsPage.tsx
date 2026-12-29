import { ROLE_LABELS, SYSTEM_ROLES } from '@hindustan-erp/shared';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface SettingsResponse {
  data: {
    company_name: string;
    tagline: string;
    financial_year_start_month: number;
    default_round_log_method: string;
    default_length_unit: string;
    overtime_multiplier: number;
    standard_shift_hours: number;
    allow_negative_stock: boolean;
  };
}

export function SettingsPage({ tab = 'general' }: { tab?: 'general' | 'roles' }) {
  const settingsQuery = useQuery({
    queryKey: ['organization-settings'],
    queryFn: () => apiFetch<SettingsResponse>('/organization/settings'),
    retry: false,
    enabled: tab === 'general',
  });

  if (tab === 'roles') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Roles & Granular Permissions
          </h1>
          <p className="text-sm text-stoneMuted">
            12 enterprise roles enforced by Express RBAC middleware and Supabase Row Level Security.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SYSTEM_ROLES.map((role) => (
            <div
              key={role}
              className="rounded-lg border border-[var(--color-border)] bg-surface p-4 shadow-sm"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-walnut" />
                <h2 className="text-sm font-semibold text-charcoal">{ROLE_LABELS[role]}</h2>
              </div>
              <p className="mt-1 text-xs text-stoneMuted">
                Role code: <code>{role}</code>
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                {['View', 'Create', 'Edit', 'Archive', 'Approve', 'Export', 'Manage'].map((a) => (
                  <span
                    key={a}
                    className="rounded bg-ivory px-2 py-0.5 font-medium text-charcoal"
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const s = settingsQuery.data?.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
          Organization Settings
        </h1>
        <p className="text-sm text-stoneMuted">
          Global configuration for Hindustan Saw Mill (Mysuru, Est. 1971).
        </p>
      </div>

      {settingsQuery.isLoading && (
        <div className="h-48 animate-pulse rounded-lg border border-[var(--color-border)] bg-surface" />
      )}

      {settingsQuery.isError && (
        <div className="rounded-lg border border-sandstone bg-surface p-5 text-xs text-stoneMuted">
          Connect Supabase and sign in with an authorized account to view and update live
          organization settings.
        </div>
      )}

      {s && (
        <div className="grid grid-cols-1 gap-4 rounded-lg border border-[var(--color-border)] bg-surface p-6 sm:grid-cols-2">
          <div>
            <div className="text-xs text-stoneMuted">Company Name</div>
            <div className="mt-0.5 text-sm font-semibold text-charcoal">{s.company_name}</div>
          </div>
          <div>
            <div className="text-xs text-stoneMuted">Default Round-Log Formula</div>
            <div className="mt-0.5 text-sm font-semibold text-charcoal">
              {s.default_round_log_method}
            </div>
          </div>
          <div>
            <div className="text-xs text-stoneMuted">Financial Year Start Month</div>
            <div className="mt-0.5 text-sm font-semibold text-charcoal">
              Month {s.financial_year_start_month} (April)
            </div>
          </div>
          <div>
            <div className="text-xs text-stoneMuted">Negative Stock Policy</div>
            <div className="mt-0.5 text-sm font-semibold text-moss">
              {s.allow_negative_stock ? 'Allowed' : 'Strictly Prohibited'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
