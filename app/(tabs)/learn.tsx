import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { StatusBanner } from '@/components/ui/StatusBanner';
import {
  ChevronRightIcon,
  LessonMotifWatermark,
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
const LESSON_COLORS: Record<string, { badge: string; tint: string }> = {
  'lesson-1-liberties': { badge: '#3B5B8A', tint: '#EBF0F7' },
  'lesson-2-atari': { badge: '#B83B2A', tint: '#F7E7E4' },
  'lesson-3-ko': { badge: '#A65E0B', tint: '#F7EEDB' },
  'lesson-4-two-eyes': { badge: '#2E6F4E', tint: '#E4F1EA' },
  'lesson-5-scoring': { badge: '#2B6E75', tint: '#E3F0F1' },
  'lesson-6-tactics': { badge: '#6E4670', tint: '#F0E9F1' },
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

  useEffect(() => {
    void getCompletedCourseLessons().then(setCompletedLessons);
    void listPendingPuzzleSync().then((rows) => setPendingSyncCount(rows.length));
  }, []);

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
      testID="learn-screen"
    >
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

        {/* Course completion progress bar (Nielsen #1 Visibility of System Status) */}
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
            const palette = LESSON_COLORS[lesson.id] ?? {
              badge: theme.colors.accent,
              tint: theme.colors.accentMuted,
            };
            const circleColor = done ? theme.colors.success : palette.badge;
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
                style={({ pressed }) => [
                  styles.lessonCard,
                  pressed && styles.lessonCardPressed,
                ]}
              >
                {/* Subtle tinted Go-motif watermark in the right background */}
                <View pointerEvents="none" style={styles.watermarkWrap}>
                  <LessonMotifWatermark
                    lessonId={lesson.id}
                    color={palette.badge}
                    size={74}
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

                <View style={styles.lessonBody}>
                  <Text style={styles.cardTitle}>{rawTitle}</Text>
                  <Text style={styles.cardSub} numberOfLines={2}>
                    {pickLocalized(lesson.summary, locale)}
                  </Text>
                  <View style={styles.lessonMetaRow}>
                    <View
                      style={[
                        styles.lessonPill,
                        {
                          backgroundColor: done
                            ? theme.colors.successMuted
                            : theme.colors.surfaceSecondary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.lessonPillText,
                          {
                            color: done
                              ? theme.colors.success
                              : palette.badge,
                          },
                        ]}
                      >
                        {done ? t('learn.lessonDone') : t('learn.lessonStart')}
                      </Text>
                    </View>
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

        <Pressable
          testID="tsumego-starter-pack"
          accessibilityRole="button"
          onPress={() => router.push(`/learn/tsumego/${STARTER_COLLECTION_ID}`)}
          style={({ pressed }) => [
            styles.starterTsumegoCard,
            pressed && styles.lessonCardPressed,
          ]}
        >
          <View style={styles.starterBody}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{t('learn.starterPack')}</Text>
              <View style={styles.savedPill}>
                <Text style={styles.savedTag}>{t('learn.savedOffline')}</Text>
              </View>
            </View>
            <Text style={styles.cardSub}>
              {STARTER_TSUMEGO_PUZZLES.length} Tsumego · 25k–15k
            </Text>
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
    padding: theme.spacing.md,
    gap: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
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
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.borderStrong,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm,
    overflow: 'hidden',
    position: 'relative',
  },
  lessonCardPressed: {
    backgroundColor: theme.colors.surfaceSecondary,
    transform: [{ scale: 0.99 }],
  },
  watermarkWrap: {
    position: 'absolute',
    right: 22,
    bottom: -10,
    opacity: 0.11,
  },
  lessonCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lessonCircleText: {
    color: '#FFFFFF',
    fontSize: theme.typography.size.md,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  lessonBody: {
    flex: 1,
    gap: 2,
  },
  lessonMetaRow: {
    flexDirection: 'row',
    marginTop: 4,
  },
  lessonPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  lessonPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  starterTsumegoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.success,
    borderWidth: 1.5,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
  },
  starterBody: {
    flex: 1,
    gap: 2,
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
  },
  cardSub: {
    marginTop: 2,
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
