import React, { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { Stack, router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BiometricLockOverlay } from '@/components/BiometricLockOverlay';
import {
  appendNotificationLog,
  reconcileUserReminders,
} from '@/services/notifications/reminderService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function RootNavigator() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const authInitialized = useAuthStore((s) => s.initialized);
  const startAuthListener = useAuthStore((s) => s.startAuthListener);

  const hydrated = useSettingsStore((s) => s.hydrated);
  const preferences = useSettingsStore((s) => s.preferences);
  const hydrateSettings = useSettingsStore((s) => s.hydrate);
  const markBackgrounded = useSettingsStore((s) => s.markBackgrounded);
  const checkAutoLockOnForeground = useSettingsStore((s) => s.checkAutoLockOnForeground);

  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const startSync = useVaultStore((s) => s.startSync);
  const clearOnLogout = useVaultStore((s) => s.clearOnLogout);

  const reconcileTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void hydrateSettings();
    const unsubAuth = startAuthListener();
    return () => unsubAuth();
  }, [hydrateSettings, startAuthListener]);

  useEffect(() => {
    if (authInitialized && hydrated) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [authInitialized, hydrated]);

  useEffect(() => {
    if (!user?.uid) {
      clearOnLogout();
      return;
    }
    const unsubVault = startSync(user.uid);
    return () => unsubVault();
  }, [user?.uid, startSync, clearOnLogout]);

  // Reconcile notifications whenever bills/products/preferences change
  useEffect(() => {
    if (!user?.uid) return;
    if (reconcileTimer.current) clearTimeout(reconcileTimer.current);
    reconcileTimer.current = setTimeout(() => {
      void reconcileUserReminders({
        uid: user.uid,
        bills,
        products,
        preferences,
      });
    }, 600);
    return () => {
      if (reconcileTimer.current) clearTimeout(reconcileTimer.current);
    };
  }, [user?.uid, bills, products, preferences]);

  // AppState auto-lock observer (only lock on true background, ignore transient 'inactive' dialogs)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background') {
        markBackgrounded();
      } else if (nextState === 'active') {
        checkAutoLockOnForeground();
      }
    });
    return () => sub.remove();
  }, [markBackgrounded, checkAutoLockOnForeground]);

  // Notification tap deep-link + received log
  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener((notif) => {
      if (!user?.uid) return;
      const data = notif.request.content.data as {
        productId?: string;
        billId?: string;
        kind?: 'warranty' | 'return';
      };
      if (data?.productId && data?.billId) {
        void appendNotificationLog(user.uid, {
          productId: data.productId,
          billId: data.billId,
          kind: data.kind ?? 'warranty',
          title: notif.request.content.title ?? 'BillKeeper Reminder',
          body: notif.request.content.body ?? '',
          triggerDate: new Date().toISOString(),
          read: false,
        });
      }
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as {
        productId?: string;
        billId?: string;
      };
      if (data?.productId) {
        router.push(`/bills/product/${data.productId}`);
      } else if (data?.billId) {
        router.push(`/bills/${data.billId}`);
      } else {
        router.push('/notifications');
      }
    });

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, [user?.uid]);

  return (
    <>
      <StatusBar style={colors.statusBarStyle} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <BiometricLockOverlay />
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <RootNavigator />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
