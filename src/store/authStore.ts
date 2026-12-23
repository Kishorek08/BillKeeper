import { create } from 'zustand';
import { UserProfile } from '@/types/models';
import {
  loginWithEmail,
  mapFirebaseUserToProfile,
  refreshCurrentUser,
  registerWithEmail,
  signInWithGoogle,
  signOutUser,
  subscribeToAuthState,
  updateUserDisplayName,
} from '@/services/firebase/authService';
import { upsertUserProfile } from '@/services/firebase/firestoreService';
import { useSettingsStore } from './settingsStore';

interface AuthState {
  user: UserProfile | null;
  initialized: boolean;
  loading: boolean;
  error: string | null;
  startAuthListener: () => () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (displayName: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  refreshVerification: () => Promise<boolean>;
  updateDisplayName: (displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  initialized: false,
  loading: false,
  error: null,

  startAuthListener: () => {
    return subscribeToAuthState(async (fbUser) => {
      if (!fbUser) {
        set({ user: null, initialized: true, loading: false });
        return;
      }
      const profile = mapFirebaseUserToProfile(fbUser);
      set({ user: profile, initialized: true, loading: false });
      try {
        await upsertUserProfile(profile);
      } catch {
        // Non-fatal offline sync
      }
    });
  },

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const fbUser = await loginWithEmail(email, password);
      const profile = mapFirebaseUserToProfile(fbUser);
      set({ user: profile, loading: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed.';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  register: async (displayName, email, password) => {
    set({ loading: true, error: null });
    try {
      const fbUser = await registerWithEmail({ displayName, email, password });
      const profile = mapFirebaseUserToProfile(fbUser);
      await upsertUserProfile(profile, useSettingsStore.getState().preferences);
      set({ user: profile, loading: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed.';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  loginWithGoogle: async () => {
    set({ loading: true, error: null });
    try {
      const fbUser = await signInWithGoogle();
      const profile = mapFirebaseUserToProfile(fbUser);
      await upsertUserProfile(profile, useSettingsStore.getState().preferences);
      set({ user: profile, loading: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      set({ loading: false, error: msg });
      throw err;
    }
  },

  refreshVerification: async () => {
    const fbUser = await refreshCurrentUser();
    if (!fbUser) return false;
    const profile = mapFirebaseUserToProfile(fbUser);
    set({ user: profile });
    if (profile.emailVerified) {
      await upsertUserProfile(profile).catch(() => undefined);
    }
    return profile.emailVerified;
  },

  updateDisplayName: async (displayName: string) => {
    const fbUser = await updateUserDisplayName(displayName);
    const profile = mapFirebaseUserToProfile(fbUser);
    set({ user: profile });
    try {
      await upsertUserProfile(profile);
    } catch {
      // Non-fatal offline sync
    }
  },

  logout: async () => {
    set({ loading: true });
    try {
      await signOutUser();
      await useSettingsStore.getState().resetOnLogout();
      set({ user: null, loading: false, error: null });
    } catch (err) {
      set({ loading: false });
      throw err;
    }
  },

  clearError: () => set({ error: null }),
}));
