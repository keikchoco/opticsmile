"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function AccountDisabledPage() {
  useEffect(() => {
    void fetch("/api/auth/logout", { method: "POST" });
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[linear-gradient(135deg,#f8fbff_0%,#eef4fb_45%,#ffffff_100%)] px-4 py-12">
      <section className="w-full max-w-lg rounded-[28px] border border-[#e1ebf8] bg-white p-8 shadow-[0_18px_60px_rgba(15,37,68,0.12)]">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#6b7f9b]">Account Disabled</p>
        <h1 className="mt-3 text-3xl font-semibold text-[#102845]">Your account is disabled.</h1>
        <p className="mt-3 text-sm leading-6 text-[#5c6f86]">
          This account can no longer sign in. If this looks like a mistake, please contact the clinic so the account can be reviewed.
        </p>
        <div className="mt-6 rounded-2xl bg-[#f7faff] px-4 py-3 text-sm text-[#4b617b]">
          For security, we signed you out of the current session.
        </div>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            href="/login"
            className="inline-flex h-11 items-center justify-center rounded-xl bg-[#1a73e8] px-5 font-semibold text-white transition hover:bg-[#1868d0]"
          >
            Return to login
          </Link>
        </div>
      </section>
    </main>
  );
}