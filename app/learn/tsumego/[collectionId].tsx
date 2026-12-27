import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { SkiaGoban } from '@/components/goban/SkiaGoban';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { StatusBanner } from '@/components/ui/StatusBanner';
import { TsumegoEngine } from '@/domain/tsumego/TsumegoEngine';
import type { BoardSnapshot, Coord, PuzzleDefinition } from '@/domain/go-engine/types';
import {
  loadCollectionPuzzles,
  recordPuzzleSolved,
} from '@/services/tsumego/tsumegoSync';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';

export default function TsumegoCollectionScreen() {
  const { collectionId } = useLocalSearchParams<{ collectionId: string }>();
  const { t } = useTranslation();
  const isAuthenticated = useAuthStore((s) => s.status === 'authenticated');
  const settings = useSettingsStore();

  const [puzzles, setPuzzles] = useState<PuzzleDefinition[]>([]);
  const [index, setIndex] = useState(0);
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null);
  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [comment, setComment] = useState<string | null>(null);
  const [hintCoord, setHintCoord] = useState<Coord | null>(null);

  const engineRef = useRef<TsumegoEngine | null>(null);

  useEffect(() => {
    const colId = collectionId ?? '';
    void loadCollectionPuzzles(colId).then((loaded) => {
      setPuzzles(loaded);
      if (loaded[0]) {
        const eng = new TsumegoEngine(loaded[0]);
        engineRef.current = eng;
        setSnapshot(eng.getSnapshot());
      }
    });
  }, [collectionId]);

  const selectPuzzle = (nextIdx: number) => {
    const def = puzzles[nextIdx];
    if (!def) return;
    const eng = new TsumegoEngine(def);
    engineRef.current = eng;
    setIndex(nextIdx);
    setSnapshot(eng.getSnapshot());
    setStatus('idle');
    setComment(def.description ?? null);
    setHintCoord(null);
  };

  const currentPuzzle = puzzles[index];

  if (!currentPuzzle || !snapshot || !engineRef.current) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t('common.loading')}</Text>
      </View>
    );
  }

  const handleMove = (coord: Coord) => {
    if (status === 'correct' || !engineRef.current) return;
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

  return (
    <>
      <Stack.Screen
        options={{
          title: `${currentPuzzle.name} (${index + 1}/${puzzles.length})`,
        }}
      />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        {currentPuzzle.description ? (
          <SurfaceCard>
            <Text style={styles.desc}>{currentPuzzle.description}</Text>
          </SurfaceCard>
        ) : null}

        {status === 'correct' ? (
          <StatusBanner
            message={comment ? `${t('learn.tsumegoCorrect')} ${comment}` : t('learn.tsumegoCorrect')}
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
          <SkiaGoban
            snapshot={snapshot}
            highlightCoords={hintCoord ? [hintCoord] : []}
            showCoordinates={settings.showCoordinates}
            hapticsEnabled={settings.hapticsEnabled}
            onIntersectionPress={handleMove}
          />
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
              setComment(null);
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
            disabled={index === 0}
            variant="secondary"
            label={t('common.back')}
            onPress={() => selectPuzzle(index - 1)}
          />
          <NativeButton
            size="sm"
            disabled={index + 1 >= puzzles.length}
            label={t('common.next')}
            onPress={() => selectPuzzle(index + 1)}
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
  },
  muted: {
    color: theme.colors.textSecondary,
  },
  desc: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textPrimary,
  },
  boardWrap: {
    alignItems: 'center',
  },
  rowGap: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: theme.spacing.xs,
    flexWrap: 'wrap',
  },
}));
