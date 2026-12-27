import React from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StatusBanner } from '@/components/ui/StatusBanner';
import { TabScreenHeader } from '@/components/ui/TabScreenHeader';
import { useAuthStore } from '@/stores/authStore';
import {
  useSettingsStore,
  type ThemePreference,
} from '@/stores/settingsStore';
import { useSocketStore } from '@/stores/socketStore';
import type { SupportedLocale } from '@/i18n';
import { env } from '@/config/env';
import { formatOgsRank } from '@/services/api/ogsApi';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const auth = useAuthStore();
  const settings = useSettingsStore();
  const socketState = useSocketStore((s) => s.connectionState);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      testID="profile-screen"
    >
      <TabScreenHeader title={t('profile.title')} />

      {auth.error ? (
        <StatusBanner message={t(auth.error.i18nKey as never)} tone="danger" />
      ) : null}

      <SurfaceCard style={styles.stack}>
        {auth.status === 'authenticated' && auth.user ? (
          <>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.title}>{auth.user.username}</Text>
                <Text style={styles.sub}>
                  OGS · {formatOgsRank(auth.user.rank)} · {socketState}
                </Text>
              </View>
              <NativeButton
                size="sm"
                variant="secondary"
                label={t('common.signOut')}
                onPress={() => void auth.signOut()}
              />
            </View>
          </>
        ) : (
          <>
            <Text style={styles.title}>{t('profile.guestCardTitle')}</Text>
            <Text style={styles.sub}>{t('profile.guestCardBody')}</Text>
            <Text style={styles.mutedNote}>{t('profile.signInGoogleNote')}</Text>
            <NativeButton
              testID="btn-sign-in-ogs"
              loading={auth.status === 'loading'}
              label={t('common.signInOgs')}
              onPress={() => void auth.signIn()}
            />
          </>
        )}
      </SurfaceCard>

      <SurfaceCard style={styles.stack}>
        <Text style={styles.sectionLabel}>{t('profile.language')}</Text>
        <SegmentedControl<SupportedLocale>
          testIDPrefix="lang"
          value={settings.locale}
          onChange={(loc) => void settings.setLocale(loc)}
          options={[
            { value: 'pl', label: 'Polski' },
            { value: 'en', label: 'English' },
          ]}
        />

        <Text style={[styles.sectionLabel, { marginTop: 8 }]}>
          {t('profile.appearance')}
        </Text>
        <SegmentedControl<ThemePreference>
          testIDPrefix="theme"
          value={settings.themePreference}
          onChange={settings.setThemePreference}
          options={[
            { value: 'system', label: t('profile.themeSystem') },
            { value: 'light', label: t('profile.themeLight') },
            { value: 'dark', label: t('profile.themeDark') },
          ]}
        />
      </SurfaceCard>

      <SurfaceCard style={styles.stack}>
        <Text style={styles.sectionLabel}>{t('profile.boardBehavior')}</Text>
        <SettingRow
          label={t('profile.confirmMove19')}
          value={settings.confirmMove19}
          onValueChange={settings.setConfirmMove19}
        />
        <SettingRow
          label={t('profile.confirmMoveSmall')}
          value={settings.confirmMoveSmall}
          onValueChange={settings.setConfirmMoveSmall}
        />
        <SettingRow
          label={t('profile.showCoordinates')}
          value={settings.showCoordinates}
          onValueChange={settings.setShowCoordinates}
        />
        <SettingRow
          label={t('profile.haptics')}
          value={settings.hapticsEnabled}
          onValueChange={settings.setHapticsEnabled}
        />
      </SurfaceCard>

      <SurfaceCard style={styles.stack}>
        <Text style={styles.sectionLabel}>{t('profile.notifications')}</Text>
        <SettingRow
          label={t('profile.notifChallenges')}
          value={settings.notifications.challenges}
          onValueChange={(v) => settings.setNotificationPreference('challenges', v)}
        />
        <SettingRow
          label={t('profile.notifTurns')}
          value={settings.notifications.turns}
          onValueChange={(v) => settings.setNotificationPreference('turns', v)}
        />
        <SettingRow
          label={t('profile.notifResults')}
          value={settings.notifications.results}
          onValueChange={(v) => settings.setNotificationPreference('results', v)}
        />
        <Text style={styles.mutedNote}>{t('profile.notifBackgroundNote')}</Text>
      </SurfaceCard>

      <Text style={styles.envFooter}>
        {t('profile.environment', { env: env.appEnv, host: env.ogsBaseUrl })}
      </Text>
    </ScrollView>
  );
}

function SettingRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}) {
  const { theme } = useUnistyles();

  return (
    <View style={styles.rowBetween}>
      <Text style={styles.settingLabel}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{
          false: theme.colors.surfaceContainerHigh,
          true: theme.colors.accent,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    paddingHorizontal: theme.spacing.md,
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.xxl + 24,
  },
  stack: {
    gap: theme.spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  title: {
    fontSize: theme.typography.size.lg,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  sub: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
    lineHeight: theme.typography.lineHeight.sm,
  },
  mutedNote: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
    lineHeight: theme.typography.lineHeight.xs,
  },
  sectionLabel: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: theme.colors.textMuted,
  },
  settingLabel: {
    fontSize: theme.typography.size.md,
    color: theme.colors.textPrimary,
    flexShrink: 1,
  },
  envFooter: {
    textAlign: 'center',
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
    marginTop: theme.spacing.xs,
  },
}));
