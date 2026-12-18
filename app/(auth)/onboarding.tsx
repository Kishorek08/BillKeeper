import React, { useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Button, Card } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { useSettingsStore } from '@/store/settingsStore';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface SlideItem {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  title: string;
  subtitle: string;
  highlight: string;
}

const SLIDES: SlideItem[] = [
  {
    id: '1',
    icon: 'scan-outline',
    accent: '#D97757',
    title: 'Digitize your bills',
    subtitle:
      'Snap paper receipts, import gallery photos, or attach GST PDF invoices. On-device OCR extracts merchant, amount, GSTIN, and dates offline.',
    highlight: 'Your bill photos & PDFs stay safely on your device; only structured details sync to Cloud Firestore.',
  },
  {
    id: '2',
    icon: 'shield-checkmark-outline',
    accent: '#2E7D60',
    title: 'Never miss a warranty',
    subtitle:
      'Track manufacturer, seller, and extended warranties along with product return windows. Get timely reminders 30, 7, and 1 day before expiry.',
    highlight: 'Accurate calendar-date tracking across leap years and month ends.',
  },
  {
    id: '3',
    icon: 'document-text-outline',
    accent: '#C97A2B',
    title: 'Manage claims effortlessly',
    subtitle:
      'Log service centre visits, track claim status timelines, generate formal complaint messages, and export PDF warranty packs whenever you need them.',
    highlight: 'Share complaints via WhatsApp, Email, or Android Share with one tap.',
  },
];

export default function OnboardingScreen() {
  const { colors } = useTheme();
  const completeOnboarding = useSettingsStore((s) => s.completeOnboarding);
  const listRef = useRef<FlatList<SlideItem>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const slideWidth = SCREEN_WIDTH - SPACING.lg * 2;

  const finishOnboarding = async () => {
    await completeOnboarding();
    router.replace('/(auth)/login');
  };

  const handleNext = () => {
    if (activeIndex < SLIDES.length - 1) {
      listRef.current?.scrollToIndex({ index: activeIndex + 1, animated: true });
    } else {
      void finishOnboarding();
    }
  };

  return (
    <Screen edges={['top', 'bottom']} contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <Ionicons name="receipt-outline" size={22} color={colors.primary} />
          <Text style={[styles.brandName, { color: colors.text }]}>BillKeeper</Text>
        </View>
        <Pressable onPress={() => void finishOnboarding()} hitSlop={10}>
          <Text style={[styles.skipText, { color: colors.textSecondary }]}>Skip</Text>
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / slideWidth);
          if (idx >= 0 && idx < SLIDES.length) {
            setActiveIndex(idx);
          }
        }}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width: slideWidth }]}>
            <View style={[styles.illustration, { backgroundColor: `${item.accent}18` }]}>
              <Ionicons name={item.icon} size={74} color={item.accent} />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{item.subtitle}</Text>
            <Card style={styles.privacyNote}>
              <View style={styles.noteRow}>
                <Ionicons name="lock-closed-outline" size={18} color={colors.primary} />
                <Text style={[styles.noteText, { color: colors.textSecondary }]}>
                  {item.highlight}
                </Text>
              </View>
            </Card>
          </View>
        )}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((s, idx) => (
            <View
              key={s.id}
              style={[
                styles.dot,
                {
                  width: idx === activeIndex ? 24 : 8,
                  backgroundColor: idx === activeIndex ? colors.primary : colors.borderStrong,
                },
              ]}
            />
          ))}
        </View>

        <Button
          title={activeIndex === SLIDES.length - 1 ? 'Get Started' : 'Continue'}
          onPress={handleNext}
          rightIcon={
            <Ionicons name="arrow-forward" size={18} color={colors.onPrimary} />
          }
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: SPACING.lg,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  brandName: {
    ...TYPOGRAPHY.h2,
  },
  skipText: {
    ...TYPOGRAPHY.bodyMedium,
  },
  slide: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  illustration: {
    width: 152,
    height: 152,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xxl,
  },
  title: {
    ...TYPOGRAPHY.display,
    textAlign: 'center',
    marginBottom: SPACING.md,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    lineHeight: 23,
    marginBottom: SPACING.xl,
  },
  privacyNote: {
    width: '100%',
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  noteText: {
    ...TYPOGRAPHY.caption,
    flex: 1,
  },
  footer: {
    gap: SPACING.xl,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  dot: {
    height: 8,
    borderRadius: RADII.full,
  },
});
