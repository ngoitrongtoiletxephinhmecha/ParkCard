import React, { useId } from 'react';

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: React.ReactNode;
  error?: string;
  aside?: React.ReactNode;
}

/** Label luôn hiển thị phía trên; hint/error nối bằng aria-describedby. */
export const Field = React.forwardRef<HTMLInputElement, FieldProps>(
  ({ label, hint, error, aside, id, className = '', ...rest }, ref) => {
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
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={descId}
          className={`field-input ${error ? 'border-red-600' : ''} ${className}`}
          {...rest}
        />
        {(error || hint) && (
          <p id={descId} className={`mt-2 text-xs ${error ? 'text-red-700' : 'text-stone-500'}`}>
            {error || hint}
          </p>
        )}
      </div>
    );
  }
);
Field.displayName = 'Field';
