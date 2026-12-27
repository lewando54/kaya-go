import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { NativeButton } from './NativeButton';

export interface MatchmakingSearchCardProps {
  summary: string;
  matchFound?: boolean;
  onCancel: () => void;
  onTryBots: () => void;
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Calm, unmistakable matchmaking feedback card rooted in Nielsen's Usability Heuristics:
 * - #1 Visibility of system status: smooth pulsing radar rings + live elapsed clock
 * - #3 User control & freedom: prominent instant Cancel Search action
 * - #7 Flexibility & efficiency: after 20s suggests quick fallback to OGS Bots
 */
export function MatchmakingSearchCard({
  summary,
  matchFound = false,
  onCancel,
  onTryBots,
}: MatchmakingSearchCardProps) {
  const { t } = useTranslation();
  const [elapsedSec, setElapsedSec] = useState(0);

  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);
  const stoneBreath = useSharedValue(1);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const easing = Easing.out(Easing.cubic);
    ring1.value = withRepeat(withTiming(1, { duration: 2000, easing }), -1, false);
    ring2.value = withDelay(
      1000,
      withRepeat(withTiming(1, { duration: 2000, easing }), -1, false),
    );
    stoneBreath.value = withRepeat(
      withTiming(1.07, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [ring1, ring2, stoneBreath]);

  const ring1Style = useAnimatedStyle(() => ({
    transform: [{ scale: 0.7 + ring1.value * 1.15 }],
    opacity: (1 - ring1.value) * 0.65,
  }));

  const ring2Style = useAnimatedStyle(() => ({
    transform: [{ scale: 0.7 + ring2.value * 1.15 }],
    opacity: (1 - ring2.value) * 0.65,
  }));

  const emblemStyle = useAnimatedStyle(() => ({
    transform: [{ scale: stoneBreath.value }],
  }));

  const isSlow = elapsedSec >= 20 && !matchFound;

  return (
    <View style={styles.card} testID="automatch-searching-card">
      <View style={styles.radarStage}>
        <Animated.View style={[styles.pulseRing, ring1Style]} />
        <Animated.View style={[styles.pulseRing, ring2Style]} />
        <Animated.View style={[styles.emblem, emblemStyle]}>
          <View style={[styles.stone, styles.blackStone]} />
          <View style={[styles.stone, styles.whiteStone]} />
        </Animated.View>
      </View>

      <Text style={styles.title}>
        {matchFound ? t('setup.matchFound') : t('setup.searchingTitle')}
      </Text>

      <View style={styles.summaryPill}>
        <Text style={styles.summaryText}>{summary}</Text>
      </View>

      {!matchFound ? (
        <Text style={styles.elapsed}>
          {t('setup.searchingElapsed', { time: formatElapsed(elapsedSec) })}
        </Text>
      ) : null}

      <Text style={styles.hint}>
        {isSlow ? t('setup.searchingSlowHint') : t('setup.searchingHint')}
      </Text>

      {!matchFound ? (
        <View style={styles.actions}>
          <NativeButton
            fullWidth
            variant="danger"
            label={t('setup.cancelSearch')}
            onPress={onCancel}
          />
          {isSlow ? (
            <NativeButton
              fullWidth
              variant="secondary"
              label={t('play.ogsBotsTitle')}
              onPress={onTryBots}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.accent,
    borderWidth: 1.5,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.lg,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  radarStage: {
    width: 108,
    height: 108,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.xs,
  },
  pulseRing: {
    position: 'absolute',
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    borderColor: theme.colors.accent,
  },
  emblem: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.accentMuted,
    borderWidth: 1.5,
    borderColor: theme.colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stone: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
  },
  blackStone: {
    backgroundColor: theme.board.blackStone,
    borderColor: theme.board.blackStone,
    marginRight: -5,
    zIndex: 2,
  },
  whiteStone: {
    backgroundColor: theme.board.whiteStone,
    borderColor: theme.colors.borderStrong,
    zIndex: 1,
  },
  title: {
    fontSize: theme.typography.size.lg,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  summaryPill: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.border,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  summaryText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  elapsed: {
    fontSize: theme.typography.size.md,
    fontWeight: '700',
    color: theme.colors.accent,
    fontVariant: ['tabular-nums'],
  },
  hint: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 300,
  },
  actions: {
    width: '100%',
    gap: theme.spacing.xs,
    marginTop: theme.spacing.xs,
  },
}));
