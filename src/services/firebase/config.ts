import { getApp, getApps } from '@react-native-firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from '@react-native-firebase/auth';
import {
  CACHE_SIZE_UNLIMITED,
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from '@react-native-firebase/firestore';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { getRuntimeConfig } from '@/constants/config';
import { logSafeError } from '@/utils/errors';

let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let configuredGoogle = false;
let emulatorsConnected = false;

export function isFirebaseNativeAvailable(): boolean {
  try {
    return getApps().length > 0;
  } catch {
    return false;
  }
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(getApp());
    maybeConnectEmulators();
  }
  return authInstance;
}

export function getFirebaseFirestore(): Firestore {
  if (!firestoreInstance) {
    try {
      firestoreInstance = initializeFirestore(getApp(), {
        persistence: true,
        cacheSizeBytes: CACHE_SIZE_UNLIMITED,
      });
    } catch {
      firestoreInstance = getFirestore(getApp());
    }
    maybeConnectEmulators();
  }
  return firestoreInstance;
}

function maybeConnectEmulators(): void {
  if (emulatorsConnected) return;
  const { useFirebaseEmulator, firebaseEmulatorHost } = getRuntimeConfig();
  if (!useFirebaseEmulator) return;

  try {
    if (authInstance) {
      connectAuthEmulator(authInstance, `http://${firebaseEmulatorHost}:9099`, {
        disableWarnings: true,
      });
    }
    if (firestoreInstance) {
      connectFirestoreEmulator(firestoreInstance, firebaseEmulatorHost, 8080);
    }
    emulatorsConnected = true;
  } catch (err) {
    logSafeError('FirebaseEmulator', err);
  }
}

export function ensureGoogleSignInConfigured(): boolean {
  if (configuredGoogle) return true;
  const { googleWebClientId } = getRuntimeConfig();
  if (!googleWebClientId || googleWebClientId.includes('your-web-client-id')) {
    return false;
  }
  try {
    GoogleSignin.configure({
      webClientId: googleWebClientId,
      offlineAccess: false,
    });
    configuredGoogle = true;
    return true;
  } catch (err) {
    logSafeError('GoogleSignInConfigure', err);
    return false;
  }
}
