import React from "react";
import { Sidebar } from "@/components/modules/Sidebar";
import { MobileNav } from "@/components/modules/MobileNav";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-cols-[minmax(0,1fr)] items-start bg-brand-bg md:grid-cols-[auto_minmax(0,1fr)]">
      <Sidebar />
      <main className="@container min-w-0 overflow-x-clip pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0">
        {children}
      </main>
      <div className="md:hidden">
        <MobileNav />
      </div>
    </div>
  );
}
