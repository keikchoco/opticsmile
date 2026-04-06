"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type ConfirmState = "loading" | "success" | "already" | "error";

export default function ConfirmEmailPage({ params }: { params: Promise<{ token: string }> }) {
  const resolvedParams = use(params);
  const token = useMemo(() => String(resolvedParams?.token ?? "").trim(), [resolvedParams]);
  const [state, setState] = useState<ConfirmState>("loading");
  const [message, setMessage] = useState("Confirming your email...");

  useEffect(() => {
    let cancelled = false;

    async function confirmEmail() {
      if (!token) {
        if (!cancelled) {
          setState("error");
          setMessage("Confirmation link is invalid.");
        }
        return;
      }

      try {
        const response = await fetch(`/api/auth/confirm/${token}`, { method: "GET" });
        const data = (await response.json().catch(() => null)) as
          | { ok?: boolean; alreadyVerified?: boolean; error?: string }
          | null;

        if (!response.ok) {
          throw new Error(data?.error ?? "Unable to verify email.");
        }

        if (cancelled) {
          return;
        }

        if (data?.alreadyVerified) {
          setState("already");
          setMessage("Your email is already verified. You can sign in now.");
          return;
        }

        setState("success");
        setMessage("Email verified successfully. You can now sign in.");
      } catch (error) {
        if (cancelled) {
          return;
        }
        const reason = error instanceof Error ? error.message : "Unable to verify email.";
        setState("error");
        setMessage(reason);
      }
    }

    void confirmEmail();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const title = state === "loading"
    ? "Confirming email"
    : state === "success"
      ? "Email confirmed"
      : state === "already"
        ? "Already confirmed"
        : "Confirmation failed";

  const panelClass =
    state === "success" || state === "already"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : state === "error"
        ? "border-red-200 bg-red-50 text-red-900"
        : "border-slate-200 bg-white text-slate-900";

  return (
    <div className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
      <div className={`w-full rounded-2xl border p-6 shadow-sm ${panelClass}`}>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-3 text-sm">{message}</p>
        <div className="mt-6">
          <Link
            href="/login"
            className="inline-flex h-10 items-center rounded-md bg-[#1976D2] px-4 text-sm font-medium text-white transition hover:bg-[#1565c0]"
          >
            Go to login
          </Link>
        </div>
      </div>
    </div>
  );
}
