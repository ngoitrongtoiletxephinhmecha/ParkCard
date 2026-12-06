import React from 'react';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: React.ReactNode;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}

export function Tabs<T extends string>({ items, value, onChange, label }: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex flex-wrap items-center gap-1 p-1.5 rounded-2xl bg-white border border-slate-200/90 shadow-sm mb-6 max-w-full overflow-x-auto"
    >
      {items.map((t) => {
        const active = t.id === value;
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={`flex items-center gap-2 h-9 px-4 rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${
              active
                ? 'bg-indigo-600 text-white shadow-[0_2px_8px_-2px_rgba(79,70,229,0.5)]'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
            }`}
          >
            {Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />}
            <span>{t.label}</span>
            {t.badge}
          </button>
        );
      })}
    </div>
  );
}
