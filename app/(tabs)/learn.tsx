import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { StatusBanner } from '@/components/ui/StatusBanner';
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

export default function LearnScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const locale = useSettingsStore((s) => s.locale);
  const { data: ogsCollections, isLoading } = useOgsPuzzleCollections();

  const [completedLessons, setCompletedLessons] = useState<string[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    void getCompletedCourseLessons().then(setCompletedLessons);
    void listPendingPuzzleSync().then((rows) => setPendingSyncCount(rows.length));
  }, []);

  const handleDownloadOffline = async (
    id: number,
    name: string,
    difficulty: string,
  ) => {
    setDownloadingId(id);
    try {
      await downloadOgsCollectionOffline(id, name, difficulty);
      setDownloadedIds((prev) => new Set(prev).add(String(id)));
    } finally {
      setDownloadingId(null);
    }
  };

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

        <View style={styles.list}>
          {GO_BASICS_COURSE.map((lesson) => {
            const done = completedLessons.includes(lesson.id);
            return (
              <SurfaceCard
                key={lesson.id}
                testID={`course-${lesson.id}`}
                onPress={() => router.push(`/learn/course/${lesson.id}`)}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {pickLocalized(lesson.title, locale)}
                  </Text>
                  {done ? <Text style={styles.doneBadge}>✓</Text> : null}
                </View>
                <Text style={styles.cardSub}>
                  {pickLocalized(lesson.summary, locale)}
                </Text>
              </SurfaceCard>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('learn.tsumegoSection')}</Text>
        <Text style={styles.sectionSub}>{t('learn.tsumegoSubtitle')}</Text>

        <SurfaceCard
          testID="tsumego-starter-pack"
          onPress={() => router.push(`/learn/tsumego/${STARTER_COLLECTION_ID}`)}
        >
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{t('learn.starterPack')}</Text>
            <Text style={styles.savedTag}>{t('learn.savedOffline')}</Text>
          </View>
          <Text style={styles.cardSub}>
            {STARTER_TSUMEGO_PUZZLES.length} Tsumego · 25k–15k
          </Text>
        </SurfaceCard>

        <Text style={styles.subHeader}>{t('learn.ogsCollections')}</Text>
        {isLoading ? (
          <Text style={styles.cardSub}>{t('common.loading')}</Text>
        ) : (
          <View style={styles.list}>
            {(ogsCollections ?? []).slice(0, 12).map((col) => {
              const diff = `${formatOgsRank(col.min_rank)}–${formatOgsRank(col.max_rank)}`;
              const saved = downloadedIds.has(String(col.id));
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
                        {diff} · {col.puzzle_count} puzzles
                      </Text>
                    </View>
                    <NativeButton
                      size="sm"
                      variant={saved ? 'ghost' : 'secondary'}
                      loading={downloadingId === col.id}
                      label={saved ? t('learn.savedOffline') : t('learn.downloadOffline')}
                      onPress={() => void handleDownloadOffline(col.id, col.name, diff)}
                    />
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
    fontSize: theme.typography.size.sm,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: theme.colors.textMuted,
  },
  sectionSub: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xs,
  },
  subHeader: {
    marginTop: theme.spacing.sm,
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    color: theme.colors.textMuted,
    textTransform: 'uppercase',
  },
  list: {
    gap: theme.spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.sm,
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
  },
  progressText: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  doneBadge: {
    fontSize: theme.typography.size.md,
    fontWeight: '700',
    color: theme.colors.success,
  },
  savedTag: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    color: theme.colors.success,
  },
}));
