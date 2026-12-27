import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import en from './locales/en.json';
import pl from './locales/pl.json';

export const resources = {
  en: { translation: en },
  pl: { translation: pl },
} as const;

export type SupportedLocale = keyof typeof resources;

export const SUPPORTED_LOCALES: ReadonlyArray<SupportedLocale> = ['pl', 'en'];

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: (typeof resources)['en'];
  }
}

export function detectDeviceLocale(): SupportedLocale {
  const locales = Localization.getLocales();
  const primary = locales[0]?.languageCode?.toLowerCase();
  if (primary === 'pl') return 'pl';
  return 'en';
}

export function initI18n(preferredLocale?: SupportedLocale): typeof i18n {
  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      resources,
      lng: preferredLocale ?? detectDeviceLocale(),
      fallbackLng: 'en',
      interpolation: {
        escapeValue: false,
      },
      compatibilityJSON: 'v4',
    });
  } else if (preferredLocale && i18n.language !== preferredLocale) {
    void i18n.changeLanguage(preferredLocale);
  }
  return i18n;
}

export async function setAppLanguage(locale: SupportedLocale): Promise<void> {
  if (!i18n.isInitialized) {
    initI18n(locale);
    return;
  }
  await i18n.changeLanguage(locale);
}

export default i18n;
