import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StatusBanner } from '@/components/ui/StatusBanner';
import type { StandardBoardSize } from '@/domain/go-engine/types';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { getDefaultKomi } from '@/domain/go-engine/GoEngineAdapter';
import {
  WebRtcP2pTransport,
  type P2pConnectionStatus,
} from '@/services/p2p/WebRtcP2pTransport';
import { P2pGameProtocol } from '@/services/p2p/P2pGameProtocol';
import type { P2pGameDescriptor } from '@/services/p2p/SdpQrCodec';
import { registerP2pSession } from '@/services/p2p/p2pSessionRegistry';
import { useActiveGameStore } from '@/stores/activeGameStore';

type RoleMode = 'choose' | 'host' | 'guest';

export default function P2pSetupScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();

  const [role, setRole] = useState<RoleMode>('choose');
  const [size, setSize] = useState<StandardBoardSize>(9);
  const [playerName, setPlayerName] = useState(t('common.guest'));
  const [localCode, setLocalCode] = useState('');
  const [remoteCodeInput, setRemoteCodeInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState<P2pConnectionStatus>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const transportRef = useRef<WebRtcP2pTransport | null>(null);
  const descriptorRef = useRef<P2pGameDescriptor | null>(null);

  useEffect(() => {
    const transport = new WebRtcP2pTransport();
    transportRef.current = transport;
    const onStatus = (next: P2pConnectionStatus) => setStatus(next);
    const onNat = () => setErrorMsg(t('p2p.natHint'));
    transport.on('statusChanged', onStatus);
    transport.on('natHint', onNat);

    return () => {
      transport.off('statusChanged', onStatus);
      transport.off('natHint', onNat);
    };
  }, [t]);

  const openLiveP2pMatch = (
    descriptor: P2pGameDescriptor,
    localColor: 'black' | 'white',
    guestName: string,
  ) => {
    const transport = transportRef.current!;
    const protocol = new P2pGameProtocol({
      descriptor,
      localColor,
      guestName,
      sendWire: (serialized) => transport.send(serialized),
    });

    transport.on('message', (raw) => {
      void protocol.handleIncomingRawMessage(raw);
    });

    registerP2pSession(descriptor.gameId, { transport, protocol });

    const blackName =
      descriptor.hostColor === 'black' ? descriptor.hostName : guestName;
    const whiteName =
      descriptor.hostColor === 'white' ? descriptor.hostName : guestName;

    useActiveGameStore.getState().hydrateExternalGame({
      id: descriptor.gameId,
      source: 'p2p',
      localPlayerColor: localColor,
      config: {
        id: descriptor.gameId,
        width: descriptor.width,
        height: descriptor.height,
        rules: descriptor.rules,
        handicap: descriptor.handicap,
        komi: descriptor.komi,
        timeControl: descriptor.timeControl,
        blackName,
        whiteName,
        disableAnalysis: true,
      },
    });

    void protocol.initializeHandshake(playerName.trim() || 'Player');
    router.replace(`/game/${descriptor.gameId}`);
  };

  const handleCreateHostOffer = async () => {
    setErrorMsg(null);
    setRole('host');
    const descriptor: P2pGameDescriptor = {
      gameId: `p2p-${Date.now()}`,
      width: size,
      height: size,
      rules: 'japanese',
      handicap: 0,
      komi: getDefaultKomi('japanese', 0),
      hostColor: 'black',
      hostName: playerName.trim() || 'Host',
      timeControl: CLOCK_PRESETS.live_byoyomi,
    };
    descriptorRef.current = descriptor;

    try {
      const code = await transportRef.current!.createHostOffer(descriptor);
      setLocalCode(code);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('errors.unexpected'));
    }
  };

  const handleApplyRemoteCode = async (rawCode: string) => {
    setErrorMsg(null);
    setScanning(false);
    const transport = transportRef.current!;

    try {
      if (role === 'guest') {
        const guestName = playerName.trim() || 'Guest';
        const { answerCode, descriptor } =
          await transport.acceptOfferAndCreateAnswer(rawCode, guestName);
        descriptorRef.current = descriptor;
        setLocalCode(answerCode);

        const onConnected = (s: P2pConnectionStatus) => {
          if (s === 'connected') {
            transport.off('statusChanged', onConnected);
            openLiveP2pMatch(
              descriptor,
              descriptor.hostColor === 'black' ? 'white' : 'black',
              guestName,
            );
          }
        };
        transport.on('statusChanged', onConnected);
      } else if (role === 'host' && descriptorRef.current) {
        const descriptor = descriptorRef.current;
        const { guestName } = await transport.completeHostHandshake(rawCode);
        const onConnected = (s: P2pConnectionStatus) => {
          if (s === 'connected') {
            transport.off('statusChanged', onConnected);
            openLiveP2pMatch(descriptor, descriptor.hostColor, guestName);
          }
        };
        transport.on('statusChanged', onConnected);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('errors.unexpected'));
    }
  };

  const handleCopyCode = async () => {
    await Clipboard.setStringAsync(localCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handlePasteCode = async () => {
    const pasted = await Clipboard.getStringAsync();
    if (pasted) {
      setRemoteCodeInput(pasted);
    }
  };

  const handleOpenScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) return;
    }
    setScanning(true);
  };

  return (
    <>
      <Stack.Screen options={{ title: t('p2p.title') }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        testID="p2p-setup-screen"
      >
        <StatusBanner message={t('p2p.liveFocusNotice')} tone="info" />
        {errorMsg ? <StatusBanner message={errorMsg} tone="danger" /> : null}
        {status === 'gathering_ice' ? (
          <StatusBanner message={t('p2p.gatheringIce')} tone="info" />
        ) : null}
        {status === 'connecting' ? (
          <StatusBanner message={t('p2p.connecting')} tone="info" />
        ) : null}

        {role === 'choose' ? (
          <SurfaceCard style={styles.stack}>
            <Text style={styles.sub}>{t('p2p.subtitle')}</Text>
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
            <TextInput
              style={styles.input}
              value={playerName}
              onChangeText={setPlayerName}
              placeholder={t('common.guest')}
            />
            <NativeButton
              size="lg"
              label={t('p2p.hostGame')}
              onPress={() => void handleCreateHostOffer()}
            />
            <NativeButton
              size="lg"
              variant="secondary"
              label={t('p2p.joinGame')}
              onPress={() => setRole('guest')}
            />
          </SurfaceCard>
        ) : null}

        {scanning ? (
          <SurfaceCard style={styles.stack}>
            <View style={styles.cameraBox}>
              <CameraView
                style={{ flex: 1 }}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => {
                  if (data.startsWith('KAYA1:')) {
                    void handleApplyRemoteCode(data);
                  }
                }}
              />
            </View>
            <NativeButton
              variant="secondary"
              label={t('common.cancel')}
              onPress={() => setScanning(false)}
            />
          </SurfaceCard>
        ) : null}

        {localCode ? (
          <SurfaceCard style={styles.centerStack}>
            <Text style={styles.stepTitle}>
              {role === 'host'
                ? t('p2p.stepHostOffer')
                : t('p2p.stepGuestShowAnswer')}
            </Text>
            <View style={styles.qrFrame}>
              <QRCode value={localCode} size={220} ecl="L" />
            </View>
            <NativeButton
              variant="secondary"
              label={copied ? t('common.copied') : t('common.copy')}
              onPress={() => void handleCopyCode()}
            />
          </SurfaceCard>
        ) : null}

        {(role === 'guest' && !localCode) || (role === 'host' && Boolean(localCode)) ? (
          <SurfaceCard style={styles.stack}>
            <Text style={styles.stepTitle}>
              {role === 'host'
                ? t('p2p.stepHostScanAnswer')
                : t('p2p.stepGuestScanOffer')}
            </Text>
            <NativeButton
              label={t('p2p.scanQr')}
              onPress={() => void handleOpenScanner()}
            />
            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={remoteCodeInput}
                onChangeText={setRemoteCodeInput}
                placeholder={t('p2p.codePlaceholder')}
                placeholderTextColor="#8B867C"
                autoCapitalize="none"
              />
              <NativeButton
                size="sm"
                variant="secondary"
                label={t('common.paste')}
                onPress={() => void handlePasteCode()}
              />
            </View>
            <NativeButton
              variant="secondary"
              disabled={!remoteCodeInput.trim()}
              label={t('p2p.applyCode')}
              onPress={() => void handleApplyRemoteCode(remoteCodeInput)}
            />
          </SurfaceCard>
        ) : null}

        <Text style={styles.natHint}>{t('p2p.natHint')}</Text>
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
  centerStack: {
    gap: theme.spacing.md,
    alignItems: 'center',
  },
  stepTitle: {
    fontSize: theme.typography.size.sm,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  sub: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
  },
  label: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: theme.colors.textMuted,
  },
  qrFrame: {
    padding: theme.spacing.md,
    backgroundColor: '#FFFFFF',
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
  },
  cameraBox: {
    height: 260,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
  },
  input: {
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    color: theme.colors.textPrimary,
  },
  rowGap: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    alignItems: 'center',
  },
  natHint: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
    textAlign: 'center',
    lineHeight: theme.typography.lineHeight.xs,
  },
}));
