import React from 'react';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
import { useTranslation } from 'react-i18next';
import type { JGOFTimeControl } from 'goban-engine';
import {
  formatDurationMs,
  type PlayerClockState,
} from '@/domain/clock/MonotonicClockEngine';

export interface ClockBadgeProps {
  clock: PlayerClockState;
  system: JGOFTimeControl['system'];
  isActive: boolean;
  isPaused: boolean;
}

export function ClockBadge({
  clock,
  system,
  isActive,
  isPaused,
}: ClockBadgeProps) {
  const { t } = useTranslation();

  let primary = formatDurationMs(clock.mainTimeMs);
  let secondary: string | null = null;

  if (clock.expired) {
    primary = t('clocks.timeout');
  } else if (system === 'byoyomi') {
    if (clock.mainTimeMs > 0) {
      primary = formatDurationMs(clock.mainTimeMs);
      secondary = t('clocks.periodsLeft', {
        count: clock.periodsLeft,
        seconds: Math.round(clock.periodTimeMs / 1000),
      });
    } else {
      primary = formatDurationMs(clock.periodTimeMs);
      secondary = `(${clock.periodsLeft})`;
    }
  } else if (system === 'canadian') {
    if (clock.mainTimeMs > 0) {
      primary = formatDurationMs(clock.mainTimeMs);
      secondary = t('clocks.canadianLeft', {
        stones: clock.movesLeft,
        time: formatDurationMs(clock.blockTimeMs),
      });
    } else {
      primary = formatDurationMs(clock.blockTimeMs);
      secondary = `${clock.movesLeft} st.`;
    }
  } else if (system === 'none') {
    primary = '∞';
  }

  const isLow =
    !clock.expired &&
    system !== 'none' &&
    ((clock.mainTimeMs <= 30_000 && clock.periodsLeft <= 1 && clock.blockTimeMs <= 30_000) ||
      (system === 'byoyomi' && clock.mainTimeMs <= 0 && clock.periodsLeft <= 1));

  return (
    <View
      style={[
        styles.badge,
        isActive && !isPaused && styles.badgeActive,
        isLow && styles.badgeLow,
      ]}
    >
      <Text
        style={[
          styles.primary,
          isActive && !isPaused && styles.primaryActive,
          isLow && styles.primaryLow,
        ]}
      >
        {isPaused && isActive ? t('clocks.paused') : primary}
      </Text>
      {secondary ? <Text style={styles.secondary}>{secondary}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  badge: {
    minWidth: 88,
    alignItems: 'flex-end',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xxs,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  badgeActive: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.textPrimary,
  },
  badgeLow: {
    backgroundColor: theme.colors.warningMuted,
    borderColor: theme.colors.warning,
  },
  primary: {
    fontSize: theme.typography.size.md,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  primaryActive: {
    color: theme.colors.textPrimary,
  },
  primaryLow: {
    color: theme.colors.warning,
  },
  secondary: {
    fontSize: 11,
    color: theme.colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
}));
