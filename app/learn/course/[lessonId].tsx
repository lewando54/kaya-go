import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { SkiaGoban } from '@/components/goban/SkiaGoban';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import {
  AdaptiveGlassGroup,
  AdaptiveSurface,
  canUseLiquidGlass,
} from '@/components/ui/AdaptiveSurface';
import {
  GO_BASICS_COURSE,
  pickLocalized,
  type CourseStep,
} from '@/domain/course/goBasicsCourse';
import {
  computeDynamicCourseOverlays,
  mergeBoardAnnotations,
  mergeBoardConnections,
} from '@/domain/course/boardOverlays';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import type {
  BoardAnnotation,
  BoardConnection,
  BoardSnapshot,
  Coord,
} from '@/domain/go-engine/types';
import { useSettingsStore } from '@/stores/settingsStore';
import { markCourseLessonCompleted } from '@/services/storage/sqlite';
import { boardPalette } from '@/theme/tokens';

function createStepAdapter(step: CourseStep): GoEngineAdapter {
  return new GoEngineAdapter({
    id: `course-${step.id}`,
    width: step.boardSize,
    height: step.boardSize,
    rules: 'japanese',
    handicap: 0,
    komi: 0,
    timeControl: CLOCK_PRESETS.none,
    blackName: 'Black',
    whiteName: 'White',
    initialPlayer: 'black',
    initialState: step.initialState,
  });
}

type LegendKey =
  | 'liberty'
  | 'atari'
  | 'target'
  | 'forbidden'
  | 'eye'
  | 'territory'
  | 'chain'
  | 'cut';

function LegendGlyph({ kind }: { kind: LegendKey }) {
  switch (kind) {
    case 'liberty':
      return (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          <Circle
            cx={7}
            cy={7}
            r={5.5}
            fill="#FFFFFF"
            stroke={boardPalette.libertyMarker}
            strokeWidth={1.5}
          />
          <Circle cx={7} cy={7} r={3.5} fill={boardPalette.libertyMarker} />
        </Svg>
      );
    case 'atari':
      return (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          <Circle cx={7} cy={7} r={6} fill={boardPalette.atariMarker} />
          <Line
            x1={7}
            y1={3.5}
            x2={7}
            y2={7.8}
            stroke="#FFFFFF"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <Circle cx={7} cy={10.3} r={1} fill="#FFFFFF" />
        </Svg>
      );
    case 'target':
      return (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          <Circle
            cx={7}
            cy={7}
            r={5.2}
            fill={boardPalette.targetFill}
            stroke={boardPalette.deadMarker}
            strokeWidth={1.8}
          />
        </Svg>
      );
    case 'forbidden':
      return (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          <Line
            x1={3.5}
            y1={3.5}
            x2={10.5}
            y2={10.5}
            stroke={boardPalette.atariMarker}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <Line
            x1={10.5}
            y1={3.5}
            x2={3.5}
            y2={10.5}
            stroke={boardPalette.atariMarker}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      );
    case 'eye':
      return (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          <Circle
            cx={7}
            cy={7}
            r={5}
            fill="none"
            stroke={boardPalette.eyeMarker}
            strokeWidth={1.8}
          />
          <Circle cx={7} cy={7} r={2} fill={boardPalette.eyeMarker} />
        </Svg>
      );
    case 'territory':
      return (
        <Svg width={18} height={14} viewBox="0 0 18 14">
          <Rect
            x={1.5}
            y={4}
            width={6}
            height={6}
            rx={1.2}
            fill={boardPalette.blackStone}
          />
          <Rect
            x={10.5}
            y={4}
            width={6}
            height={6}
            rx={1.2}
            fill={boardPalette.whiteStone}
            stroke={boardPalette.gridLine}
            strokeWidth={1.2}
          />
        </Svg>
      );
    case 'chain':
      return (
        <Svg width={16} height={14} viewBox="0 0 16 14">
          <Line
            x1={3}
            y1={7}
            x2={13}
            y2={7}
            stroke={boardPalette.chainBridge}
            strokeWidth={3}
            strokeLinecap="round"
          />
          <Circle cx={3.5} cy={7} r={2.5} fill={boardPalette.blackStone} />
          <Circle cx={12.5} cy={7} r={2.5} fill={boardPalette.blackStone} />
        </Svg>
      );
    case 'cut':
      return (
        <Svg width={16} height={14} viewBox="0 0 16 14">
          <Line
            x1={2}
            y1={12}
            x2={14}
            y2={2}
            stroke={boardPalette.atariMarker}
            strokeWidth={1.6}
            strokeDasharray="3 2"
          />
          <Line
            x1={5.5}
            y1={4.5}
            x2={10.5}
            y2={9.5}
            stroke={boardPalette.atariMarker}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      );
  }
}

