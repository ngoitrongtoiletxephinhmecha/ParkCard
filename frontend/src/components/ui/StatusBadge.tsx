import React from 'react';

export type Tone = 'ok' | 'warn' | 'error' | 'neutral' | 'info';

const DOT: Record<Tone, string> = {
  ok: 'bg-emerald-500',
  warn: 'bg-amber-500',
  error: 'bg-rose-500',
  neutral: 'bg-slate-400',
  info: 'bg-indigo-500',
};

const PILL: Record<Tone, string> = {
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  warn: 'bg-amber-50 text-amber-700 border-amber-200/80',
  error: 'bg-rose-50 text-rose-700 border-rose-200/80',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200/90',
  info: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
};

export const StatusBadge: React.FC<{ tone: Tone; children: React.ReactNode; className?: string }> = ({
  tone,
  children,
  className = '',
}) => (
  <span
    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-xs font-semibold whitespace-nowrap ${PILL[tone]} ${className}`}
  >
    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT[tone]}`} aria-hidden="true" />
    {children}
  </span>
);

export const Dot: React.FC<{ tone: Tone }> = ({ tone }) => (
  <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${DOT[tone]}`} aria-hidden="true" />
);
