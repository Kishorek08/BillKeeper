import { z } from 'zod';
import { normalizeToCalendarDate } from '@/utils/formatters';

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = z
  .object({
    displayName: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().email('Enter a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/[0-9]/, 'Include at least one number'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

const calendarDateString = z
  .string()
  .trim()
  .refine((v) => normalizeToCalendarDate(v) !== null, {
    message: 'Enter a valid date (YYYY-MM-DD or DD/MM/YYYY)',
  });

const optionalMoneyString = z
  .string()
  .trim()
  .refine((v) => v === '' || (!Number.isNaN(Number(v.replace(/[₹,\s]/g, ''))) && Number(v.replace(/[₹,\s]/g, '')) >= 0), {
    message: 'Enter a valid non-negative amount',
  });

export const billFormSchema = z.object({
  merchantName: z.string().trim().min(1, 'Merchant name is required').max(200),
  merchantAddress: z.string().trim().max(400),
  merchantContact: z.string().trim().max(120),
  invoiceNumber: z.string().trim().max(120),
  gstin: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(v.toUpperCase()),
      { message: 'Enter a valid 15-character GSTIN or leave blank' }
    ),
  purchaseDate: calendarDateString,
  totalAmountRupees: z
    .string()
    .trim()
    .min(1, 'Total amount is required')
    .refine((v) => {
      const n = Number(v.replace(/[₹,\s]/g, ''));
      return Number.isFinite(n) && n >= 0;
    }, 'Enter a valid amount'),
  taxAmountRupees: optionalMoneyString,
  paymentMethod: z.enum([
    'upi',
    'credit_card',
    'debit_card',
    'net_banking',
    'cash',
    'emi',
    'wallet',
    'other',
  ]),
  notes: z.string().trim().max(2000),
});

export const productFormSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(200),
  brand: z.string().trim().max(120),
  modelNumber: z.string().trim().max(120),
  serialNumber: z.string().trim().max(120),
  categoryId: z.string().trim().min(1, 'Select a category'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(10000),
  unitPriceRupees: optionalMoneyString,
  warrantyType: z.enum(['manufacturer', 'seller', 'extended', 'replacement', 'custom']),
  warrantyDurationUnit: z.enum(['days', 'months', 'years', 'lifetime', 'none']),
  warrantyDurationValue: z.string().trim(),
  warrantyProvider: z.string().trim().max(120),
  customExpiryDate: z.string().trim(),
  returnWindowDays: z
    .string()
    .trim()
    .refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) >= 0 && Number(v) <= 365), {
      message: 'Return window must be 0–365 days',
    }),
  serviceCentreContact: z.string().trim().max(200),
  remindersEnabled: z.boolean(),
  notes: z.string().trim().max(1000),
});

export const claimFormSchema = z.object({
  problemTitle: z.string().trim().min(3, 'Enter a short problem title').max(200),
  issueDescription: z.string().trim().min(10, 'Describe the issue in detail').max(4000),
  claimDate: calendarDateString,
  contactDetails: z.string().trim().max(200),
  serviceCentreDetails: z.string().trim().max(400),
  complaintReferenceNumber: z.string().trim().max(120),
  expectedResolutionDate: z.string().trim(),
  serviceCostRupees: optionalMoneyString,
  notes: z.string().trim().max(2000),
});
