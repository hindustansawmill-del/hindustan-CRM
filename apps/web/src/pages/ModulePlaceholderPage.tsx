import { Hammer } from 'lucide-react';

export function ModulePlaceholderPage({
  title,
  phase,
  description,
}: {
  title: string;
  phase: number;
  description: string;
}) {
  return (
    <div className="flex min-h-[55vh] items-center justify-center">
      <div className="max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-walnut">
          <Hammer className="h-6 w-6" />
        </div>
        <span className="inline-block rounded bg-ivory px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-walnut">
          Scheduled for Phase {phase}
        </span>
        <h1 className="mt-3 text-lg font-semibold text-charcoal">{title}</h1>
        <p className="mt-2 text-xs leading-relaxed text-stoneMuted">{description}</p>
      </div>
    </div>
  );
}
