"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Menu, X } from "lucide-react";
import type { Role, UserSession } from "@/lib/types";
import Sidebar from "@/components/dashboard/Sidebar";

const roleTabs: Role[] = ["patient", "dentist", "staff", "admin"];

export default function DashboardShell({
  user,
  children,
}: {
  user: UserSession;
  children: React.ReactNode;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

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
        {/* <header className="border-b border-[#e5ecf5] bg-[#ffffff] px-4 py-3 md:px-8 md:py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#dbe6f3] text-[#6f84a0] hover:bg-[#f5f8fd] md:hidden"
                onClick={() => setMobileNavOpen(true)}
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="hidden items-center rounded-full border border-[#e6edf7] bg-[#f6f9fd] p-1 lg:flex">
                {roleTabs.map((role) => (
                  <Link
                    key={role}
                    href={`/dashboard/${role}`}
                    className={[
                      "rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition",
                      user.role === role
                        ? "bg-white text-[#1a73e8] shadow-sm"
                        : "text-[#8ca0ba] hover:text-[#4a5f7a]",
                    ].join(" ")}
                  >
                    {role}
                  </Link>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <button
                type="button"
                aria-label="Notifications"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#dbe6f3] text-[#6f84a0] hover:bg-[#f5f8fd]"
              >
                <Bell className="h-4 w-4" />
              </button>

              <div className="hidden h-10 w-px bg-[#e5ecf5] sm:block" />

              <div className="flex items-center gap-3">
                <div className="text-right leading-tight">
                  <p className="max-w-32 truncate text-sm font-semibold text-[#1e2d41] sm:max-w-none">{user.name}</p>
                  <p className="text-xs uppercase tracking-wide text-[#8fa2b9]">{user.role}</p>
                </div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#d7e3f3] bg-[#eff5ff] text-sm font-semibold text-[#1a73e8]">
                  {user.name.charAt(0).toUpperCase()}
                </div>
              </div>
            </div>
          </div>
        </header> */}

        <main className="p-5 md:p-8">{children}</main>
      </section>
    </div>
  );
}
