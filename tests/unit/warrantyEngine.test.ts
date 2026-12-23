import {
  addCalendarDays,
  addCalendarMonths,
  addCalendarYears,
  computeReturnDeadline,
  computeWarrantyExpiry,
  diffCalendarDays,
  evaluateReturnWindow,
  evaluateWarranty,
} from '@/features/warranties/warrantyEngine';
import { Warranty } from '@/types/models';

describe('warrantyEngine', () => {
  it('handles leap-year and month-end calendar transitions accurately', () => {
    // 2024 is a leap year
    expect(addCalendarMonths('2024-01-31', 1)).toBe('2024-02-29');
    // 2025 is non-leap
    expect(addCalendarMonths('2025-01-31', 1)).toBe('2025-02-28');
    // Feb 29 + 1 year -> Feb 28
    expect(addCalendarYears('2024-02-29', 1)).toBe('2025-02-28');
    // Feb 29 + 4 years -> Feb 29
    expect(addCalendarYears('2024-02-29', 4)).toBe('2028-02-29');
    // Year boundary
    expect(addCalendarDays('2026-12-30', 5)).toBe('2027-01-04');
  });

  it('computes exact calendar day differences without timezone drift', () => {
    expect(diffCalendarDays('2026-12-14', '2027-12-14')).toBe(365);
    expect(diffCalendarDays('2024-01-01', '2025-01-01')).toBe(366);
    expect(diffCalendarDays('2026-12-14', '2026-12-10')).toBe(-4);
  });

  it('evaluates active, expiring_soon, expired, lifetime, and none warranties', () => {
    const oneYearWarranty: Warranty = {
      type: 'manufacturer',
      durationValue: 12,
      durationUnit: 'months',
      computedExpiryDate: '2027-12-14',
    };
    const activeEval = evaluateWarranty('2026-12-14', oneYearWarranty, '2026-12-14', 30);
    expect(activeEval.status).toBe('active');
    expect(activeEval.remainingDays).toBe(365);
    expect(activeEval.expiryDate).toBe('2027-12-14');
    expect(activeEval.progressRatio).toBe(0);

    const soonEval = evaluateWarranty('2026-12-14', oneYearWarranty, '2027-11-24', 30);
    expect(soonEval.status).toBe('expiring_soon');
    expect(soonEval.remainingDays).toBe(20);

    const expiredEval = evaluateWarranty('2026-12-14', oneYearWarranty, '2027-12-20', 30);
    expect(expiredEval.status).toBe('expired');
    expect(expiredEval.remainingDays).toBe(-6);
    expect(expiredEval.progressRatio).toBe(1);

    const lifetimeEval = evaluateWarranty('2026-12-14', {
      type: 'manufacturer',
      durationValue: 0,
      durationUnit: 'lifetime',
      computedExpiryDate: null,
    });
    expect(lifetimeEval.status).toBe('lifetime');

    const noWarrantyEval = evaluateWarranty('2026-12-14', {
      type: 'manufacturer',
      durationValue: 0,
      durationUnit: 'none',
      computedExpiryDate: null,
    });
    expect(noWarrantyEval.status).toBe('none');
  });

  it('supports extended warranty stacking and custom expiry dates', () => {
    const stacked: Warranty = {
      type: 'manufacturer',
      durationValue: 1,
      durationUnit: 'years',
      extendedDurationValue: 6,
      extendedDurationUnit: 'months',
      computedExpiryDate: null,
    };
    expect(computeWarrantyExpiry('2026-01-15', stacked)).toBe('2027-07-15');

    const custom: Warranty = {
      type: 'custom',
      durationValue: 0,
      durationUnit: 'days',
      customExpiryDate: '2029-05-01',
      computedExpiryDate: null,
    };
    expect(computeWarrantyExpiry('2026-01-15', custom)).toBe('2029-05-01');
  });

  it('calculates return deadlines and statuses accurately', () => {
    expect(computeReturnDeadline('2026-12-10', 7)).toBe('2026-12-17');
    const dueSoon = evaluateReturnWindow('2026-12-10', 7, '2026-12-15');
    expect(dueSoon.hasReturnWindow).toBe(true);
    expect(dueSoon.remainingDays).toBe(2);
    expect(dueSoon.isDueSoon).toBe(true);
    expect(dueSoon.isExpired).toBe(false);

    const closed = evaluateReturnWindow('2026-12-10', 7, '2026-12-18');
    expect(closed.isExpired).toBe(true);
  });

  it('computes exact remaining months & date-time from today for past purchases', () => {
    // Bought 3 months ago (2026-09-23) with 12 months warranty, checked on 2026-12-23 -> 9 months left
    const w: Warranty = {
      type: 'manufacturer',
      durationValue: 12,
      durationUnit: 'months',
      computedExpiryDate: '2027-09-23',
    };
    const res = evaluateWarranty('2026-09-23', w, '2026-12-23', 30);
    expect(res.expiryDate).toBe('2027-09-23');
    expect(res.remainingMonths).toBe(9);
    expect(res.remainingLabel).toBe('9 months left');
    expect(res.remainingCompactLabel).toBe('9 mos');
    expect(res.expiryDateTimeLabel).toBe('23/09/2027, 11:59 PM');
  });
});
