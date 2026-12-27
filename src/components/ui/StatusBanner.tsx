import React from 'react';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

export type BannerTone = 'info' | 'warning' | 'danger' | 'success';

export interface StatusBannerProps {
  message: string;
  tone?: BannerTone;
  testID?: string;
}

export function StatusBanner({
  message,
  tone = 'info',
  testID,
}: StatusBannerProps) {
  styles.useVariants({ tone });

  return (
    <View testID={testID} style={styles.container}>
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    borderRadius: theme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    variants: {
      tone: {
        info: {
          backgroundColor: theme.colors.surfaceSecondary,
          borderColor: theme.colors.border,
        },
        warning: {
          backgroundColor: theme.colors.warningMuted,
          borderColor: theme.colors.warning,
        },
        danger: {
          backgroundColor: theme.colors.dangerMuted,
          borderColor: theme.colors.danger,
        },
        success: {
          backgroundColor: theme.colors.successMuted,
          borderColor: theme.colors.success,
        },
      },
    },
  },
  text: {
    fontSize: theme.typography.size.xs,
    fontWeight: '500',
    variants: {
      tone: {
        info: { color: theme.colors.textSecondary },
        warning: { color: theme.colors.warning },
        danger: { color: theme.colors.danger },
        success: { color: theme.colors.success },
      },
    },
  },
}));
