"use client";

export function FilterTabs<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-x-1 gap-y-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm transition-colors md:h-9 ${
              active
                ? "bg-brand-primary/10 font-semibold text-brand-primary"
                : "text-brand-muted hover:bg-brand-text/5 hover:text-brand-text active:bg-brand-text/10"
            }`}
          >
            {option.label}
            {option.count !== undefined && <span className="tabular-nums">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
