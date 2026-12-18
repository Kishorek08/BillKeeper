import * as Crypto from 'expo-crypto';

/**
 * Formats integer paise using Indian numbering system (en-IN), e.g. 12500000 -> "₹1,25,000".
 * Shows decimals only when paise is not a whole rupee, unless `alwaysShowDecimals` is true.
 */
export function formatINR(
  paise: number | null | undefined,
  options?: { alwaysShowDecimals?: boolean }
): string {
  if (paise === null || paise === undefined || Number.isNaN(paise)) {
    return '₹0';
  }
  const rupees = paise / 100;
  const hasFraction = Math.abs(Math.round(paise) % 100) !== 0;
  const showDecimals = options?.alwaysShowDecimals ?? hasFraction;

  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    }).format(rupees);
  } catch {
    // Fallback Indian grouping if Intl en-IN is unavailable in a minimal JS engine
    const sign = rupees < 0 ? '-' : '';
    const abs = Math.abs(rupees);
    const fixed = showDecimals ? abs.toFixed(2) : Math.round(abs).toString();
    const [intPart = '0', decPart] = fixed.split('.');
    const lastThree = intPart.slice(-3);
    const otherDigits = intPart.slice(0, -3);
    const grouped =
      otherDigits !== ''
        ? `${otherDigits.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}`
        : lastThree;
    return `${sign}₹${grouped}${decPart !== undefined ? `.${decPart}` : ''}`;
  }
}

export function rupeesToPaise(value: string | number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Math.round(value * 100);
  }
  const cleaned = value.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

export function paiseToRupeesString(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise) || paise <= 0) {
    return '';
  }
  const rupees = paise / 100;
  return paise % 100 === 0 ? String(Math.round(rupees)) : rupees.toFixed(2);
}

/**
 * Formats YYYY-MM-DD calendar date into DD/MM/YYYY.
 */
export function formatDateIN(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (match) {
    const [, yyyy, mm, dd] = match;
    return `${dd}/${mm}/${yyyy}`;
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '—';
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTimeIN(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = formatDateIN(
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  );
  const hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 || 12;
  return `${datePart}, ${h12}:${minutes} ${ampm}`;
}

/**
 * Returns local calendar date string YYYY-MM-DD for a Date object (defaults to today).
 */
export function getTodayCalendarDate(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Parses DD/MM/YYYY or YYYY-MM-DD into YYYY-MM-DD, returning null if invalid.
 */
export function normalizeToCalendarDate(input: string): string | null {
  const trimmed = input.trim();
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    return validateCalendarParts(y, m, d);
  }
  const dmyMatch = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    return validateCalendarParts(y, m, d);
  }
  return null;
}

export function validateCalendarParts(year: number, month: number, day: number): string | null {
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function generateId(): string {
  return Crypto.randomUUID();
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
