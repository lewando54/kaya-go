import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { SkiaGoban } from '@/components/goban/SkiaGoban';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { StatusBanner } from '@/components/ui/StatusBanner';
import { TsumegoEngine } from '@/domain/tsumego/TsumegoEngine';
import type { BoardSnapshot, Coord, PuzzleDefinition } from '@/domain/go-engine/types';
import {
  loadCollectionPuzzleIndex,
  loadSinglePuzzleDefinition,
  recordPuzzleSolved,
  type CollectionPuzzleIndexEntry,
} from '@/services/tsumego/tsumegoSync';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { normalizeApiError } from '@/services/api/errors';

export default function TsumegoCollectionScreen() {
  const { collectionId } = useLocalSearchParams<{ collectionId: string }>();
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const isAuthenticated = useAuthStore((s) => s.status === 'authenticated');
  const settings = useSettingsStore();

  const [entries, setEntries] = useState<CollectionPuzzleIndexEntry[]>([]);
  const [index, setIndex] = useState(0);
  const [currentPuzzle, setCurrentPuzzle] = useState<PuzzleDefinition | null>(null);
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [puzzleLoading, setPuzzleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [comment, setComment] = useState<string | null>(null);
  const [hintCoord, setHintCoord] = useState<Coord | null>(null);

  const engineRef = useRef<TsumegoEngine | null>(null);
  const colId = collectionId ?? '';

  const openPuzzleAt = useCallback(
    async (list: CollectionPuzzleIndexEntry[], nextIdx: number) => {
      const entry = list[nextIdx];
      if (!entry) return;
      setPuzzleLoading(true);
      setErrorMsg(null);
      setStatus('idle');
      setHintCoord(null);

      try {
        const def =
          entry.cached ?? (await loadSinglePuzzleDefinition(colId, entry.id));
        const eng = new TsumegoEngine(def);
        engineRef.current = eng;
        setIndex(nextIdx);
        setCurrentPuzzle(def);
        setSnapshot(eng.getSnapshot());
        setComment(def.description ?? null);
      } catch (err) {
        const normalized = normalizeApiError(err);
        setErrorMsg(t(normalized.i18nKey as never));
      } finally {
        setPuzzleLoading(false);
      }
    },
    [colId, t],
  );

  const loadCollection = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await loadCollectionPuzzleIndex(colId);
      setEntries(list);
      if (list.length > 0) {
        await openPuzzleAt(list, 0);
      }
    } catch (err) {
      const normalized = normalizeApiError(err);
      setErrorMsg(t(normalized.i18nKey as never));
    } finally {
      setLoading(false);
    }
  }, [colId, openPuzzleAt, t]);

  useEffect(() => {
    void loadCollection();
  }, [loadCollection]);

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ title: t('learn.tsumegoSection') }} />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.accent} />
          <Text style={styles.muted}>{t('common.loading')}</Text>
        </View>
      </>
    );
  }

  if (errorMsg && !currentPuzzle) {
    return (
      <>
        <Stack.Screen options={{ title: t('learn.tsumegoSection') }} />
        <View style={styles.center}>
          <SurfaceCard style={styles.errorCard}>
            <Text style={styles.errorTitle}>{t('common.error')}</Text>
            <Text style={styles.muted}>{errorMsg}</Text>
            <NativeButton
              label={t('common.retry')}
              onPress={() => void loadCollection()}
            />
          </SurfaceCard>
        </View>
      </>
    );
  }

  if (!currentPuzzle || !snapshot || !engineRef.current) {
    return (
      <>
        <Stack.Screen options={{ title: t('learn.tsumegoSection') }} />
        <View style={styles.center}>
          <SurfaceCard style={styles.errorCard}>
            <Text style={styles.muted}>{t('learn.tsumegoEmpty')}</Text>
          </SurfaceCard>
        </View>
      </>
    );
  }

  const handleMove = (coord: Coord) => {
    if (status === 'correct' || puzzleLoading || !engineRef.current) return;
    setHintCoord(null);
    const result = engineRef.current.tryMove(coord.x, coord.y);
    setSnapshot(result.snapshot);
    if (result.comment) setComment(result.comment);

    if (result.status === 'correct') {
      setStatus('correct');
      void recordPuzzleSolved(currentPuzzle, isAuthenticated);
    } else if (result.status === 'wrong' || result.status === 'off_tree') {
      setStatus('wrong');
    }
  };

  const progressRatio =
    entries.length > 0 ? Math.min(1, (index + 1) / entries.length) : 0;

  return (
    <>
      <Stack.Screen
        options={{
          title: `${currentPuzzle.name} (${index + 1}/${entries.length})`,
        }}
      />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        {/* Visibility of System Status: progress bar + mover indicator */}
        <View style={styles.progressHeader}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(progressRatio * 100)}%` },
              ]}
            />
          </View>
          <View style={styles.metaRow}>
            <View style={styles.moverBadge}>
              <View
                style={[
                  styles.moverDot,
                  currentPuzzle.initialPlayer === 'black'
                    ? styles.blackDot
                    : styles.whiteDot,
                ]}
              />
              <Text style={styles.metaText}>
                {currentPuzzle.initialPlayer === 'black'
                  ? t('learn.blackToPlay')
                  : t('learn.whiteToPlay')}
              </Text>
            </View>
            <Text style={styles.metaText}>
              {index + 1} / {entries.length}
            </Text>
          </View>
        </View>

        {errorMsg ? <StatusBanner message={errorMsg} tone="danger" /> : null}

        {currentPuzzle.description ? (
          <SurfaceCard>
            <Text style={styles.desc}>{currentPuzzle.description}</Text>
          </SurfaceCard>
        ) : null}

        {status === 'correct' ? (
          <StatusBanner
            message={
              comment
                ? `${t('learn.tsumegoCorrect')} ${comment}`
                : t('learn.tsumegoCorrect')
            }
            tone="success"
          />
        ) : null}
        {status === 'wrong' ? (
          <StatusBanner
            message={comment ?? t('learn.tsumegoWrong')}
            tone="warning"
          />
        ) : null}

        <View style={styles.boardWrap}>
          {puzzleLoading ? (
            <View style={styles.boardLoading}>
              <ActivityIndicator size="large" color={theme.colors.accent} />
            </View>
          ) : (
            <SkiaGoban
              snapshot={snapshot}
              highlightCoords={hintCoord ? [hintCoord] : []}
              showCoordinates={settings.showCoordinates}
              hapticsEnabled={settings.hapticsEnabled}
              onIntersectionPress={handleMove}
            />
          )}
        </View>

        <View style={styles.rowGap}>
          <NativeButton
            size="sm"
            variant="secondary"
            label={t('common.reset')}
            onPress={() => {
              if (!engineRef.current) return;
              setSnapshot(engineRef.current.reset());
              setStatus('idle');
              setComment(currentPuzzle.description ?? null);
              setHintCoord(null);
            }}
          />
          <NativeButton
            size="sm"
            variant="secondary"
            label={t('learn.hint')}
            onPress={() => {
              const hint = engineRef.current?.findHintCoord() ?? null;
              setHintCoord(hint);
            }}
          />
          <NativeButton
            size="sm"
            disabled={index === 0 || puzzleLoading}
            variant="secondary"
            label={t('common.back')}
            onPress={() => void openPuzzleAt(entries, index - 1)}
          />
          <NativeButton
            size="sm"
            disabled={index + 1 >= entries.length || puzzleLoading}
            label={t('common.next')}
            onPress={() => void openPuzzleAt(entries, index + 1)}
          />
        </View>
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  errorCard: {
    width: '100%',
    maxWidth: 360,
    gap: theme.spacing.sm,
    alignItems: 'center',
  },
  errorTitle: {
    fontSize: theme.typography.size.md,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  muted: {
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  progressHeader: {
    gap: theme.spacing.xs,
  },
  progressTrack: {
    height: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.accent,
    borderRadius: theme.radius.pill,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  moverBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  moverDot: {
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
  metaText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  desc: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textPrimary,
    lineHeight: theme.typography.lineHeight.sm,
  },
  boardWrap: {
    alignItems: 'center',
  },
  boardLoading: {
    height: 300,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rowGap: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: theme.spacing.xs,
    flexWrap: 'wrap',
  },
}));
