# Global Modal Keyboard Auto-Close & Focus Stability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the bug where typing a single character in any modal blurs the active input and dismisses the mobile keyboard across all pages, while hardening stacked-modal `Escape`/scroll-lock/ARIA behavior and entity-modal state isolation.

**Architecture:** Decouple `Modal`'s `onClose` handler from its open/close focus & scroll-lock `useEffect` using a ref (`onCloseRef`), coordinate stacked modals with a module-level stack so `Escape` and `body.style.overflow` only affect the topmost/last modal, and assign unique `useId()` `aria-labelledby` IDs. Pair with Playwright character-by-character typing regression tests across all major modals.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Playwright.

**Spec:** Root-cause audit of `components/ui/Modal.tsx` and all 13 modal call sites in `app/(dashboard)/` and `components/modules/`.

## Global Constraints

- Must fix all modals globally via `components/ui/Modal.tsx` without requiring every caller to wrap `onClose` in `useCallback`.
- Must preserve WCAG 2.4.7 / focus-restoration behavior when a modal actually opens and closes (`previousFocusRef.current?.focus()` on real close, never on keystroke re-render).
- Must keep `Escape` key closing behavior working for single modals and closing only the topmost modal when modals are stacked (e.g. `TransactionModal` -> `CategoryManagerModal`, `DnsManagerModal` -> `ConfirmModal`, `MobileNav` -> `ConfirmModal`).
- Never run destructive DB tests against the production `.env` database; Playwright verification against localhost must test typing/focus strictly read-only without submitting mutations.

## Review Focus

- Typing 5+ characters sequentially via real keystrokes (`keyboard.type`) inside a controlled `<Input>`, `<CurrencyInput>`, and `<textarea>` inside `<Modal>` must keep `document.activeElement` identical to that field after every single character.
- Opening a modal that mounts already open (`isOpen={true}` on initial render, e.g. `InvoicePaymentModal` with `key={invoice.id}`) must still receive initial dialog focus and restore focus to the trigger when closed.
- Opening a stacked modal (`TransactionModal` -> `CategoryManagerModal` or `MobileNav` -> `ConfirmModal`) and pressing `Escape` must close ONLY the top modal and keep body scroll locked until the base modal closes.
- Focusing an input immediately on modal open must not jump/scroll the mobile viewport (`focus({ preventScroll: true })`) and must not steal focus if a child input already holds focus.
- Switching between two entities in `ProjectDetailModal`, `ProjectPublicationModal`, or `DnsManagerModal` must never flash stale data from the previous entity.

---

### Root Cause Audit Summary

| # | Severity | File & Lines | Root Cause | Impact |
|---|---|---|---|---|
| 1 | **Critical** | `components/ui/Modal.tsx:32-52` | `useEffect(..., [isOpen, onClose])` depends on `onClose`. Every modal caller (13/13) passes an inline arrow function `onClose={() => ...}`. Typing 1 character triggers parent `setState` -> new `onClose` reference -> effect cleanup runs `previousFocusRef.current?.focus()` -> effect re-runs `dialogRef.current?.focus()` -> active `<input>` is blurred on EVERY keystroke. | Virtual keyboard closes after every single letter typed on iOS/Android PWA across ALL pages (`/clients`, `/projects`, `/invoices`, `/domains`, `/finance`, `TransactionModal`, `InvoicePaymentModal`, etc.); desktop users also lose cursor focus after 1 character. |
| 2 | **High** | `components/ui/Modal.tsx:32-52, 78` | Stacked modals share duplicate `id="modal-dialog-title"`, attach independent `window` `keydown` listeners that all fire on `Escape`, and unconditionally reset `document.body.style.overflow = "unset"` when the top modal closes. | Pressing `Escape` in `CategoryManagerModal` or `ConfirmModal` also closes parent `TransactionModal` / `DnsManagerModal` / `MobileNav`, and unlocks background scroll prematurely. |
| 3 | **Medium** | `components/ui/Modal.tsx:28-54` | `mounted` starts `false`, so modals mounted with `isOpen={true}` return `null` on render 1 (`dialogRef.current === null`). Without `mounted` in the effect guard, initial focus skips on mount. | Focus management inconsistent for keyed modals (`InvoicePaymentModal`, `SendInvoiceEmailModal`). |
| 4 | **Medium** | `app/(dashboard)/projects/page.tsx:889-899`, `components/modules/ProjectDetailModal.tsx:63-67`, `components/modules/DnsManagerModal.tsx:48-52` | Modals lack `key={entity?.id ?? "closed"}` and do not abort/reset prior entity data on switch. | Potential stale data flash when opening Project A then Project B or Domain A then Domain B. |

---

### File Structure

- Modify: `components/ui/Modal.tsx` — Root fix for focus retention on re-render, `onCloseRef`, `mounted` gating, `modalStack` for Escape/scroll-lock coordination, and `useId()` for unique ARIA IDs.
- Modify: `app/(dashboard)/projects/page.tsx` — Add `key` isolation on `ProjectDetailModal` and `ProjectPublicationModal`.
- Modify: `components/modules/ProjectDetailModal.tsx` — Reset state & abort in-flight fetches on project change/close.
- Modify: `components/modules/DnsManagerModal.tsx` — Reset state & abort in-flight fetches on domain change/close.
- Create: `tests/e2e/modal-focus.spec.ts` — Read-only Playwright regression suite testing character-by-character typing focus retention across modals, Escape handling, and focus restoration.

---

### Task 1: Fix Focus Stealing, Stacked Modal Stack, and ARIA IDs in `components/ui/Modal.tsx`

