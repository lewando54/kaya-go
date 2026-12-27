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
import type {
  BoardAnnotation,
  BoardConnection,
  BoardSnapshot,
  Coord,
  StoneColor,
} from '@/domain/go-engine/types';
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
  /** Pedagogical markers (liberties, Atari badges, eyes, forbidden points, labels) */
  annotations?: ReadonlyArray<BoardAnnotation>;
  /** Visual chain bridges and diagonal cut indicators */
  connections?: ReadonlyArray<BoardConnection>;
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
  annotations = [],
  connections = [],
  previewColor,
  maxWidth,
}: SkiaGobanProps) {
  const { width: windowWidth } = useWindowDimensions();
  const maxBoardPx = Math.floor(Math.min(maxWidth ?? windowWidth - 24, 540));

  const cols = snapshot.width;
  const rows = snapshot.height;
  const maxDim = Math.max(cols, rows);
  const coordGutter = showCoordinates ? (maxDim >= 19 ? 14 : 18) : 6;
  const edgeMargin = 4;
  const usable = Math.max(40, maxBoardPx - 2 * (coordGutter + edgeMargin));
  const step = maxDim > 1 ? usable / (maxDim - 1 + 0.96) : usable;
  const stoneRadius = step * 0.465;
  const padding = Math.round(coordGutter + stoneRadius + edgeMargin);
  const innerWidth = step * Math.max(0, cols - 1);
  const innerHeight = step * Math.max(0, rows - 1);
  const boardWidthPx = Math.round(innerWidth + padding * 2);
  const boardHeightPx = Math.round(innerHeight + padding * 2);
  const boardPx = boardWidthPx;
  const gridSize = cols;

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

  const labelAnnotations = useMemo(
    () =>
      annotations.filter(
        (a) =>
          (a.kind === 'label' ||
            a.kind === 'candidate' ||
            a.kind === 'quality_ring') &&
          Boolean(a.label),
      ),
    [annotations],
  );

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

              {/* Connected chain bridges & diagonal cut indicators (drawn under stones) */}
              {connections.map((conn, idx) => {
                const x1 = padding + conn.from.x * step;
                const y1 = padding + conn.from.y * step;
                const x2 = padding + conn.to.x * step;
                const y2 = padding + conn.to.y * step;
                if (conn.kind === 'connected') {
                  return (
                    <Line
                      key={`conn-${idx}`}
                      p1={vec(x1, y1)}
                      p2={vec(x2, y2)}
                      color={boardPalette.chainBridge}
                      strokeWidth={Math.max(5, step * 0.24)}
                      strokeCap="round"
                      opacity={0.78}
                    />
                  );
                }
                // Dashed diagonal cut indicator with perpendicular slash at midpoint
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2;
                const dx = x2 - x1;
                const dy = y2 - y1;
                const len = Math.hypot(dx, dy) || 1;
                const ux = dx / len;
                const uy = dy / len;
                const slashHalf = step * 0.22;
                return (
                  <Group key={`cut-${idx}`} opacity={0.88}>
                    <Line
                      p1={vec(x1 + ux * stoneRadius * 0.9, y1 + uy * stoneRadius * 0.9)}
                      p2={vec(mx - ux * step * 0.08, my - uy * step * 0.08)}
                      color={boardPalette.atariMarker}
                      strokeWidth={2}
                      strokeCap="round"
                    />
                    <Line
                      p1={vec(mx + ux * step * 0.08, my + uy * step * 0.08)}
                      p2={vec(x2 - ux * stoneRadius * 0.9, y2 - uy * stoneRadius * 0.9)}
                      color={boardPalette.atariMarker}
                      strokeWidth={2}
                      strokeCap="round"
                    />
                    <Line
                      p1={vec(mx - uy * slashHalf, my + ux * slashHalf)}
                      p2={vec(mx + uy * slashHalf, my - ux * slashHalf)}
                      color={boardPalette.atariMarker}
                      strokeWidth={2.4}
                      strokeCap="round"
                    />
                  </Group>
                );
              })}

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

              {/* Intersection-level annotations drawn under stones (territory, eyes, liberties, targets, forbidden) */}
              {annotations.map((ann, idx) => {
                const cx = padding + ann.x * step;
                const cy = padding + ann.y * step;
                if (ann.kind === 'territory_black' || ann.kind === 'territory_white') {
                  const sz = Math.max(8, step * 0.34);
                  return (
                    <Group key={`ann-ter-${idx}`}>
                      <RoundedRect
                        x={cx - sz / 2}
                        y={cy - sz / 2}
                        width={sz}
                        height={sz}
                        r={2}
                        color={
                          ann.kind === 'territory_black'
                            ? boardPalette.blackStone
                            : boardPalette.whiteStone
                        }
                        opacity={ann.kind === 'territory_black' ? 0.78 : 0.92}
                      />
                      {ann.kind === 'territory_white' ? (
                        <RoundedRect
                          x={cx - sz / 2}
                          y={cy - sz / 2}
                          width={sz}
                          height={sz}
                          r={2}
                          color={boardPalette.gridLine}
                          style="stroke"
                          strokeWidth={1.1}
                          opacity={0.7}
                        />
                      ) : null}
                    </Group>
                  );
                }
                if (ann.kind === 'eye') {
                  return (
                    <Group key={`ann-eye-${idx}`}>
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.56}
                        color="#FFFFFF"
                        opacity={0.75}
                      />
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.56}
                        color={boardPalette.eyeMarker}
                        style="stroke"
                        strokeWidth={2.4}
                      />
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.22}
                        color={boardPalette.eyeMarker}
                      />
                    </Group>
                  );
                }
                if (ann.kind === 'liberty') {
                  return (
                    <Group key={`ann-lib-${idx}`}>
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={Math.max(5.5, stoneRadius * 0.34)}
                        color="#FFFFFF"
                      />
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={Math.max(4, stoneRadius * 0.25)}
                        color={boardPalette.libertyMarker}
                      />
                    </Group>
                  );
                }
                if (ann.kind === 'target') {
                  return (
                    <Group key={`ann-tgt-${idx}`}>
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.74}
                        color={boardPalette.targetFill}
                      />
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.74}
                        color={boardPalette.deadMarker}
                        style="stroke"
                        strokeWidth={2.4}
                      />
                    </Group>
                  );
                }
                if (ann.kind === 'candidate') {
                  const tint = ann.color ?? boardPalette.libertyMarker;
                  return (
                    <Group key={`ann-cand-${idx}`}>
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.84}
                        color={tint}
                        opacity={0.22}
                      />
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.84}
                        color={tint}
                        style="stroke"
                        strokeWidth={2.2}
                      />
                    </Group>
                  );
                }
                if (ann.kind === 'forbidden') {
                  const arm = stoneRadius * 0.42;
                  return (
                    <Group key={`ann-forb-${idx}`}>
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.62}
                        color={boardPalette.forbiddenFill}
                      />
                      <Line
                        p1={vec(cx - arm, cy - arm)}
                        p2={vec(cx + arm, cy + arm)}
                        color={boardPalette.atariMarker}
                        strokeWidth={2.6}
                        strokeCap="round"
                      />
                      <Line
                        p1={vec(cx + arm, cy - arm)}
                        p2={vec(cx - arm, cy + arm)}
                        color={boardPalette.atariMarker}
                        strokeWidth={2.6}
                        strokeCap="round"
                      />
                    </Group>
                  );
                }
                return null;
              })}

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

              {/* Played-move quality rings drawn cleanly on top of stones */}
              {annotations
                .filter((a) => a.kind === 'quality_ring')
                .map((ann, idx) => {
                  const cx = padding + ann.x * step;
                  const cy = padding + ann.y * step;
                  const tint = ann.color ?? boardPalette.libertyMarker;
                  return (
                    <Circle
                      key={`ann-qring-${idx}`}
                      cx={cx}
                      cy={cy}
                      r={stoneRadius * 0.94}
                      color={tint}
                      style="stroke"
                      strokeWidth={2.8}
                    />
                  );
                })}

              {/* Atari warning badges drawn crisp on top of stones */}
              {annotations
                .filter((a) => a.kind === 'atari')
                .map((ann, idx) => {
                  const cx = padding + ann.x * step;
                  const cy = padding + ann.y * step;
                  const badgeR = Math.max(7, stoneRadius * 0.44);
                  return (
                    <Group key={`ann-atari-${idx}`}>
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={stoneRadius * 0.94}
                        color={boardPalette.atariMarker}
                        style="stroke"
                        strokeWidth={2.5}
                      />
                      <Circle
                        cx={cx}
                        cy={cy}
                        r={badgeR}
                        color={boardPalette.atariMarker}
                      />
                      <Line
                        p1={vec(cx, cy - badgeR * 0.48)}
                        p2={vec(cx, cy + badgeR * 0.08)}
                        color="#FFFFFF"
                        strokeWidth={Math.max(2, badgeR * 0.24)}
                        strokeCap="round"
                      />
                      <Circle
                        cx={cx}
                        cy={cy + badgeR * 0.44}
                        r={Math.max(1.2, badgeR * 0.14)}
                        color="#FFFFFF"
                      />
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

            {/* Text, candidate, and corner quality badge annotations overlaid over intersections */}
            {labelAnnotations.length > 0 ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
                {labelAnnotations.map((ann, idx) => {
                  const cx = padding + ann.x * step;
                  const cy = padding + ann.y * step;
                  if (ann.kind === 'candidate') {
                    const size = Math.max(20, Math.min(28, Math.round(stoneRadius * 1.05)));
                    const bg = ann.color ?? boardPalette.libertyMarker;
                    return (
                      <View
                        key={`cand-lbl-${idx}`}
                        style={[
                          styles.candidateBadge,
                          {
                            width: size,
                            height: size,
                            borderRadius: size / 2,
                            backgroundColor: bg,
                            left: cx - size / 2,
                            top: cy - size / 2,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.candidateBadgeText,
                            { fontSize: size >= 24 ? 12 : 10 },
                          ]}
                        >
                          {ann.label}
                        </Text>
                      </View>
                    );
                  }
                  if (ann.kind === 'quality_ring') {
                    const size = Math.max(16, Math.min(22, Math.round(stoneRadius * 0.78)));
                    const bg = ann.color ?? boardPalette.libertyMarker;
                    const offset = stoneRadius * 0.62;
                    return (
                      <View
                        key={`qring-lbl-${idx}`}
                        style={[
                          styles.qualityCornerBadge,
                          {
                            minWidth: size,
                            height: size,
                            borderRadius: size / 2,
                            backgroundColor: bg,
                            left: cx + offset - size / 2,
                            top: cy - offset - size / 2,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.qualityCornerText,
                            { fontSize: size >= 20 ? 10 : 9 },
                          ]}
                        >
                          {ann.label}
                        </Text>
                      </View>
                    );
                  }
                  const pillW = Math.max(24, (ann.label?.length ?? 1) * 9 + 12);
                  return (
                    <View
                      key={`lbl-${idx}`}
                      style={[
                        styles.annotationLabelPill,
                        {
                          width: pillW,
                          left: cx - pillW / 2,
                          top: cy - 11,
                        },
                      ]}
                    >
                      <Text style={styles.annotationLabelText}>
                        {ann.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}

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
                          left: pos - 7,
                          top: 4,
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
                          left: 3,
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
    width: 14,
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
  annotationLabelPill: {
    position: 'absolute',
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(27, 29, 32, 0.88)',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  annotationLabelText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  candidateBadge: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  candidateBadgeText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  qualityCornerBadge: {
    position: 'absolute',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qualityCornerText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
}));
