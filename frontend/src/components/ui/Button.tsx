import React from 'react';

type Variant = 'primary' | 'secondary' | 'danger';
type Size = 'md' | 'sm';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: React.ReactNode;
  block?: boolean;
}

const VARIANT: Record<Variant, string> = {
  primary:
    'bg-gradient-to-b from-indigo-500 to-indigo-600 text-white border border-indigo-600 shadow-[0_2px_10px_-2px_rgba(79,70,229,0.45)] hover:from-indigo-600 hover:to-indigo-700 hover:border-indigo-700',
  secondary:
    'bg-white text-slate-700 border border-slate-200/95 shadow-sm hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300',
  danger:
    'bg-rose-50/80 text-rose-700 border border-rose-200 shadow-sm hover:bg-rose-100/80 hover:border-rose-300',
};

const SIZE: Record<Size, string> = {
  md: 'h-11 px-4 text-sm gap-2 rounded-xl',
  sm: 'h-9 px-3.5 text-xs gap-1.5 rounded-lg',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { variant = 'secondary', size = 'md', loading, icon, block, className = '', children, disabled, type, ...rest },
    ref
  ) => (
    <button
      ref={ref}
      type={type ?? 'button'}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center shrink-0 font-semibold whitespace-nowrap
        transition-all duration-150 active:translate-y-px
        disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0 disabled:shadow-none
        ${VARIANT[variant]} ${SIZE[size]} ${block ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? (
        <span
          className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin"
          aria-hidden="true"
        />
      ) : (
        icon
      )}
      {children}
    </button>
  )
);
Button.displayName = 'Button';
