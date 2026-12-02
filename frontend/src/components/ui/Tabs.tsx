import React from 'react';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}

/** Tab gạch chân, chỉ đổi khi click/Enter. */
export function Tabs<T extends string>({ items, value, onChange, label }: TabsProps<T>) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-6 border-b border-line mb-6 overflow-x-auto">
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
            className={`relative -mb-px flex items-center gap-2 h-11 border-b-2 text-sm font-medium whitespace-nowrap transition-colors ${
              active
                ? 'border-ink text-ink'
                : 'border-transparent text-stone-500 hover:text-ink'
            }`}
          >
            {Icon && <Icon className="w-4 h-4" aria-hidden="true" />}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
