import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { DEFAULT_PREFERENCES } from '@/constants/config';
import { ThemeMode, UserPreferences } from '@/types/models';
import { saveUserPreferences } from '@/services/firebase/firestoreService';

const PREFS_STORAGE_KEY = 'billkeeper:preferences:v1';
const LOCK_FLAG_KEY = 'billkeeper_app_lock_enabled';

interface SettingsState {
  preferences: UserPreferences;
  hydrated: boolean;
  isAppLocked: boolean;
  lastBackgroundedAt: number | null;
  suppressAutoLockUntil: number;
  isPromptingBiometric: boolean;
  hydrate: () => Promise<void>;
  applyCloudPreferences: (prefs: UserPreferences | null) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>, uid?: string | null) => Promise<void>;
  setThemeMode: (mode: ThemeMode, uid?: string | null) => Promise<void>;
  completeOnboarding: (uid?: string | null) => Promise<void>;
  setLocked: (locked: boolean) => void;
  setBiometricPromptActive: (active: boolean) => void;
  suppressAutoLockForExternalFlow: (durationMs?: number) => void;
  markBackgrounded: () => void;
  checkAutoLockOnForeground: () => void;
  resetOnLogout: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  preferences: DEFAULT_PREFERENCES,
  hydrated: false,
  isAppLocked: false,
  lastBackgroundedAt: null,
  suppressAutoLockUntil: 0,
  isPromptingBiometric: false,

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(PREFS_STORAGE_KEY);
      const secureLock = await SecureStore.getItemAsync(LOCK_FLAG_KEY);
      const parsed = raw ? (JSON.parse(raw) as Partial<UserPreferences>) : {};
      const merged: UserPreferences = {
        ...DEFAULT_PREFERENCES,
        ...parsed,
        appLockEnabled: secureLock === 'true' ? true : Boolean(parsed.appLockEnabled),
      };
      set({
        preferences: merged,
        hydrated: true,
        isAppLocked: merged.appLockEnabled,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  applyCloudPreferences: async (cloudPrefs) => {
    if (!cloudPrefs) return;
    const current = get().preferences;
    const merged: UserPreferences = {
      ...current,
      ...cloudPrefs,
      // Keep local onboarding completion if already completed on this device
      onboardingCompleted: current.onboardingCompleted || cloudPrefs.onboardingCompleted,
    };
    set({ preferences: merged });
    await AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(merged));
    await SecureStore.setItemAsync(LOCK_FLAG_KEY, String(merged.appLockEnabled));
  },

  updatePreferences: async (patch, uid) => {
    const next: UserPreferences = {
      ...get().preferences,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    set({ preferences: next });
    await AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    if (patch.appLockEnabled !== undefined) {
      await SecureStore.setItemAsync(LOCK_FLAG_KEY, String(next.appLockEnabled));
      if (!next.appLockEnabled) {
        set({ isAppLocked: false });
      }
    }
    if (uid) {
      await saveUserPreferences(uid, next);
    }
  },

  setThemeMode: async (themeMode, uid) => {
    await get().updatePreferences({ themeMode }, uid);
  },

  completeOnboarding: async (uid) => {
    await get().updatePreferences({ onboardingCompleted: true }, uid);
  },

  setLocked: (locked) => set({ isAppLocked: locked }),

  setBiometricPromptActive: (active) => set({ isPromptingBiometric: active }),

  suppressAutoLockForExternalFlow: (durationMs = 60000) =>
    set({
      suppressAutoLockUntil: Date.now() + durationMs,
      lastBackgroundedAt: null,
    }),

  markBackgrounded: () => {
    const { preferences, isPromptingBiometric, suppressAutoLockUntil } = get();
    if (!preferences.appLockEnabled) return;
    if (isPromptingBiometric || Date.now() < suppressAutoLockUntil) return;
    set({ lastBackgroundedAt: Date.now() });
  },

  checkAutoLockOnForeground: () => {
    const { preferences, lastBackgroundedAt, isPromptingBiometric, suppressAutoLockUntil } = get();
    if (!preferences.appLockEnabled) {
      set({ lastBackgroundedAt: null });
      return;
    }
    if (isPromptingBiometric || Date.now() < suppressAutoLockUntil) {
      set({ lastBackgroundedAt: null });
      return;
    }
    if (lastBackgroundedAt === null) return;
    const elapsedMs = Date.now() - lastBackgroundedAt;
    // Ignore transient Android activity handoffs shorter than 1.5s even on immediate mode
    const requiredMs = Math.max(1500, preferences.autoLockTimeoutSeconds * 1000);
    if (elapsedMs >= requiredMs) {
      set({ isAppLocked: true });
    }
    set({ lastBackgroundedAt: null });
  },

  resetOnLogout: async () => {
    const onboardingCompleted = get().preferences.onboardingCompleted;
    const themeMode = get().preferences.themeMode;
    const next: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      onboardingCompleted,
      themeMode,
    };
    await SecureStore.deleteItemAsync(LOCK_FLAG_KEY);
    await AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    set({
      preferences: next,
      isAppLocked: false,
      lastBackgroundedAt: null,
      suppressAutoLockUntil: 0,
      isPromptingBiometric: false,
    });
  },
}));
