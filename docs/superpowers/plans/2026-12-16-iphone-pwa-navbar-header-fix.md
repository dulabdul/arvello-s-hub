# iPhone PWA Navbar, Header Safe-Area & Top-Blur Clearance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guarantee that the mobile Topbar heading (`h2`) and every navbar action component across all 9 dashboard pages sit cleanly below the iPhone Dynamic Island and iOS top system blur (both in Standalone PWA and Safari), never wrap onto multiple cramped rows, and never drift or hide content on scroll.

**Architecture:** Replace mobile `position: sticky` inside `@container overflow-x-clip` with a solid-opaque `position: fixed; top: 0` mobile header paired with a matching flow spacer (keeping `md:sticky` on desktop for Sidebar grid alignment). Combine a CSS safe-area floor with a deterministic client-side iOS safe-area probe in `PwaProvider` (`measured + 12px` clearance buffer, minimum `71px` on iOS standalone) and dynamic `<meta name="theme-color">` sync on dark/light toggle. Normalize every page's `<Topbar>` `actions` to strictly fit a single 56px row on 375px–430px iPhones.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Playwright.

**Spec:** Deep audit of `app/layout.tsx`, `app/globals.css`, `app/(dashboard)/layout.tsx`, `components/providers/PwaProvider.tsx`, `components/modules/Topbar.tsx`, and all 9 dashboard pages' `<Topbar>` declarations.

## Global Constraints

- Mobile Topbar (`< md`) MUST NOT rely on `position: sticky` inside `<main className="@container overflow-x-clip">` (WebKit sticky + container containment + rubber-band overscroll bug).
- Mobile Topbar MUST use a solid opaque surface (`bg-brand-bg`, no `backdrop-blur-md` on `< md`) so iOS 18/26 system status-bar blur never compounds with header blur to haze the heading or navbar controls.
- On iOS standalone PWA (Dynamic Island / Notch), the Topbar's heading and ALL interactive controls inside `<header>` MUST start at `y >= max(env(safe-area-inset-top), 59px) + 12px` (`>= 71px`), completely clearing both the Dynamic Island (`54–59px`) and iOS top progressive blur (`~64–68px`).
- Desktop layout (`md:` and up) MUST preserve sticky Topbar aligned cleanly to the right of `Sidebar` (must keep existing `tests/e2e/pwa.spec.ts` sidebar collapse/expand test passing).
- All 9 dashboard pages MUST render a single-row mobile Topbar (`flex-nowrap`, `56px` inner height) with zero horizontal overflow on `375px`, `393px`, and `430px` viewports.

## Review Focus

- iOS standalone PWA with an older Home Screen WebClip where `env(safe-area-inset-top)` reports `0px` — runtime probe + CSS fallback must still enforce `>= 71px` top clearance so the heading is never under the Dynamic Island.
- iOS 18/26 standalone PWA where `env(safe-area-inset-top)` reports `59px` AND iOS paints a translucent top progressive blur over `0–68px` — extra `+12px` clearance buffer (`71px`) + solid `bg-brand-bg` cap ensures zero blur over heading or buttons.
- iOS Light Mode vs Dark Mode toggle — `<meta name="theme-color">` must dynamically switch between `#F8FAFC` and `#121822` and `statusBarStyle: "default"` ensures status bar clock/battery icons remain legible in BOTH Light and Dark mode (unlike `"black-translucent"` which makes text white-on-white in Light Mode).
- Rubber-band overscroll & deep scroll (`scrollY = 500px`) on mobile — `fixed top-0` header stays anchored at `top: 0`, heading stays `>= 71px`, and the flow spacer prevents the first banner/card below Topbar from being clipped behind the fixed header.
- Narrow iPhone (`375px` width) on heavy pages (`/projects`, `/clients`, `/invoices`, `/proposals`, `/`) — heading truncates cleanly without wrapping, action buttons stay on the same single row with `>= 40px` tap targets, and no element overlaps another.

---

### Root Cause Audit Summary

