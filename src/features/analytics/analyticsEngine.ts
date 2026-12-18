import {
  addCalendarMonths,
  evaluateWarranty,
  formatCalendarParts,
} from '@/features/warranties/warrantyEngine';
import { Bill, Category, Claim, Product } from '@/types/models';
import { getTodayCalendarDate } from '@/utils/formatters';

export type AnalyticsRangeKey =
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'this_year'
  | 'all_time'
  | 'custom';

export interface DateRangeBounds {
  startDate: string | null; // YYYY-MM-DD inclusive
  endDate: string | null; // YYYY-MM-DD inclusive
}

export interface AnalyticsSnapshot {
  billCount: number;
  totalSpendingPaise: number;
  averagePurchasePaise: number;
  monthlySeries: Array<{ monthKey: string; label: string; amountPaise: number }>;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    color: string;
    amountPaise: number;
    count: number;
    percent: number;
  }>;
  merchantBreakdown: Array<{
    merchantName: string;
    amountPaise: number;
    count: number;
  }>;
  warrantyBreakdown: {
    active: number;
    expiringSoon: number;
    expired: number;
    lifetime: number;
    none: number;
  };
  claimStats: {
    total: number;
    open: number;
    resolved: number;
    rejected: number;
  };
  upcomingExpirations: Array<{
    bucketLabel: string;
    count: number;
  }>;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function resolveRangeBounds(
  range: AnalyticsRangeKey,
  todayStr: string = getTodayCalendarDate(),
  customStart?: string | null,
  customEnd?: string | null
): DateRangeBounds {
  const year = Number(todayStr.slice(0, 4));
  const month = Number(todayStr.slice(5, 7));

  switch (range) {
    case 'this_month': {
      return {
        startDate: formatCalendarParts({ year, month, day: 1 }),
        endDate: todayStr,
      };
    }
    case 'last_month': {
      const prevMonthStart = addCalendarMonths(formatCalendarParts({ year, month, day: 1 }), -1)!;
      const py = Number(prevMonthStart.slice(0, 4));
      const pm = Number(prevMonthStart.slice(5, 7));
      const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
      return {
        startDate: prevMonthStart,
        endDate: formatCalendarParts({ year: py, month: pm, day: lastDay }),
      };
    }
    case 'last_3_months': {
      return {
        startDate: addCalendarMonths(formatCalendarParts({ year, month, day: 1 }), -2),
        endDate: todayStr,
      };
    }
    case 'last_6_months': {
      return {
        startDate: addCalendarMonths(formatCalendarParts({ year, month, day: 1 }), -5),
        endDate: todayStr,
      };
    }
    case 'this_year': {
      return {
        startDate: `${year}-01-01`,
        endDate: todayStr,
      };
    }
    case 'custom': {
      return {
        startDate: customStart || null,
        endDate: customEnd || null,
      };
    }
    case 'all_time':
    default:
      return { startDate: null, endDate: null };
  }
}

/**
 * Computes analytics strictly from bill totals for spending (avoiding double-counting
 * invoice totals + individual product unit prices).
 * Category spending allocates each bill's total across its products' categories proportionally
 * when a bill contains multiple categories, or assigns 100% to primaryCategoryId.
 */
