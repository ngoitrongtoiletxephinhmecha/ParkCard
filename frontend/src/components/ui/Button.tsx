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
  // Nút chính duy nhất: nền action đặc
  primary: 'bg-action text-white border border-action hover:bg-action-hover hover:border-action-hover',
  // Nút phụ duy nhất: nền trắng, viền 1px
  secondary: 'bg-white text-ink border border-stone-300 hover:bg-ground-alt hover:border-stone-400',
  // Hành động phá huỷ: cùng hình dạng với nút phụ, chữ đỏ
  danger: 'bg-white text-red-700 border border-stone-300 hover:bg-red-50 hover:border-red-300',
};

const SIZE: Record<Size, string> = {
  // Màn hình cảm ứng: mọi nút cao tối thiểu 44px
  md: 'h-10 px-4 text-sm gap-2 [@media(pointer:coarse)]:h-11',
  sm: 'h-8 px-3 text-xs gap-2 [@media(pointer:coarse)]:h-11',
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
      className={`inline-flex items-center justify-center shrink-0 rounded-lg font-medium whitespace-nowrap
        transition-colors duration-150 active:translate-y-px
        disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0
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
