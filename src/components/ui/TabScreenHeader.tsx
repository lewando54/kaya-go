import React from 'react';
import { Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native-unistyles';

export interface TabScreenHeaderProps {
  title: string;
  subtitle?: string;
  rightAccessory?: React.ReactNode;
}

/**
 * Unified root-tab title header matching Apple iOS Large Title typography
 * on iOS and Material 3 Large Top App Bar typography on Android.
 */
export function TabScreenHeader({
  title,
  subtitle,
  rightAccessory,
}: TabScreenHeaderProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        { paddingTop: Math.max(insets.top, 12) + 8 },
      ]}
    >
      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {rightAccessory ? <View>{rightAccessory}</View> : null}
      </View>
      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    paddingBottom: theme.spacing.xs,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  title: {
    fontSize: Platform.OS === 'ios' ? 32 : 28,
    fontWeight: Platform.OS === 'ios' ? '700' : '600',
    letterSpacing: Platform.OS === 'ios' ? -0.6 : -0.2,
    color: theme.colors.textPrimary,
    flexShrink: 1,
  },
  subtitle: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
    lineHeight: 19,
  },
}));
