import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import en from './locales/en.json';
import ta from './locales/ta.json';

// Per-area extra translations: src/locales/extra/*.js each export { en, ta } objects with their own top-level namespace.
const extraModules = import.meta.glob('./locales/extra/*.js', { eager: true });
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const deepMerge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v;
  return out;
};
const enAll = Object.values(extraModules).reduce((acc, m) => deepMerge(acc, m.en), en);
const taAll = Object.values(extraModules).reduce((acc, m) => deepMerge(acc, m.ta), ta);

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: enAll },
      ta: { translation: taAll },
    },
    fallbackLng: 'en',
    supportedLngs: ['en', 'ta'],
    detection: {
      order: ['localStorage'],
      lookupLocalStorage: 'kanchi_k6_lang',
      caches: ['localStorage'],
    },
    interpolation: {
      escapeValue: false,
    },
  });

i18n.on('languageChanged', (lng) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng || 'en';
  }
});

if (typeof document !== 'undefined') {
  document.documentElement.lang = i18n.language || 'en';
}

export default i18n;
