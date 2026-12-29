"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { readTheme, saveTheme, subscribeTheme, type Theme } from "@/lib/theme";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore<Theme>(subscribeTheme, readTheme, () => "light");
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? "Pakai tema gelap" : "Pakai tema terang";
  const Icon = next === "dark" ? Moon : Sun;

  return (
    <button
      type="button"
      onClick={() => saveTheme(next)}
      aria-label={label}
      title={label}
      className={`flex h-11 w-11 items-center justify-center rounded-lg text-brand-muted transition-colors hover:bg-brand-text/5 hover:text-brand-text active:bg-brand-text/10 ${className}`}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
