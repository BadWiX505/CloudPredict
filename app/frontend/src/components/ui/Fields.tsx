import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface FieldWrapperProps {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}

export function FieldWrapper({ id, label, hint, error, children, className }: FieldWrapperProps) {
  return (
    <div className={cn('space-y-1', className)}>
      <label htmlFor={id} className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-slate-500 dark:text-slate-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface NumberFieldProps {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number | 'any';
  hint?: ReactNode;
  error?: string | null;
  disabled?: boolean;
  className?: string;
}

export function NumberField({ id, label, value, onChange, unit, min, max, step = 'any', hint, error, disabled, className }: NumberFieldProps) {
  return (
    <FieldWrapper id={id} label={label} hint={hint} error={error} className={className}>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={cn('input-base', unit && 'pr-14', error && 'border-red-400 dark:border-red-500')}
        />
        {unit && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-slate-400">{unit}</span>
        )}
      </div>
    </FieldWrapper>
  );
}

interface SelectFieldProps<T extends string> {
  id: string;
  label: ReactNode;
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: string }>;
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function SelectField<T extends string>({ id, label, value, onChange, options, hint, disabled, className }: SelectFieldProps<T>) {
  return (
    <FieldWrapper id={id} label={label} hint={hint} className={className}>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value as T)}
        className="input-base"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldWrapper>
  );
}

/** Convertit une saisie en nombre fini, ou null. */
export function parseNumber(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
