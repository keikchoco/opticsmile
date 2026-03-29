"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";

export default function ResetPasswordPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const resetId = String(params?.id ?? "").trim();
  const [loadingValidation, setLoadingValidation] = useState(true);
  const [isValidLink, setIsValidLink] = useState(false);
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let mounted = true;

    const validate = async () => {
      if (!resetId) {
        if (mounted) {
          setIsValidLink(false);
          setLoadingValidation(false);
        }
        return;
      }

      try {
        const response = await fetch(`/api/auth/forgot-password/${encodeURIComponent(resetId)}`, {
          cache: "no-store",
        });

        const body = (await response.json().catch(() => ({}))) as { valid?: boolean };
        if (mounted) {
          setIsValidLink(Boolean(response.ok && body.valid));
        }
      } catch {
        if (mounted) {
          setIsValidLink(false);
        }
      } finally {
        if (mounted) {
          setLoadingValidation(false);
        }
      }
    };

    void validate();

    return () => {
      mounted = false;
    };
  }, [resetId]);

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Please enter a valid 6-digit OTP.");
      return;
    }

    setSubmitting(true);
    try {
      const validationResponse = await fetch(`/api/auth/forgot-password/${encodeURIComponent(resetId)}`, {
        cache: "no-store",
      });
      const validationBody = (await validationResponse.json().catch(() => ({}))) as {
        valid?: boolean;
        error?: string;
      };
      if (!validationResponse.ok || !validationBody.valid) {
        throw new Error(validationBody.error ?? "Reset link is invalid or expired.");
      }

      const response = await fetch(`/api/auth/forgot-password/${encodeURIComponent(resetId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, otp: otp.trim() }),
      });

      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? "Unable to reset password.");
      }

      setMessage("Password reset successful. Redirecting to login...");
      setTimeout(() => {
        router.push("/login");
      }, 1200);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to reset password.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingValidation) {
    return (
      <div className="relative h-screen w-full overflow-hidden bg-white">
        <Image
          className="absolute inset-0 h-screen w-full object-cover"
          src="/Auth.png"
          alt=""
          width={1920}
          height={1080}
        />
        <div className="relative flex h-screen items-center justify-center px-4">
          <div className="w-full max-w-sm rounded-[20px] bg-white p-6 shadow-[0px_4px_35px_0px_rgba(0,0,0,0.08)] md:rounded-[30px] md:p-8 lg:rounded-[40px] lg:p-10">
            <p className="text-sm text-slate-600">Validating reset link...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isValidLink) {
    return (
      <div className="relative h-screen w-full overflow-hidden bg-white">
        <Image
          className="absolute inset-0 h-screen w-full object-cover"
          src="/Auth.png"
          alt=""
          width={1920}
          height={1080}
        />
        <div className="relative flex h-screen items-center justify-center px-4">
          <div className="w-full max-w-sm rounded-[20px] bg-white p-6 shadow-[0px_4px_35px_0px_rgba(0,0,0,0.08)] md:rounded-[30px] md:p-8 lg:rounded-[40px] lg:p-10">
            <h1 className="text-2xl font-semibold text-[#123e70]">Reset Password</h1>
            <p className="mt-2 text-sm text-rose-700">This reset link is invalid or expired.</p>
            <p className="mt-4 text-sm text-slate-600">
              Request a new link from{" "}
              <Link href="/forgot-password" className="font-medium text-[#1a73e8] hover:underline">
                Forgot Password
              </Link>
              .
            </p>
          </div>
        </div>
      </div>
    );
  }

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
              Set a new
            </h1>
            <p className="text-3xl leading-tight font-normal text-[#1976D2] xl:text-5xl">
              <span>Optic</span>
              <span className="text-[#00A3AF]">Smile</span>
              <span className="text-white"> password</span>
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 lg:pl-0">
          <div className="w-full max-w-sm rounded-[20px] bg-white p-6 shadow-[0px_4px_35px_0px_rgba(0,0,0,0.08)] md:rounded-[30px] md:p-8 lg:rounded-[40px] lg:p-10">
            <h1 className="mb-4 text-2xl font-medium text-[#1976D2] md:text-3xl lg:text-4xl">Reset Password</h1>
            <p className="mb-6 text-sm text-slate-600">Enter your OTP and new password.</p>

            <form onSubmit={onSubmit} className="space-y-4">
              <div>
                <label htmlFor="otp" className="mb-2 block text-sm font-medium text-slate-700">OTP</label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="Enter 6-digit OTP"
                  className="h-14 w-full rounded-lg border border-[#ADADAD] bg-white px-6 py-4 text-sm placeholder-[#808080] transition-all focus:outline-none focus:ring-2 focus:ring-[#1976D2]"
                  required
                />
              </div>

              <div>
                <label htmlFor="new-password" className="mb-2 block text-sm font-medium text-slate-700">New Password</label>
                <input
                  id="new-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter new password"
                  className="h-14 w-full rounded-lg border border-[#ADADAD] bg-white px-6 py-4 text-sm placeholder-[#808080] transition-all focus:outline-none focus:ring-2 focus:ring-[#1976D2]"
                  required
                />
              </div>

              <div>
                <label htmlFor="confirm-password" className="mb-2 block text-sm font-medium text-slate-700">Confirm Password</label>
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Confirm new password"
                  className="h-14 w-full rounded-lg border border-[#ADADAD] bg-white px-6 py-4 text-sm placeholder-[#808080] transition-all focus:outline-none focus:ring-2 focus:ring-[#1976D2]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 h-14 w-full rounded-[10px] bg-[#1976D2] text-white shadow-[0px_4px_19px_0px_rgba(119,147,65,0.3)] transition-colors hover:bg-[#1565c0] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Resetting..." : "Reset Password"}
              </button>

              {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
              {error ? <p className="text-sm text-rose-700">{error}</p> : null}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