export function computeAnalyticsSnapshot(params: {
  bills: Bill[];
  products: Product[];
  claims: Claim[];
  categories: Category[];
  bounds: DateRangeBounds;
  referenceDate?: string;
  expiringSoonThresholdDays?: number;
}): AnalyticsSnapshot {
  const {
    bills,
    products,
    claims,
    categories,
    bounds,
    referenceDate = getTodayCalendarDate(),
    expiringSoonThresholdDays = 30,
  } = params;

  const activeBills = bills.filter((b) => {
    if (b.isDeleted) return false;
    if (bounds.startDate && b.purchaseDate < bounds.startDate) return false;
    if (bounds.endDate && b.purchaseDate > bounds.endDate) return false;
    return true;
  });

  const billIdsInRange = new Set(activeBills.map((b) => b.id));
  const activeProducts = products.filter(
    (p) => !p.isDeleted && billIdsInRange.has(p.billId)
  );
  const allNonDeletedProducts = products.filter((p) => !p.isDeleted);
  const activeClaims = claims.filter((c) => !c.isDeleted);

  const totalSpendingPaise = activeBills.reduce((acc, b) => acc + b.totalAmountPaise, 0);
  const averagePurchasePaise =
    activeBills.length > 0 ? Math.round(totalSpendingPaise / activeBills.length) : 0;

  // Monthly series
  const monthlyMap = new Map<string, number>();
  for (const bill of activeBills) {
    const key = bill.purchaseDate.slice(0, 7); // YYYY-MM
    monthlyMap.set(key, (monthlyMap.get(key) ?? 0) + bill.totalAmountPaise);
  }
  const monthlySeries = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([monthKey, amountPaise]) => {
      const mIdx = Math.max(0, Number(monthKey.slice(5, 7)) - 1);
      const yr = monthKey.slice(2, 4);
      return {
        monthKey,
        label: `${MONTH_SHORT[mIdx] ?? ''} '${yr}`,
        amountPaise,
      };
    });

  // Category spending without double counting bill totals
  const catMap = new Map<string, { amountPaise: number; count: number }>();
  const productsByBill = new Map<string, Product[]>();
  for (const p of activeProducts) {
    const arr = productsByBill.get(p.billId) ?? [];
    arr.push(p);
    productsByBill.set(p.billId, arr);
  }

  for (const bill of activeBills) {
    const billProds = productsByBill.get(bill.id) ?? [];
    if (billProds.length === 0) {
      const prev = catMap.get(bill.primaryCategoryId) ?? { amountPaise: 0, count: 0 };
      catMap.set(bill.primaryCategoryId, {
        amountPaise: prev.amountPaise + bill.totalAmountPaise,
        count: prev.count + 1,
      });
      continue;
    }

    const totalProductDeclared = billProds.reduce(
      (sum, p) => sum + p.unitPricePaise * p.quantity,
      0
    );

    if (totalProductDeclared > 0) {
      let allocated = 0;
      billProds.forEach((p, idx) => {
        const share =
          idx === billProds.length - 1
            ? bill.totalAmountPaise - allocated
            : Math.round((bill.totalAmountPaise * (p.unitPricePaise * p.quantity)) / totalProductDeclared);
        allocated += share;
        const prev = catMap.get(p.categoryId) ?? { amountPaise: 0, count: 0 };
        catMap.set(p.categoryId, {
          amountPaise: prev.amountPaise + share,
          count: prev.count + p.quantity,
        });
      });
    } else {
      const prev = catMap.get(bill.primaryCategoryId) ?? { amountPaise: 0, count: 0 };
      catMap.set(bill.primaryCategoryId, {
        amountPaise: prev.amountPaise + bill.totalAmountPaise,
        count: prev.count + billProds.length,
      });
    }
  }

  const categoryLookup = new Map(categories.map((c) => [c.id, c]));
  const categoryBreakdown = Array.from(catMap.entries())
    .map(([categoryId, stats]) => {
      const cat = categoryLookup.get(categoryId);
      return {
        categoryId,
        name: cat?.name ?? 'Other',
        color: cat?.color ?? '#64748B',
        amountPaise: stats.amountPaise,
        count: stats.count,
        percent:
          totalSpendingPaise > 0
            ? Math.round((stats.amountPaise / totalSpendingPaise) * 100)
            : 0,
      };
    })
    .sort((a, b) => b.amountPaise - a.amountPaise);

  // Merchant breakdown
  const merchantMap = new Map<string, { amountPaise: number; count: number }>();
  for (const bill of activeBills) {
    const key = bill.merchantName.trim();
    const prev = merchantMap.get(key) ?? { amountPaise: 0, count: 0 };
    merchantMap.set(key, {
      amountPaise: prev.amountPaise + bill.totalAmountPaise,
      count: prev.count + 1,
    });
  }
  const merchantBreakdown = Array.from(merchantMap.entries())
    .map(([merchantName, stats]) => ({ merchantName, ...stats }))
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 8);

  // Warranty coverage (across all non-deleted products)
  const warrantyBreakdown = {
    active: 0,
    expiringSoon: 0,
    expired: 0,
    lifetime: 0,
    none: 0,
  };
  let b30 = 0;
  let b90 = 0;
  let b180 = 0;
  let bLater = 0;

  for (const p of allNonDeletedProducts) {
    const ev = evaluateWarranty(
      p.purchaseDate,
      p.warranty,
      referenceDate,
      expiringSoonThresholdDays
    );
    if (ev.status === 'active') warrantyBreakdown.active += 1;
    else if (ev.status === 'expiring_soon') warrantyBreakdown.expiringSoon += 1;
    else if (ev.status === 'expired') warrantyBreakdown.expired += 1;
    else if (ev.status === 'lifetime') warrantyBreakdown.lifetime += 1;
    else warrantyBreakdown.none += 1;

    if (ev.remainingDays !== null && ev.remainingDays >= 0) {
      if (ev.remainingDays <= 30) b30 += 1;
      else if (ev.remainingDays <= 90) b90 += 1;
      else if (ev.remainingDays <= 180) b180 += 1;
      else bLater += 1;
    }
  }

  const claimStats = {
    total: activeClaims.length,
    open: activeClaims.filter(
      (c) => c.status !== 'resolved' && c.status !== 'rejected'
    ).length,
    resolved: activeClaims.filter((c) => c.status === 'resolved').length,
    rejected: activeClaims.filter((c) => c.status === 'rejected').length,
  };

  return {
    billCount: activeBills.length,
    totalSpendingPaise,
    averagePurchasePaise,
    monthlySeries,
    categoryBreakdown,
    merchantBreakdown,
    warrantyBreakdown,
    claimStats,
    upcomingExpirations: [
      { bucketLabel: '0–30 days', count: b30 },
      { bucketLabel: '31–90 days', count: b90 },
      { bucketLabel: '91–180 days', count: b180 },
      { bucketLabel: '180+ days', count: bLater },
    ],
  };
}
