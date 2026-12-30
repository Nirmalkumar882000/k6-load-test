import React from 'react';
import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';

const LANGUAGES = [
  { code: 'en', label: '🇬🇧 English' },
  { code: 'ta', label: '🇮🇳 தமிழ்' },
];

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const current = i18n.language && i18n.language.startsWith('ta') ? 'ta' : 'en';

  return (
    <div role="group" aria-label={t('sh.language')} className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-indigo-500/25 bg-white dark:bg-[#101f47]/80 px-2 py-1 shadow-sm">
      <Globe className="w-3.5 h-3.5 text-indigo-500 hidden sm:inline ml-1" />
      {LANGUAGES.map((lang) => (
        <button
          key={lang.code}
          type="button"
          onClick={() => i18n.changeLanguage(lang.code)}
          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold transition ${
            current === lang.code
              ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {lang.label}
        </button>
      ))}
    </div>
  );
}
