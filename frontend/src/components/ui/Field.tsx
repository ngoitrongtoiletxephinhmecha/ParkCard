import React, { useId } from 'react';

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: React.ReactNode;
  error?: string;
  aside?: React.ReactNode;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

export const Field = React.forwardRef<HTMLInputElement, FieldProps>(
  ({ label, hint, error, aside, leftIcon, rightSlot, id, className = '', ...rest }, ref) => {
    const auto = useId();
    const fieldId = id ?? auto;
    const descId = hint || error ? `${fieldId}-desc` : undefined;
    return (
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={fieldId} className="field-label">
            {label}
          </label>
          {aside}
        </div>
        <div className="relative">
          {leftIcon && (
            <span
              className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400"
              aria-hidden="true"
            >
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={fieldId}
            aria-invalid={error ? true : undefined}
            aria-describedby={descId}
            className={`field-input ${leftIcon ? 'pl-10' : ''} ${rightSlot ? 'pr-10' : ''} ${
              error ? 'border-rose-500 bg-rose-50/30 focus:border-rose-600 focus:ring-rose-500/15' : ''
            } ${className}`}
            {...rest}
          />
          {rightSlot && (
            <span className="absolute inset-y-0 right-2.5 flex items-center">{rightSlot}</span>
          )}
        </div>
        {(error || hint) && (
          <p id={descId} className={`mt-1.5 text-xs ${error ? 'text-rose-600 font-medium' : 'text-slate-500'}`}>
            {error || hint}
          </p>
        )}
      </div>
    );
  }
);
Field.displayName = 'Field';
