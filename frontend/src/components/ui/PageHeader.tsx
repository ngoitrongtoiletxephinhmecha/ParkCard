import React from 'react';

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, badge, actions }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
    <div className="min-w-0 max-w-2xl">
      {badge && <div className="mb-2">{badge}</div>}
      <h1 className="text-2xl sm:text-[28px] font-bold text-ink tracking-tight">{title}</h1>
      {description && <p className="mt-1.5 text-sm text-slate-600">{description}</p>}
    </div>
    {actions && <div className="flex items-center gap-2.5">{actions}</div>}
  </div>
);
