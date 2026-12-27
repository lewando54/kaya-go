import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StatusBanner } from '@/components/ui/StatusBanner';
import { MatchmakingSearchCard } from '@/components/ui/MatchmakingSearchCard';
import {
  OGS_RULESETS,
  type Ruleset,
  type StandardBoardSize,
} from '@/domain/go-engine/types';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { ogsApi, type OgsPlayerSummary } from '@/services/api/ogsApi';
import { ogsGameCommands } from '@/features/ogs/ogsGameController';
import { ogsSocketClient } from '@/services/ogs-socket/OgsSocketClient';

type SpeedChoice = 'blitz' | 'live' | 'correspondence';

export default function OgsChallengeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ rengo?: string }>();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [size, setSize] = useState<StandardBoardSize>(19);
  const [rules, setRules] = useState<Ruleset>('japanese');
  const [speed, setSpeed] = useState<SpeedChoice>('live');
  const [ranked, setRanked] = useState(true);
  const [disableAnalysis, setDisableAnalysis] = useState(true);
  const [rengo, setRengo] = useState(params.rengo === '1');
  const [friendQuery, setFriendQuery] = useState('');
  const [friendResults, setFriendResults] = useState<OgsPlayerSummary[]>([]);
  const [automatchUuid, setAutomatchUuid] = useState<string | null>(null);
  const [matchFound, setMatchFound] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const automatchUuidRef = useRef<string | null>(null);
  automatchUuidRef.current = automatchUuid;

  // Listen to real-time OGS automatch/start & cancel events and clean up on unmount
  useEffect(() => {
    const onStart = ({ gameId }: { uuid: string; gameId: number }) => {
      if (!automatchUuidRef.current) return;
      setMatchFound(true);
      setAutomatchUuid(null);
      setTimeout(() => {
        router.replace(`/game/ogs-${gameId}`);
      }, 450);
    };

    const onCancel = ({ uuid }: { uuid: string | null }) => {
      if (!uuid || uuid === automatchUuidRef.current) {
        setAutomatchUuid(null);
      }
    };

    ogsSocketClient.on('automatchStart', onStart);
    ogsSocketClient.on('automatchCancel', onCancel);

    return () => {
      ogsSocketClient.off('automatchStart', onStart);
      ogsSocketClient.off('automatchCancel', onCancel);
      if (automatchUuidRef.current) {
        try {
          ogsGameCommands.cancelAutomatch(automatchUuidRef.current);
        } catch {
          // ignore disconnect during unmount
        }
      }
    };
  }, [router]);

  const selectedTimeControl =
    speed === 'blitz'
      ? CLOCK_PRESETS.blitz_fischer
      : speed === 'correspondence'
        ? CLOCK_PRESETS.correspondence_fischer
        : CLOCK_PRESETS.live_byoyomi;

  const speedLabel =
    speed === 'blitz'
      ? t('setup.speedBlitz')
      : speed === 'correspondence'
        ? t('setup.speedCorrespondence')
        : t('setup.speedLive');

  const handleAutomatch = () => {
    if (automatchUuid) {
      try {
        ogsGameCommands.cancelAutomatch(automatchUuid);
      } catch {
        // ignore if socket disconnected
      }
      setAutomatchUuid(null);
      setMatchFound(false);
      setStatusMsg(null);
      return;
    }
    setStatusMsg(null);
    setMatchFound(false);
    try {
      const uuid = ogsGameCommands.startAutomatch({
        sizes: [size],
        speed,
        ranked,
        rules,
      });
      setAutomatchUuid(uuid);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : t('errors.networkOffline'));
    }
  };

  const handleCreateChallenge = async (targetPlayerId?: number) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const payload = {
        name: rengo ? `Kaya Rengo ${size}×${size}` : `Kaya ${size}×${size}`,
        width: size,
        height: size,
        rules,
        ranked: rengo ? false : ranked,
        handicap: 0,
        disableAnalysis,
        timeControl: selectedTimeControl,
        color: 'automatic' as const,
        rengo,
        rengoAutoStart: rengo ? 4 : undefined,
      };

      const res = targetPlayerId
        ? await ogsApi.challengePlayerOrBot(targetPlayerId, payload)
        : await ogsApi.createOpenChallenge(payload);

      if (res.game) {
        if (speed !== 'correspondence') {
          ogsSocketClient.startChallengeKeepalive(res.challenge, res.game);
          setTimeout(() => ogsSocketClient.stopChallengeKeepalive(), 30_000);
        }
        router.replace(`/game/ogs-${res.game}`);
      } else {
        setStatusMsg(t('setup.challengeCreated', { id: res.challenge }));
      }
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : t('errors.unexpected'));
    } finally {
      setBusy(false);
    }
  };

  const handleSearchFriends = async () => {
    const q = friendQuery.trim();
    if (!q) return;
    setBusy(true);
    try {
      const found = await ogsApi.searchPlayers(q);
      setFriendResults(found.slice(0, 6));
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : t('errors.unexpected'));
    } finally {
      setBusy(false);
    }
  };

  const isSearching = Boolean(automatchUuid) || matchFound;
  const searchSummary = `${size}×${size} · ${speedLabel} · ${t(`rules.${rules}`)} · ${
    ranked ? t('common.ranked') : t('common.unranked')
  }`;

  return (
    <>
      <Stack.Screen options={{ title: t('setup.ogsHeader') }} />
      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={styles.content}
      >
        {isSearching ? (
          <MatchmakingSearchCard
            summary={searchSummary}
            matchFound={matchFound}
            onCancel={handleAutomatch}
            onTryBots={() => {
              if (automatchUuid) {
                try {
                  ogsGameCommands.cancelAutomatch(automatchUuid);
                } catch {
                  // ignore
                }
                setAutomatchUuid(null);
              }
              router.replace({
                pathname: '/(tabs)/community',
                params: { section: 'bots' },
              });
            }}
          />
        ) : null}

        {statusMsg ? <StatusBanner message={statusMsg} tone="info" /> : null}

        <SurfaceCard style={styles.stack}>
          <Text style={styles.label}>{t('setup.boardSize')}</Text>
          <SegmentedControl
            value={String(size)}
            onChange={(v) => setSize(Number(v) as StandardBoardSize)}
            options={[
              { value: '9', label: '9×9' },
              { value: '13', label: '13×13' },
              { value: '19', label: '19×19' },
            ]}
          />

          <Text style={styles.label}>{t('setup.speed')}</Text>
          <SegmentedControl<SpeedChoice>
            value={speed}
            onChange={setSpeed}
            options={[
              { value: 'blitz', label: t('setup.speedBlitz') },
              { value: 'live', label: t('setup.speedLive') },
              { value: 'correspondence', label: t('setup.speedCorrespondence') },
            ]}
          />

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
        </SurfaceCard>

        <SurfaceCard style={styles.stack}>
          <View style={styles.rowBetween}>
            <Text style={styles.rowLabel}>{t('common.ranked')}</Text>
            <Switch value={ranked} onValueChange={setRanked} disabled={rengo} />
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.rowLabel}>{t('setup.disableAnalysis')}</Text>
            <Switch value={disableAnalysis} onValueChange={setDisableAnalysis} />
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.rowLabel}>{t('community.rengo')} (4 players)</Text>
            <Switch value={rengo} onValueChange={setRengo} />
          </View>
        </SurfaceCard>

        <View style={styles.stack}>
          {!rengo && !isSearching ? (
            <NativeButton
              size="lg"
              variant="primary"
              label={t('setup.findMatch')}
              onPress={handleAutomatch}
            />
          ) : null}
          <NativeButton
            size="lg"
            variant="secondary"
            loading={busy}
            disabled={isSearching}
            label={t('setup.createChallenge')}
            onPress={() => void handleCreateChallenge()}
          />
        </View>

        <SurfaceCard style={styles.stack}>
          <Text style={styles.label}>{t('setup.challengeFriend')}</Text>
          <View style={styles.rowGap}>
            <TextInput
              style={styles.input}
              value={friendQuery}
              onChangeText={setFriendQuery}
              placeholder={t('setup.friendUsername')}
              placeholderTextColor="#8B867C"
              autoCapitalize="none"
            />
            <NativeButton
              size="sm"
              label={t('common.search')}
              onPress={() => void handleSearchFriends()}
            />
          </View>
          {friendResults.map((p) => (
            <View key={p.id} style={styles.rowBetween}>
              <Text style={styles.rowLabel}>{p.username}</Text>
              <NativeButton
                size="sm"
                variant="secondary"
                label={t('setup.challengeFriend')}
                onPress={() => void handleCreateChallenge(p.id)}
              />
            </View>
          ))}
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
    paddingBottom: theme.spacing.xxl,
  },
  stack: {
    gap: theme.spacing.sm,
  },
  label: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: theme.colors.textMuted,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowGap: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    alignItems: 'center',
  },
  rowLabel: {
    fontSize: theme.typography.size.md,
    color: theme.colors.textPrimary,
  },
  input: {
    flex: 1,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    color: theme.colors.textPrimary,
  },
}));
