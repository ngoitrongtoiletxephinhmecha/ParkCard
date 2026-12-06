import React from 'react';
import { AccentTone } from './Panel';

const TONE_BOX: Record<AccentTone, string> = {
  indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  amber: 'bg-amber-50 text-amber-600 border-amber-100',
  rose: 'bg-rose-50 text-rose-600 border-rose-100',
  sky: 'bg-sky-50 text-sky-600 border-sky-100',
  violet: 'bg-violet-50 text-violet-600 border-violet-100',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const Stat: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: AccentTone;
}> = ({ label, value, hint, icon, tone = 'indigo' }) => (
  <div className="panel px-5 py-4 flex items-start justify-between gap-3">
    <div className="min-w-0">
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className="mt-1.5 text-2xl font-bold text-ink tabular truncate">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
    {icon && (
      <div
        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${TONE_BOX[tone]}`}
        aria-hidden="true"
      >
        {icon}
      </div>
    )}
  </div>
);
