import React from 'react';

export type Tone = 'ok' | 'warn' | 'error' | 'neutral' | 'info';

const DOT: Record<Tone, string> = {
  ok: 'bg-emerald-600',
  warn: 'bg-amber-500',
  error: 'bg-red-600',
  neutral: 'bg-stone-400',
  info: 'bg-action',
};

/** Trạng thái = chấm màu + chữ mực trên nền trung tính. Màu không đứng một mình. */
export const StatusBadge: React.FC<{ tone: Tone; children: React.ReactNode; className?: string }> = ({
  tone,
  children,
  className = '',
}) => (
  <span
    className={`inline-flex items-center gap-2 h-7 px-2.5 rounded-md border border-line bg-white text-xs font-medium text-ink whitespace-nowrap ${className}`}
  >
    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT[tone]}`} aria-hidden="true" />
    {children}
  </span>
);

export const Dot: React.FC<{ tone: Tone }> = ({ tone }) => (
  <span className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${DOT[tone]}`} aria-hidden="true" />
);
