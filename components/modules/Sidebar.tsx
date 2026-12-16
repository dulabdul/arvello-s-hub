"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Briefcase,
  Receipt,
  Wallet,
  FolderGit2,
  Globe,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Plus
} from "lucide-react";
import { TransactionModal } from "./TransactionModal";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Klien", href: "/clients", icon: Users },
  { label: "Proyek", href: "/projects", icon: Briefcase },
  { label: "Invoice", href: "/invoices", icon: Receipt },
  { label: "Keuangan", href: "/finance", icon: Wallet },
  { label: "Proposal", href: "/proposals", icon: FolderGit2 },
  { label: "Domain Cloudflare", href: "/domains", icon: Globe, },
  { label: "Pengaturan", href: "/settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={`sticky top-0 hidden h-dvh min-w-0 flex-col overflow-hidden border-r border-brand-border bg-brand-surface md:flex ${collapsed ? "w-[88px]" : "w-64"}`}
    >
      <div className={`flex shrink-0 items-center border-b border-brand-border ${collapsed ? "flex-col pt-3" : "h-[76px] justify-between pl-4 pr-2"}`}>
        <Link href="/" aria-label="Arvello Creative — Dashboard" className="flex items-center gap-2">
          <svg viewBox="43 214 120 77" width="68" height="44" aria-hidden="true" className="shrink-0 overflow-hidden">
            <image href="/logo.png" width="500" height="500" />
          </svg>
          {!collapsed && (
            <span aria-hidden="true" className="text-[20px] font-bold leading-[1.05] tracking-tight text-brand-text">
              Arvello<br />Creative
            </span>
          )}
        </Link>
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls="sidebar-links"
          onClick={() => setCollapsed(value => !value)}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-brand-muted hover:text-brand-text hover:bg-brand-bg"
          title={collapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
      </div>

      {/* Quick Action */}
      <div className="px-3 pt-4 pb-2 [&>div:first-child]:w-full">
        <TransactionModal 
          customTrigger={
            <button type="button" aria-label="Catat Transaksi" title="Catat Transaksi" className={`flex min-h-11 items-center ${collapsed ? "justify-center" : "justify-center gap-2"} w-full py-2.5 px-3 bg-brand-primary hover:bg-brand-primary-dark text-white rounded-xl transition-all shadow-sm active:scale-95 border border-brand-primary/20`}>
              <Plus className="w-4 h-4 shrink-0" strokeWidth={2.5} />
              {!collapsed && <span className="text-sm font-semibold tracking-wide">Catat Transaksi</span>}
            </button>
          }
        />
      </div>

      {/* Navigation Links */}
      <nav id="sidebar-links" className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-all group relative min-h-[44px] ${isActive
                  ? "bg-brand-primary/10 text-brand-primary-dark font-semibold border-l-4 border-brand-primary -ml-1 pl-3"
                  : "text-brand-muted hover:text-brand-text hover:bg-brand-bg/50"
                } ${collapsed ? "justify-center px-0" : ""}`}
              title={collapsed ? item.label : undefined}
            >
              <Icon
                className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-105 ${isActive ? "text-brand-primary" : "text-brand-muted group-hover:text-brand-text"
                  }`}
              />

              {!collapsed && (
                <div className="flex-1 flex items-center justify-between truncate">
                  <span className="truncate">{item.label}</span>
                  {item.badge && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-bg text-brand-muted font-medium">
                      {item.badge}
                    </span>
                  )}
                </div>
              )}
            </Link>
          );
        })}
      </nav>

      {/* User profile card */}
      <div className="p-3 border-t border-brand-border shrink-0 flex flex-col gap-2">
        <div
          className={`flex items-center gap-3 p-2 rounded-lg bg-brand-bg/50 ${collapsed ? "justify-center p-1.5" : ""
            }`}
        >
          <div className="w-8 h-8 rounded-full bg-brand-primary/20 text-brand-primary font-bold text-xs flex items-center justify-center shrink-0">
            AD
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-brand-text truncate">
                Admin
              </p>
              <p className="text-[10px] text-brand-muted truncate">Admin User</p>
            </div>
          )}
        </div>

        {/* Logout Button */}
        <button
          onClick={async () => {
            if (confirm("Yakin ingin keluar?")) {
              await fetch("/api/auth/logout", { method: "POST" });
              window.location.href = "/login";
            }
          }}
          className={`flex items-center gap-3 min-h-11 p-2 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors w-full ${collapsed ? "justify-center" : ""}`}
          title="Logout"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="text-xs font-medium">Logout</span>}
        </button>
      </div>
    </aside>
  );
}
