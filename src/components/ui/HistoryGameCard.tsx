import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { ChevronRightIcon } from '@/components/ui/GoMotifIcons';
import {
  formatHistoryTimestamp,
  type HistoryGameCardData,
} from '@/features/play/historyPresentation';
import { useSettingsStore } from '@/stores/settingsStore';

export interface HistoryGameCardProps {
  game: HistoryGameCardData;
  onPress: () => void;
}

/**
 * Finished game history card featuring:
 * - Clear color-coded Win (green) / Loss (red) / Cancelled / Draw verdict badge
 * - Subtle horizontal SVG gradient transitioning from card surface into the
 *   stone color played by the user (slate-charcoal for Black, warm pearl-ivory for White)
 */
export function HistoryGameCard({ game, onPress }: HistoryGameCardProps) {
  const { t } = useTranslation();
  const { theme, rt } = useUnistyles();
  const locale = useSettingsStore((s) => s.locale);

  const isDark = rt.themeName === 'dark';
  const dateTimeText = formatHistoryTimestamp(game.updatedAt, locale);

  // Subtle player-color right-side gradient tint
  const gradientColor =
    game.playerColor === 'black'
      ? isDark
        ? '#050607'
        : '#1B1D20'
      : game.playerColor === 'white'
        ? isDark
          ? '#F4F1EA'
          : '#D8CEBA'
        : null;

  const gradientEndOpacity =
    game.playerColor === 'black'
      ? isDark
        ? 0.55
        : 0.16
      : game.playerColor === 'white'
        ? isDark
          ? 0.2
          : 0.42
        : 0;

  const formatOutcomeDetail = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const lower = trimmed.toLowerCase();
    if (lower === 'resignation' || /^[bw]\+r(esign)?$/i.test(trimmed)) {
      return t('play.outcomeResignation');
    }
    if (lower === 'timeout' || /^[bw]\+t(ime)?$/i.test(trimmed)) {
      return t('play.outcomeTimeout');
    }
    if (lower === 'disconnection') {
      return t('play.outcomeDisconnection');
    }
    const ptsMatch =
      /^([0-9]+(?:\.[0-9]+)?)\s*points?$/i.exec(trimmed) ??
      /^[bw]\+([0-9]+(?:\.[0-9]+)?)$/i.exec(trimmed);
    if (ptsMatch?.[1]) {
      return t('play.outcomePoints', { value: ptsMatch[1] });
    }
    return trimmed;
  };

  const formattedDetail = formatOutcomeDetail(game.outcomeText);

  let badgeLabel = formattedDetail || t('play.historyTitle');
  let badgeBg: string = theme.colors.surfaceSecondary;
  let badgeColor: string = theme.colors.textSecondary;

  if (game.verdict === 'win') {
    badgeLabel = formattedDetail
      ? `${t('play.resultWin')} · ${formattedDetail}`
      : t('play.resultWin');
    badgeBg = theme.colors.successMuted;
    badgeColor = theme.colors.success;
  } else if (game.verdict === 'loss') {
    badgeLabel = formattedDetail
      ? `${t('play.resultLoss')} · ${formattedDetail}`
      : t('play.resultLoss');
    badgeBg = theme.colors.dangerMuted;
    badgeColor = theme.colors.danger;
  } else if (game.verdict === 'cancelled') {
    badgeLabel = t('play.resultCancelled');
  } else if (game.verdict === 'draw') {
    badgeLabel = t('play.resultDraw');
  } else if (game.verdict === 'local_black') {
    badgeLabel = formattedDetail
      ? `${t('common.black')} · ${formattedDetail}`
      : t('common.black');
  } else if (game.verdict === 'local_white') {
    badgeLabel = formattedDetail
      ? `${t('common.white')} · ${formattedDetail}`
      : t('common.white');
  }

  const gradId = `hist-grad-${game.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      android_ripple={
        Platform.OS === 'android'
          ? { color: theme.colors.ripple, borderless: false }
          : undefined
      }
      style={({ pressed }) => [
        styles.card,
        pressed && Platform.OS !== 'android' && styles.cardPressed,
      ]}
    >
      {gradientColor ? (
        <Svg
          pointerEvents="none"
          style={StyleSheet.absoluteFillObject}
          width="100%"
          height="100%"
          preserveAspectRatio="none"
        >
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={gradientColor} stopOpacity={0} />
              <Stop offset="42%" stopColor={gradientColor} stopOpacity={0} />
              <Stop
                offset="100%"
                stopColor={gradientColor}
                stopOpacity={gradientEndOpacity}
              />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradId})`} />
        </Svg>
      ) : null}

      <View style={styles.contentRow}>
        <View style={styles.leftCol}>
          <View style={styles.titleRow}>
            {game.playerColor ? (
              <View
                style={[
                  styles.stoneDot,
                  game.playerColor === 'black'
                    ? styles.blackDot
                    : styles.whiteDot,
                ]}
              />
            ) : null}
            <Text style={styles.title} numberOfLines={1}>
              {game.blackName} vs {game.whiteName}
            </Text>
          </View>

          <View style={styles.metaRow}>
            <View style={[styles.verdictPill, { backgroundColor: badgeBg }]}>
              <Text style={[styles.verdictText, { color: badgeColor }]}>
                {badgeLabel}
              </Text>
            </View>
            <Text style={styles.metaText}>
              {game.width}×{game.height} · {game.source.toUpperCase()}
            </Text>
          </View>

          {dateTimeText ? (
            <Text style={styles.dateText}>{dateTimeText}</Text>
          ) : null}
        </View>

        <ChevronRightIcon size={18} color={theme.colors.textMuted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    backgroundColor: theme.colors.surfaceContainer,
    borderColor: theme.colors.borderStrong,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: theme.radius.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
    position: 'relative',
    elevation: Platform.OS === 'android' ? 1 : 0,
  },
  cardPressed: {
    opacity: 0.86,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  leftCol: {
    flex: 1,
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  stoneDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  blackDot: {
    backgroundColor: theme.board.blackStone,
    borderColor: theme.board.blackStone,
  },
  whiteDot: {
    backgroundColor: theme.board.whiteStone,
    borderColor: theme.colors.borderStrong,
  },
  title: {
    fontSize: theme.typography.size.md,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  verdictPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  verdictText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metaText: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  dateText: {
    fontSize: 11,
    color: theme.colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
}));
