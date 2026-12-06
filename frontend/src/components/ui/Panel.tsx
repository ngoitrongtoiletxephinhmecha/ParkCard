import React from 'react';

export type AccentTone = 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet' | 'slate';

const ICON_TONE: Record<AccentTone, string> = {
  indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  amber: 'bg-amber-50 text-amber-600 border-amber-100',
  rose: 'bg-rose-50 text-rose-600 border-rose-100',
  sky: 'bg-sky-50 text-sky-600 border-sky-100',
  violet: 'bg-violet-50 text-violet-600 border-violet-100',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

interface PanelProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  iconTone?: AccentTone;
  actions?: React.ReactNode;
  flush?: boolean;
  as?: 'section' | 'div';
}

export const Panel: React.FC<PanelProps> = ({
  title,
  description,
  icon,
  iconTone = 'indigo',
  actions,
  flush,
  as = 'section',
  className = '',
  children,
  ...rest
}) => {
  const Tag = as;
  return (
    <Tag className={`panel overflow-hidden ${className}`} {...rest}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-100 bg-slate-50/40">
          <div className="flex items-center gap-3.5 min-w-0">
            {icon && (
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${ICON_TONE[iconTone]}`}
                aria-hidden="true"
              >
                {icon}
              </div>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-base font-semibold text-ink">{title}</h2>}
              {description && <p className="mt-0.5 text-xs sm:text-sm text-slate-500">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </header>
      )}
      <div className={flush ? '' : 'p-6'}>{children}</div>
    </Tag>
  );
};
