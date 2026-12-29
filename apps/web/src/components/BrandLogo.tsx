import { cn } from '@hindustan-erp/ui';

export function BrandLogo({
  collapsed = false,
  className,
}: {
  collapsed?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-3 select-none', className)}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#594F4F] via-[#547980] to-[#45ADA8] text-white shadow-sm">
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <circle cx="16" cy="16" r="11" stroke="currentColor" strokeWidth="2" />
          <circle cx="16" cy="16" r="7" stroke="#E5FCC2" strokeWidth="1.5" strokeDasharray="3 2" />
          <circle cx="16" cy="16" r="2.5" fill="#E5FCC2" />
          <path d="M16 2V6M16 26V30M2 16H6M26 16H30" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      {!collapsed && (
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold tracking-tight text-charcoal">
            Hindustan Saw Mill
          </span>
          <span className="text-[11px] font-medium tracking-wide text-stoneMuted">
            MYSURU • EST. 1971
          </span>
        </div>
      )}
    </div>
  );
}
