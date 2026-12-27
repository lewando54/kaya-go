import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { StatusBanner } from '@/components/ui/StatusBanner';
import { TabScreenHeader } from '@/components/ui/TabScreenHeader';
import {
  ChevronRightIcon,
  LessonMiniDiagram,
} from '@/components/ui/GoMotifIcons';
import {
  GO_BASICS_COURSE,
  pickLocalized,
} from '@/domain/course/goBasicsCourse';
import {
  STARTER_COLLECTION_ID,
  STARTER_TSUMEGO_PUZZLES,
} from '@/domain/tsumego/starterPuzzles';
import { useSettingsStore } from '@/stores/settingsStore';
import { useOgsPuzzleCollections } from '@/services/api/ogsHooks';
import { formatOgsRank } from '@/services/api/ogsApi';
import {
  getCompletedCourseLessons,
  listPendingPuzzleSync,
} from '@/services/storage/sqlite';
import { downloadOgsCollectionOffline } from '@/services/tsumego/tsumegoSync';

// Traditional Japanese mineral pigment accents — calm, flat, distinct per lesson
const LESSON_COLORS: Record<string, string> = {
  'lesson-1-liberties': '#3B5B8A',
  'lesson-2-atari': '#B83B2A',
  'lesson-3-ko': '#A65E0B',
  'lesson-4-two-eyes': '#2E6F4E',
  'lesson-5-scoring': '#2B6E75',
  'lesson-6-tactics': '#6E4670',
};

