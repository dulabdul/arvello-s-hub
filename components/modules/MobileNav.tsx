"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { TransactionModal } from "./TransactionModal";
import { HOME, INVOICES, NAV_GROUPS, PROJECTS, isActivePath, logout, type NavItem } from "./navigation";

const TAB_HREFS = [HOME.href, PROJECTS.href, INVOICES.href];
const MORE_ITEMS = NAV_GROUPS.flatMap((group) => group.items).filter((item) => !TAB_HREFS.includes(item.href));

const TAB = "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs transition-colors active:bg-brand-text/10";

function tabTone(active: boolean) {
  return active ? "font-semibold text-brand-primary" : "font-medium text-brand-muted";
}

function TabLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined} className={`${TAB} ${tabTone(active)}`}>
      <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
      {item.label}
    </Link>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const moreActive = moreOpen || MORE_ITEMS.some((item) => isActivePath(pathname, item.href));

  return (
    <div className="fixed inset-x-0 bottom-0 z-50">
      <nav
        aria-label="Menu utama"
        className="flex items-center gap-1 border-t border-brand-border bg-brand-surface px-2 pb-[calc(0.25rem+env(safe-area-inset-bottom))] pt-1"
      >
        <TabLink item={HOME} active={isActivePath(pathname, HOME.href)} />
        <TabLink item={PROJECTS} active={isActivePath(pathname, PROJECTS.href)} />
        <div className="flex flex-1 justify-center">
          <TransactionModal
            trigger={(open) => (
              <button
                type="button"
                onClick={open}
                aria-label="Catat transaksi"
                className="flex h-11 w-14 items-center justify-center rounded-xl bg-brand-primary text-brand-on-primary transition-colors active:bg-brand-primary-dark"
              >
                <Plus className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
              </button>
            )}
          />
        </div>
        <TabLink item={INVOICES} active={isActivePath(pathname, INVOICES.href)} />
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
          className={`${TAB} ${tabTone(moreActive)}`}
        >
          <Menu className="h-[22px] w-[22px]" strokeWidth={moreActive ? 2.5 : 2} aria-hidden="true" />
          Lainnya
        </button>
      </nav>

      <Modal isOpen={moreOpen} onClose={() => setMoreOpen(false)} title="Menu lainnya">
        <ul className="space-y-1">
          {MORE_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActivePath(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-12 items-center gap-3 rounded-lg px-3 text-base transition-colors active:bg-brand-text/10 ${
                    active ? "bg-brand-primary/10 font-semibold text-brand-primary" : "text-brand-text"
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={() => setConfirmLogout(true)}
          className="mt-3 flex min-h-12 w-full items-center gap-3 border-t border-brand-border px-3 pt-3 text-base text-brand-danger"
        >
          <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
          Keluar
        </button>
      </Modal>

      <ConfirmModal
        isOpen={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={async () => {
          setLoggingOut(true);
          try {
            await logout();
          } finally {
            setLoggingOut(false);
          }
        }}
        title="Keluar dari akun?"
        description="Anda perlu memasukkan email dan kata sandi lagi untuk membuka ruang kerja ini."
        confirmText="Keluar"
        variant="primary"
        loading={loggingOut}
      />
    </div>
  );
}