| # | Severity | File & Lines | Root Cause | Impact |
|---|---|---|---|---|
| 1 | **Critical** | `app/layout.tsx:35-39`, `app/globals.css:21-33` | `appleWebApp.statusBarStyle: "black-translucent"` pushes the webview under iOS's top progressive blur (`~64–68px`) AND forces white status-bar text in light mode. Meanwhile CSS fallback `@media (display-mode: standalone) and (min-height: 780px)` fails on viewports `< 780px`, when keyboard opens, or in Safari/non-matching WebKit contexts; and even when `env(safe-area-inset-top)` is `59px`, zero extra clearance buffer leaves the heading touching the bottom of the iOS top blur. | Heading & navbar buttons sit directly under the iPhone blur / Dynamic Island on real devices. |
| 2 | **Critical** | `components/modules/Topbar.tsx:34-37`, `app/(dashboard)/layout.tsx:7-11` | `<header className="sticky top-0 ... bg-brand-bg/95 backdrop-blur-md">` sits inside `<main className="@container min-w-0 overflow-x-clip">`. On iOS WebKit, `sticky` inside `@container` + `overflow-x: clip` drifts during momentum/rubber-band scroll, and `backdrop-blur-md` compounds with iOS's top blur. | Topbar heading and buttons visually blur/clip under the top edge when opened or scrolled on iPhone. |
| 3 | **High** | `app/(dashboard)/projects/page.tsx:246-290`, `clients/page.tsx:165-181`, `proposals/page.tsx:68-78`, `proposals/new/page.tsx:120-139`, `page.tsx:89-106` | Multiple pages cram `DataExportMenu` (`CSV` + `JSON`), view switchers, or multi-word buttons directly into `<Topbar>` on mobile (`flex-wrap`), forcing 2-row headers and pushing navbar components into awkward collisions. | Navbar components wrap, crowd the heading, and waste vertical mobile screen space. |
| 4 | **Medium** | `components/modules/Topbar.tsx:23-31` | Dark/Light mode toggle only toggles `.dark` on `<html>` without updating `<meta name="theme-color">`. | iOS status bar tint mismatches the header background after switching themes. |

---

### File Structure

- Modify: `app/layout.tsx` — Set `appleWebApp.statusBarStyle: "default"` (legible icons in both Light & Dark mode), keep `viewportFit: "cover"`, update `<Toaster>` top offset to clear `calc(var(--pwa-safe-top) + 64px)` so toasts never overlap the fixed header either.
- Modify: `app/globals.css` — Remove fragile `min-height: 780px` condition; define clean `--pwa-safe-top` CSS defaults (`calc(env(safe-area-inset-top, 0px) + 12px)` in standalone mode, `max(calc(env(safe-area-inset-top, 0px) + 12px), 71px)` on iOS standalone).
- Modify: `components/providers/PwaProvider.tsx` — Add deterministic `syncIosSafeArea()` helper that measures real `env(safe-area-inset-top)`, detects iOS (`navigator.standalone` / `display-mode: standalone` / iOS UA), sets `--pwa-safe-top` (`Math.max(measured, 59) + 12` on iOS standalone, `Math.max(measured, 12)` on iOS Safari), sets `data-ios-pwa`, and syncs `<meta name="theme-color">`.
- Modify: `components/modules/Topbar.tsx` — Use `fixed top-0 inset-x-0 z-40 bg-brand-bg md:sticky md:inset-x-auto md:bg-brand-bg/95 md:backdrop-blur-md`, dedicated safe-area cap div (`h-[var(--pwa-safe-top)]`), strict single-row inner bar (`h-[56px] md:h-[72px] flex-nowrap`), mobile flow spacer (`md:hidden`), and `<meta name="theme-color">` sync on dark/light toggle.
- Modify: `app/(dashboard)/page.tsx`, `clients/page.tsx`, `projects/page.tsx`, `proposals/page.tsx`, `proposals/new/page.tsx`, `domains/[id]/page.tsx`, `settings/page.tsx` — Standardize mobile `<Topbar>` actions to single-row compact controls (`hidden sm:block` for `DataExportMenu` in Topbar, mobile-friendly short labels, consistent `p-4 sm:p-6` body padding).
- Create: `tests/e2e/mobile-navbar.spec.ts` — Automated Playwright verification across all 8 routes and 3 iPhone viewport sizes with simulated Dynamic Island safe-area.

---

### Task 1: Fix iOS Safe-Area Measurement, Status Bar Style, and Toast Clearance

**Files:**
- Modify: `app/layout.tsx:35-106`
- Modify: `app/globals.css:15-36`
- Modify: `components/providers/PwaProvider.tsx:1-47`

**Interfaces:**
- Produces CSS custom property `--pwa-safe-top` on `:root` (`document.documentElement`) and `data-pwa-mode="ios-standalone" | "ios-browser" | "standalone" | "browser"`.

- [ ] **Step 1: Update `app/layout.tsx`**