export default function LearnScreen() {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const router = useRouter();
  const locale = useSettingsStore((s) => s.locale);
  const {
    data: ogsCollections,
    isLoading,
    isError,
    refetch,
  } = useOgsPuzzleCollections();

  const [completedLessons, setCompletedLessons] = useState<string[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [downloadingState, setDownloadingState] = useState<{
    id: number;
    progress: string;
  } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getCompletedCourseLessons().then((rows) => {
        if (active) setCompletedLessons(rows);
      });
      void listPendingPuzzleSync().then((rows) => {
        if (active) setPendingSyncCount(rows.length);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  const handleDownloadOffline = async (
    id: number,
    name: string,
    difficulty: string,
  ) => {
    setDownloadingState({ id, progress: '…' });
    try {
      await downloadOgsCollectionOffline(id, name, difficulty, (done, total) => {
        setDownloadingState({ id, progress: `${done}/${total}` });
      });
      setDownloadedIds((prev) => new Set(prev).add(String(id)));
    } finally {
      setDownloadingState(null);
    }
  };

  const courseRatio =
    GO_BASICS_COURSE.length > 0
      ? completedLessons.length / GO_BASICS_COURSE.length
      : 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      testID="learn-screen"
    >
      <TabScreenHeader title={t('learn.title')} />

      {pendingSyncCount > 0 ? (
        <StatusBanner
          message={t('learn.syncPending', { count: pendingSyncCount })}
          tone="info"
        />
      ) : null}

      {/* Interactive Go Fundamentals Course */}
      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>{t('learn.basicsSection')}</Text>
          <Text style={styles.progressText}>
            {t('learn.lessonProgress', {
              completed: completedLessons.length,
              total: GO_BASICS_COURSE.length,
            })}
          </Text>
        </View>
        <Text style={styles.sectionSub}>{t('learn.basicsSubtitle')}</Text>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${Math.round(courseRatio * 100)}%` },
            ]}
          />
        </View>

        <View style={styles.list}>
          {GO_BASICS_COURSE.map((lesson) => {
            const done = completedLessons.includes(lesson.id);
            const accent = LESSON_COLORS[lesson.id] ?? theme.colors.accent;
            const circleColor = done ? theme.colors.success : accent;
            const rawTitle = pickLocalized(lesson.title, locale).replace(
              /^\d+\.\s*/,
              '',
            );

            return (
              <Pressable
                key={lesson.id}
                testID={`course-${lesson.id}`}
                accessibilityRole="button"
                onPress={() => router.push(`/learn/course/${lesson.id}`)}
                android_ripple={
                  Platform.OS === 'android'
                    ? { color: theme.colors.ripple, borderless: false }
                    : undefined
                }
                style={({ pressed }) => [
                  styles.lessonCard,
                  pressed &&
                    Platform.OS !== 'android' &&
                    styles.lessonCardPressed,
                ]}
              >
                {/* Clean, symmetrical mini Go diagram softly placed in background — zero text squeeze */}
                <View pointerEvents="none" style={styles.lessonBgDiagram}>
                  <LessonMiniDiagram
                    lessonId={lesson.id}
                    color={accent}
                    gridColor={accent}
                    size={54}
                  />
                </View>

                {/* Colored numbered circle badge */}
                <View
                  style={[
                    styles.lessonCircle,
                    { backgroundColor: circleColor },
                  ]}
                >
                  <Text style={styles.lessonCircleText}>
                    {done ? '✓' : String(lesson.order)}
                  </Text>
                </View>

                {/* Full-width title & concise summary */}
                <View style={styles.lessonBody}>
                  <Text style={styles.cardTitle}>{rawTitle}</Text>
                  <Text style={styles.cardSub} numberOfLines={2}>
                    {pickLocalized(lesson.summary, locale)}
                  </Text>
                  <View style={styles.lessonMetaRow}>
                    <Text style={styles.lessonStepCount}>
                      {t('learn.stepsCount', { count: lesson.steps.length })}
                    </Text>
                    {done ? (
                      <View style={styles.savedPill}>
                        <Text style={styles.savedTag}>
                          {t('learn.lessonDone')}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <ChevronRightIcon size={18} color={theme.colors.textMuted} />
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Tsumego Puzzles */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('learn.tsumegoSection')}</Text>
        <Text style={styles.sectionSub}>{t('learn.tsumegoSubtitle')}</Text>

        {/* Starter Offline Tsumego Card — clean non-overlapping badge inside metadata row */}
        <Pressable
          testID="tsumego-starter-pack"
          accessibilityRole="button"
          onPress={() => router.push(`/learn/tsumego/${STARTER_COLLECTION_ID}`)}
          android_ripple={
            Platform.OS === 'android'
              ? { color: theme.colors.ripple, borderless: false }
              : undefined
          }
          style={({ pressed }) => [
            styles.starterTsumegoCard,
            pressed && Platform.OS !== 'android' && styles.lessonCardPressed,
          ]}
        >
          <View style={styles.starterBody}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {t('learn.starterPack')}
            </Text>
            <View style={styles.starterMetaRow}>
              <Text style={styles.cardSub}>
                {STARTER_TSUMEGO_PUZZLES.length} Tsumego · 25k–15k
              </Text>
              <View style={styles.savedPill}>
                <Text style={styles.savedTag}>{t('learn.savedOffline')}</Text>
              </View>
            </View>
          </View>
          <ChevronRightIcon size={18} color={theme.colors.textMuted} />
        </Pressable>

        <Text style={styles.subHeader}>{t('learn.ogsCollections')}</Text>
        {isLoading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={theme.colors.accent} />
            <Text style={styles.cardSub}>{t('common.loading')}</Text>
          </View>
        ) : isError ? (
          <SurfaceCard style={{ gap: 10 }}>
            <Text style={styles.cardSub}>{t('errors.networkOffline')}</Text>
            <NativeButton
              size="sm"
              variant="secondary"
              label={t('common.retry')}
              onPress={() => void refetch()}
            />
          </SurfaceCard>
        ) : (
          <View style={styles.list}>
            {(ogsCollections ?? []).slice(0, 15).map((col) => {
              const diff = `${formatOgsRank(col.min_rank)}–${formatOgsRank(col.max_rank)}`;
              const saved = downloadedIds.has(String(col.id));
              const isDownloading = downloadingState?.id === col.id;
              return (
                <SurfaceCard
                  key={col.id}
                  onPress={() => router.push(`/learn/tsumego/${col.id}`)}
                >
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {col.name}
                      </Text>
                      <Text style={styles.cardSub}>
                        {diff} · {col.puzzle_count} Tsumego
                      </Text>
                    </View>
                    <NativeButton
                      size="sm"
                      variant={saved ? 'ghost' : 'secondary'}
                      loading={isDownloading}
                      label={
                        isDownloading
                          ? downloadingState.progress
                          : saved
                            ? t('learn.savedOffline')
                            : t('learn.downloadOffline')
                      }
                      onPress={() =>
                        void handleDownloadOffline(col.id, col.name, diff)
                      }
                    />
                    <ChevronRightIcon size={16} color={theme.colors.textMuted} />
                  </View>
                </SurfaceCard>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    paddingHorizontal: theme.spacing.md,
    gap: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl + 24,
  },
  section: {
    gap: theme.spacing.xs,
  },
  sectionTitle: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    color: theme.colors.textMuted,
  },
  sectionSub: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
  },
  progressTrack: {
    height: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    overflow: 'hidden',
    marginBottom: theme.spacing.xs,
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.success,
    borderRadius: theme.radius.pill,
  },
  subHeader: {
    marginTop: theme.spacing.sm,
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    color: theme.colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  list: {
    gap: theme.spacing.sm,
  },
  lessonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceContainer,
    borderColor: theme.colors.borderStrong,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: theme.radius.md,
    borderCurve: 'continuous',
    padding: theme.spacing.sm,
    overflow: 'hidden',
    position: 'relative',
    elevation: Platform.OS === 'android' ? 1 : 0,
  },
  lessonBgDiagram: {
    position: 'absolute',
    right: 26,
    opacity: 0.14,
  },
  lessonCardPressed: {
    backgroundColor: theme.colors.surfaceSecondary,
    transform: [{ scale: 0.99 }],
  },
  lessonCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lessonCircleText: {
    color: '#FFFFFF',
    fontSize: theme.typography.size.sm,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  lessonBody: {
    flex: 1,
    gap: 2,
  },
  lessonMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginTop: 4,
  },
  lessonStepCount: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  starterTsumegoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceContainer,
    borderColor: theme.colors.success,
    borderWidth: 1.5,
    borderRadius: theme.radius.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
    padding: theme.spacing.md,
    elevation: Platform.OS === 'android' ? 1 : 0,
  },
  starterBody: {
    flex: 1,
    gap: 4,
  },
  starterMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  savedPill: {
    backgroundColor: theme.colors.successMuted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  cardTitle: {
    fontSize: theme.typography.size.md,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    flexShrink: 1,
  },
  cardSub: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
    lineHeight: 19,
  },
  progressText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  savedTag: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.success,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.md,
  },
}));
