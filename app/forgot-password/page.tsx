"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setError("");

    if (!email.trim()) {
      setError("Email is required.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Unable to send reset email.");
      }

      setMessage("Reset link and OTP sent. Please check your email.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to send reset email.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative h-screen w-full overflow-hidden bg-white">
      <Image
        className="absolute inset-0 h-screen w-full object-cover"
        src="/Auth.png"
        alt=""
        width={1920}
        height={1080}
      />

      <div className="relative flex h-screen flex-col lg:flex-row">
        <div className="relative hidden lg:flex lg:flex-1 lg:flex-col lg:items-start lg:justify-center lg:pl-12 xl:pl-16">
          <div className="absolute top-8 left-8 z-20">
            <Image
              src="/OpticSmileText.png"
              width={174}
              height={50}
              alt="OpticSmile"
            />
          </div>

          <div className="max-w-4xl">
            <h1 className="mb-4 text-5xl font-semibold text-[#1976D2] xl:text-6xl">
              Recover your
            </h1>
            <p className="text-3xl leading-tight font-normal text-[#1976D2] xl:text-5xl">
              <span>Optic</span>
              <span className="text-[#00A3AF]">Smile</span>
              <span className="text-white"> account</span>
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 lg:pl-0">
          <div className="w-full max-w-sm rounded-[20px] bg-white p-6 shadow-[0px_4px_35px_0px_rgba(0,0,0,0.08)] md:rounded-[30px] md:p-8 lg:rounded-[40px] lg:p-10">
            <div className="mb-6">
              <div className="flex items-center gap-2">
                <p className="text-xs font-normal text-black md:text-sm">Welcome to</p>
                <span className="relative text-[#1976D2]">
                  Optic<span className="text-[#00A3AF]">Smile</span>
                  <Image
                    src="/Smile.svg"
                    width={400}
                    height={50}
                    alt=""
                    className="absolute left-0 -bottom-1.5 px-2"
                  />
                </span>
              </div>
            </div>

            <h1 className="mb-4 text-2xl font-medium text-[#1976D2] md:text-3xl lg:text-4xl">Forgot Password</h1>
            <p className="mb-6 text-sm text-slate-600">Enter your email to receive a reset link and 6-digit OTP.</p>

            <form onSubmit={onSubmit} className="space-y-4">
              <div>
                <label htmlFor="forgot-email" className="mb-2 block text-sm font-medium text-slate-700">Email</label>
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@email.com"
                  className="h-14 w-full rounded-lg border border-[#ADADAD] bg-white px-6 py-4 text-sm placeholder-[#808080] transition-all focus:outline-none focus:ring-2 focus:ring-[#1976D2]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 h-14 w-full rounded-[10px] bg-[#1976D2] text-white shadow-[0px_4px_19px_0px_rgba(119,147,65,0.3)] transition-colors hover:bg-[#1565c0] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Sending..." : "Send Reset Link"}
              </button>

              {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
              {error ? <p className="text-sm text-rose-700">{error}</p> : null}
            </form>

            <p className="mt-6 text-center text-xs text-[#8D8D8D] md:text-sm">
              Remembered your password?{" "}
              <Link href="/login" className="font-medium text-[#0089ED] hover:underline">
                Back to Login
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
