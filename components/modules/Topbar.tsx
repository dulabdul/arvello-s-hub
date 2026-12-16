"use client";

import React, { useState, useEffect } from "react";
import { Moon, Sun, Database } from "lucide-react";

export function Topbar({
  title = "Dashboard",
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    if (document.documentElement.classList.contains("dark")) {
      setIsDark(true);
    }
  }, []);

  const syncThemeColor = (dark: boolean) => {
    const color = dark ? "#121822" : "#F8FAFC";
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute("content", color);
    });
  };

  const toggleDarkMode = () => {
    if (isDark) {
      document.documentElement.classList.remove("dark");
      setIsDark(false);
      syncThemeColor(false);
    } else {
      document.documentElement.classList.add("dark");
      setIsDark(true);
      syncThemeColor(true);
    }
  };

  return (
    <>
      <header className="fixed top-0 inset-x-0 z-40 border-b border-brand-border bg-brand-bg transition-colors md:sticky md:inset-x-auto md:bg-brand-bg/95 md:backdrop-blur-md">
        <div
          aria-hidden="true"
          className="w-full bg-brand-bg md:hidden"
          style={{ height: "var(--pwa-safe-top, env(safe-area-inset-top, 0px))" }}
        />
        <div className="flex h-[56px] md:h-[72px] flex-nowrap items-center justify-between gap-2 px-4 @lg:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg @lg:text-xl font-bold leading-tight tracking-tight text-brand-text font-serif truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-brand-muted truncate hidden @lg:block">
                {subtitle}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 @lg:gap-3">
            {/* Supabase connection indicator */}
            <div className="hidden @3xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-success/10 text-brand-success border border-brand-success/20 text-[11px] font-medium">
              <Database className="w-3 h-3" />
              <span>Supabase DB</span>
              <span className="w-1.5 h-1.5 rounded-full bg-brand-success animate-pulse" />
            </div>

            {actions && <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">{actions}</div>}

            {/* Dark mode switch */}
            <button
              onClick={toggleDarkMode}
              className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl text-brand-muted hover:text-brand-text hover:bg-brand-surface border border-transparent hover:border-brand-border active:scale-95 transition-all cursor-pointer"
              title={isDark ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
              aria-label="Toggle tema gelap/terang"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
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
