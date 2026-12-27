import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { GlassView } from 'expo-glass-effect';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { canUseLiquidGlass } from '@/components/ui/AdaptiveSurface';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface NativeButtonProps extends Omit<PressableProps, 'style'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Platform-native pill button sharing identical hierarchy across both OSes:
 * - iOS 26+: Authentic interactive Liquid Glass capsule (`GlassView` with `isInteractive`)
 * - Android: Material You / Material 3 Filled, Tonal, Text, or Error pill with native ripple
 */
export function NativeButton({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  fullWidth = false,
  style,
  ...rest
}: NativeButtonProps) {
  styles.useVariants({ variant, size });
  const { theme, rt } = useUnistyles();

  const isDisabled = Boolean(disabled || loading);
  const useGlass = canUseLiquidGlass() && variant !== 'ghost';
  const colorScheme = rt.themeName === 'dark' ? 'dark' : 'light';

  const content = loading ? (
    <ActivityIndicator
      size="small"
      color={
        variant === 'primary' || variant === 'danger'
          ? theme.colors.onAccent
          : theme.colors.accent
      }
    />
  ) : (
    <Text style={styles.label} numberOfLines={1}>
      {label}
    </Text>
  );

  if (useGlass) {
    const glassTint =
      variant === 'primary'
        ? theme.colors.glassAccentTint
        : variant === 'danger'
          ? theme.colors.danger
          : theme.colors.glassTint;

    return (
      <Pressable
        accessibilityRole="button"
        disabled={isDisabled}
        style={[
          styles.glassOuter,
          fullWidth && styles.fullWidth,
          isDisabled && styles.disabled,
          style,
        ]}
        {...rest}
      >
        <GlassView
          glassEffectStyle="regular"
          isInteractive={!isDisabled}
          tintColor={glassTint}
          colorScheme={colorScheme}
          style={[styles.glassInner, styles.sizeFrame]}
        >
          {content}
        </GlassView>
      </Pressable>
    );
  }

  const rippleColor =
    variant === 'primary' || variant === 'danger'
      ? 'rgba(255, 255, 255, 0.24)'
      : theme.colors.ripple;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      android_ripple={
        Platform.OS === 'android'
          ? { color: rippleColor, borderless: false }
          : undefined
      }
      style={({ pressed }) => [
        styles.button,
        styles.sizeFrame,
        fullWidth && styles.fullWidth,
        pressed && !isDisabled && Platform.OS !== 'android' && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
      {...rest}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  glassOuter: {
    borderRadius: theme.radius.pill,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  glassInner: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  sizeFrame: {
    variants: {
      size: {
        sm: {
          paddingHorizontal: theme.spacing.sm,
          paddingVertical: theme.spacing.xs,
          minHeight: 36,
        },
        md: {
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          minHeight: 44,
        },
        lg: {
          paddingHorizontal: theme.spacing.lg,
          paddingVertical: theme.spacing.sm,
          minHeight: 50,
        },
      },
      variant: {
        primary: {},
        secondary: {},
        ghost: {},
        danger: {},
      },
    },
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    borderCurve: 'continuous',
    overflow: 'hidden',
    variants: {
      variant: {
        primary: {
          backgroundColor: theme.colors.accent,
          borderWidth: 0,
        },
        secondary: {
          backgroundColor:
            Platform.OS === 'android'
              ? theme.colors.surfaceContainerHigh
              : theme.colors.surface,
          borderWidth: Platform.OS === 'android' ? 0 : 1,
          borderColor: theme.colors.borderStrong,
        },
        ghost: {
          backgroundColor: 'transparent',
          borderWidth: 0,
        },
        danger: {
          backgroundColor: theme.colors.danger,
          borderWidth: 0,
        },
      },
      size: {
        sm: {},
        md: {},
        lg: {},
      },
    },
  },
  fullWidth: {
    width: '100%',
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    opacity: 0.42,
  },
  label: {
    fontWeight: '600',
    variants: {
      variant: {
        primary: { color: theme.colors.onAccent },
        secondary: { color: theme.colors.textPrimary },
        ghost: { color: theme.colors.accent },
        danger: { color: theme.colors.onAccent },
      },
      size: {
        sm: { fontSize: theme.typography.size.sm },
        md: { fontSize: theme.typography.size.md },
        lg: { fontSize: theme.typography.size.md },
      },
    },
  },
}));
