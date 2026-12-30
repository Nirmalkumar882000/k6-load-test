import React from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Zap, Flame, Layers, Activity, CheckCircle2, ArrowRight } from 'lucide-react';

const TEST_DEFINITIONS = [
  {
    id: 'endurance',
    key: 'soak',
    number: 1,
    icon: Clock,
    accent: 'from-purple-500 to-indigo-600',
    badgeClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
    profile: '500 VUs • 30m+ sustained',
    profileKey: 'sh.profileSoak',
  },
  {
    id: 'spike',
    key: 'spike',
    number: 2,
    icon: Zap,
    accent: 'from-amber-500 to-orange-600',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    profile: '50 → 1,000 → 50 VUs',
  },
  {
    id: 'stress',
    key: 'stress',
    number: 3,
    icon: Flame,
    accent: 'from-rose-500 to-red-600',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    profile: '250 → 1,200 VUs',
  },
  {
    id: 'tiered',
    key: 'tiered',
    number: 4,
    icon: Layers,
    accent: 'from-cyan-500 to-blue-600',
    badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
    profile: '100 → 250 → 500 → 750 → 1,000 VUs',
  },
  {
    id: 'load',
    key: 'load',
    number: 5,
    icon: Activity,
    accent: 'from-blue-500 to-indigo-600',
    badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
    profile: '100 VUs • Steady Ramp',
    profileKey: 'sh.profileLoad',
  },
  {
    id: 'smoke',
    key: 'smoke',
    number: 6,
    icon: CheckCircle2,
    accent: 'from-emerald-500 to-teal-600',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    profile: '1–5 VUs • 30s',
    profileKey: 'sh.profileSmoke',
  },
];

export function TestGuidePage({ onUseScenario }) {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl p-6">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t('testGuide.heading')}</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t('testGuide.intro')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {TEST_DEFINITIONS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.id}
              className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-indigo-400/50 dark:hover:border-indigo-400/40 transition"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${item.accent} flex items-center justify-center text-white shadow-md shrink-0`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                        #{item.number}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {t(`testGuide.items.${item.key}.title`)}
                      </h3>
                    </div>
                  </div>
                </div>

                <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${item.badgeClass}`}>
                  {item.profileKey ? t(item.profileKey, { defaultValue: item.profile }) : item.profile}
                </span>

                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {t(`testGuide.items.${item.key}.purpose`)}
                </p>

                <div className="rounded-xl bg-slate-100/80 dark:bg-[#101f47]/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">{t('testGuide.whenToUse')}: </span>
                  {t(`testGuide.items.${item.key}.when`)}
                </div>
              </div>

              {onUseScenario && (
                <button
                  type="button"
                  onClick={() => onUseScenario(item.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-3.5 py-2 text-xs font-semibold text-white hover:from-blue-500 hover:to-purple-500 shadow-sm"
                >
                  {t('testGuide.launchButton')} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
