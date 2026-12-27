import React, { useState } from 'react';
import { ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import type { JGOFTimeControl } from 'goban-engine';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import {
  OGS_RULESETS,
  type Ruleset,
  type StandardBoardSize,
} from '@/domain/go-engine/types';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { getDefaultKomi } from '@/domain/go-engine/GoEngineAdapter';
import { useActiveGameStore } from '@/stores/activeGameStore';

type ClockChoice = 'byoyomi' | 'fischer' | 'canadian' | 'simple' | 'absolute' | 'none';

function buildTimeControl(choice: ClockChoice): JGOFTimeControl {
  switch (choice) {
    case 'fischer':
      return CLOCK_PRESETS.blitz_fischer;
    case 'byoyomi':
      return CLOCK_PRESETS.live_byoyomi;
    case 'canadian':
      return CLOCK_PRESETS.live_canadian;
    case 'simple':
      return { system: 'simple', speed: 'live', per_move: 30 };
    case 'absolute':
      return { system: 'absolute', speed: 'live', total_time: 900 };
    case 'none':
    default:
      return CLOCK_PRESETS.none;
  }
}

export default function LocalSetupScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const createLocalGame = useActiveGameStore((s) => s.createLocalGame);

  const [size, setSize] = useState<StandardBoardSize>(9);
  const [rules, setRules] = useState<Ruleset>('japanese');
  const [clockChoice, setClockChoice] = useState<ClockChoice>('byoyomi');
  const [handicap, setHandicap] = useState<number>(0);
  const [blackName, setBlackName] = useState(t('common.black'));
  const [whiteName, setWhiteName] = useState(t('common.white'));
  const [flipTopPlayer, setFlipTopPlayer] = useState(true);

  const komi = getDefaultKomi(rules, handicap);

  const handleStart = () => {
    const id = `local-${Date.now()}`;
    createLocalGame(
      {
        id,
        width: size,
        height: size,
        rules,
        handicap,
        komi,
        timeControl: buildTimeControl(clockChoice),
        blackName: blackName.trim() || t('common.black'),
        whiteName: whiteName.trim() || t('common.white'),
      },
      flipTopPlayer,
    );
    router.replace(`/game/${id}`);
  };

  return (
    <>
      <Stack.Screen options={{ title: t('setup.localHeader') }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        testID="local-setup-screen"
      >
        <SurfaceCard style={styles.stack}>
          <Text style={styles.label}>{t('setup.boardSize')}</Text>
          <SegmentedControl
            testIDPrefix="size"
            value={String(size)}
            onChange={(v) => setSize(Number(v) as StandardBoardSize)}
            options={[
              { value: '9', label: '9×9' },
              { value: '13', label: '13×13' },
              { value: '19', label: '19×19' },
            ]}
          />
        </SurfaceCard>

        <SurfaceCard style={styles.stack}>
          <Text style={styles.label}>{t('setup.ruleset')}</Text>
          <View style={styles.chipWrap}>
            {OGS_RULESETS.map((r) => (
              <NativeButton
                key={r}
                size="sm"
                variant={rules === r ? 'primary' : 'secondary'}
                label={t(`rules.${r}`)}
                onPress={() => setRules(r)}
              />
            ))}
          </View>
          <Text style={styles.meta}>
            {t('play.komiLabel', { value: komi })}
          </Text>
        </SurfaceCard>

        <SurfaceCard style={styles.stack}>
          <Text style={styles.label}>{t('setup.timeControl')}</Text>
          <View style={styles.chipWrap}>
            {(['byoyomi', 'fischer', 'canadian', 'simple', 'absolute', 'none'] as const).map(
              (c) => (
                <NativeButton
                  key={c}
                  size="sm"
                  variant={clockChoice === c ? 'primary' : 'secondary'}
                  label={t(`clocks.${c}`)}
                  onPress={() => setClockChoice(c)}
                />
              ),
            )}
          </View>
        </SurfaceCard>

        <SurfaceCard style={styles.stack}>
          <Text style={styles.label}>{t('setup.handicap')}</Text>
          <View style={styles.chipWrap}>
            {[0, 2, 3, 4, 5, 6, 9].map((h) => (
              <NativeButton
                key={h}
                size="sm"
                variant={handicap === h ? 'primary' : 'secondary'}
                label={h === 0 ? t('common.none') : String(h)}
                onPress={() => setHandicap(h)}
              />
            ))}
          </View>
        </SurfaceCard>

        <SurfaceCard style={styles.stack}>
          <Text style={styles.label}>{t('setup.blackPlayer')}</Text>
          <TextInput
            style={styles.input}
            value={blackName}
            onChangeText={setBlackName}
          />
          <Text style={styles.label}>{t('setup.whitePlayer')}</Text>
          <TextInput
            style={styles.input}
            value={whiteName}
            onChangeText={setWhiteName}
          />
          <View style={styles.rowBetween}>
            <Text style={styles.rowLabel}>{t('setup.flipTopPlayer')}</Text>
            <Switch value={flipTopPlayer} onValueChange={setFlipTopPlayer} />
          </View>
        </SurfaceCard>

        <NativeButton
          testID="btn-start-local-game"
          size="lg"
          fullWidth
          label={t('setup.startGame')}
          onPress={handleStart}
        />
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
  stack: {
    gap: theme.spacing.sm,
  },
  label: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: theme.colors.textMuted,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  meta: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textSecondary,
  },
  input: {
    backgroundColor: theme.colors.background,
    borderColor: theme.colors.borderStrong,
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    fontSize: theme.typography.size.md,
    color: theme.colors.textPrimary,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing.xs,
  },
  rowLabel: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textPrimary,
  },
}));
