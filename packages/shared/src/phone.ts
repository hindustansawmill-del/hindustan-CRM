/**
 * Normalizes a phone number into a canonical comparison key.
 * Strips formatting characters and uses the last 10 digits for Indian/mobile numbers
 * so "+91 98450 55443", "09845055443", and "9845055443" match the same customer.
 */
export function normalizePhoneKey(raw: string | null | undefined): string {
  const digits = String(raw ?? '').replace(/[^0-9]/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  if (digits.length > 0) return digits;
  return String(raw ?? '').trim().toLowerCase();
}
