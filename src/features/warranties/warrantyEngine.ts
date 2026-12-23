import {
  Product,
  Warranty,
  WarrantyDurationUnit,
  WarrantyStatus,
} from '@/types/models';
import { getTodayCalendarDate } from '@/utils/formatters';

export interface CalendarDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export interface WarrantyEvaluation {
  status: WarrantyStatus;
  expiryDate: string | null;
  expiryDateTimeLabel: string | null;
  remainingDays: number | null;
  remainingMonths: number | null;
  totalDays: number | null;
  progressRatio: number; // 0 to 1 elapsed
  remainingLabel: string;
  remainingCompactLabel: string;
  statusLabel: string;
}

export interface ReturnEvaluation {
  hasReturnWindow: boolean;
  deadlineDate: string | null;
  remainingDays: number | null;
  isExpired: boolean;
  isDueSoon: boolean;
  label: string;
}

export function parseCalendarDate(dateStr: string | null | undefined): CalendarDateParts | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatCalendarParts(parts: CalendarDateParts): string {
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  const days = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return days[month - 1] ?? 30;
}

/**
 * Adds calendar days to a YYYY-MM-DD date string using UTC calendar semantics.
 */
export function addCalendarDays(dateStr: string, daysToAdd: number): string | null {
  const parts = parseCalendarDate(dateStr);
  if (!parts) return null;
  const utc = Date.UTC(parts.year, parts.month - 1, parts.day + Math.trunc(daysToAdd));
  const d = new Date(utc);
  return formatCalendarParts({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  });
}

/**
 * Adds calendar months, clamping month-end dates cleanly (e.g. Jan 31 + 1 month -> Feb 28/29).
 */
export function addCalendarMonths(dateStr: string, monthsToAdd: number): string | null {
  const parts = parseCalendarDate(dateStr);
  if (!parts) return null;
  const totalMonths = parts.year * 12 + (parts.month - 1) + Math.trunc(monthsToAdd);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const targetDay = Math.min(parts.day, maxDay);
  return formatCalendarParts({ year: targetYear, month: targetMonth, day: targetDay });
}

/**
 * Adds calendar years, clamping Feb 29 -> Feb 28 on non-leap years.
 */
export function addCalendarYears(dateStr: string, yearsToAdd: number): string | null {
  return addCalendarMonths(dateStr, Math.trunc(yearsToAdd) * 12);
}

/**
 * Exact signed calendar-day difference: targetDate - baseDate.
 * Positive means targetDate is in the future; 0 means same day; negative means past.
 */
export function diffCalendarDays(baseDateStr: string, targetDateStr: string): number | null {
  const base = parseCalendarDate(baseDateStr);
  const target = parseCalendarDate(targetDateStr);
  if (!base || !target) return null;
  const msBase = Date.UTC(base.year, base.month - 1, base.day);
  const msTarget = Date.UTC(target.year, target.month - 1, target.day);
  return Math.round((msTarget - msBase) / 86_400_000);
}

/**
 * Splits a calendar span into whole calendar months plus remaining days
 * (e.g., 2026-12-23 -> 2027-09-23 = { months: 9, days: 0 }).
 */
export function diffCalendarMonthsAndDays(
  fromDateStr: string,
  toDateStr: string
): { months: number; days: number } {
  let months = 0;
  while (months < 1200) {
    const nextAnchor = addCalendarMonths(fromDateStr, months + 1);
    if (!nextAnchor) break;
    const cmp = diffCalendarDays(toDateStr, nextAnchor) ?? 0;
    if (cmp <= 0) {
      months += 1;
    } else {
      break;
    }
  }
  const anchor = addCalendarMonths(fromDateStr, months) ?? fromDateStr;
  const days = Math.max(0, diffCalendarDays(anchor, toDateStr) ?? 0);
  return { months, days };
}

