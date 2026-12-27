import React from 'react';
import { Platform, Pressable, Text } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { AdaptiveSurface } from '@/components/ui/AdaptiveSurface';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  testIDPrefix?: string;
}

/**
 * Platform-native segmented selector with identical option layout:
 * - iOS 26+: Liquid Glass pill track with crisp floating capsule indicator
 * - Android: Material 3 Segmented Button with tonal active pill & bounded ripple
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  testIDPrefix,
}: SegmentedControlProps<T>) {
  const { theme } = useUnistyles();

  return (
    <AdaptiveSurface
      variant="pill"
      glassStyle="clear"
      style={styles.track}
      accessibilityRole="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            testID={testIDPrefix ? `${testIDPrefix}-${opt.value}` : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            android_ripple={
              Platform.OS === 'android'
                ? { color: theme.colors.ripple, borderless: false }
                : undefined
            }
            onPress={() => onChange(opt.value)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <Text
              style={[styles.label, active && styles.labelActive]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </AdaptiveSurface>
  );
}

const styles = StyleSheet.create((theme) => ({
  track: {
    flexDirection: 'row',
    backgroundColor:
      Platform.OS === 'android'
        ? theme.colors.surfaceContainerLow
        : theme.colors.surfaceSecondary,
    borderRadius: theme.radius.pill,
    borderCurve: 'continuous',
    padding: 3,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.xs,
    borderRadius: theme.radius.pill,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  segmentActive: {
    backgroundColor:
      Platform.OS === 'android'
        ? theme.colors.accentMuted
        : theme.colors.surface,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: theme.colors.borderStrong,
  },
  label: {
    fontSize: theme.typography.size.sm,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  labelActive: {
    color:
      Platform.OS === 'android'
        ? theme.colors.accent
        : theme.colors.textPrimary,
    fontWeight: '700',
  },
}));
