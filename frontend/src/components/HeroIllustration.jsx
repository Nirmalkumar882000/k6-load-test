import React from 'react';
import { motion } from 'framer-motion';

export function HeroIllustration() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.45 }}
      className="hidden lg:block w-52 h-32 shrink-0 select-none"
      aria-hidden="true"
    >
      <svg viewBox="0 0 240 150" className="w-full h-full drop-shadow-[0_12px_28px_rgba(79,70,229,0.45)]">
        <defs>
          <linearGradient id="screenGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1e1b4b" />
            <stop offset="100%" stopColor="#3b0764" />
          </linearGradient>
          <linearGradient id="glowLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="50%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#e879f9" />
          </linearGradient>
          <linearGradient id="gaugeArc" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="55%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#fb7185" />
          </linearGradient>
        </defs>

        {/* Isometric Laptop Screen */}
        <polygon points="48,22 172,10 172,96 48,108" rx="8" fill="url(#screenGrad)" stroke="#6366f1" strokeWidth="1.8" opacity="0.95" />
        {/* Isometric Base */}
        <polygon points="48,108 172,96 205,122 81,134" fill="#1e1b4b" stroke="#4f46e5" strokeWidth="1.4" opacity="0.9" />
        {/* Screen Chart Line */}
        <polyline
          points="62,82 84,68 104,74 128,44 156,36"
          fill="none"
          stroke="url(#glowLine)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="128" cy="44" r="3.5" fill="#38bdf8" />
        <circle cx="156" cy="36" r="4" fill="#e879f9" />

        {/* 3D Floating Speedometer Gauge */}
        <circle cx="184" cy="92" r="30" fill="#0f172a" stroke="#6366f1" strokeWidth="2" />
        <path d="M 162 96 A 22 22 0 0 1 206 96" fill="none" stroke="url(#gaugeArc)" strokeWidth="5.5" strokeLinecap="round" />
        <line x1="184" y1="94" x2="198" y2="78" stroke="#f8fafc" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="184" cy="94" r="3.5" fill="#818cf8" />

        {/* Floating Accent Sparkles */}
        <circle cx="28" cy="46" r="3" fill="#38bdf8" opacity="0.7" />
        <circle cx="218" cy="42" r="2.5" fill="#c084fc" opacity="0.8" />
      </svg>
    </motion.div>
  );
}
