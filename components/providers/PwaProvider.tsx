"use client";

import { useEffect, useState } from "react";

function measureEnvSafeAreaTop(): number {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:0;height:0;padding-top:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none;";
  document.body.appendChild(probe);
  const measured = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return measured;
}

function syncIosSafeArea() {
  if (typeof window === "undefined") return;
  const ua = navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone =
    (navigator as { standalone?: boolean }).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;

  const measured = measureEnvSafeAreaTop();

  if (isIos && isStandalone) {
    const safeTop = Math.max(measured, 59) + 14; // Clears Dynamic Island + iOS top blur
    document.documentElement.dataset.pwaMode = "ios-standalone";
    document.documentElement.style.setProperty("--pwa-safe-top", `${safeTop}px`);
    return;
  }

  if (isIos) {
    document.documentElement.dataset.pwaMode = "ios-browser";
    if (measured > 0) {
      document.documentElement.style.setProperty("--pwa-safe-top", `${measured + 14}px`);
    } else {
      document.documentElement.style.removeProperty("--pwa-safe-top");
    }
    return;
  }

  if (isStandalone) {
    const safeTop = Math.max(measured + 8, 20);
    document.documentElement.dataset.pwaMode = "standalone";
    document.documentElement.style.setProperty("--pwa-safe-top", `${safeTop}px`);
    return;
  }

  document.documentElement.dataset.pwaMode = "browser";
  document.documentElement.style.removeProperty("--pwa-safe-top");
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);

  useEffect(() => {
    syncIosSafeArea();
    window.addEventListener("resize", syncIosSafeArea);
    window.addEventListener("orientationchange", syncIosSafeArea);

    // 1. Register Service Worker
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((registration) => {
          // Check for updates periodically
          registration.addEventListener("updatefound", () => {
            const installingWorker = registration.installing;
            if (installingWorker) {
              installingWorker.addEventListener("statechange", () => {
                if (installingWorker.state === "installed" && navigator.serviceWorker.controller) {
                  console.log("[PWA] Konten baru tersedia. Siap dimuat ulang.");
                }
              });
            }
          });
        })
        .catch((error) => {
          console.error("[PWA] Service Worker gagal didaftarkan:", error);
        });
    }

    // 2. Capture beforeinstallprompt for native install capabilities
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener("resize", syncIosSafeArea);
      window.removeEventListener("orientationchange", syncIosSafeArea);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    };
  }, []);

  return <>{children}</>;
}
