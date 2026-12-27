import React from 'react';
import {
  Platform,
  View,
  type ColorValue,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import {
  GlassContainer,
  GlassView,
  isLiquidGlassAvailable,
  type GlassStyle,
} from 'expo-glass-effect';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

export type AdaptiveSurfaceVariant = 'card' | 'chrome' | 'accent' | 'pill';

export interface AdaptiveSurfaceProps extends ViewProps {
  variant?: AdaptiveSurfaceVariant;
  /** Enables Apple iOS 26 Liquid Glass specular touch interactivity */
  interactive?: boolean;
  /** Optional custom glass style override on iOS 26+ */
  glassStyle?: GlassStyle;
  /** Optional custom tint override */
  tintColor?: ColorValue;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Safely checks whether native Apple iOS 26+ Liquid Glass rendering is active.
 * Always returns false on Android, web, older iOS, and unit tests.
 */
export function canUseLiquidGlass(): boolean {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

/**
 * Unified cross-platform surface primitive:
 * - iOS 26+: Renders native UIKit Liquid Glass (`GlassView`) with authentic specular
 *   refraction and interactive press shimmer.
 * - iOS < 26: Renders crisp continuous-corner translucent surface with hairline border.
 * - Android: Renders Material You / Material 3 tonal surface container (`surfaceContainer` /
 *   `surfaceContainerHigh`) with M3 rounded geometry.
 *
 * Structure, spacing, and color semantics remain identical across both OSes.
 */
export function AdaptiveSurface({
  variant = 'card',
  interactive = false,
  glassStyle,
  tintColor,
  style,
  children,
  ...rest
}: AdaptiveSurfaceProps) {
  const { theme, rt } = useUnistyles();
  const useGlass = canUseLiquidGlass();
  const colorScheme = rt.themeName === 'dark' ? 'dark' : 'light';

  if (useGlass) {
    const resolvedTint: ColorValue | undefined =
      tintColor ??
      (variant === 'accent'
        ? theme.colors.glassAccentTint
        : variant === 'chrome'
          ? theme.colors.glassChromeTint
          : variant === 'card'
            ? theme.colors.glassTint
            : undefined);

    const resolvedGlassStyle: GlassStyle = glassStyle ?? 'regular';

    return (
      <GlassView
        glassEffectStyle={resolvedGlassStyle}
        isInteractive={interactive}
        tintColor={resolvedTint}
        colorScheme={colorScheme}
        style={[
          styles.iosGlassBase,
          variant === 'card' && styles.iosGlassCard,
          variant === 'chrome' && styles.iosGlassChrome,
          variant === 'accent' && styles.iosGlassAccent,
          variant === 'pill' && styles.iosGlassPill,
          style,
        ]}
        {...rest}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <View
      style={[
        styles.fallbackBase,
        variant === 'card' && styles.fallbackCard,
        variant === 'chrome' && styles.fallbackChrome,
        variant === 'accent' && styles.fallbackAccent,
        variant === 'pill' && styles.fallbackPill,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

export interface AdaptiveGlassGroupProps extends ViewProps {
  /** Merge distance between neighboring Liquid Glass elements on iOS 26+ */
  spacing?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Groups sibling Liquid Glass controls in a native `GlassContainer` on iOS 26+
 * so adjacent glass pills optically blend together; renders a plain `View` on Android.
 */
export function AdaptiveGlassGroup({
  spacing = 8,
  style,
  children,
  ...rest
}: AdaptiveGlassGroupProps) {
  if (canUseLiquidGlass()) {
    return (
      <GlassContainer spacing={spacing} style={style} {...rest}>
        {children}
      </GlassContainer>
    );
  }
  return (
    <View style={style} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  iosGlassBase: {
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  iosGlassCard: {
    borderRadius: theme.radius.md,
  },
  iosGlassChrome: {
    borderRadius: theme.radius.lg,
  },
  iosGlassAccent: {
    borderRadius: theme.radius.lg,
  },
  iosGlassPill: {
    borderRadius: theme.radius.pill,
  },
  fallbackBase: {
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  fallbackCard: {
    backgroundColor: theme.colors.surfaceContainer,
    borderRadius: theme.radius.md,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: theme.colors.border,
    elevation: Platform.OS === 'android' ? 1 : 0,
  },
  fallbackChrome: {
    backgroundColor:
      Platform.OS === 'android'
        ? theme.colors.surfaceContainerHigh
        : theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: theme.colors.borderStrong,
    elevation: Platform.OS === 'android' ? 3 : 0,
  },
  fallbackAccent: {
    backgroundColor: theme.colors.accent,
    borderRadius: theme.radius.lg,
    elevation: Platform.OS === 'android' ? 2 : 0,
  },
  fallbackPill: {
    backgroundColor: theme.colors.surfaceContainerHigh,
    borderRadius: theme.radius.pill,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: theme.colors.border,
  },
}));