**Files:**
- Modify: `components/ui/Modal.tsx:1-116`

**Interfaces:**
- Keeps exact public prop signature `ModalProps` (`isOpen`, `onClose`, `title`, `description`, `children`, `maxWidth`) — zero breaking changes for all 13 callers.

- [ ] **Step 1: Update `components/ui/Modal.tsx` to stabilize `onClose` via ref and manage a modal stack**

Implement:
```tsx
const modalStack: symbol[] = [];
```
Inside `Modal`:
1. Create `const modalIdRef = useRef<symbol>(Symbol("modal"));` and `const titleId = useId();`.
2. Store latest `onClose` in `const onCloseRef = useRef(onClose);` updated via `useEffect(() => { onCloseRef.current = onClose; }, [onClose]);`.
3. Change the open/close lifecycle effect to depend ONLY on `[isOpen, mounted]`:
   - If `!isOpen || !mounted`, return immediately.
   - Push `modalIdRef.current` onto `modalStack`.
   - Save `previousFocusRef.current = document.activeElement as HTMLElement | null;` (only once per real open!).
   - Lock scroll: `document.body.style.overflow = "hidden";`.
   - Focus dialog ONLY if focus is not already inside `dialogRef.current`:
     ```tsx
     if (dialogRef.current && !dialogRef.current.contains(document.activeElement)) {
       dialogRef.current.focus({ preventScroll: true });
     }
     ```
   - On `keydown` `Escape`: check if `modalStack[modalStack.length - 1] === modalIdRef.current`, then call `e.stopPropagation(); onCloseRef.current();`.
   - On cleanup (runs ONLY when `isOpen` changes `true -> false` or modal unmounts — NEVER on parent keystroke re-render!):
     - Remove `modalIdRef.current` from `modalStack`.
     - Restore `document.body.style.overflow = ""` ONLY if `modalStack.length === 0`.
     - Remove `keydown` listener.
     - Restore focus: `previousFocusRef.current?.focus?.({ preventScroll: true });`.
4. Replace `aria-labelledby="modal-dialog-title"` and `id="modal-dialog-title"` with `titleId`.

- [ ] **Step 2: Run TypeScript & build check**

Run: `npm run build`
Expected: PASS with 0 TypeScript errors.

---

### Task 2: Harden Entity State Isolation in `ProjectDetailModal`, `ProjectPublicationModal`, and `DnsManagerModal`

**Files:**
- Modify: `app/(dashboard)/projects/page.tsx:888-900`
- Modify: `components/modules/ProjectDetailModal.tsx:30-70`
- Modify: `components/modules/DnsManagerModal.tsx:26-54`

- [ ] **Step 1: Add `key` props in `app/(dashboard)/projects/page.tsx`**

Add `key={detailProject?.id ?? "closed"}` to `<ProjectDetailModal>` and `key={publishingProject?.id ?? "closed"}` to `<ProjectPublicationModal>`.

- [ ] **Step 2: Add `AbortController` and state reset in `ProjectDetailModal.tsx` and `DnsManagerModal.tsx`**

Abort previous fetches and clear `tasks`/`activities` (in `ProjectDetailModal`) and `records`/`error` (in `DnsManagerModal`) whenever the target entity changes or modal closes.

- [ ] **Step 3: Run build check**

Run: `npm run build`
Expected: PASS with 0 TypeScript errors.

---

### Task 3: Add Playwright Character-by-Character Keyboard Focus Regression Test

**Files:**
- Create: `tests/e2e/modal-focus.spec.ts`

- [ ] **Step 1: Write read-only Playwright test for mobile viewport (`393x852`)**

Verify without submitting any form mutations:
1. Open `TransactionModal` via MobileNav `+` button -> focus nominal (`CurrencyInput`) and description (`Input`), type `"125000"` and `"Biaya Server"` character-by-character (`delay: 20`) -> assert `document.activeElement` stays on that exact input after every character and final values are `"125.000"` and `"Biaya Server"`.
2. Open `CategoryManagerModal` stacked inside `TransactionModal` -> press `Escape` -> assert `CategoryManagerModal` closes while `TransactionModal` remains open! Press `Escape` again -> assert `TransactionModal` closes.
3. Navigate to `/clients`, open `"Tambah Klien Baru"` modal -> type `"PT Arvello"` in Nama Klien input -> assert focus stays on input and value equals `"PT Arvello"`.
4. Navigate to `/invoices`, open `"Buat Invoice Baru"` modal -> type `"Desain UI"` in item description and `"500000"` in rate -> assert focus never drops and rate formats to `"500.000"`.
5. Open `InvoicePaymentModal` (`Catat pembayaran`) -> type `"250000"` in Nominal Diterima and `"DP tahap 1"` in Catatan -> assert focus stays on each input and nominal formats to `"250.000"`.

- [ ] **Step 2: Run Playwright test against rebuilt localhost server**

Run: `npx playwright test tests/e2e/modal-focus.spec.ts` (or standalone node verification script against `http://127.0.0.1:3001`).
Expected: ALL assertions PASS (zero focus loss on any keystroke).

---

### Task 4: Final Build, Commit, Push, and Deploy to Vercel Production

- [ ] **Step 1: Run `npm run build` and unit tests (`npx tsx --test tests/invoice-balance.test.ts tests/invoice-document.test.ts`)**
- [ ] **Step 2: Commit changes on `feature/freelancer-hub-stabilization`, fast-forward merge to `main`, push to `origin`**
- [ ] **Step 3: Wait for Vercel Production deployment to reach `● Ready` and verify live `https://hub.arvellocreative.com/login` returns `200`**
