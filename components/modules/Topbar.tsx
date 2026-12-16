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

  const toggleDarkMode = () => {
    if (isDark) {
      document.documentElement.classList.remove("dark");
      setIsDark(false);
    } else {
      document.documentElement.classList.add("dark");
      setIsDark(true);
    }
  };

  return (
    <header
      className="sticky top-0 z-40 border-b border-brand-border bg-brand-bg/95 backdrop-blur-md transition-colors"
      style={{ paddingTop: "var(--pwa-safe-top, env(safe-area-inset-top, 0px))" }}
    >
      <div className="flex min-h-[64px] sm:min-h-[72px] flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-4 py-3 sm:py-2.5 @lg:px-6">
        <div className="min-w-0 flex-[1_1_13rem]">
          <h2 className="text-lg font-bold leading-tight tracking-tight text-brand-text font-serif @lg:text-xl">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[11px] sm:text-xs text-brand-muted truncate hidden @lg:block">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5 @lg:gap-3">
          {/* Supabase connection indicator */}
          <div className="hidden @3xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-success/10 text-brand-success border border-brand-success/20 text-[11px] font-medium">
            <Database className="w-3 h-3" />
            <span>Supabase DB</span>
            <span className="w-1.5 h-1.5 rounded-full bg-brand-success animate-pulse" />
          </div>

          {actions && <div className="flex items-center gap-1.5 sm:gap-2">{actions}</div>}

          {/* Dark mode switch */}
          <button
            onClick={toggleDarkMode}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-brand-muted hover:text-brand-text hover:bg-brand-surface border border-transparent hover:border-brand-border active:scale-95 transition-all cursor-pointer"
            title={isDark ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
            aria-label="Toggle tema gelap/terang"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
