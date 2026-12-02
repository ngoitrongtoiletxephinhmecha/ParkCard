import React from 'react';

export const Stat: React.FC<{ label: string; value: React.ReactNode; hint?: React.ReactNode }> = ({
  label,
  value,
  hint,
}) => (
  <div className="panel px-5 py-4">
    <div className="text-xs font-medium text-stone-500">{label}</div>
    <div className="mt-2 text-2xl font-medium text-ink tabular">{value}</div>
    {hint && <div className="mt-1 text-xs text-stone-500">{hint}</div>}
  </div>
);
