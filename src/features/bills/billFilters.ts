import {
  Bill,
  BillFilterCriteria,
  Category,
  Product,
  WarrantyStatus,
} from '@/types/models';
import { getTodayCalendarDate } from '@/utils/formatters';
import {
  evaluateWarranty,
  getBestProductWarrantyStatus,
} from '@/features/warranties/warrantyEngine';

export const DEFAULT_BILL_FILTERS: BillFilterCriteria = {
  query: '',
  warrantyStatus: 'all',
  categoryId: null,
  favouriteOnly: false,
  includeArchived: false,
  dateFrom: null,
  dateTo: null,
  minAmountPaise: null,
  maxAmountPaise: null,
  sortBy: 'recent',
};

export interface BillWithRelations {
  bill: Bill;
  products: Product[];
  warrantySummary: ReturnType<typeof getBestProductWarrantyStatus>;
}

export function filterAndSortBills(
  bills: Bill[],
  products: Product[],
  categories: Category[],
  criteria: BillFilterCriteria,
  options?: {
    onlyArchived?: boolean;
    onlyTrash?: boolean;
    referenceDate?: string;
    expiringSoonThresholdDays?: number;
  }
): BillWithRelations[] {
  const referenceDate = options?.referenceDate ?? getTodayCalendarDate();
  const thresholdDays = options?.expiringSoonThresholdDays ?? 30;
  const query = criteria.query.trim().toLowerCase();

  const categoryNameMap = new Map<string, string>();
  for (const cat of categories) {
    categoryNameMap.set(cat.id, cat.name.toLowerCase());
  }

  const productsByBill = new Map<string, Product[]>();
  for (const product of products) {
    if (product.isDeleted && !options?.onlyTrash) continue;
    const list = productsByBill.get(product.billId) ?? [];
    list.push(product);
    productsByBill.set(product.billId, list);
  }

  const matched: BillWithRelations[] = [];

  for (const bill of bills) {
    if (options?.onlyTrash) {
      if (!bill.isDeleted) continue;
    } else {
      if (bill.isDeleted) continue;
      if (options?.onlyArchived) {
        if (!bill.isArchived) continue;
      } else if (!criteria.includeArchived && bill.isArchived) {
        continue;
      }
    }

    if (criteria.favouriteOnly && !bill.isFavourite) continue;
    if (criteria.categoryId && bill.primaryCategoryId !== criteria.categoryId) {
      const billProds = productsByBill.get(bill.id) ?? [];
      const hasCatProduct = billProds.some((p) => p.categoryId === criteria.categoryId);
      if (!hasCatProduct) continue;
    }

    if (criteria.dateFrom && bill.purchaseDate < criteria.dateFrom) continue;
    if (criteria.dateTo && bill.purchaseDate > criteria.dateTo) continue;
    if (criteria.minAmountPaise !== null && bill.totalAmountPaise < criteria.minAmountPaise) {
      continue;
    }
    if (criteria.maxAmountPaise !== null && bill.totalAmountPaise > criteria.maxAmountPaise) {
      continue;
    }

    const billProducts = productsByBill.get(bill.id) ?? [];
    const warrantySummary = getBestProductWarrantyStatus(
      billProducts,
      referenceDate,
      thresholdDays
    );

    if (criteria.warrantyStatus !== 'all') {
      const targetStatus: WarrantyStatus = criteria.warrantyStatus;
      const anyMatchingProduct = billProducts.some(
        (p) =>
          evaluateWarranty(p.purchaseDate, p.warranty, referenceDate, thresholdDays).status ===
          targetStatus
      );
      if (!anyMatchingProduct && warrantySummary.status !== targetStatus) {
        continue;
      }
    }

    if (query.length > 0) {
      const billCatName = categoryNameMap.get(bill.primaryCategoryId) ?? '';
      const billMatch =
        bill.merchantName.toLowerCase().includes(query) ||
        (bill.invoiceNumber?.toLowerCase().includes(query) ?? false) ||
        (bill.gstin?.toLowerCase().includes(query) ?? false) ||
        billCatName.includes(query);

      const productMatch = billProducts.some((p) => {
        const pCat = categoryNameMap.get(p.categoryId) ?? '';
        return (
          p.name.toLowerCase().includes(query) ||
          (p.brand?.toLowerCase().includes(query) ?? false) ||
          (p.modelNumber?.toLowerCase().includes(query) ?? false) ||
          (p.serialNumber?.toLowerCase().includes(query) ?? false) ||
          pCat.includes(query)
        );
      });

      if (!billMatch && !productMatch) continue;
    }

    matched.push({ bill, products: billProducts, warrantySummary });
  }

  matched.sort((a, b) => {
    switch (criteria.sortBy) {
      case 'oldest':
        return a.bill.purchaseDate.localeCompare(b.bill.purchaseDate);
      case 'amount_high':
        return b.bill.totalAmountPaise - a.bill.totalAmountPaise;
      case 'amount_low':
        return a.bill.totalAmountPaise - b.bill.totalAmountPaise;
      case 'alphabetical':
        return a.bill.merchantName.localeCompare(b.bill.merchantName);
      case 'warranty_nearest': {
        const aDays = a.warrantySummary.remainingDays ?? Number.MAX_SAFE_INTEGER;
        const bDays = b.warrantySummary.remainingDays ?? Number.MAX_SAFE_INTEGER;
        const aNorm = aDays < 0 ? Number.MAX_SAFE_INTEGER - 1 : aDays;
        const bNorm = bDays < 0 ? Number.MAX_SAFE_INTEGER - 1 : bDays;
        return aNorm - bNorm;
      }
      case 'recent':
      default:
        return (
          b.bill.purchaseDate.localeCompare(a.bill.purchaseDate) ||
          b.bill.createdAt.localeCompare(a.bill.createdAt)
        );
    }
  });

  return matched;
}

export function findDuplicateBillCandidate(
  bills: Bill[],
  merchantName: string,
  invoiceNumber: string | undefined,
  purchaseDate: string,
  totalAmountPaise: number,
  excludeBillId?: string
): Bill | null {
  const normMerchant = merchantName.trim().toLowerCase();
  const normInvoice = invoiceNumber?.trim().toLowerCase() ?? '';

  for (const bill of bills) {
    if (bill.isDeleted || bill.id === excludeBillId) continue;
    const sameMerchant = bill.merchantName.trim().toLowerCase() === normMerchant;
    if (normInvoice && bill.invoiceNumber?.trim().toLowerCase() === normInvoice && sameMerchant) {
      return bill;
    }
    if (
      sameMerchant &&
      bill.purchaseDate === purchaseDate &&
      bill.totalAmountPaise === totalAmountPaise &&
      totalAmountPaise > 0
    ) {
      return bill;
    }
  }
  return null;
}