1. Set `appleWebApp.statusBarStyle: "default"`.
2. Update `<Toaster>` offsets:
   ```tsx
   offset={{ top: "calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 64px)" }}
   mobileOffset={{ top: "calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 64px)" }}
   ```
   so Sonner notifications appear cleanly BELOW the fixed mobile header instead of overlapping the heading or iPhone blur.

- [ ] **Step 2: Update `app/globals.css` safe-area CSS tokens**

Replace the fragile `min-height: 780px` block with:
```css
:root {
  --pwa-safe-top: env(safe-area-inset-top, 0px);
}

@media (display-mode: standalone) {
  :root {
    --pwa-safe-top: max(calc(env(safe-area-inset-top, 0px) + 12px), 24px);
  }
}

@supports (-webkit-touch-callout: none) {
  @media (display-mode: standalone) {
    :root {
      --pwa-safe-top: max(calc(env(safe-area-inset-top, 0px) + 12px), 71px);
    }
  }
}
```

- [ ] **Step 3: Add runtime safe-area probe & theme-color sync in `components/providers/PwaProvider.tsx`**

On mount (and on `resize` / `orientationchange`):
1. Detect iOS (`iPhone|iPad|iPod` or `MacIntel` with `maxTouchPoints > 1`) and standalone (`(navigator as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches`).
2. Measure `env(safe-area-inset-top)` via a temporary offscreen probe div (`paddingTop: "env(safe-area-inset-top, 0px)"`).
3. Compute safe top:
   - iOS standalone: `Math.max(measured, 59) + 12` px (minimum `71px`).
   - iOS browser (Safari/Chrome): `measured > 0 ? measured + 12 : 12` px.
   - Non-iOS standalone (Android): `Math.max(measured, 16) + 8` px.
   - Desktop: `0px` (leave default CSS).
4. Apply `document.documentElement.style.setProperty("--pwa-safe-top", `${px}px`)` when on mobile/standalone.

---

### Task 2: Re-architect `components/modules/Topbar.tsx` (Fixed Opaque Mobile Header + Flow Spacer + Theme-Color Sync)

**Files:**
- Modify: `components/modules/Topbar.tsx:1-73`

**Interfaces:**
- Keeps exact `Topbar` props (`title`, `subtitle`, `actions`).
- Desktop (`md:`): remains `md:sticky md:top-0` inside `<main>` so existing sidebar collapse/expand geometry in `tests/e2e/pwa.spec.ts` stays 100% intact.

- [ ] **Step 1: Refactor `Topbar.tsx`**

1. Add helper `syncThemeColorMeta(dark: boolean)` that updates all `<meta name="theme-color">` tags (or creates one if absent) to `#121822` (dark) or `#F8FAFC` (light) on mount and whenever `toggleDarkMode` runs.
2. Render fragment containing:
   - `<header className="fixed top-0 inset-x-0 z-40 border-b border-brand-border bg-brand-bg transition-colors md:sticky md:inset-x-auto md:bg-brand-bg/95 md:backdrop-blur-md">`:
     - Safe-area cap spacer div (mobile only):
       `<div aria-hidden="true" className="w-full bg-brand-bg md:hidden" style={{ height: "var(--pwa-safe-top, env(safe-area-inset-top, 0px))" }} />`
     - Single-row navbar content bar:
       `<div className="flex h-[56px] md:h-[72px] flex-nowrap items-center justify-between gap-2 px-4 @lg:px-6">`
       - Left (`min-w-0 flex-1`): `<h2 className="text-base sm:text-lg @lg:text-xl font-bold leading-tight tracking-tight text-brand-text font-serif truncate">{title}</h2>` + desktop-only subtitle (`hidden @lg:block`).
       - Right (`flex shrink-0 items-center gap-1.5 @lg:gap-3`): Supabase DB badge (`hidden @3xl:flex`), `{actions && <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">{actions}</div>}`, and Dark/Light toggle button (`w-10 h-10 shrink-0`).
   - Mobile flow spacer right after `</header>`:
     `<div aria-hidden="true" className="w-full shrink-0 md:hidden" style={{ height: "calc(var(--pwa-safe-top, env(safe-area-inset-top, 0px)) + 57px)" }} />`

- [ ] **Step 2: Run build check**

Run: `npm run build`
Expected: PASS with 0 TypeScript errors.

---

### Task 3: Normalize `<Topbar>` Actions & Mobile Spacing Across All 9 Dashboard Pages

