import React from 'react';
import {
  Platform,
  Pressable,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { AdaptiveSurface } from '@/components/ui/AdaptiveSurface';

export interface SurfaceCardProps {
  children: React.ReactNode;
  onPress?: () => void;
  /** Opt-in Liquid Glass surface on iOS 26+ (for floating chrome / prominent cards) */
  glass?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Platform-adaptive card container with identical padding & content rhythm on iOS and Android:
 * - iOS: Continuous squircle corners (`borderCurve: 'continuous'`), hairline border (or Liquid Glass when `glass` is set)
 * - Android: Material You / Material 3 tonal surface container (`surfaceContainer`) with soft elevation & bounded ripple
 */
export function SurfaceCard({
  children,
  onPress,
  glass = false,
  testID,
  style,
}: SurfaceCardProps) {
  const { theme } = useUnistyles();

  if (glass) {
    if (onPress) {
      return (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          onPress={onPress}
          android_ripple={
            Platform.OS === 'android'
              ? { color: theme.colors.ripple, borderless: false }
              : undefined
          }
          style={styles.glassPressWrap}
        >
          <AdaptiveSurface variant="card" interactive style={[styles.glassPad, style]}>
            {children}
          </AdaptiveSurface>
        </Pressable>
      );
    }

    return (
      <AdaptiveSurface testID={testID} variant="card" style={[styles.glassPad, style]}>
        {children}
      </AdaptiveSurface>
    );
  }

  if (onPress) {
    return (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        onPress={onPress}
        android_ripple={
          Platform.OS === 'android'
            ? { color: theme.colors.ripple, borderless: false }
            : undefined
        }
        style={({ pressed }) => [
          styles.card,
          pressed && Platform.OS !== 'android' && styles.pressed,
          style,
        ]}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View testID={testID} style={[styles.card, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  glassPressWrap: {
    borderRadius: theme.radius.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  glassPad: {
    padding: theme.spacing.md,
  },
  card: {
    backgroundColor: theme.colors.surfaceContainer,
    borderColor: theme.colors.border,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: theme.radius.md,
    borderCurve: 'continuous',
    padding: theme.spacing.md,
    overflow: 'hidden',
    elevation: Platform.OS === 'android' ? 1 : 0,
  },
  pressed: {
    backgroundColor: theme.colors.surfaceSecondary,
  },
}));
