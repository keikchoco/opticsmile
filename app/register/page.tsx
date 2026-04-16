"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";
import { useForm } from "@tanstack/react-form";
import z from "zod";
import clsx from "clsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const FALLBACK_TERMS_CONTENT = `OpticSmile Terms and Conditions

By creating an account, you agree to provide accurate information and use the platform responsibly.

1. Eligibility
You confirm that you are legally allowed to use this service and that all profile and booking details are true and complete.

2. Appointments
Booking availability depends on branch, provider, and schedule constraints. Late arrivals and repeated no-shows may affect future bookings.

3. Payments
Some services may require a downpayment. Charges and final treatment costs may vary based on clinical assessment.

4. Communication
You agree to receive service-related notifications, including booking confirmations, reminders, and updates.

5. Data Handling
Your personal and medical information may be processed for scheduling, treatment coordination, billing, and compliance.

6. Acceptable Use
You agree not to submit fraudulent information, misuse the platform, or attempt unauthorized access.

7. Policy Updates
These terms may be updated. Continued use of the platform means you accept the latest version.`;

export default function RegisterPage() {
  type BranchOption = {
    id: string;
    name: string;
  };

  const formSchema = z.object({
    name: z.string().min(1, "Full name is required"),
    branchId: z.string().min(1, "Preferred branch is required"),
    phone: z
      .string()
      .min(1, "Mobile number is required")
      .regex(/^09\d{9}$/, "Mobile number must be in the format 09XXXXXXXXX"),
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
    agreeTerms: z.literal(true, {
      error: "You must agree to the Terms and Conditions.",
    }),
  });

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [termsContent, setTermsContent] = useState(FALLBACK_TERMS_CONTENT);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    let mounted = true;

    async function loadBranches() {
      setBranchesLoading(true);
      try {
        const response = await fetch("/api/branches");
        const body = (await response.json().catch(() => [])) as
          | Array<{ id?: string; name?: string }>
          | { error?: string };

        if (!response.ok || !Array.isArray(body)) {
          const message = !Array.isArray(body) ? body.error : undefined;
          throw new Error(message ?? "Failed to load branches.");
        }

        if (!mounted) {
          return;
        }

        setBranches(
          body
            .map((branch) => ({
              id: String(branch.id ?? "").trim(),
              name: String(branch.name ?? "").trim(),
            }))
            .filter((branch) => branch.id && branch.name),
        );
      } catch {
        if (mounted) {
          setBranches([]);
        }
      } finally {
        if (mounted) {
          setBranchesLoading(false);
        }
      }
    }

    async function loadTerms() {
      try {
        const response = await fetch("/api/settings/terms");
        const body = (await response.json().catch(() => ({}))) as {
          content?: string;
        };

        if (!response.ok) {
          return;
        }

        const nextContent = String(body.content ?? "").trim();
        if (!nextContent || !mounted) {
          return;
        }

        setTermsContent(nextContent);
      } catch {
        // Keep fallback terms content when fetch fails.
      }
    }

    void loadBranches();
    void loadTerms();

    return () => {
      mounted = false;
    };
  }, []);

  const { Field, handleSubmit } = useForm({
    defaultValues: {
      name: "",
      branchId: "",
      phone: "",
      email: "",
      password: "",
      agreeTerms: false,
    },
    onSubmit: async ({ value }) => {
      setError("");
      setLoading(true);

      console.log("Submitting form with values:", value);
      try {
        const response = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(value),
        });

        const data = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          emailSent?: boolean;
          error?: string;
        };

        if (response.ok) {
          router.push("/login?registered=1");
          return;
        }

        setError(data.error ?? "Registration failed.");
      } catch {
        setError("Something went wrong. Please try again.");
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
    <div className="relative min-h-screen w-full overflow-hidden bg-white">
      <Image
        className="object-cover h-full w-full absolute inset-0"
        src="/Auth.png"
        alt=""
        width={1920}
        height={1080}
      />

      {/* <div className="hidden lg:block absolute inset-0 pointer-events-none">
        <div className="absolute -top-64 -left-48 w-96 h-96 bg-linear-to-br from-blue-400/20 to-transparent rounded-full blur-3xl" />
        <div className="absolute -top-96 left-48 w-80 h-80 bg-linear-to-br from-cyan-300/15 to-transparent rounded-full blur-3xl" />
        <div className="absolute -bottom-48 -left-64 w-96 h-96 bg-linear-to-tr from-blue-300/15 to-transparent rounded-full blur-3xl" />
        <div className="absolute -bottom-32 right-1/3 w-80 h-80 bg-linear-to-br from-cyan-200/10 to-transparent rounded-full blur-3xl" />
      </div> */}

      <div className="relative min-h-screen flex flex-col lg:flex-row">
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

        {/* <div className="hidden lg:flex lg:flex-1 lg:items-center lg:justify-center lg:z-0 relative" /> */}

        <div className="flex-1 flex items-center justify-center px-4 sm:px-6 md:px-8 py-8 lg:py-0 z-10 relative">
          <div className="w-full max-w-xs sm:max-w-sm md:max-w-xl lg:max-w-xl bg-white rounded-2xl md:rounded-3xl lg:rounded-[40px] shadow-[0px_4px_35px_0px_rgba(0,0,0,0.08)] p-5 sm:p-6 md:p-8 my-8">
            <div className="mb-6">
              <div className="flex items-center gap-2">
                <p className="text-black text-xs md:text-sm font-normal">
                  Welcome to
                </p>
                <span className="relative text-[#1976D2]">
                  Optic<span className="text-[#00A3AF]">Smile</span>
                  <Image
                    src={"/Smile.svg"}
                    width={400}
                    height={50}
                    alt=""
                    className="absolute left-0 -bottom-1.5 px-2"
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

            <h1 className="text-[#1976D2] text-2xl md:text-3xl lg:text-4xl font-bold mb-6 md:mb-8">
              Registration
            </h1>

            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit();
              }}
              className="flex flex-col gap-4"
            >
              <Field name="name">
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
                      <label className="block text-black text-xs md:text-sm font-normal mb-2">
                        Full Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g Juan De La Cruz"
                        className={clsx(
                          "w-full h-12 md:h-14 px-5 md:px-6 py-3 border border-[#ADADAD] rounded-lg bg-white text-xs md:text-sm placeholder-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] transition-all",
                          isTouched &&
                            errors.length > 0 &&
                            "border-red-500 focus:ring-red-500",
                        )}
                        value={field.state.value}
                        onChange={(e) => field.handleChange(e.target.value)}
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
                      <label className="block text-black text-xs md:text-sm font-normal mb-2">
                        Email <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="email"
                        placeholder="you@email.com"
                        className={clsx(
                          "w-full h-12 md:h-14 px-5 md:px-6 py-3 border border-[#ADADAD] rounded-lg bg-white text-xs md:text-sm placeholder-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] transition-all",
                          isTouched &&
                            errors.length > 0 &&
                            "border-red-500 focus:ring-red-500",
                        )}
                        value={field.state.value}
                        onChange={(e) => field.handleChange(e.target.value)}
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

              <Field name="phone">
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
                      <label className="block text-black text-xs md:text-sm font-normal mb-2">
                        Mobile Number <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="tel"
                        placeholder="09XXXXXXXXX"
                        className={clsx(
                          "w-full h-12 md:h-14 px-5 md:px-6 py-3 border border-[#ADADAD] rounded-lg bg-white text-xs md:text-sm placeholder-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] transition-all",
                          isTouched &&
                            errors.length > 0 &&
                            "border-red-500 focus:ring-red-500",
                        )}
                        value={field.state.value}
                        onChange={(e) => field.handleChange(e.target.value)}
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

              <Field name="branchId">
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
                      <label className="block text-black text-xs md:text-sm font-normal mb-2">
                        Preferred Branch <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={field.state.value}
                        onChange={(e) => field.handleChange(e.target.value)}
                        onBlur={field.handleBlur}
                        disabled={branchesLoading}
                        className={clsx(
                          "w-full h-12 md:h-14 px-5 md:px-6 py-3 border border-[#ADADAD] rounded-lg text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-[#1976D2] transition-all",
                          branchesLoading
                            ? "cursor-not-allowed bg-slate-100 text-slate-400"
                            : "bg-white text-[#808080]",
                          isTouched &&
                            errors.length > 0 &&
                            "border-red-500 focus:ring-red-500",
                        )}
                      >
                        <option value="" disabled={branchesLoading}>
                          {branchesLoading
                            ? "Loading branches..."
                            : "Select your preferred branch"}
                        </option>
                        {branches.map((branch) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                          </option>
                        ))}
                      </select>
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

              <Field name="password">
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
                      <label className="block text-black text-xs md:text-sm font-normal mb-2">
                        Password <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? "text" : "password"}
                          placeholder="Enter your password"
                          className={clsx(
                            "w-full h-12 md:h-14 px-5 md:px-6 py-3 border border-[#ADADAD] rounded-lg bg-white text-xs md:text-sm placeholder-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] pr-12 transition-all",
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
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#808080] hover:text-black"
                        >
                          {showPassword ? (
                            <EyeOff size={18} />
                          ) : (
                            <Eye size={18} />
                          )}
                        </button>
                      </div>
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

              <Field name="agreeTerms">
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
                      <div className="flex items-start gap-3 text-xs md:text-sm text-[#4A4A4A]">
                        <input
                          id="agreeTerms"
                          type="checkbox"
                          checked={field.state.value}
                          onChange={(e) => field.handleChange(e.target.checked)}
                          onBlur={field.handleBlur}
                          className="mt-0.5 h-4 w-4 accent-[#1976D2]"
                        />
                        <div className="leading-5">
                          <label htmlFor="agreeTerms">I agree to the </label>
                          <Dialog>
                            <DialogTrigger asChild>
                              <button
                                type="button"
                                className="font-medium text-[#0089ED] underline underline-offset-2 hover:text-[#1976D2]"
                              >
                                Terms and Conditions
                              </button>
                            </DialogTrigger>
                            <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden">
                              <DialogHeader>
                                <DialogTitle>Terms and Conditions</DialogTitle>
                                <DialogDescription>
                                  Please review the terms before creating your account.
                                </DialogDescription>
                              </DialogHeader>

                              <div className="mt-4 flex-1 overflow-y-auto rounded border p-4 text-sm text-slate-700">
                                <pre className="whitespace-pre-wrap font-sans leading-relaxed">{termsContent}</pre>
                              </div>

                              <DialogFooter className="mt-4">
                                <DialogClose asChild>
                                  <button
                                    type="button"
                                    className="inline-flex h-10 items-center justify-center rounded-md bg-[#1976D2] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1565c0]"
                                  >
                                    Close
                                  </button>
                                </DialogClose>
                              </DialogFooter>
                            </DialogContent>
                          </Dialog>
                          <span className="text-red-500"> *</span>
                        </div>
                      </div>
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

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 md:h-14 bg-[#1976D2] hover:bg-[#1565c0] text-white font-medium text-sm md:text-base rounded-[10px] shadow-[0px_4px_19px_0px_rgba(119,147,65,0.3)] mt-4 md:mt-6 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Signing up..." : "Sign up"}
              </button>
            </form>

            <p className="text-center text-[#8D8D8D] text-xs md:text-sm mt-4 md:mt-6">
              Already have an account?{" "}
              <Link
                href="/login"
                className="text-[#0089ED] hover:underline font-medium"
              >
                Log in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
