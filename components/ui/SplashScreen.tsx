"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";

const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches;

/**
 * Brief brand moment for the installed app only. It never takes pointer events and
 * fades through CSS, so content underneath stays usable while it plays.
 */
export function SplashScreen() {
  const standalone = useSyncExternalStore(() => () => {}, isStandalone, () => false);
  if (!standalone) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[99999] flex animate-splash-out items-center justify-center bg-brand-bg"
    >
      <Image src="/icons/icon-512x512.png" alt="" width={104} height={104} priority className="rounded-2xl" />
    </div>
  );
}
