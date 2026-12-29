import React from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

type ButtonVariant = "primary" | "secondary" | "outline" | "danger" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex items-center justify-center whitespace-nowrap rounded-lg font-medium transition-colors duration-150 disabled:opacity-60";

const SIZE: Record<ButtonSize, string> = {
  sm: "h-11 gap-1.5 px-3 text-sm md:h-9",
  md: "h-11 gap-2 px-4 text-base sm:text-sm",
  lg: "h-12 gap-2.5 px-5 text-base",
};

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-brand-primary text-brand-on-primary hover:bg-brand-primary-dark active:bg-brand-primary-dark",
  secondary: "bg-brand-text/5 text-brand-text hover:bg-brand-text/10 active:bg-brand-text/15",
  outline: "border border-brand-border bg-brand-surface text-brand-text hover:border-brand-muted hover:bg-brand-text/5 active:bg-brand-text/10",
  danger: "bg-brand-danger text-brand-on-danger hover:opacity-90 active:opacity-80",
  ghost: "text-brand-muted hover:bg-brand-text/5 hover:text-brand-text active:bg-brand-text/10",
};

export function buttonClass({
  variant = "primary",
  size = "md",
  className = "",
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return `${BASE} ${SIZE[size]} ${VARIANT[variant]} ${className}`;
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
  loading?: boolean;
  loadingText?: string;
}

export function Button({
  children,
  variant,
  size,
  icon,
  className,
  disabled,
  loading = false,
  loadingText,
  ...props
}: ButtonProps) {
  return (
    <button
      className={buttonClass({ variant, size, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        icon && <span className="shrink-0" aria-hidden="true">{icon}</span>
      )}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}

interface LinkButtonProps extends React.ComponentProps<typeof Link> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
}

export function LinkButton({ children, variant, size, icon, className, ...props }: LinkButtonProps) {
  return (
    <Link className={buttonClass({ variant, size, className })} {...props}>
      {icon && <span className="shrink-0" aria-hidden="true">{icon}</span>}
      {children}
    </Link>
  );
}

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  tone?: "default" | "danger";
}

/** Icon-only action. `label` is both the accessible name and the hover title. */
export function IconButton({ label, tone = "default", className = "", children, ...props }: IconButtonProps) {
  const toneClass =
    tone === "danger"
      ? "hover:bg-brand-danger/10 hover:text-brand-danger active:bg-brand-danger/15"
      : "hover:bg-brand-text/5 hover:text-brand-text active:bg-brand-text/10";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-brand-muted transition-colors disabled:opacity-60 md:h-9 md:w-9 ${toneClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
