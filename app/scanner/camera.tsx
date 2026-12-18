import React, { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions, type FlashMode } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { Button, Screen } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function CameraScannerScreen() {
  const { colors } = useTheme();
  const { appendToBillDraft } = useLocalSearchParams<{ appendToBillDraft?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const [flash, setFlash] = useState<FlashMode>('off');
  const [capturing, setCapturing] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  const cycleFlash = () => {
    setFlash((prev) => (prev === 'off' ? 'on' : prev === 'on' ? 'auto' : 'off'));
  };

  const handleCapture = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: false,
      });
      if (photo?.uri) {
        router.replace({
          pathname: '/scanner/preview',
          params: {
            imageUri: photo.uri,
            ...(appendToBillDraft ? { appendToBillDraft } : {}),
          },
        });
      }
    } finally {
      setCapturing(false);
    }
  };

  if (!permission) {
    return (
      <Screen>
        <View style={styles.center}>
          <Text style={[styles.permText, { color: colors.textSecondary }]}>
            Checking camera permission...
          </Text>
        </View>
      </Screen>
    );
  }

  if (!permission.granted) {
    return (
      <Screen>
        <View style={styles.center}>
          <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="camera-outline" size={44} color={colors.primary} />
          </View>
          <Text style={[styles.permTitle, { color: colors.text }]}>
            Camera Permission Required
          </Text>
          <Text style={[styles.permText, { color: colors.textSecondary }]}>
            BillKeeper uses your camera only when you choose to photograph a receipt or invoice. Photos remain on your device.
          </Text>
          <View style={styles.permActions}>
            {permission.canAskAgain ? (
              <Button title="Allow Camera" onPress={() => void requestPermission()} />
            ) : (
              <Button
                title="Open Android Settings"
                onPress={() => void Linking.openSettings()}
              />
            )}
            <Button title="Go Back" variant="outline" onPress={() => router.back()} />
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        flash={flash}
      />

      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.circleBtn} accessibilityLabel="Close camera">
          <Ionicons name="close" size={24} color="#FFFFFF" />
        </Pressable>

        <View style={styles.topPill}>
          <Text style={styles.topPillText}>Align receipt inside frame</Text>
        </View>

        <Pressable onPress={cycleFlash} style={styles.circleBtn} accessibilityLabel={`Flash ${flash}`}>
          <Ionicons
            name={flash === 'on' ? 'flash' : flash === 'auto' ? 'flash-outline' : 'flash-off'}
            size={22}
            color="#FFFFFF"
          />
        </Pressable>
      </View>

      <View style={styles.guideFrame} pointerEvents="none" />

      <View style={styles.bottomBar}>
        <Text style={styles.hint}>Flash: {flash.toUpperCase()}</Text>
        <Pressable
          onPress={() => void handleCapture()}
          disabled={capturing}
          style={({ pressed }) => [
            styles.shutterOuter,
            pressed && { transform: [{ scale: 0.94 }] },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Capture bill photo"
        >
          <View style={styles.shutterInner} />
        </Pressable>
        <Text style={styles.hint}>{capturing ? 'Capturing...' : 'Tap to scan'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'space-between',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  iconBox: {
    width: 88,
    height: 88,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
  },
  permTitle: {
    ...TYPOGRAPHY.h1,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  permText: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    marginBottom: SPACING.xl,
  },
  permActions: {
    width: '100%',
    gap: SPACING.md,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 52,
    paddingHorizontal: SPACING.lg,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topPill: {
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  topPillText: {
    color: '#FFFFFF',
    ...TYPOGRAPHY.small,
  },
  guideFrame: {
    flex: 1,
    marginHorizontal: 26,
    marginVertical: 28,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.55)',
    borderRadius: RADII.lg,
    borderStyle: 'dashed',
  },
  bottomBar: {
    alignItems: 'center',
    paddingBottom: 42,
    gap: SPACING.sm,
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFFFFF',
  },
  hint: {
    color: '#FFFFFF',
    ...TYPOGRAPHY.small,
  },
});
