import React from "react";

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
      <div className="w-full flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {label}
            {props.required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
        )}
        <input
          id={inputId}
          ref={ref}
          className={`h-11 px-3.5 rounded-lg border text-base sm:text-sm text-brand-text bg-brand-surface placeholder:text-brand-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/20 focus-visible:border-brand-primary disabled:opacity-50 disabled:bg-brand-bg [&::-webkit-calendar-picker-indicator]:opacity-50 [&::-webkit-calendar-picker-indicator]:hover:opacity-100 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:dark:invert ${
            error
              ? "border-brand-danger focus-visible:border-brand-danger focus-visible:ring-brand-danger/20"
              : "border-brand-border"
          } ${className}`}
          {...props}
        />
        {hint && !error && <p className="text-xs text-brand-muted">{hint}</p>}
        {error && <p className="text-xs text-brand-danger">{error}</p>}
      </div>
    );
  }
);

Input.displayName = "Input";

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { label: string; value: string }[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, options, className = "", ...props }, ref) => {
    return (
      <div className="w-full flex flex-col gap-1.5">
        {label && (
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {label}
            {props.required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
        )}
        <select
          ref={ref}
          className={`h-11 px-3 rounded-lg border text-base sm:text-sm text-brand-text bg-brand-surface transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/20 focus-visible:border-brand-primary ${
            error
              ? "border-brand-danger focus-visible:border-brand-danger focus-visible:ring-brand-danger/20"
              : "border-brand-border"
          } ${className}`}
          {...props}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {error && <p className="text-xs text-brand-danger">{error}</p>}
      </div>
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
      <div className="w-full flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {label}
            {props.required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
        )}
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
            className={`w-full h-11 pl-10 pr-3.5 rounded-lg border tabular-nums text-base sm:text-sm text-brand-text bg-brand-surface placeholder:text-brand-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/20 focus-visible:border-brand-primary disabled:opacity-50 disabled:bg-brand-bg ${
              error
                ? "border-brand-danger focus-visible:border-brand-danger focus-visible:ring-brand-danger/20"
                : "border-brand-border"
            } ${className}`}
            {...props}
          />
        </div>
        {hint && !error && <p className="text-xs text-brand-muted">{hint}</p>}
        {error && <p className="text-xs text-brand-danger">{error}</p>}
      </div>
    );
  }
);

CurrencyInput.displayName = "CurrencyInput";
