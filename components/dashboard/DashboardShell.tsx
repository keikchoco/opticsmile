"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import type { Role, UserSession } from "@/lib/types";
import Sidebar from "@/components/dashboard/Sidebar";

export default function DashboardShell({
  user,
  children,
}: {
  user: UserSession;
  children: React.ReactNode;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }

    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    const originalBodyTouchAction = document.body.style.touchAction;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.touchAction = "none";

    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      document.body.style.touchAction = originalBodyTouchAction;
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  return (
    <div className="md:flex min-h-screen bg-[#f5f8fc] text-[#12263f]">
      <div className="hidden md:block">
        <Sidebar user={user} />
      </div>

      <div
        className={[
          "fixed inset-0 z-50 transition-opacity duration-300 md:hidden",
          mobileNavOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        ].join(" ")}
        role="dialog"
        aria-modal="true"
        aria-hidden={!mobileNavOpen}
      >
        <button
          type="button"
          aria-label="Close navigation"
          className={[
            "absolute inset-0 bg-[#12263f]/30 transition-opacity duration-300",
            mobileNavOpen ? "opacity-100" : "opacity-0",
          ].join(" ")}
          onClick={() => setMobileNavOpen(false)}
        />
        <div
          className={[
            "relative h-full w-[85%] max-w-xs bg-white shadow-2xl transform transition-transform duration-300 ease-out",
            mobileNavOpen ? "translate-x-0" : "-translate-x-full",
          ].join(" ")}
        >
          <div className="flex items-center justify-end border-b border-[#e5ecf5] px-4 py-3">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileNavOpen(false)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#dbe6f3] text-[#6f84a0] hover:bg-[#f5f8fd]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <Sidebar
            user={user}
            onNavigate={() => setMobileNavOpen(false)}
            className="h-[calc(100%-58px)] w-full overflow-y-auto border-r-0 md:w-full md:min-h-0"
          />
        </div>
      </div>

      <section className="flex-1">
        <header className="sticky top-0 z-30 border-b border-[#e5ecf5] bg-white/95 px-4 py-3 backdrop-blur md:hidden">
          <div className="flex items-center justify-between">
            <button
              type="button"
              aria-label="Open navigation"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#dbe6f3] text-[#6f84a0] hover:bg-[#f5f8fd]"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="h-4 w-4" />
            </button>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6f84a0]">
              {user.role}
            </p>
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#d7e3f3] bg-[#eff5ff] text-sm font-semibold text-[#1a73e8]">
              {user.name.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <main className="p-5 md:p-8">{children}</main>
      </section>
    </div>
  );
}
