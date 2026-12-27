import React, { useCallback, useMemo, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import {
  Canvas,
  Circle,
  Group,
  Line,
  Rect,
  RoundedRect,
  vec,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { StyleSheet } from 'react-native-unistyles';
import {
  getStarPoints,
  toPrettyCoord,
} from '@/domain/go-engine/GoEngineAdapter';
import type { BoardSnapshot, Coord, StoneColor } from '@/domain/go-engine/types';
import { boardPalette } from '@/theme/tokens';

export interface SkiaGobanProps {
  snapshot: BoardSnapshot;
  /** When true, first tap previews a ghost stone and caller confirms via CTA */
  confirmMove?: boolean;
  /** Externally controlled preview intersection (e.g. for Confirm Move button) */
  pendingCoord?: Coord | null;
  onPendingCoordChange?: (coord: Coord | null) => void;
  /** Called when an intersection is committed (immediately if !confirmMove) */
  onIntersectionPress: (coord: Coord) => void;
  showCoordinates?: boolean;
  hapticsEnabled?: boolean;
  interactive?: boolean;
  /** Optional highlights (e.g. hints in Go basics course) */
  highlightCoords?: ReadonlyArray<Coord>;
  /** Color of ghost preview stone (defaults to snapshot.turn) */
  previewColor?: StoneColor;
  maxWidth?: number;
}

const COLUMN_LETTERS = 'ABCDEFGHJKLMNOPQRST';

export function SkiaGoban({
  snapshot,
  confirmMove = false,
  pendingCoord = null,
  onPendingCoordChange,
  onIntersectionPress,
  showCoordinates = true,
  hapticsEnabled = true,
  interactive = true,
  highlightCoords = [],
  previewColor,
  maxWidth,
}: SkiaGobanProps) {
  const { width: windowWidth } = useWindowDimensions();
  const maxBoardPx = Math.floor(Math.min(maxWidth ?? windowWidth - 24, 540));

  const cols = snapshot.width;
  const rows = snapshot.height;
  const maxDim = Math.max(cols, rows);
  const padding = showCoordinates
    ? Math.max(18, Math.round(maxBoardPx * 0.055))
    : Math.round(maxBoardPx * 0.045);
  const innerMax = maxBoardPx - padding * 2;
  const step = maxDim > 1 ? innerMax / (maxDim - 1) : innerMax;
  const innerWidth = step * Math.max(0, cols - 1);
  const innerHeight = step * Math.max(0, rows - 1);
  const boardWidthPx = Math.round(innerWidth + padding * 2);
  const boardHeightPx = Math.round(innerHeight + padding * 2);
  const boardPx = boardWidthPx;
  const gridSize = cols;
  const stoneRadius = step * 0.465;

  const [dragPreview, setDragPreview] = useState<Coord | null>(null);

  // Zoom & pan shared values for crisp 19×19 ergonomics
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const starPoints = useMemo(
    () => (cols === rows ? getStarPoints(cols) : []),
    [cols, rows],
  );

  // Subtle deterministic procedural wood grain lines (matte, low-contrast)
  const grainStripes = useMemo(() => {
    const count = 24;
    return Array.from({ length: count }, (_, idx) => ({
      y: (boardHeightPx / count) * idx,
      height: boardHeightPx / count,
      color:
        idx % 3 === 0
          ? boardPalette.kayaGrainDark
          : idx % 2 === 0
            ? boardPalette.kayaGrainLight
            : boardPalette.kayaBase,
      opacity: idx % 3 === 0 ? 0.12 : 0.08,
    }));
  }, [boardHeightPx]);

  const pointToCoord = useCallback(
    (localX: number, localY: number, applyTouchOffset: boolean): Coord | null => {
      // Shift upward slightly during drag on dense 19×19 boards so finger never obscures intersection
      const offsetY = applyTouchOffset && gridSize >= 13 ? -step * 1.15 : 0;
      const gx = Math.round((localX - padding) / step);
      const gy = Math.round((localY + offsetY - padding) / step);
      if (gx < 0 || gy < 0 || gx >= gridSize || gy >= snapshot.height) {
        return null;
      }
      return { x: gx, y: gy };
    },
    [gridSize, padding, snapshot.height, step],
  );

  const handleCommittedIntersection = useCallback(
    (coord: Coord) => {
      if (!interactive) return;

      if (snapshot.phase === 'stone removal') {
        if (hapticsEnabled) {
          void Haptics.selectionAsync();
        }
        onIntersectionPress(coord);
        return;
      }

      if (confirmMove) {
        if (hapticsEnabled) {
          void Haptics.selectionAsync();
        }
        onPendingCoordChange?.(coord);
      } else {
        if (hapticsEnabled) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        onIntersectionPress(coord);
      }
    },
    [
      confirmMove,
      hapticsEnabled,
      interactive,
      onIntersectionPress,
      onPendingCoordChange,
      snapshot.phase,
    ],
  );

  const handleTapJS = useCallback(
    (x: number, y: number) => {
      const coord = pointToCoord(x, y, false);
      if (coord) {
        handleCommittedIntersection(coord);
      }
    },
    [handleCommittedIntersection, pointToCoord],
  );

  const handleDragMoveJS = useCallback(
    (x: number, y: number) => {
      if (!interactive || snapshot.phase !== 'play') return;
      const coord = pointToCoord(x, y, true);
      setDragPreview(coord);
    },
    [interactive, pointToCoord, snapshot.phase],
  );

  const handleDragEndJS = useCallback(
    (x: number, y: number) => {
      const coord = pointToCoord(x, y, true);
      setDragPreview(null);
      if (coord) {
        handleCommittedIntersection(coord);
      }
    },
    [handleCommittedIntersection, pointToCoord],
  );

  const resetZoomJS = useCallback(() => {
    scale.value = withTiming(1, { duration: 180 });
    translateX.value = withTiming(0, { duration: 180 });
    translateY.value = withTiming(0, { duration: 180 });
    savedScale.value = 1;
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
  }, [savedScale, savedTranslateX, savedTranslateY, scale, translateX, translateY]);

  const clampTranslation = (val: number, currentScale: number): number => {
    'worklet';
    const maxOffset = ((currentScale - 1) * boardPx) / 2;
    return Math.max(-maxOffset, Math.min(maxOffset, val));
  };

  const pinchGesture = Gesture.Pinch()
    .onUpdate((event) => {
      const nextScale = Math.max(1, Math.min(2.5, savedScale.value * event.scale));
      scale.value = nextScale;
      translateX.value = clampTranslation(translateX.value, nextScale);
      translateY.value = clampTranslation(translateY.value, nextScale);
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value <= 1.03) {
        scale.value = withTiming(1, { duration: 150 });
        translateX.value = withTiming(0, { duration: 150 });
        translateY.value = withTiming(0, { duration: 150 });
        savedScale.value = 1;
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
      }
    });

  const panGesture = Gesture.Pan()
    .minPointers(1)
    .onUpdate((event) => {
      if (scale.value > 1.05) {
        translateX.value = clampTranslation(
          savedTranslateX.value + event.translationX,
          scale.value,
        );
        translateY.value = clampTranslation(
          savedTranslateY.value + event.translationY,
          scale.value,
        );
      } else {
        runOnJS(handleDragMoveJS)(event.x, event.y);
      }
    })
    .onEnd((event) => {
      if (scale.value > 1.05) {
        savedTranslateX.value = translateX.value;
        savedTranslateY.value = translateY.value;
      } else {
        runOnJS(handleDragEndJS)(event.x, event.y);
      }
    });

  const tapGesture = Gesture.Tap().onEnd((event) => {
    runOnJS(handleTapJS)(event.x, event.y);
  });

  const doubleTapReset = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1.05) {
        runOnJS(resetZoomJS)();
      }
    });

  const composedGesture = Gesture.Simultaneous(
    pinchGesture,
    Gesture.Exclusive(doubleTapReset, panGesture, tapGesture),
  );

  const animatedBoardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  const activePreview = dragPreview ?? pendingCoord;
  const ghostColor = previewColor ?? snapshot.turn;

  // Build render list of placed stones
  const stones = useMemo(() => {
    const list: Array<{
      x: number;
      y: number;
      color: 1 | 2;
      isDead: boolean;
    }> = [];
    for (let y = 0; y < snapshot.height; y += 1) {
      for (let x = 0; x < snapshot.width; x += 1) {
        const idx = y * snapshot.width + x;
        const val = snapshot.cells[idx];
        if (val === 1 || val === 2) {
          list.push({
            x,
            y,
            color: val,
            isDead: snapshot.removedMask[idx] === 1,
          });
        }
      }
    }
    return list;
  }, [snapshot.cells, snapshot.height, snapshot.removedMask, snapshot.width]);

  const territories = useMemo(() => {
    const list: Array<{ x: number; y: number; owner: 1 | 2 }> = [];
    if (snapshot.phase !== 'stone removal' && snapshot.phase !== 'finished') {
      return list;
    }
    for (let y = 0; y < snapshot.height; y += 1) {
      for (let x = 0; x < snapshot.width; x += 1) {
        const owner = snapshot.territoryMask[y * snapshot.width + x];
        if (owner === 1 || owner === 2) {
          list.push({ x, y, owner });
        }
      }
    }
    return list;
  }, [snapshot.height, snapshot.phase, snapshot.territoryMask, snapshot.width]);

  return (
    <View style={styles.outerFrame}>
      {activePreview ? (
        <View style={styles.coordChip}>
          <Text style={styles.coordChipText}>
            {toPrettyCoord(activePreview.x, activePreview.y, snapshot.height)}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.viewport,
          { width: boardWidthPx, height: boardHeightPx },
        ]}
      >
        <GestureDetector gesture={composedGesture}>
          <Animated.View
            style={[
              { width: boardWidthPx, height: boardHeightPx },
              animatedBoardStyle,
            ]}
          >
            <Canvas style={{ width: boardWidthPx, height: boardHeightPx }}>
              {/* Kaya wood base */}
              <RoundedRect
                x={0}
                y={0}
                width={boardWidthPx}
                height={boardHeightPx}
                r={6}
                color={boardPalette.kayaBase}
              />

              {/* Subtle procedural grain */}
              {grainStripes.map((stripe, idx) => (
                <Rect
                  key={`g-${idx}`}
                  x={0}
                  y={stripe.y}
                  width={boardWidthPx}
                  height={stripe.height}
                  color={stripe.color}
                  opacity={stripe.opacity}
                />
              ))}

              {/* Grid lines */}
              <Group>
                {Array.from({ length: rows }, (_, r) => {
                  const y = padding + r * step;
                  const strokeWidth = r === 0 || r === rows - 1 ? 1.4 : 0.85;
                  return (
                    <Line
                      key={`hline-${r}`}
                      p1={vec(padding, y)}
                      p2={vec(padding + innerWidth, y)}
                      color={boardPalette.gridLine}
                      strokeWidth={strokeWidth}
                    />
                  );
                })}
                {Array.from({ length: cols }, (_, c) => {
                  const x = padding + c * step;
                  const strokeWidth = c === 0 || c === cols - 1 ? 1.4 : 0.85;
                  return (
                    <Line
                      key={`vline-${c}`}
                      p1={vec(x, padding)}
                      p2={vec(x, padding + innerHeight)}
                      color={boardPalette.gridLine}
                      strokeWidth={strokeWidth}
                    />
                  );
                })}
              </Group>

              {/* Hoshi star points */}
              {starPoints.map((pt) => (
                <Circle
                  key={`star-${pt.x}-${pt.y}`}
                  cx={padding + pt.x * step}
                  cy={padding + pt.y * step}
                  r={Math.max(2.2, step * 0.1)}
                  color={boardPalette.starPoint}
                />
              ))}

              {/* Optional tutorial highlight rings */}
              {highlightCoords.map((pt) => (
                <Circle
                  key={`hl-${pt.x}-${pt.y}`}
                  cx={padding + pt.x * step}
                  cy={padding + pt.y * step}
                  r={stoneRadius * 0.72}
                  color={boardPalette.deadMarker}
                  style="stroke"
                  strokeWidth={2}
                />
              ))}

              {/* Territory markers in scoring / finished phase */}
              {territories.map((t) => {
                const sz = Math.max(5, step * 0.28);
                return (
                  <Rect
                    key={`ter-${t.x}-${t.y}`}
                    x={padding + t.x * step - sz / 2}
                    y={padding + t.y * step - sz / 2}
                    width={sz}
                    height={sz}
                    color={
                      t.owner === 1
                        ? boardPalette.territoryBlack
                        : boardPalette.territoryWhite
                    }
                  />
                );
              })}

              {/* Stones with subtle matte contact shadow */}
              {stones.map((s) => {
                const cx = padding + s.x * step;
                const cy = padding + s.y * step;
                const opacity = s.isDead ? 0.42 : 1;
                return (
                  <Group key={`st-${s.x}-${s.y}`} opacity={opacity}>
                    <Circle
                      cx={cx + stoneRadius * 0.08}
                      cy={cy + stoneRadius * 0.1}
                      r={stoneRadius}
                      color={boardPalette.stoneShadow}
                    />
                    <Circle
                      cx={cx}
                      cy={cy}
                      r={stoneRadius}
                      color={
                        s.color === 1
                          ? boardPalette.blackStone
                          : boardPalette.whiteStone
                      }
                    />
                    {s.color === 2 ? (
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius}
                        color={boardPalette.whiteStoneEdge}
                        style="stroke"
                        strokeWidth={0.9}
                      />
                    ) : (
                      <Circle
                        cx={cx - stoneRadius * 0.24}
                        cy={cy - stoneRadius * 0.24}
                        r={stoneRadius * 0.22}
                        color={boardPalette.blackStoneHighlight}
                        opacity={0.45}
                      />
                    )}
                    {s.isDead ? (
                      <Group>
                        <Line
                          p1={vec(cx - stoneRadius * 0.45, cy - stoneRadius * 0.45)}
                          p2={vec(cx + stoneRadius * 0.45, cy + stoneRadius * 0.45)}
                          color={boardPalette.deadMarker}
                          strokeWidth={2.2}
                        />
                        <Line
                          p1={vec(cx + stoneRadius * 0.45, cy - stoneRadius * 0.45)}
                          p2={vec(cx - stoneRadius * 0.45, cy + stoneRadius * 0.45)}
                          color={boardPalette.deadMarker}
                          strokeWidth={2.2}
                        />
                      </Group>
                    ) : null}
                  </Group>
                );
              })}

              {/* Last move indicator ring */}
              {snapshot.lastMove ? (
                (() => {
                  const lm = snapshot.lastMove;
                  const cell = snapshot.cells[lm.y * snapshot.width + lm.x];
                  if (cell !== 1 && cell !== 2) return null;
                  return (
                    <Circle
                      cx={padding + lm.x * step}
                      cy={padding + lm.y * step}
                      r={stoneRadius * 0.42}
                      color={
                        cell === 1
                          ? boardPalette.lastMoveOnBlack
                          : boardPalette.lastMoveOnWhite
                      }
                      style="stroke"
                      strokeWidth={Math.max(1.5, stoneRadius * 0.14)}
                    />
                  );
                })()
              ) : null}

              {/* Ghost stone & subtle crosshair for Confirm Move / touch-offset drag */}
              {activePreview && snapshot.phase === 'play' ? (
                <Group>
                  <Line
                    p1={vec(padding, padding + activePreview.y * step)}
                    p2={vec(padding + innerWidth, padding + activePreview.y * step)}
                    color={boardPalette.deadMarker}
                    strokeWidth={1}
                    opacity={0.45}
                  />
                  <Line
                    p1={vec(padding + activePreview.x * step, padding)}
                    p2={vec(padding + activePreview.x * step, padding + innerHeight)}
                    color={boardPalette.deadMarker}
                    strokeWidth={1}
                    opacity={0.45}
                  />
                  <Circle
                    cx={padding + activePreview.x * step}
                    cy={padding + activePreview.y * step}
                    r={stoneRadius}
                    color={
                      ghostColor === 'black'
                        ? boardPalette.ghostBlack
                        : boardPalette.ghostWhite
                    }
                  />
                </Group>
              ) : null}
            </Canvas>

            {/* Lightweight coordinate labels overlaid along edges */}
            {showCoordinates ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
                {Array.from({ length: cols }, (_, c) => {
                  const pos = padding + c * step;
                  const fontSize = maxDim >= 19 ? 8 : 10;
                  return (
                    <Text
                      key={`col-${c}`}
                      style={[
                        styles.coordLabel,
                        {
                          fontSize,
                          left: pos - 6,
                          top: 2,
                        },
                      ]}
                    >
                      {COLUMN_LETTERS[c]}
                    </Text>
                  );
                })}
                {Array.from({ length: rows }, (_, r) => {
                  const pos = padding + r * step;
                  const fontSize = maxDim >= 19 ? 8 : 10;
                  return (
                    <Text
                      key={`row-${r}`}
                      style={[
                        styles.coordLabel,
                        {
                          fontSize,
                          left: 2,
                          top: pos - fontSize * 0.65,
                        },
                      ]}
                    >
                      {rows - r}
                    </Text>
                  );
                })}
              </View>
            ) : null}
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  outerFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewport: {
    overflow: 'hidden',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.board.kayaBorder,
  },
  coordLabel: {
    position: 'absolute',
    width: 12,
    textAlign: 'center',
    color: theme.board.coordinateText,
    fontWeight: '600',
  },
  coordChip: {
    position: 'absolute',
    top: -28,
    zIndex: 10,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.borderStrong,
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.spacing.xs,
    paddingVertical: 2,
  },
  coordChipText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
}));
