import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { SkiaGoban } from '@/components/goban/SkiaGoban';
import { NativeButton } from '@/components/ui/NativeButton';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import type { BoardSnapshot, Ruleset, SupportedBoardSize } from '@/domain/go-engine/types';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { getStoredGameById } from '@/services/storage/sqlite';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useSettingsStore } from '@/stores/settingsStore';

export default function GameReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const settings = useSettingsStore();

  const engineRef = useRef<GoEngineAdapter | null>(null);
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null);
  const [title, setTitle] = useState(t('game.reviewGame'));

  useEffect(() => {
    const load = async () => {
      const gameId = id ?? '';
      const activeEngine = useActiveGameStore.getState().getEngine(gameId);
      if (activeEngine) {
        engineRef.current = activeEngine;
        setSnapshot(activeEngine.getSnapshot());
        return;
      }

      const stored = await getStoredGameById(gameId);
      if (!stored) return;

      const moves = JSON.parse(stored.movesJson) as Array<{ x: number; y: number }>;
      const adapter = new GoEngineAdapter({
        id: stored.id,
        width: stored.width as SupportedBoardSize,
        height: stored.height as SupportedBoardSize,
        rules: stored.rules as Ruleset,
        handicap: stored.handicap,
        komi: stored.komi,
        timeControl: CLOCK_PRESETS.none,
        blackName: stored.blackName,
        whiteName: stored.whiteName,
        moves,
      });
      engineRef.current = adapter;
      setTitle(`${stored.blackName} vs ${stored.whiteName}`);
      setSnapshot(adapter.getSnapshot());
    };
    void load();
  }, [id]);

  if (!snapshot || !engineRef.current) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t('common.loading')}</Text>
      </View>
    );
  }

  const engine = engineRef.current;

  return (
    <>
      <Stack.Screen options={{ title }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <SkiaGoban
          snapshot={snapshot}
          showCoordinates={settings.showCoordinates}
          hapticsEnabled={settings.hapticsEnabled}
          onIntersectionPress={(c) => {
            const res = engine.playVariationMove(c.x, c.y);
            if (res.ok) {
              setSnapshot(res.snapshot);
            }
          }}
        />

        <SurfaceCard style={styles.navCard}>
          <Text style={styles.moveCounter}>
            {t('play.moveNumber', { count: snapshot.moveNumber })}
          </Text>
          <View style={styles.rowGap}>
            <NativeButton
              size="sm"
              variant="secondary"
              label="|◀"
              onPress={() => setSnapshot(engine.jumpToMoveNumber(0))}
            />
            <NativeButton
              size="sm"
              variant="secondary"
              label="◀"
              onPress={() => {
                engine.showPrevious();
                setSnapshot(engine.getSnapshot());
              }}
            />
            <NativeButton
              size="sm"
              variant="secondary"
              label="▶"
              onPress={() => {
                engine.showNext();
                setSnapshot(engine.getSnapshot());
              }}
            />
            <NativeButton
              size="sm"
              variant="secondary"
              label="▶|"
              onPress={() => setSnapshot(engine.jumpToLatest())}
            />
          </View>
        </SurfaceCard>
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
    alignItems: 'center',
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
  navCard: {
    width: '100%',
    gap: theme.spacing.sm,
    alignItems: 'center',
  },
  moveCounter: {
    fontSize: theme.typography.size.md,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rowGap: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
}));
