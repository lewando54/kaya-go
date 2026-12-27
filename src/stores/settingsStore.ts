import { create } from 'zustand';
import { UnistylesRuntime } from 'react-native-unistyles';
import {
  detectDeviceLocale,
  setAppLanguage,
  type SupportedLocale,
} from '@/i18n';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface NotificationPreferences {
  challenges: boolean;
  turns: boolean;
  results: boolean;
}

export interface SettingsState {
  locale: SupportedLocale;
  themePreference: ThemePreference;
  confirmMove19: boolean;
  confirmMoveSmall: boolean;
  showCoordinates: boolean;
  hapticsEnabled: boolean;
  zenModeDefault: boolean;
  notifications: NotificationPreferences;
  setLocale: (locale: SupportedLocale) => Promise<void>;
  setThemePreference: (pref: ThemePreference) => void;
  setConfirmMove19: (enabled: boolean) => void;
  setConfirmMoveSmall: (enabled: boolean) => void;
  setShowCoordinates: (enabled: boolean) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setZenModeDefault: (enabled: boolean) => void;
  setNotificationPreference: (
    key: keyof NotificationPreferences,
    enabled: boolean,
  ) => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  locale: detectDeviceLocale(),
  themePreference: 'system',
  confirmMove19: true,
  confirmMoveSmall: false,
  showCoordinates: true,
  hapticsEnabled: true,
  zenModeDefault: false,
  notifications: {
    challenges: true,
    turns: true,
    results: true,
  },

  setLocale: async (locale) => {
    await setAppLanguage(locale);
    set({ locale });
  },

  setThemePreference: (themePreference) => {
    if (themePreference === 'system') {
      UnistylesRuntime.setAdaptiveThemes(true);
    } else {
      UnistylesRuntime.setAdaptiveThemes(false);
      UnistylesRuntime.setTheme(themePreference);
    }
    set({ themePreference });
  },

  setConfirmMove19: (confirmMove19) => set({ confirmMove19 }),
  setConfirmMoveSmall: (confirmMoveSmall) => set({ confirmMoveSmall }),
  setShowCoordinates: (showCoordinates) => set({ showCoordinates }),
  setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
  setZenModeDefault: (zenModeDefault) => set({ zenModeDefault }),

  setNotificationPreference: (key, enabled) =>
    set((state) => ({
      notifications: {
        ...state.notifications,
        [key]: enabled,
      },
    })),
}));