function collectVisibleLegendKeys(
  annotations: ReadonlyArray<BoardAnnotation>,
  connections: ReadonlyArray<BoardConnection>,
): LegendKey[] {
  const keys = new Set<LegendKey>();
  for (const a of annotations) {
    if (a.kind === 'liberty') keys.add('liberty');
    else if (a.kind === 'atari') keys.add('atari');
    else if (a.kind === 'target') keys.add('target');
    else if (a.kind === 'forbidden') keys.add('forbidden');
    else if (a.kind === 'eye') keys.add('eye');
    else if (a.kind === 'territory_black' || a.kind === 'territory_white') {
      keys.add('territory');
    }
  }
  for (const c of connections) {
    if (c.kind === 'connected') keys.add('chain');
    else if (c.kind === 'cut') keys.add('cut');
  }
  const order: LegendKey[] = [
    'liberty',
    'atari',
    'target',
    'chain',
    'cut',
    'eye',
    'forbidden',
    'territory',
  ];
  return order.filter((k) => keys.has(k));
}

export default function CourseLessonScreen() {
  const { lessonId } = useLocalSearchParams<{ lessonId: string }>();
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const router = useRouter();
  const locale = useSettingsStore((s) => s.locale);
  const settings = useSettingsStore();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const lesson = useMemo(
    () => GO_BASICS_COURSE.find((l) => l.id === lessonId) ?? GO_BASICS_COURSE[0]!,
    [lessonId],
  );

  const [stepIndex, setStepIndex] = useState(0);
  const [solved, setSolved] = useState(false);
  const [wrongTry, setWrongTry] = useState(false);

  const step = lesson.steps[stepIndex]!;
  const isIntroStep = step.kind === 'intro';
  const isLastStep = stepIndex === lesson.steps.length - 1;

  const [engineState, setEngineState] = useState<{
    engine: GoEngineAdapter;
    snapshot: BoardSnapshot;
  }>(() => {
    const adapter = createStepAdapter(step);
    return { engine: adapter, snapshot: adapter.getSnapshot() };
  });

  const loadStep = (nextIdx: number) => {
    const nextStep = lesson.steps[nextIdx]!;
    const adapter = createStepAdapter(nextStep);
    setStepIndex(nextIdx);
    setSolved(false);
    setWrongTry(false);
    setEngineState({ engine: adapter, snapshot: adapter.getSnapshot() });
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  // Re-initialize cleanly if route lessonId changes
  useEffect(() => {
    const firstStep = lesson.steps[0]!;
    const adapter = createStepAdapter(firstStep);
    setStepIndex(0);
    setSolved(false);
    setWrongTry(false);
    setEngineState({ engine: adapter, snapshot: adapter.getSnapshot() });
  }, [lesson]);

  const { annotations, connections } = useMemo(() => {
    if (solved) {
      const dyn = step.solvedDynamicOverlays
        ? computeDynamicCourseOverlays(
            engineState.snapshot,
            step.solvedDynamicOverlays,
          )
        : { annotations: [], connections: [] };
      return {
        annotations: mergeBoardAnnotations(dyn.annotations, step.solvedAnnotations),
        connections: mergeBoardConnections(dyn.connections, step.solvedConnections),
      };
    }

    const dyn = step.dynamicOverlays
      ? computeDynamicCourseOverlays(engineState.snapshot, step.dynamicOverlays)
      : { annotations: [], connections: [] };
    return {
      annotations: mergeBoardAnnotations(dyn.annotations, step.annotations),
      connections: mergeBoardConnections(dyn.connections, step.connections),
    };
  }, [engineState.snapshot, solved, step]);

  const legendKeys = useMemo(
    () => collectVisibleLegendKeys(annotations, connections),
    [annotations, connections],
  );

  const legendLabel = (key: LegendKey): string => {
    switch (key) {
      case 'liberty':
        return t('learn.legendLiberty');
      case 'atari':
        return t('learn.legendAtari');
      case 'target':
        return t('learn.legendTarget');
      case 'forbidden':
        return t('learn.legendForbidden');
      case 'eye':
        return t('learn.legendEye');
      case 'territory':
        return t('learn.legendTerritory');
      case 'chain':
        return t('learn.legendChain');
      case 'cut':
        return t('learn.legendCut');
    }
  };

  const handleIntersection = (coord: Coord) => {
    if (isIntroStep || solved) return;
    const isAccepted = step.acceptedMoves.some(
      (m) => m.x === coord.x && m.y === coord.y,
    );
    if (!isAccepted) {
      setWrongTry(true);
      return;
    }

    const res = engineState.engine.playMove(coord.x, coord.y);
    if (res.ok) {
      setWrongTry(false);
      setSolved(true);
      setEngineState({ engine: engineState.engine, snapshot: res.snapshot });
      if (isLastStep) {
        void markCourseLessonCompleted(lesson.id);
      }
    }
  };

  const canAdvance = isIntroStep || solved;
  const progressRatio = (stepIndex + 1) / lesson.steps.length;
  const boardMaxWidth = Math.min(windowWidth - 36, 356);

  const primaryCtaLabel = !canAdvance
    ? t('learn.playMovePrompt')
    : isLastStep
      ? t('learn.lessonComplete')
      : isIntroStep
        ? t('learn.continueStep')
        : t('learn.nextStep');

  return (
    <>
      <Stack.Screen options={{ title: pickLocalized(lesson.title, locale) }} />
      <View style={styles.screen}>
        {/* Pinned Top Progress Bar — stays locked in place across every step */}
        <View style={styles.progressHeader}>
          <Text style={styles.stepCounter}>
            {t('learn.stepProgress', {
              current: stepIndex + 1,
              total: lesson.steps.length,
            })}
          </Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.round(progressRatio * 100)}%`,
                  backgroundColor: solved
                    ? theme.colors.success
                    : theme.colors.accent,
                },
              ]}
            />
          </View>
        </View>

        {/* Scrollable Lesson Body — ZERO layout shift when tapping right or wrong! */}
        <ScrollView
          ref={scrollRef}
          style={styles.scrollArea}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Concept & Task Card (static height during the step) */}
          <SurfaceCard style={styles.conceptCard}>
            <Text style={styles.stepTitle}>
              {pickLocalized(step.title, locale)}
            </Text>
            <Text style={styles.conceptText}>
              {pickLocalized(step.concept, locale)}
            </Text>
            <View
              style={[
                styles.taskBox,
                isIntroStep ? styles.introSummaryBox : styles.interactiveTaskBox,
              ]}
            >
              {!isIntroStep ? (
                <Text style={styles.taskLabel}>{t('learn.taskLabel')}</Text>
              ) : null}
              <Text style={styles.prompt}>
                {pickLocalized(step.prompt, locale)}
              </Text>
            </View>
          </SurfaceCard>

          {/* Interactive / Illustrative Goban — position stays 100% locked */}
          <View style={styles.boardWrap}>
            <SkiaGoban
              snapshot={engineState.snapshot}
              maxWidth={boardMaxWidth}
              interactive={!isIntroStep && !solved}
              highlightCoords={solved ? [] : (step.highlightCoords ?? [])}
              annotations={annotations}
              connections={connections}
              showCoordinates={settings.showCoordinates}
              hapticsEnabled={settings.hapticsEnabled}
              onIntersectionPress={handleIntersection}
            />
          </View>

          {/* Contextual Legend for currently visible board symbols */}
          <View style={styles.legendRow}>
            {legendKeys.map((key) => (
              <View key={key} style={styles.legendChip}>
                <LegendGlyph kind={key} />
                <Text style={styles.legendText}>{legendLabel(key)}</Text>
              </View>
            ))}
          </View>
        </ScrollView>

        {/* Pinned Bottom Action Dock — floating Liquid Glass on iOS 26 / M3 tonal dock on Android */}
        <View
          style={[
            styles.dockOuter,
            canUseLiquidGlass() && styles.dockOuterFloating,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <AdaptiveSurface variant="chrome" style={styles.bottomDock}>
            {solved ? (
              <View
                style={[
                  styles.feedbackStrip,
                  {
                    backgroundColor: theme.colors.successMuted,
                    borderLeftColor: theme.colors.success,
                  },
                ]}
              >
                <Text
                  style={[styles.feedbackText, { color: theme.colors.success }]}
                >
                  {pickLocalized(step.explanation, locale)}
                </Text>
              </View>
            ) : wrongTry ? (
              <View
                style={[
                  styles.feedbackStrip,
                  {
                    backgroundColor: theme.colors.warningMuted,
                    borderLeftColor: theme.colors.warning,
                  },
                ]}
              >
                <Text
                  style={[styles.feedbackText, { color: theme.colors.warning }]}
                >
                  {step.wrongHint
                    ? pickLocalized(step.wrongHint, locale)
                    : t('learn.tryAgain')}
                </Text>
              </View>
            ) : null}

            <AdaptiveGlassGroup spacing={10} style={styles.navRow}>
              <View style={styles.prevBtnWrap}>
                <NativeButton
                  size="lg"
                  variant="secondary"
                  disabled={stepIndex === 0}
                  label={t('learn.prevStep')}
                  onPress={() => loadStep(stepIndex - 1)}
                />
              </View>
              <View style={styles.nextBtnWrap}>
                <NativeButton
                  size="lg"
                  disabled={!canAdvance}
                  label={primaryCtaLabel}
                  onPress={() => {
                    if (!isLastStep) {
                      loadStep(stepIndex + 1);
                    } else {
                      void markCourseLessonCompleted(lesson.id).finally(() => {
                        router.back();
                      });
                    }
                  }}
                />
              </View>
            </AdaptiveGlassGroup>
          </AdaptiveSurface>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  progressHeader: {
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.xs,
    paddingBottom: theme.spacing.xs,
    gap: 6,
    backgroundColor: theme.colors.background,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  stepCounter: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: theme.colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: theme.radius.pill,
  },
  scrollArea: {
    flex: 1,
  },
  content: {
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
    paddingBottom: theme.spacing.lg,
  },
  conceptCard: {
    gap: theme.spacing.xs,
  },
  stepTitle: {
    fontSize: theme.typography.size.lg,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    lineHeight: theme.typography.lineHeight.lg,
  },
  conceptText: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  taskBox: {
    borderRadius: theme.radius.sm,
    padding: theme.spacing.sm,
    gap: 3,
    marginTop: 2,
  },
  interactiveTaskBox: {
    backgroundColor: theme.colors.accentMuted,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.accent,
  },
  introSummaryBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.borderStrong,
  },
  taskLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: theme.colors.accent,
  },
  prompt: {
    fontSize: theme.typography.size.sm,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    lineHeight: 19,
  },
  boardWrap: {
    alignItems: 'center',
    paddingVertical: 2,
  },
  legendRow: {
    minHeight: 32,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: theme.spacing.xs,
  },
  legendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  legendText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  dockOuter: {
    paddingHorizontal: theme.spacing.sm,
    paddingTop: theme.spacing.xs,
    backgroundColor: theme.colors.background,
  },
  dockOuterFloating: {
    backgroundColor: 'transparent',
  },
  bottomDock: {
    padding: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  feedbackStrip: {
    borderRadius: theme.radius.sm,
    borderLeftWidth: 3,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
  },
  feedbackText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    lineHeight: 18,
  },
  navRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  prevBtnWrap: {
    flex: 1,
  },
  nextBtnWrap: {
    flex: 2,
  },
}));
