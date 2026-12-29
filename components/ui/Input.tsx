"use client";

import React from "react";
import { ChevronDown } from "lucide-react";

const CONTROL =
  "w-full min-w-0 rounded-lg border bg-brand-surface text-base text-brand-text transition-colors placeholder:text-brand-muted disabled:bg-brand-text/5 disabled:text-brand-muted sm:text-sm";

function borderClass(error?: string) {
  return error ? "border-brand-danger" : "border-brand-border hover:border-brand-muted";
}

interface FieldProps {
  id: string;
  label?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}

function Field({ id, label, required, error, hint, className = "", children }: FieldProps) {
  return (
    <div className={`flex w-full min-w-0 flex-col gap-1.5 ${className}`}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-brand-text">
          {label}
          {required && <span className="ml-0.5 text-brand-danger" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-brand-muted">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-brand-danger">{error}</p>}
    </div>
  );
}

function describedBy(id: string, error?: string, hint?: string) {
  if (error) return `${id}-error`;
  return hint ? `${id}-hint` : undefined;
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, className = "", id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    return (
      <Field id={inputId} label={label} required={props.required} error={error} hint={hint}>
        <input
          id={inputId}
          ref={ref}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          className={`h-11 px-3.5 ${CONTROL} ${borderClass(error)} ${className}`}
          {...props}
        />
      </Field>
    );
  }
);

Input.displayName = "Input";

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, hint, className = "", id, rows = 3, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    return (
      <Field id={inputId} label={label} required={props.required} error={error} hint={hint}>
        <textarea
          id={inputId}
          ref={ref}
          rows={rows}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          className={`px-3.5 py-2.5 leading-relaxed ${CONTROL} ${borderClass(error)} ${className}`}
          {...props}
        />
      </Field>
    );
  }
);

Textarea.displayName = "Textarea";

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  label?: string;
  error?: string;
  hint?: string;
  options: SelectOption[];
  controlSize?: "sm" | "md";
  wrapperClassName?: string;
}

/**
 * The only select in the app. The browser chevron is hidden and replaced by one that
 * has its own reserved space, so long labels truncate instead of running under it.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, hint, options, controlSize = "md", wrapperClassName = "", className = "", id, ...props }, ref) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;
    const height = controlSize === "sm" ? "h-11 md:h-9" : "h-11";
    return (
      <Field id={selectId} label={label} required={props.required} error={error} hint={hint} className={wrapperClassName}>
        <div className="relative min-w-0">
          <select
            id={selectId}
            ref={ref}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(selectId, error, hint)}
            className={`peer appearance-none truncate pl-3.5 pr-10 ${height} ${CONTROL} ${borderClass(error)} ${className}`}
            {...props}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled} className="bg-brand-surface text-brand-text">
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted peer-disabled:opacity-60"
            aria-hidden="true"
          />
        </div>
      </Field>
    );
  }
);

Select.displayName = "Select";

export interface CurrencyInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  label?: string;
  error?: string;
  hint?: string;
  prefix?: string;
  allowDecimal?: boolean;
  value: number;
  onChange: (value: number) => void;
}

function formatAmountDisplay(num: number, allowDecimal: boolean): string {
  if (!num || !Number.isFinite(num)) return "";
  if (!allowDecimal) {
    return Math.round(num).toLocaleString("id-ID");
  }
  const [intPart, decPart] = String(num).split(".");
  const formattedInt = Number(intPart || "0").toLocaleString("id-ID");
  return decPart !== undefined ? `${formattedInt},${decPart}` : formattedInt;
}

export const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
  ({ label, error, hint, prefix = "Rp", allowDecimal = false, value, onChange, className = "", id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;

    const [displayValue, setDisplayValue] = React.useState<string>(
      formatAmountDisplay(value, allowDecimal)
    );

    React.useEffect(() => {
      if (value !== undefined) {
        const normalizedDisplay = allowDecimal
          ? Number(displayValue.replace(/\./g, "").replace(",", "."))
          : parseInt(displayValue.replace(/\D/g, ""), 10);
        const displayIsZeroOrEmpty = displayValue === "" || Number.isNaN(normalizedDisplay);
        if (normalizedDisplay !== value && !(value === 0 && displayIsZeroOrEmpty)) {
          setDisplayValue(formatAmountDisplay(value, allowDecimal));
        }
      }
    }, [value, displayValue, allowDecimal]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const rawValue = e.target.value;

      if (!allowDecimal) {
        const digitsOnly = rawValue.replace(/\D/g, "");
        if (digitsOnly === "") {
          setDisplayValue("");
          onChange(0);
          return;
        }
        const numValue = parseInt(digitsOnly, 10);
        if (!Number.isNaN(numValue)) {
          setDisplayValue(numValue.toLocaleString("id-ID"));
          onChange(numValue);
        }
        return;
      }

      // Decimal mode (e.g. USD): allow ',' or '.' as decimal separator when trailing <= 2 digits
      const cleaned = rawValue.replace(/[^0-9.,]/g, "");
      if (cleaned === "") {
        setDisplayValue("");
        onChange(0);
        return;
      }
      const lastComma = cleaned.lastIndexOf(",");
      const lastDot = cleaned.lastIndexOf(".");
      let intDigits = cleaned;
      let decDigits: string | null = null;

      if (lastComma !== -1) {
        intDigits = cleaned.slice(0, lastComma).replace(/\D/g, "");
        decDigits = cleaned.slice(lastComma + 1).replace(/\D/g, "").slice(0, 2);
      } else if (lastDot !== -1 && cleaned.length - lastDot - 1 <= 2) {
        intDigits = cleaned.slice(0, lastDot).replace(/\D/g, "");
        decDigits = cleaned.slice(lastDot + 1).replace(/\D/g, "").slice(0, 2);
      } else {
        intDigits = cleaned.replace(/\D/g, "");
      }

      const intNum = intDigits === "" ? 0 : parseInt(intDigits, 10);
      const formattedInt = intNum.toLocaleString("id-ID");
      const nextDisplay = decDigits !== null ? `${formattedInt},${decDigits}` : formattedInt;
      const numericValue = decDigits !== null ? Number(`${intNum}.${decDigits || "0"}`) : intNum;

      if (Number.isFinite(numericValue)) {
        setDisplayValue(nextDisplay);
        onChange(numericValue);
      }
    };

    return (
      <Field id={inputId} label={label} required={props.required} error={error} hint={hint}>
        <div className="relative">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-brand-muted">
            {prefix}
          </span>
          <input
            id={inputId}
            ref={ref}
            type="text"
            inputMode={allowDecimal ? "decimal" : "numeric"}
            value={displayValue}
            onChange={handleChange}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(inputId, error, hint)}
            className={`h-11 pl-10 pr-3.5 tabular-nums ${CONTROL} ${borderClass(error)} ${className}`}
            {...props}
          />
        </div>
      </Field>
    );
  }
);

CurrencyInput.displayName = "CurrencyInput";