**Files:**
- Modify: `app/(dashboard)/page.tsx:89-110`
- Modify: `app/(dashboard)/clients/page.tsx:165-185`
- Modify: `app/(dashboard)/projects/page.tsx:246-310`
- Modify: `app/(dashboard)/proposals/page.tsx:68-82`
- Modify: `app/(dashboard)/proposals/new/page.tsx:120-142`
- Modify: `app/(dashboard)/domains/[id]/page.tsx:125-136`
- Modify: `app/(dashboard)/settings/page.tsx:10-16`

- [ ] **Step 1: Compact mobile Topbar actions on every page**

1. `app/(dashboard)/page.tsx`: Keep `+ Proyek` (`hidden sm:inline-flex` or compact icon+label) and `+ Invoice` (`whitespace-nowrap`), ensuring total actions width fits comfortably next to `"Dashboard Utama"` on `375px`.
2. `app/(dashboard)/clients/page.tsx`: Wrap `<DataExportMenu entity="clients" />` in `<div className="hidden sm:block">`, change button label to `<span className="sm:hidden">Baru</span><span className="hidden sm:inline">Klien Baru</span>` with `whitespace-nowrap`, and update body container `p-6` -> `p-4 sm:p-6`.
3. `app/(dashboard)/projects/page.tsx`: Wrap `<DataExportMenu entity="projects" />` and the Kanban/Table switcher in `hidden sm:flex` inside Topbar (keep Kanban/Table toggle accessible inside the toolbar on mobile), shorten CTA to `<span className="sm:hidden">Baru</span><span className="hidden sm:inline">Proyek Baru</span>` with `whitespace-nowrap`.
4. `app/(dashboard)/proposals/page.tsx`: Shorten CTA on mobile (`<span className="sm:hidden">Buat</span><span className="hidden sm:inline">Buat Proposal Baru</span>`), update `p-6` -> `p-4 sm:p-6`.
5. `app/(dashboard)/proposals/new/page.tsx`: Use `size="sm" whitespace-nowrap` and compact labels (`Batal`, `Lanjut` / `Simpan`) on `< sm`.
6. `app/(dashboard)/domains/[id]/page.tsx` & `app/(dashboard)/settings/page.tsx`: Ensure `size="sm" whitespace-nowrap` on back button and `p-4 sm:p-6` on body container.

- [ ] **Step 2: Run build check**

Run: `npm run build`
Expected: PASS with 0 TypeScript errors.

---

### Task 4: Automated Mobile Navbar & iPhone Blur-Clearance Playwright Verification

**Files:**
- Create: `tests/e2e/mobile-navbar.spec.ts`

- [ ] **Step 1: Write Playwright mobile navbar verification across all 8 routes & 3 iPhone sizes**

For viewports `375×667`, `393×852`, and `430×932`, with simulated iOS standalone `--pwa-safe-top: 71px`:
1. Visit `/`, `/clients`, `/projects`, `/invoices`, `/finance`, `/proposals`, `/domains`, `/settings`.
2. Assert `<header>` computed `position === "fixed"`, `rect.top === 0`, `rect.height <= 130` (`71px` safe-area + `56px` bar + `1px` border).
3. Assert `h2` `rect.top >= 71`, `rect.height <= 32` (never wraps), and `document.elementFromPoint(h2Rect.left + 8, h2Rect.top + h2Rect.height / 2)` is inside `h2` (not covered!).
4. Assert every visible `button` / `a` inside `<header>` has `rect.top >= 71`, `rect.bottom <= headerRect.bottom`, and zero overlap with `h2`.
5. Scroll to `window.scrollTo(0, 500)` and assert `<header>` stays at `top === 0` and `h2` stays `>= 71`.
6. Assert `document.documentElement.scrollWidth <= window.innerWidth` (zero horizontal overflow).
7. Capture dark-mode & light-mode screenshots on `393×852` for visual review.

- [ ] **Step 2: Run Playwright tests + existing `tests/e2e/pwa.spec.ts` desktop sidebar checks**

Expected: ALL mobile navbar + desktop sidebar checks PASS.

---

### Task 5: Build, Commit, Push, and Deploy to Vercel Production

- [ ] **Step 1: Run `npm run build` and unit tests**
- [ ] **Step 2: Commit changes on `feature/freelancer-hub-stabilization`, fast-forward merge to `main`, and push to `origin`**
- [ ] **Step 3: Wait for Vercel Production deployment to reach `● Ready` and verify live `https://hub.arvellocreative.com/login` returns `200`**
