import { useSettingsStore } from '@/store/settingsStore';

describe('auto-lock lifecycle protection', () => {
  beforeEach(async () => {
    await useSettingsStore.getState().resetOnLogout();
    await useSettingsStore.getState().updatePreferences({
      appLockEnabled: true,
      autoLockTimeoutSeconds: 0,
    });
    useSettingsStore.getState().setLocked(false);
  });

  it('ignores transient short background switches (< 1.5s) and external picker suppression', () => {
    const store = useSettingsStore.getState();

    // Simulate momentary Android OS handoff (< 1.5s)
    store.markBackgrounded();
    store.checkAutoLockOnForeground();
    expect(useSettingsStore.getState().isAppLocked).toBe(false);

    // Simulate external ImagePicker / DocumentPicker suppression
    store.suppressAutoLockForExternalFlow(60_000);
    useSettingsStore.setState({ lastBackgroundedAt: Date.now() - 10_000 });
    store.checkAutoLockOnForeground();
    expect(useSettingsStore.getState().isAppLocked).toBe(false);
  });

  it('locks after real background time beyond required timeout and stays unlocked while biometric prompt is active', () => {
    useSettingsStore.getState().setBiometricPromptActive(true);
    useSettingsStore.setState({ lastBackgroundedAt: Date.now() - 10_000 });
    useSettingsStore.getState().checkAutoLockOnForeground();
    expect(useSettingsStore.getState().isAppLocked).toBe(false);

    useSettingsStore.getState().setBiometricPromptActive(false);
    useSettingsStore.setState({ lastBackgroundedAt: Date.now() - 5_000 });
    useSettingsStore.getState().checkAutoLockOnForeground();
    expect(useSettingsStore.getState().isAppLocked).toBe(true);
  });
});
