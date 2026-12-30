import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Database } from 'lucide-react';

export const DB_ENGINES = [
  { id: 'postgres', name: 'PostgreSQL', defaultPort: 5432, badge: 'SQL', accent: 'from-blue-600 to-indigo-600' },
  { id: 'mariadb', name: 'MariaDB', defaultPort: 3306, badge: 'SQL', accent: 'from-teal-500 to-emerald-600' },
  { id: 'mongodb', name: 'MongoDB', defaultPort: 27017, badge: 'NoSQL', accent: 'from-emerald-500 to-green-600' },
  { id: 'mysql', name: 'MySQL', defaultPort: 3306, badge: 'SQL', accent: 'from-amber-500 to-orange-600' },
];

export function DatabaseSelector({ selectedType, onSelect }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {DB_ENGINES.map((db) => {
        const active = selectedType === db.id;
        return (
          <motion.button
            key={db.id}
            type="button"
            whileHover={{ y: -2 }}
            onClick={() => onSelect(db.id, db.defaultPort)}
            className={`text-left rounded-2xl p-4 border transition-all ${
              active
                ? 'bg-gradient-to-br from-indigo-600/20 to-purple-600/20 border-indigo-500 shadow-lg shadow-indigo-500/15'
                : 'glass-card hover:border-indigo-400/50'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`w-9 h-9 rounded-xl bg-gradient-to-br ${db.accent} flex items-center justify-center text-white shadow`}>
                <Database className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-[#18295a] text-slate-700 dark:text-slate-300">
                {db.badge}
              </span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">{db.name}</div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{t('da.defaultPort', { defaultValue: 'Default Port: {{port}}', port: db.defaultPort })}</div>
          </motion.button>
        );
      })}
    </div>
  );
}
