import React from 'react';

interface PanelProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Bỏ padding thân panel (dùng cho danh sách có hairline sát mép) */
  flush?: boolean;
  as?: 'section' | 'div';
}

/** Một kiểu card duy nhất: nền trắng, viền 1px, bo 12px, không bóng. */
export const Panel: React.FC<PanelProps> = ({
  title,
  description,
  actions,
  flush,
  as = 'section',
  className = '',
  children,
  ...rest
}) => {
  const Tag = as;
  return (
    <Tag className={`panel ${className}`} {...rest}>
      {(title || actions) && (
        <header
          className={`flex flex-wrap items-start justify-between gap-3 px-6 pt-6 ${
            flush ? 'pb-4 border-b border-line' : ''
          }`}
        >
          <div className="min-w-0">
            {title && <h2 className="text-base font-medium text-ink">{title}</h2>}
            {description && <p className="mt-1 text-sm text-stone-500">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={flush ? '' : 'p-6'}>{children}</div>
    </Tag>
  );
};
