export type ErrorCode =
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_EMAIL_IN_USE'
  | 'AUTH_WEAK_PASSWORD'
  | 'AUTH_USER_NOT_FOUND'
  | 'AUTH_REQUIRES_RECENT_LOGIN'
  | 'AUTH_GOOGLE_CANCELLED'
  | 'AUTH_GOOGLE_UNAVAILABLE'
  | 'AUTH_NETWORK'
  | 'NETWORK_OFFLINE'
  | 'PERMISSION_DENIED'
  | 'STORAGE_INSUFFICIENT'
  | 'FILE_CORRUPTED'
  | 'FILE_NOT_FOUND'
  | 'OCR_FAILED'
  | 'BACKUP_INVALID'
  | 'VALIDATION_ERROR'
  | 'UNKNOWN';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly recoverable: boolean;

  constructor(code: ErrorCode, message: string, recoverable = true) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.recoverable = recoverable;
  }
}

const FIREBASE_ERROR_MAP: Record<string, { code: ErrorCode; message: string }> = {
  'auth/invalid-email': {
    code: 'VALIDATION_ERROR',
    message: 'Please enter a valid email address.',
  },
  'auth/user-disabled': {
    code: 'AUTH_INVALID_CREDENTIALS',
    message: 'This account has been disabled. Contact support for help.',
  },
  'auth/user-not-found': {
    code: 'AUTH_USER_NOT_FOUND',
    message: 'No account found with this email address.',
  },
  'auth/wrong-password': {
    code: 'AUTH_INVALID_CREDENTIALS',
    message: 'Incorrect email or password. Please try again.',
  },
  'auth/invalid-credential': {
    code: 'AUTH_INVALID_CREDENTIALS',
    message: 'Invalid login credentials. Please check your email and password.',
  },
  'auth/email-already-in-use': {
    code: 'AUTH_EMAIL_IN_USE',
    message: 'An account already exists with this email address.',
  },
  'auth/weak-password': {
    code: 'AUTH_WEAK_PASSWORD',
    message: 'Password must be at least 8 characters with letters and numbers.',
  },
  'auth/too-many-requests': {
    code: 'AUTH_INVALID_CREDENTIALS',
    message: 'Too many failed attempts. Please wait a few minutes and try again.',
  },
  'auth/network-request-failed': {
    code: 'AUTH_NETWORK',
    message: 'Network error. Please check your internet connection.',
  },
  'auth/requires-recent-login': {
    code: 'AUTH_REQUIRES_RECENT_LOGIN',
    message: 'For your security, please sign in again before deleting your account.',
  },
  'firestore/permission-denied': {
    code: 'PERMISSION_DENIED',
    message: 'You do not have permission to access this record.',
  },
  'firestore/unavailable': {
    code: 'NETWORK_OFFLINE',
    message: 'Cloud sync is currently unavailable. Changes are saved offline.',
  },
};

export function toAppError(err: unknown, fallbackMessage = 'Something went wrong.'): AppError {
  if (err instanceof AppError) return err;

  if (typeof err === 'object' && err !== null) {
    const maybeCode = (err as { code?: string }).code;
    if (maybeCode && FIREBASE_ERROR_MAP[maybeCode]) {
      const mapped = FIREBASE_ERROR_MAP[maybeCode]!;
      return new AppError(mapped.code, mapped.message);
    }
    const maybeMessage = (err as { message?: string }).message;
    if (maybeMessage && maybeMessage.trim().length > 0) {
      return new AppError('UNKNOWN', maybeMessage);
    }
  }

  if (typeof err === 'string' && err.trim().length > 0) {
    return new AppError('UNKNOWN', err);
  }

  return new AppError('UNKNOWN', fallbackMessage);
}

/**
 * Logs errors safely without leaking sensitive bill contents, PII, or credentials in production.
 */
export function logSafeError(context: string, err: unknown): void {
  if (__DEV__) {
    console.warn(`[BillKeeper:${context}]`, err instanceof Error ? err.message : String(err));
  }
}
