import {
  GoogleAuthProvider,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from '@react-native-firebase/auth';
import { GoogleSignin, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import { AppError, logSafeError, toAppError } from '@/utils/errors';
import { UserProfile, SCHEMA_VERSION } from '@/types/models';
import { ensureGoogleSignInConfigured, getFirebaseAuth } from './config';

export function mapFirebaseUserToProfile(user: User): UserProfile {
  const now = new Date().toISOString();
  return {
    uid: user.uid,
    email: user.email ?? '',
    displayName: user.displayName || user.email?.split('@')[0] || 'BillKeeper User',
    phoneNumber: user.phoneNumber ?? undefined,
    photoURL: user.photoURL ?? undefined,
    emailVerified: user.emailVerified,
    providerIds: user.providerData.map((p) => p.providerId),
    createdAt: user.metadata.creationTime ?? now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
}

export function subscribeToAuthState(callback: (user: User | null) => void): () => void {
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, callback);
}

export async function registerWithEmail(params: {
  displayName: string;
  email: string;
  password: string;
}): Promise<User> {
  try {
    const auth = getFirebaseAuth();
    const credential = await createUserWithEmailAndPassword(
      auth,
      params.email.trim(),
      params.password
    );
    await updateProfile(credential.user, {
      displayName: params.displayName.trim(),
    });
    await sendEmailVerification(credential.user);
    return credential.user;
  } catch (err) {
    logSafeError('registerWithEmail', err);
    throw toAppError(err, 'Unable to create your account. Please try again.');
  }
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  try {
    const auth = getFirebaseAuth();
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    return credential.user;
  } catch (err) {
    logSafeError('loginWithEmail', err);
    throw toAppError(err, 'Unable to sign in. Please check your credentials.');
  }
}

export async function signInWithGoogle(): Promise<User> {
  const configured = ensureGoogleSignInConfigured();
  if (!configured) {
    throw new AppError(
      'AUTH_GOOGLE_UNAVAILABLE',
      'Google Sign-In is not configured yet. Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in .env and configure SHA-1 in Firebase Console.'
    );
  }

  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response) || !response.data.idToken) {
      throw new AppError('AUTH_GOOGLE_CANCELLED', 'Google Sign-In was cancelled.');
    }

    const googleCredential = GoogleAuthProvider.credential(response.data.idToken);
    const auth = getFirebaseAuth();
    const userCredential = await signInWithCredential(auth, googleCredential);
    return userCredential.user;
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: string }).code === statusCodes.SIGN_IN_CANCELLED
    ) {
      throw new AppError('AUTH_GOOGLE_CANCELLED', 'Google Sign-In was cancelled.');
    }
    logSafeError('signInWithGoogle', err);
    throw toAppError(err, 'Google Sign-In failed. Please try again.');
  }
}

export async function resendVerificationEmail(): Promise<void> {
  try {
    const auth = getFirebaseAuth();
    if (!auth.currentUser) {
      throw new AppError('AUTH_USER_NOT_FOUND', 'No signed-in user found.');
    }
    await sendEmailVerification(auth.currentUser);
  } catch (err) {
    logSafeError('resendVerificationEmail', err);
    throw toAppError(err, 'Could not send verification email.');
  }
}

export async function refreshCurrentUser(): Promise<User | null> {
  try {
    const auth = getFirebaseAuth();
    if (!auth.currentUser) return null;
    await reload(auth.currentUser);
    return auth.currentUser;
  } catch (err) {
    logSafeError('refreshCurrentUser', err);
    throw toAppError(err, 'Unable to refresh account status.');
  }
}

export async function updateUserDisplayName(displayName: string): Promise<User> {
  try {
    const auth = getFirebaseAuth();
    if (!auth.currentUser) {
      throw new AppError('AUTH_USER_NOT_FOUND', 'No signed-in user found.');
    }
    const trimmed = displayName.trim();
    if (!trimmed) {
      throw new AppError('VALIDATION_ERROR', 'Display name cannot be empty.');
    }
    await updateProfile(auth.currentUser, { displayName: trimmed });
    await reload(auth.currentUser);
    return auth.currentUser;
  } catch (err) {
    logSafeError('updateUserDisplayName', err);
    throw toAppError(err, 'Could not update display name.');
  }
}

export async function sendResetPasswordEmail(email: string): Promise<void> {
  try {
    const auth = getFirebaseAuth();
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    logSafeError('sendResetPasswordEmail', err);
    throw toAppError(err, 'Unable to send password reset email.');
  }
}

export async function completePasswordReset(oobCode: string, newPassword: string): Promise<void> {
  try {
    const auth = getFirebaseAuth();
    await confirmPasswordReset(auth, oobCode, newPassword);
  } catch (err) {
    logSafeError('completePasswordReset', err);
    throw toAppError(err, 'Unable to reset password.');
  }
}

export async function signOutUser(): Promise<void> {
  try {
    const auth = getFirebaseAuth();
    try {
      await GoogleSignin.signOut();
    } catch {
      // Ignore if Google Sign-In was not active
    }
    await signOut(auth);
  } catch (err) {
    logSafeError('signOutUser', err);
    throw toAppError(err, 'Failed to sign out cleanly.');
  }
}

export async function deleteCurrentAuthUser(): Promise<void> {
  try {
    const auth = getFirebaseAuth();
    if (!auth.currentUser) {
      throw new AppError('AUTH_USER_NOT_FOUND', 'No signed-in user found.');
    }
    await deleteUser(auth.currentUser);
  } catch (err) {
    logSafeError('deleteCurrentAuthUser', err);
    throw toAppError(err, 'Unable to delete account. Please sign in again and retry.');
  }
}
