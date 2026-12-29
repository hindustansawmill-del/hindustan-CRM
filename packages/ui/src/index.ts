import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export const DESIGN_TOKENS = {
  colors: {
    primaryDark: '#211D19',
    walnut: '#745039',
    sandstone: '#C4A477',
    ivory: '#F6F3ED',
    surface: '#FFFFFF',
    success: '#49775A',
    muted: '#78716C',
    error: '#DC2626',
  },
  typography: {
    sans: '"Inter", "Geist", system-ui, -apple-system, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
} as const;

export function formatINR(amount: number | string | null | undefined): string {
  const num = typeof amount === 'string' ? Number(amount) : (amount ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatCFT(volume: number | string | null | undefined): string {
  const num = typeof volume === 'string' ? Number(volume) : (volume ?? 0);
  if (!Number.isFinite(num)) return '0.00 CFT';
  return `${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)} CFT`;
}
