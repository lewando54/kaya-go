import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { SkiaGoban } from '@/components/goban/SkiaGoban';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { StatusBanner } from '@/components/ui/StatusBanner';
import {
  GO_BASICS_COURSE,
  pickLocalized,
} from '@/domain/course/goBasicsCourse';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import type { BoardSnapshot, Coord } from '@/domain/go-engine/types';
import { useSettingsStore } from '@/stores/settingsStore';
import { markCourseLessonCompleted } from '@/services/storage/sqlite';

export default function CourseLessonScreen() {
  const { lessonId } = useLocalSearchParams<{ lessonId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const locale = useSettingsStore((s) => s.locale);
  const settings = useSettingsStore();

  const lesson = useMemo(
    () => GO_BASICS_COURSE.find((l) => l.id === lessonId) ?? GO_BASICS_COURSE[0]!,
    [lessonId],
  );

  const [stepIndex, setStepIndex] = useState(0);
  const [solved, setSolved] = useState(false);
  const [wrongTry, setWrongTry] = useState(false);

  const step = lesson.steps[stepIndex]!;

  const [engineState, setEngineState] = useState<{
    engine: GoEngineAdapter;
    snapshot: BoardSnapshot;
  }>(() => {
    const adapter = new GoEngineAdapter({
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
    return { engine: adapter, snapshot: adapter.getSnapshot() };
  });

  const loadStep = (nextIdx: number) => {
    const nextStep = lesson.steps[nextIdx]!;
    const adapter = new GoEngineAdapter({
      id: `course-${nextStep.id}`,
      width: nextStep.boardSize,
      height: nextStep.boardSize,
      rules: 'japanese',
      handicap: 0,
      komi: 0,
      timeControl: CLOCK_PRESETS.none,
      blackName: 'Black',
      whiteName: 'White',
      initialPlayer: 'black',
      initialState: nextStep.initialState,
    });
    setStepIndex(nextIdx);
    setSolved(false);
    setWrongTry(false);
    setEngineState({ engine: adapter, snapshot: adapter.getSnapshot() });
  };

  // Re-initialize board cleanly if route lessonId changes
  useEffect(() => {
    const firstStep = lesson.steps[0]!;
    const adapter = new GoEngineAdapter({
      id: `course-${firstStep.id}`,
      width: firstStep.boardSize,
      height: firstStep.boardSize,
      rules: 'japanese',
      handicap: 0,
      komi: 0,
      timeControl: CLOCK_PRESETS.none,
      blackName: 'Black',
      whiteName: 'White',
      initialPlayer: 'black',
      initialState: firstStep.initialState,
    });
    setStepIndex(0);
    setSolved(false);
    setWrongTry(false);
    setEngineState({ engine: adapter, snapshot: adapter.getSnapshot() });
  }, [lesson]);

  const handleIntersection = (coord: Coord) => {
    if (solved) return;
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
      if (stepIndex === lesson.steps.length - 1) {
        void markCourseLessonCompleted(lesson.id);
      }
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: pickLocalized(lesson.title, locale) }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <SurfaceCard>
          <Text style={styles.prompt}>{pickLocalized(step.prompt, locale)}</Text>
        </SurfaceCard>

        {wrongTry ? (
          <StatusBanner message={t('learn.tryAgain')} tone="warning" />
        ) : null}
        {solved ? (
          <StatusBanner
            message={pickLocalized(step.explanation, locale)}
            tone="success"
          />
        ) : null}

        <View style={styles.boardWrap}>
          <SkiaGoban
            snapshot={engineState.snapshot}
            highlightCoords={solved ? [] : (step.highlightCoords ?? [])}
            showCoordinates={settings.showCoordinates}
            hapticsEnabled={settings.hapticsEnabled}
            onIntersectionPress={handleIntersection}
          />
        </View>

        {solved ? (
          <NativeButton
            size="lg"
            label={
              stepIndex + 1 < lesson.steps.length
                ? t('learn.nextStep')
                : t('learn.lessonComplete')
            }
            onPress={() => {
              if (stepIndex + 1 < lesson.steps.length) {
                loadStep(stepIndex + 1);
              } else {
                void markCourseLessonCompleted(lesson.id).finally(() => {
                  router.back();
                });
              }
            }}
          />
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: theme.spacing.md,
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.xxl,
  },
  prompt: {
    fontSize: theme.typography.size.md,
    color: theme.colors.textPrimary,
    lineHeight: theme.typography.lineHeight.md,
  },
  boardWrap: {
    alignItems: 'center',
  },
}));
