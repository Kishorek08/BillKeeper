import Constants from 'expo-constants';
import { PaymentMethod, ClaimStatus, UserPreferences, SCHEMA_VERSION } from '@/types/models';

export const APP_NAME = 'BillKeeper';
export const APP_VERSION = '1.0.0';
export const APP_TAGLINE = 'Every purchase protected. Every warranty remembered.';

export const DEFAULT_PREFERENCES: UserPreferences = {
  themeMode: 'system',
  remindersEnabled: true,
  defaultWarrantyLeadDays: [30, 7, 1],
  defaultReturnLeadDays: 2,
  reminderHourLocal: 9,
  expiringSoonThresholdDays: 30,
  appLockEnabled: false,
  autoLockTimeoutSeconds: 60,
  onboardingCompleted: false,
  updatedAt: new Date(0).toISOString(),
  schemaVersion: SCHEMA_VERSION,
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  upi: 'UPI',
  credit_card: 'Credit Card',
  debit_card: 'Debit Card',
  net_banking: 'Net Banking',
  cash: 'Cash',
  emi: 'EMI / Financing',
  wallet: 'Wallet',
  other: 'Other',
};

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  drafted: 'Drafted',
  sent: 'Sent',
  in_progress: 'In Progress',
  awaiting_response: 'Awaiting Response',
  under_inspection: 'Under Inspection',
  approved: 'Approved',
  rejected: 'Rejected',
  resolved: 'Resolved',
};

export const NOTIFICATION_CHANNELS = {
  WARRANTY: 'warranty-reminders',
  RETURNS: 'return-deadlines',
} as const;

export const MAX_IMAGE_WIDTH = 1600;
export const IMAGE_COMPRESSION_QUALITY = 0.78;
export const MAX_ATTACHMENT_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB per attachment

export function getRuntimeConfig() {
  const extra = Constants.expoConfig?.extra ?? {};
  return {
    googleWebClientId:
      (extra.googleWebClientId as string | undefined) ||
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
      '',
    useFirebaseEmulator: Boolean(extra.useFirebaseEmulator),
    firebaseEmulatorHost: (extra.firebaseEmulatorHost as string | undefined) || '10.0.2.2',
    supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL || 'support@billkeeper.app',
  };
}
