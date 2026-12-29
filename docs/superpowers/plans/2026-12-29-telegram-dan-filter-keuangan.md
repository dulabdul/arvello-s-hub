# Pengingat Telegram dan Filter Keuangan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pengingat invoice dan domain sampai ke Telegram tanpa GitHub Actions, dan laporan keuangan bisa dibuka untuk periode mana pun.

**Architecture:** `pg_cron` di Supabase memanggil dua route cron. Route pengingat mengirim peristiwa ke RPC `ops_notify` milik OPS Monitor, yang meneruskannya ke topik "Arvello Hub". Periode laporan dihitung satu fungsi murni yang dipakai halaman dan API.

**Tech Stack:** Next.js 16, Prisma 6, PostgreSQL, Zod, node:test, Playwright.

**Spec:** docs/superpowers/specs/2026-12-29-telegram-dan-filter-keuangan-design.md

## Global Constraints

- Semua tanggal adalah tanggal kalender WIB.
- Teks antarmuka berbahasa Indonesia, tanpa em dash. Teks tombol sentence case.
- Batas `ops_notify`: 1 sampai 20 peristiwa per panggilan, `id` `[A-Za-z0-9:._-]{1,80}`, `kind` `[a-z_]{1,40}`, judul 200, 8 isian (label 40, nilai 300), `url` kosong atau `https://` sampai 500.
- Tes hanya memakai database lokal `fh_test`, tanpa memanggil layanan luar.

## Review Focus

- Tanggal 31 atau 29 Februari saat membandingkan dengan bulan yang lebih pendek: akhir periode pembanding dijepit ke akhir bulan (Task 1).
- `from` setelah `to`, tanggal palsu seperti 2026-02-30, atau hanya satu terisi: jatuh ke "Semua waktu", tanpa error server (Task 1).
- Nama klien atau domain yang sangat panjang atau berisi baris baru: dipotong, pesan tetap diterima (Task 2).
- OPS Monitor mati: domain belum ditandai, dan percobaan berikutnya mengirim ulang (Task 3).
- Menekan kirim lagi setelah gagal, atau setelah sudah terkirim: yang gagal dicoba lagi, yang sudah terkirim tidak dobel (Task 4).

---

### Task 1: Periode laporan

**Files:** Create `lib/services/finance/period.ts`, `tests/period.test.ts`. Modify `lib/services/finance/reports.ts`, `app/(dashboard)/finance/page.tsx`, `app/api/finance/route.ts`, `components/modules/FinanceToolbar.tsx`, `tests/integration/reports.test.ts`, `tests/e2e/workflow.spec.ts`.

**Interfaces, produces:**
- `PeriodKey = "this_month" | "last_month" | "last_3_months" | "this_year" | "last_year" | "all" | "custom"`
- `resolvePeriod(input: { period?: string; from?: string; to?: string }, now?: Date): Period`, `Period = { key; label; from; to; start: Date; endExclusive: Date; previous: { label; start; endExclusive } | null }`
- `isDateRange(from: string, to: string): boolean`
- `getPeriodReport` mengembalikan `monthlyData: { name; month: "YYYY-MM"; income; expense; inPeriod }[]`
- `getNetProfit(start: Date, endExclusive: Date, currency: string): Promise<number>`

- [ ] Tes `resolvePeriod` pada 2026-12-29 WIB: `last_month` = 1 sampai 30 Nov; `last_3_months` = 1 Okt sampai 31 Des; `last_year` = 2025. `this_month` dibanding 1 sampai 29 Nov; `this_year` dibanding 1 Jan sampai 29 Des 2025; `last_month` dibanding Okt penuh; `all` tanpa pembanding; custom 10 hari dibanding 10 hari sebelumnya.
- [ ] Tes tepi: 2026-03-31 dibanding 1 sampai 28 Feb; rentang tidak sah menjadi `all`; pukul 17.30 UTC 31 Des 2026 sudah masuk Januari 2027.
- [ ] Jalankan `npx tsx --test tests/period.test.ts`, harus gagal, lalu tulis `period.ts` sampai lulus.
- [ ] Tes integrasi: grafik minimal 6 bulan, `inPeriod` benar, `getNetProfit` cocok dengan `netProfit` laporan, transaksi batal tidak dihitung. Ubah `reports.ts` sampai lulus.
- [ ] Halaman, toolbar, dan API memakai `resolvePeriod`. Tes browser: Bulan lalu, tanggal sendiri, dan rentang terbalik yang menampilkan pesan.
- [ ] Commit.

