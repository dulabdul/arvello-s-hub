import {
  Briefcase,
  CalendarClock,
  FileSignature,
  Globe,
  House,
  Receipt,
  Settings,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const HOME: NavItem = { label: "Hari ini", href: "/", icon: House };
export const PROJECTS: NavItem = { label: "Proyek", href: "/projects", icon: Briefcase };
export const INVOICES: NavItem = { label: "Invoice", href: "/invoices", icon: Receipt };

export const NAV_GROUPS: { label: string | null; items: NavItem[] }[] = [
  { label: null, items: [HOME] },
  {
    label: "Pekerjaan",
    items: [
      { label: "Klien", href: "/clients", icon: Users },
      { label: "Proposal", href: "/proposals", icon: FileSignature },
      PROJECTS,
    ],
  },
  {
    label: "Uang",
    items: [
      INVOICES,
      { label: "Tagihan rutin", href: "/recurring", icon: CalendarClock },
      { label: "Keuangan", href: "/finance", icon: Wallet },
    ],
  },
  {
    label: "Lainnya",
    items: [
      { label: "Domain", href: "/domains", icon: Globe },
      { label: "Pengaturan", href: "/settings", icon: Settings },
    ],
  },
];

export function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export async function logout() {
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.assign("/login");
}
