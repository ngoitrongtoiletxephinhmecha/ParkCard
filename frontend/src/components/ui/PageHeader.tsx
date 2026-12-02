import React from 'react';

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, actions }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
    <div className="min-w-0 max-w-2xl">
      <h1 className="text-2xl font-medium text-ink">{title}</h1>
      {description && <p className="mt-2 text-sm text-stone-500">{description}</p>}
    </div>
    {actions && <div className="flex items-center gap-2">{actions}</div>}
  </div>
);