### Task 2: Pengirim ke OPS Monitor

**Files:** Create `lib/services/notify/ops.ts`, `tests/ops-notify.test.ts`.

**Interfaces, produces:**
- `OpsEvent = { id: string; kind: string; title: string; fields: [string, string][]; url?: string }`
- `OpsResult = { configured: boolean; accepted: number; duplicates: number; rejected: number }`
- `notifyOps(events: OpsEvent[], options?: { fetchImpl?: typeof fetch }): Promise<OpsResult>`; `type Notify = (events: OpsEvent[]) => Promise<OpsResult>`

- [ ] Tes dengan `fetchImpl` palsu: header dan body benar; 25 peristiwa menjadi 2 panggilan; teks dipotong ke batas dan baris baru menjadi spasi; url `http://` dikosongkan; tanpa env mengembalikan `configured: false` tanpa memanggil; HTTP 500 dan `{ok:false}` melempar error tanpa isi token.
- [ ] Tulis `ops.ts`, jalankan tes sampai lulus, commit.

### Task 3: Pengingat invoice dan domain

**Files:** Create `lib/services/invoice/reminders.ts`, `app/api/cron/reminders/route.ts`, `tests/integration/invoice-reminders.test.ts`. Modify `lib/services/domains/reminders.ts`, `lib/services/invoice/mail.ts`, dua tes integrasi lama. Delete `app/api/cron/invoice-reminders`, `app/api/cron/domain-reminders`, `lib/email/domainExpiryTemplate.ts`.

**Interfaces, consumes:** `Notify`, `notifyOps` dari Task 2. **Produces:** `reminderDay(diffDays: number): number | null`, `runInvoiceReminders(now, options?: { notify?: Notify })`, `runDomainReminders(now, options?: { notify?: Notify; domainIdsFilter?: string[] })`.

- [ ] Tes: `reminderDay` mengembalikan nilai hanya untuk 3, 0, -3, -7, -14; invoice lunas dan draf tidak diingatkan; lewat tempo menjadi OVERDUE walau Telegram gagal; id sama saat dijalankan ulang; sisa tagihan setelah DP yang ditampilkan.
- [ ] Tes domain: gagal kirim tidak menandai domain; berhasil menandai sekali; 10 domain muat dalam 8 isian.
- [ ] Tes route: tanpa secret 401; satu bagian gagal tidak menghentikan bagian lain dan jawabannya 500.
- [ ] Tulis kodenya sampai lulus, commit.

### Task 4: Email invoice langsung

**Files:** Modify `lib/services/email/delivery.ts` (opsi `key`), `lib/services/invoice/mail.ts`, `app/api/invoices/[id]/send/route.ts`, `components/modules/SendInvoiceEmailModal.tsx`, `tests/integration/invoice-mail.test.ts`.

**Interfaces, produces:** `sendInvoiceEmail(invoiceId, options?: { recipientEmail?; resend?; provider?: EmailProvider }): Promise<{ status: "SENT" | "PENDING" | "FAILED" | "UNCERTAIN" }>`

- [ ] Tes: sukses menjadi SENT dan invoice terkirim; gagal sementara menjadi PENDING; gagal permanen lalu ditekan lagi mengirim ulang; yang sudah terkirim ditolak 409 kecuali `resend`; email lain di antrean tidak ikut terkirim.
- [ ] Tulis kodenya, pesan hasil di modal, sampai lulus, commit.

### Task 5: Lepas dari GitHub Actions

**Files:** Create `prisma/supabase/schedule.sql`, `scripts/supabase-schedule.mjs`. Delete `.github/workflows/*`, `scripts/schema-fingerprint.ts`. Modify `scripts/guard-local.mjs`, `tests/local-guard.test.ts`, `.env.example`, `DEPLOYMENT.md`, `README.md`, `documents/Release-Runbook.md`, `documents/Recovery.md`.

- [ ] Jadwal: `arvello-reminders` `5 1-14 * * *`, `arvello-deliveries` `*/5 * * * *` yang hanya memanggil saat antrean berisi. Secret disimpan di Vault. Aman dijalankan ulang.
- [ ] `git grep -n "github/workflows\|schema-fingerprint"` hanya tersisa di dokumen riwayat.
- [ ] Jalankan typecheck, lint, unit, integrasi, build, dan E2E. Semua lulus, lalu commit.
