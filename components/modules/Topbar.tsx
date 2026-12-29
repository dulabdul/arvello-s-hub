import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export function Topbar({
  title,
  subtitle,
  actions,
  back,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 border-b border-brand-border bg-brand-bg md:sticky md:inset-x-auto">
        <div
          aria-hidden="true"
          className="w-full bg-brand-bg md:hidden"
          style={{ height: "var(--pwa-safe-top, env(safe-area-inset-top, 0px))" }}
        />
        <div className="flex h-[56px] flex-nowrap items-center justify-between gap-2 px-4 md:h-[72px] @lg:px-6">
          {back && (
            <Link
              href={back.href}
              aria-label={back.label}
              title={back.label}
              className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-brand-muted transition-colors hover:bg-brand-text/5 hover:text-brand-text active:bg-brand-text/10"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-serif text-xl font-bold leading-tight text-brand-text @lg:text-2xl">{title}</h1>
            {subtitle && <p className="hidden truncate text-sm text-brand-muted @2xl:block">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5 @lg:gap-2">
            {actions}
            <ThemeToggle />
          </div>
        </div>
      </header>
      <div
        aria-hidden="true"
        className="w-full shrink-0 md:hidden"
        style={{ height: "calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 57px)" }}
      />
    </>
  );
}
