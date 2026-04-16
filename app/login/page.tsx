"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";
import { useForm } from "@tanstack/react-form";
import z from "zod";
import clsx from "clsx";

function LoginPageContent() {
  const formSchema = z.object({
    email: z.email("Invalid email address"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
      .regex(/[a-z]/, "Password must contain at least one lowercase letter")
      .regex(
        /[@$!%*?&]/,
        "Password must contain at least one special character",
      ),
  });

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [resendError, setResendError] = useState("");
  const [emailDraft, setEmailDraft] = useState("");
  const router = useRouter();
  const searchParams = useSearchParams();
  const registered = searchParams.get("registered") === "1";

  async function resendConfirmationEmail() {
    const email = emailDraft.trim();
    if (!email) {
      setResendError("Enter your email first to resend a confirmation link.");
      setResendMessage("");
      return;
    }

    setResending(true);
    setResendError("");
    setResendMessage("");
    try {
      const response = await fetch("/api/auth/confirm/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; alreadyVerified?: boolean; error?: string }
        | null;

      if (!response.ok) {
        throw new Error(data?.error ?? "Unable to resend confirmation email.");
      }

      if (data?.alreadyVerified) {
        setResendMessage("This account is already verified. You can sign in now.");
        return;
      }

      setResendMessage("Confirmation email sent. Please check your inbox.");
    } catch (caughtError) {
      const message = caughtError instanceof Error
        ? caughtError.message
        : "Unable to resend confirmation email.";
      setResendError(message);
    } finally {
      setResending(false);
    }
  }

  async function readResponseData(
    res: Response,
  ): Promise<{ error?: string; role?: string; code?: string }> {
    const text = await res.text();
    if (!text) {
      return {};
    }

    try {
      return JSON.parse(text) as { error?: string; role?: string; code?: string };
    } catch {
      return {};
    }
  }

  const { Field, handleSubmit } = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
    onSubmit: async (values) => {
      console.log("Submitting form with values:", values);
      setError("");
      setResendMessage("");
      setResendError("");
      setEmailDraft(values.value.email);
      setLoading(true);
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values.value),
        });
        const data = await readResponseData(res);

        if (!res.ok) {
          if (res.status === 403 && data.code === "ACCOUNT_DISABLED") {
            router.replace("/account-disabled?source=login");
            return;
          }
          if (res.status === 403 && data.code === "EMAIL_NOT_VERIFIED") {
            setError(
              "Please verify your email first. We sent a confirmation link during registration.",
            );
            return;
          }
          setError(data.error ?? "Login failed.");
          return;
        }

        if (!data.role) {
          setError("Login succeeded but no role was returned.");
          return;
        }

        router.push(`/dashboard/${data.role}`);
        router.refresh();
      } catch {
        setError("Unable to reach the server right now. Please try again.");
      } finally {
        setLoading(false);
      }
    },
    validators: {
      onSubmit: formSchema,
      onBlur: formSchema,
      onChange: formSchema,
    },
  });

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
        <div className="hidden lg:flex lg:flex-1 lg:flex-col lg:justify-center lg:items-start lg:pl-12 xl:pl-16 lg:z-5 relative">
          <div className="absolute top-8 left-8 z-20">
            <Image
              src="/OpticSmileText.png"
              width={174}
              height={50}
              alt="OpticSmile"
            />
          </div>

          <div className="max-w-4xl">
            <h1 className="text-5xl xl:text-6xl font-semibold text-[#1976D2] mb-4">
              Signing in to
            </h1>
            <p className="text-3xl xl:text-5xl font-normal text-[#1976D2] leading-tight">
              <span>Optic</span>
              <span className="text-[#00A3AF]">Smile</span>
              <span className="text-white"> is simple</span>
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 lg:pl-0">
          <div className="w-full max-w-sm rounded-[20px] bg-white p-6 shadow-[0px_4px_35px_0px_rgba(0,0,0,0.08)] md:rounded-[30px] md:p-8 lg:rounded-[40px] lg:p-10">
            <div className="mb-6">
              <div className="flex items-center gap-2">
                <p className="text-xs font-normal text-black md:text-sm">
                  Welcome to
                </p>
                <span className="relative text-[#1976D2]">
                  Optic<span className="text-[#00A3AF]">Smile</span>
                  <Image
                    src="/Smile.svg"
                    width={400}
                    height={50}
                    alt=""
                    className="absolute -bottom-1.5 left-0 px-2"
                  />
                </span>
              </div>
            </div>

            <div className="mb-4">
              <Link
                href="/"
                className="inline-flex items-center rounded-md border border-[#1976D2] px-3 py-1.5 text-xs font-medium text-[#1976D2] transition hover:bg-[#1976D2] hover:text-white md:text-sm"
              >
                Back to Home
              </Link>
            </div>

            <h2 className="mb-6 text-2xl font-medium text-[#1976D2] md:mb-8 md:text-3xl lg:text-4xl">
              Sign In
            </h2>

            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            {!error && registered && (
              <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
                Registration complete. Please check your email and click the confirmation link before signing in.
              </div>
            )}

            {(registered || error.includes("verify your email")) && (
              <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                <p>If you did not receive the confirmation email, resend it here.</p>
                <button
                  type="button"
                  onClick={() => {
                    void resendConfirmationEmail();
                  }}
                  disabled={resending}
                  className="mt-2 inline-flex h-9 items-center rounded-md border border-[#1976D2] px-3 text-sm font-medium text-[#1976D2] transition hover:bg-[#1976D2] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {resending ? "Sending..." : "Resend confirmation email"}
                </button>
                {resendMessage && <p className="mt-2 text-emerald-700">{resendMessage}</p>}
                {resendError && <p className="mt-2 text-red-700">{resendError}</p>}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit();
              }}
              className="flex flex-col gap-4"
            >
              <Field name="email">
                {(field) => {
                  const { errors, isTouched } = field.state.meta;
                  const uniqueErrorMessages = [
                    ...new Set(
                      errors
                        .map((validationError) => validationError?.message)
                        .filter((message): message is string =>
                          Boolean(message),
                        ),
                    ),
                  ];

                  return (
                    <div>
                      <label className="mb-2 block text-sm font-normal text-black md:text-base">
                        Email <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="you@email.com"
                        className={clsx(
                          "h-14 w-full rounded-lg border border-[#ADADAD] bg-white px-6 py-4 text-sm placeholder-[#808080] transition-all focus:outline-none focus:ring-2 focus:ring-[#1976D2] md:h-16 md:px-7 md:py-5 md:text-base",
                          isTouched &&
                            errors.length > 0 &&
                            "border-red-500 focus:ring-red-500",
                        )}
                        value={field.state.value}
                        onChange={(e) => {
                          field.handleChange(e.target.value);
                          setEmailDraft(e.target.value);
                        }}
                        onBlur={field.handleBlur}
                      />
                      {isTouched &&
                        uniqueErrorMessages.length > 0 &&
                        uniqueErrorMessages.map((message, index) => (
                          <p key={index} className="mt-2 text-xs text-red-500">
                            {message}
                          </p>
                        ))}
                    </div>
                  );
                }}
              </Field>

              <div>
                <label className="mb-2 block text-sm font-normal text-black md:text-base">
                  Password <span className="text-red-500">*</span>
                </label>
                <Field name="password">
                  {(field) => {
                    const { isTouched } = field.state.meta;
                    const errors = field.state.meta.errors ?? [];
                    const uniqueErrorMessages = [
                      ...new Set(
                        errors
                          .map((validationError) => validationError?.message)
                          .filter((message): message is string =>
                            Boolean(message),
                          ),
                      ),
                    ];
                    return (
                      <>
                        <div className="relative">
                          <input
                            type={showPassword ? "text" : "password"}
                            placeholder="Enter your password"
                            className={clsx(
                              "h-14 w-full rounded-lg border border-[#ADADAD] bg-white px-6 py-4 pr-12 text-sm placeholder-[#808080] transition-all focus:outline-none focus:ring-2 focus:ring-[#1976D2] md:h-16 md:px-7 md:py-5 md:text-base",
                              isTouched &&
                                errors.length > 0 &&
                                "border-red-500 focus:ring-red-500",
                            )}
                            value={field.state.value}
                            onChange={(e) => field.handleChange(e.target.value)}
                            onBlur={field.handleBlur}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 transform text-[#808080] transition-colors hover:text-black"
                          >
                            {showPassword ? (
                              <EyeOff size={20} />
                            ) : (
                              <Eye size={20} />
                            )}
                          </button>
                        </div>
                        {isTouched &&
                          uniqueErrorMessages.length > 0 &&
                          uniqueErrorMessages.map((message, index) => (
                            <p
                              key={index}
                              className="mt-2 text-xs text-red-500"
                            >
                              {message}
                            </p>
                          ))}
                      </>
                    );
                  }}
                </Field>
                <div className="mt-2 text-right">
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[#0089ED] hover:underline md:text-sm"
                  >
                    Forgot password?
                  </Link>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-4 h-14 w-full rounded-[10px] bg-[#1976D2] text-white shadow-[0px_4px_19px_0px_rgba(119,147,65,0.3)] transition-colors hover:bg-[#1565c0] disabled:cursor-not-allowed disabled:opacity-50 md:mt-6 md:h-16"
              >
                {loading ? "Signing in..." : "Sign in"}
              </button>
            </form>

            <p className="mt-4 text-center text-xs text-[#8D8D8D] md:mt-6 md:text-sm">
              Don&apos;t have an account?{" "}
              <Link
                href="/register"
                className="font-medium text-[#0089ED] hover:underline"
              >
                Register here
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <LoginPageContent />
    </Suspense>
  );
}
