"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { readSidebarCollapsed, saveSidebarCollapsed, subscribeSidebar } from "@/lib/theme";
import { TransactionModal } from "./TransactionModal";
import { NAV_GROUPS, isActivePath, logout } from "./navigation";

export function Sidebar() {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribeSidebar, readSidebarCollapsed, () => false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const toggleLabel = collapsed ? "Perluas menu samping" : "Ciutkan menu samping";
  const rowLayout = collapsed ? "justify-center" : "gap-3 px-3";

  return (
    <aside className="sticky top-0 hidden h-dvh w-60 min-w-0 flex-col overflow-hidden border-r border-brand-border bg-brand-surface md:flex [[data-sidebar=collapsed]_&]:w-[88px]">
      <div
        className={`flex shrink-0 items-center border-b border-brand-border ${
          collapsed ? "flex-col pt-3" : "h-[72px] justify-between pl-3 pr-2"
        }`}
      >
        <Link href="/" aria-label="Arvello Creative, buka halaman Hari ini" className="flex items-center gap-2.5 rounded-lg px-1">
          <BrandMark />
          {!collapsed && (
            <span aria-hidden="true" className="text-lg font-bold leading-[1.05] tracking-tight text-brand-text">
              Arvello
              <br />
              Creative
            </span>
          )}
        </Link>
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls="sidebar-links"
          aria-label={toggleLabel}
          title={toggleLabel}
          onClick={() => saveSidebarCollapsed(!collapsed)}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-brand-muted transition-colors hover:bg-brand-text/5 hover:text-brand-text active:bg-brand-text/10"
        >
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
        </button>
      </div>

      <div className="px-3 pb-1 pt-4">
        <TransactionModal
          trigger={(open) => (
            <button
              type="button"
              onClick={open}
              aria-label="Catat transaksi"
              title={collapsed ? "Catat transaksi" : undefined}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-primary px-3 text-sm font-semibold text-brand-on-primary transition-colors hover:bg-brand-primary-dark active:bg-brand-primary-dark"
            >
              <Plus className="h-4 w-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
              {!collapsed && <span>Catat transaksi</span>}
            </button>
          )}
        />
      </div>

      <nav id="sidebar-links" aria-label="Menu utama" className="flex-1 overflow-y-auto px-3 pb-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.label ?? "utama"} className="pt-3">
            {group.label &&
              (collapsed ? (
                <div className="mx-3 mb-2 border-t border-brand-border" aria-hidden="true" />
              ) : (
                <p className="px-3 pb-1 text-xs text-brand-muted">{group.label}</p>
              ))}
            <ul className="space-y-0.5">
              {group.items.map(({ href, label, icon: Icon }) => {
                const active = isActivePath(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? label : undefined}
                      className={`flex min-h-11 items-center rounded-lg text-sm transition-colors ${rowLayout} ${
                        active
                          ? "bg-brand-primary/10 font-semibold text-brand-primary"
                          : "font-medium text-brand-muted hover:bg-brand-text/5 hover:text-brand-text active:bg-brand-text/10"
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-brand-border p-3">
        <button
          type="button"
          onClick={() => setConfirmLogout(true)}
          aria-label="Keluar"
          title={collapsed ? "Keluar" : undefined}
          className={`flex min-h-11 w-full items-center rounded-lg text-sm font-medium text-brand-muted transition-colors hover:bg-brand-danger/10 hover:text-brand-danger active:bg-brand-danger/15 ${rowLayout}`}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!collapsed && <span>Keluar</span>}
        </button>
      </div>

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
    </aside>
  );
}