function formatExpiryDateTimeLabel(expiryDate: string): string {
  const parts = parseCalendarDate(expiryDate);
  if (!parts) return expiryDate;
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}, 11:59 PM`;
}

function formatTodayTimeLeftLabel(now = new Date()): string {
  const minsToday = now.getHours() * 60 + now.getMinutes();
  const minsLeft = Math.max(0, 24 * 60 - 1 - minsToday);
  const hours = Math.floor(minsLeft / 60);
  const mins = minsLeft % 60;
  if (hours > 0) return `Expires today (${hours}h ${mins}m left)`;
  return `Expires today (${mins}m left)`;
}

export function calculateDurationExpiry(
  startDate: string,
  value: number,
  unit: WarrantyDurationUnit
): string | null {
  if (unit === 'none' || unit === 'lifetime' || value <= 0) return null;
  if (unit === 'days') return addCalendarDays(startDate, value);
  if (unit === 'months') return addCalendarMonths(startDate, value);
  if (unit === 'years') return addCalendarYears(startDate, value);
  return null;
}

export function computeWarrantyExpiry(purchaseDate: string, warranty: Warranty): string | null {
  if (warranty.type === 'custom') {
    return parseCalendarDate(warranty.customExpiryDate) ? warranty.customExpiryDate! : null;
  }
  if (warranty.durationUnit === 'lifetime' || warranty.durationUnit === 'none') {
    return null;
  }
  const baseExpiry = calculateDurationExpiry(
    purchaseDate,
    warranty.durationValue,
    warranty.durationUnit
  );
  if (!baseExpiry) return null;

  if (
    warranty.extendedDurationValue &&
    warranty.extendedDurationValue > 0 &&
    warranty.extendedDurationUnit &&
    warranty.extendedDurationUnit !== 'none'
  ) {
    if (warranty.extendedDurationUnit === 'lifetime') return null;
    const ext = calculateDurationExpiry(
      baseExpiry,
      warranty.extendedDurationValue,
      warranty.extendedDurationUnit
    );
    return ext ?? baseExpiry;
  }
  return baseExpiry;
}

export function evaluateWarranty(
  purchaseDate: string,
  warranty: Warranty,
  referenceDate: string = getTodayCalendarDate(),
  expiringSoonThresholdDays = 30
): WarrantyEvaluation {
  if (
    warranty.durationUnit === 'lifetime' ||
    warranty.extendedDurationUnit === 'lifetime'
  ) {
    return {
      status: 'lifetime',
      expiryDate: null,
      expiryDateTimeLabel: null,
      remainingDays: null,
      remainingMonths: null,
      totalDays: null,
      progressRatio: 0,
      remainingLabel: 'Lifetime coverage',
      remainingCompactLabel: 'Lifetime',
      statusLabel: 'Lifetime',
    };
  }

  if (
    warranty.type !== 'custom' &&
    (warranty.durationUnit === 'none' || warranty.durationValue <= 0)
  ) {
    return {
      status: 'none',
      expiryDate: null,
      expiryDateTimeLabel: null,
      remainingDays: null,
      remainingMonths: null,
      totalDays: null,
      progressRatio: 0,
      remainingLabel: 'No warranty',
      remainingCompactLabel: 'None',
      statusLabel: 'No warranty',
    };
  }

  const expiryDate = warranty.computedExpiryDate ?? computeWarrantyExpiry(purchaseDate, warranty);
  if (!expiryDate) {
    return {
      status: 'none',
      expiryDate: null,
      expiryDateTimeLabel: null,
      remainingDays: null,
      remainingMonths: null,
      totalDays: null,
      progressRatio: 0,
      remainingLabel: 'No warranty',
      remainingCompactLabel: 'None',
      statusLabel: 'No warranty',
    };
  }

  const expiryDateTimeLabel = formatExpiryDateTimeLabel(expiryDate);
  const remainingDays = diffCalendarDays(referenceDate, expiryDate) ?? 0;
  const totalDaysRaw = diffCalendarDays(purchaseDate, expiryDate) ?? 0;
  const totalDays = Math.max(1, totalDaysRaw);
  const elapsedDays = Math.max(0, totalDays - Math.max(0, remainingDays));
  const progressRatio = Math.min(1, Math.max(0, elapsedDays / totalDays));

  if (remainingDays < 0) {
    const ago = Math.abs(remainingDays);
    const { months: pastMonths } = diffCalendarMonthsAndDays(expiryDate, referenceDate);
    const expiredText =
      pastMonths >= 1
        ? `Expired ${pastMonths} ${pastMonths === 1 ? 'month' : 'months'} ago`
        : `Expired ${ago} ${ago === 1 ? 'day' : 'days'} ago`;
    return {
      status: 'expired',
      expiryDate,
      expiryDateTimeLabel,
      remainingDays,
      remainingMonths: 0,
      totalDays,
      progressRatio: 1,
      remainingLabel: expiredText,
      remainingCompactLabel: 'Expired',
      statusLabel: 'Expired',
    };
  }

  if (remainingDays === 0) {
    return {
      status: 'expiring_soon',
      expiryDate,
      expiryDateTimeLabel,
      remainingDays: 0,
      remainingMonths: 0,
      totalDays,
      progressRatio: 1,
      remainingLabel: formatTodayTimeLeftLabel(),
      remainingCompactLabel: 'Today',
      statusLabel: 'Expiring soon',
    };
  }

  const isExpiringSoon = remainingDays <= expiringSoonThresholdDays;
  const { months, days } = diffCalendarMonthsAndDays(referenceDate, expiryDate);

  let remainingLabel = `${remainingDays} ${remainingDays === 1 ? 'day' : 'days'} left`;
  let remainingCompactLabel = `${remainingDays}d`;

  if (months >= 1) {
    const mPart = `${months} ${months === 1 ? 'month' : 'months'}`;
    if (days > 0) {
      const dPart = `${days} ${days === 1 ? 'day' : 'days'}`;
      remainingLabel = `${mPart}, ${dPart} left`;
      remainingCompactLabel = `${months}m ${days}d`;
    } else {
      remainingLabel = `${mPart} left`;
      remainingCompactLabel = `${months} ${months === 1 ? 'mo' : 'mos'}`;
    }
  }

  return {
    status: isExpiringSoon ? 'expiring_soon' : 'active',
    expiryDate,
    expiryDateTimeLabel,
    remainingDays,
    remainingMonths: months,
    totalDays,
    progressRatio,
    remainingLabel,
    remainingCompactLabel,
    statusLabel: isExpiringSoon ? 'Expiring soon' : 'Active',
  };
}

export function computeReturnDeadline(
  purchaseDate: string,
  returnWindowDays?: number
): string | null {
  if (!returnWindowDays || returnWindowDays <= 0) return null;
  return addCalendarDays(purchaseDate, returnWindowDays);
}

export function evaluateReturnWindow(
  purchaseDate: string,
  returnWindowDays?: number,
  referenceDate: string = getTodayCalendarDate()
): ReturnEvaluation {
  const deadlineDate = computeReturnDeadline(purchaseDate, returnWindowDays);
  if (!deadlineDate) {
    return {
      hasReturnWindow: false,
      deadlineDate: null,
      remainingDays: null,
      isExpired: false,
      isDueSoon: false,
      label: 'No return window',
    };
  }
  const remainingDays = diffCalendarDays(referenceDate, deadlineDate) ?? 0;
  if (remainingDays < 0) {
    return {
      hasReturnWindow: true,
      deadlineDate,
      remainingDays,
      isExpired: true,
      isDueSoon: false,
      label: `Return closed ${Math.abs(remainingDays)}d ago`,
    };
  }
  if (remainingDays === 0) {
    return {
      hasReturnWindow: true,
      deadlineDate,
      remainingDays: 0,
      isExpired: false,
      isDueSoon: true,
      label: 'Return closes today',
    };
  }
  return {
    hasReturnWindow: true,
    deadlineDate,
    remainingDays,
    isExpired: false,
    isDueSoon: remainingDays <= 3,
    label: `${remainingDays} ${remainingDays === 1 ? 'day' : 'days'} left to return`,
  };
}

export function formatWarrantyDurationSummary(warranty: Warranty): string {
  if (warranty.durationUnit === 'lifetime') return 'Lifetime';
  if (warranty.type === 'custom') return 'Custom expiry';
  if (warranty.durationUnit === 'none' || warranty.durationValue <= 0) return 'No warranty';

  const base = `${warranty.durationValue} ${
    warranty.durationValue === 1
      ? warranty.durationUnit.replace(/s$/, '')
      : warranty.durationUnit
  }`;
  if (
    warranty.extendedDurationValue &&
    warranty.extendedDurationValue > 0 &&
    warranty.extendedDurationUnit &&
    warranty.extendedDurationUnit !== 'none'
  ) {
    const ext =
      warranty.extendedDurationUnit === 'lifetime'
        ? 'Lifetime'
        : `${warranty.extendedDurationValue} ${warranty.extendedDurationUnit}`;
    return `${base} + ${ext} ext.`;
  }
  return base;
}

export function getBestProductWarrantyStatus(
  products: Product[],
  referenceDate: string = getTodayCalendarDate(),
  expiringSoonThresholdDays = 30
): WarrantyEvaluation {
  if (products.length === 0) {
    return {
      status: 'none',
      expiryDate: null,
      expiryDateTimeLabel: null,
      remainingDays: null,
      remainingMonths: null,
      totalDays: null,
      progressRatio: 0,
      remainingLabel: 'No warranty',
      remainingCompactLabel: 'None',
      statusLabel: 'No warranty',
    };
  }
  const evals = products.map((p) =>
    evaluateWarranty(p.purchaseDate, p.warranty, referenceDate, expiringSoonThresholdDays)
  );
  // Priority for bill-level badge: expiring_soon > active > lifetime > expired > none
  const priority: Record<WarrantyStatus, number> = {
    expiring_soon: 5,
    active: 4,
    lifetime: 3,
    expired: 2,
    none: 1,
  };
  evals.sort((a, b) => priority[b.status] - priority[a.status]);
  return evals[0]!;
}
