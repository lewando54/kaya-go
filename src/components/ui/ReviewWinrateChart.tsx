import React, { useMemo, useState } from 'react';
import {
  Pressable,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, {
  Circle,
  Line,
  Path,
  Rect,
} from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import type { MoveAnalysisEntry } from '@/features/review/gameAnalysis';

export interface ReviewWinrateChartProps {
  /** Black win probabilities (0..1) from move 0..N */
  winRates: ReadonlyArray<number>;
  moves: ReadonlyArray<MoveAnalysisEntry>;
  currentMoveNumber: number;
  onSelectMove: (moveNumber: number) => void;
}

const CHART_HEIGHT = 112;
const PAD_X = 8;
const PAD_Y = 10;

/**
 * Interactive SVG win-probability chart across the entire game:
 * - Upper half = Black advantage, lower half = White advantage (50% midline)
 * - Highlights blunders/mistakes along the curve
 * - Tap anywhere on the chart to scrub directly to that move
 */
export function ReviewWinrateChart({
  winRates,
  moves,
  currentMoveNumber,
  onSelectMove,
}: ReviewWinrateChartProps) {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const [chartWidth, setChartWidth] = useState(320);

  const totalMoves = Math.max(0, winRates.length - 1);
  const usableW = Math.max(20, chartWidth - PAD_X * 2);
  const usableH = CHART_HEIGHT - PAD_Y * 2;

  const xForMove = (moveIdx: number): number => {
    if (totalMoves === 0) return PAD_X + usableW / 2;
    return PAD_X + (Math.max(0, Math.min(totalMoves, moveIdx)) / totalMoves) * usableW;
  };

  const yForWinRate = (wr: number): number => {
    const clamped = Math.max(0.02, Math.min(0.98, wr));
    return PAD_Y + (1 - clamped) * usableH;
  };

  const { linePath, areaPath } = useMemo(() => {
    if (winRates.length === 0) return { linePath: '', areaPath: '' };
    const pts = winRates.map((wr, idx) => ({
      x: xForMove(idx),
      y: yForWinRate(wr),
    }));
    const line = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const baseY = PAD_Y + usableH;
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    const area = `${line} L ${last.x.toFixed(1)} ${baseY} L ${first.x.toFixed(1)} ${baseY} Z`;
    return { linePath: line, areaPath: area };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winRates, chartWidth]);

  const clampedCur = Math.max(0, Math.min(totalMoves, currentMoveNumber));
  const curX = xForMove(clampedCur);
  const curWr = winRates[clampedCur] ?? 0.5;
  const curY = yForWinRate(curWr);
  const midY = PAD_Y + usableH / 2;

  const flaggedMoves = useMemo(
    () =>
      moves.filter(
        (m) => m.quality === 'blunder' || m.quality === 'mistake',
      ),
    [moves],
  );

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - chartWidth) > 2) {
      setChartWidth(w);
    }
  };

  const handlePress = (e: GestureResponderEvent) => {
    if (totalMoves === 0) return;
    const lx = e.nativeEvent.locationX;
    const ratio = Math.max(0, Math.min(1, (lx - PAD_X) / usableW));
    const targetMove = Math.round(ratio * totalMoves);
    onSelectMove(targetMove);
  };

  const blackPct = Math.round(curWr * 100);
  const whitePct = 100 - blackPct;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.sideLabel}>
          ● {t('common.black')} {blackPct}%
        </Text>
        <Text style={styles.hintLabel}>{t('review.tapGraphHint')}</Text>
        <Text style={styles.sideLabel}>
          ○ {t('common.white')} {whitePct}%
        </Text>
      </View>

      <Pressable
        onLayout={handleLayout}
        onPress={handlePress}
        accessibilityRole="adjustable"
        style={styles.chartBox}
      >
        <Svg width={chartWidth} height={CHART_HEIGHT}>
          {/* Subtle upper/lower half shading */}
          <Rect
            x={PAD_X}
            y={PAD_Y}
            width={usableW}
            height={usableH / 2}
            fill={theme.board.blackStone}
            opacity={0.06}
          />
          <Rect
            x={PAD_X}
            y={midY}
            width={usableW}
            height={usableH / 2}
            fill={theme.colors.surface}
            opacity={0.4}
          />

          {/* 50% equilibrium dashed line */}
          <Line
            x1={PAD_X}
            y1={midY}
            x2={PAD_X + usableW}
            y2={midY}
            stroke={theme.colors.borderStrong}
            strokeWidth={1}
            strokeDasharray="4 3"
          />

          {/* Area fill & winrate curve */}
          {areaPath ? (
            <Path d={areaPath} fill={theme.colors.accent} opacity={0.14} />
          ) : null}
          {linePath ? (
            <Path
              d={linePath}
              fill="none"
              stroke={theme.colors.textPrimary}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ) : null}

          {/* Mistake / Blunder dots */}
          {flaggedMoves.map((m) => (
            <Circle
              key={`err-${m.moveNumber}`}
              cx={xForMove(m.moveNumber)}
              cy={yForWinRate(m.blackWinRate)}
              r={m.quality === 'blunder' ? 3.8 : 3}
              fill={
                m.quality === 'blunder'
                  ? theme.colors.danger
                  : theme.colors.warning
              }
            />
          ))}

          {/* Active move cursor */}
          <Line
            x1={curX}
            y1={PAD_Y}
            x2={curX}
            y2={PAD_Y + usableH}
            stroke={theme.colors.accent}
            strokeWidth={1.6}
          />
          <Circle
            cx={curX}
            cy={curY}
            r={5}
            fill={theme.colors.accent}
            stroke={theme.colors.surface}
            strokeWidth={2}
          />
        </Svg>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    gap: 6,
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sideLabel: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  hintLabel: {
    fontSize: 11,
    color: theme.colors.textMuted,
  },
  chartBox: {
    width: '100%',
    height: CHART_HEIGHT,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceContainerLow,
    overflow: 'hidden',
  },
}));
