"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error ?? "Login failed.");
      return;
    }

    router.push(`/dashboard/${data.role}`);
    router.refresh();
  }

  return (
    <div className="relative h-screen w-full overflow-hidden bg-white">
      {/* Background Image */}
      <Image
        className="object-cover h-screen w-full absolute inset-0"
        src="/Auth.png"
        alt=""
        width={1920}
        height={1080}
      />

      <div className="relative h-screen flex flex-col lg:flex-row">
        {/* Left Side - Hidden on Mobile, Visible on Desktop */}
        <div className="hidden lg:flex lg:flex-1 lg:flex-col lg:justify-center lg:items-start lg:pl-16 lg:z-5 relative">
          <div className="mb-12">
            <div className="flex items-center gap-2">
              <span className="font-bold text-4xl text-[#1976D2]">
                Optic<span className="text-[#00A3AF]">Smile</span>
              </span>
            </div>
          </div>

          <div className="max-w-md">
            <h1 className="text-6xl font-semibold text-[#1976D2] leading-tight mb-4">
              Signing in to
            </h1>
            <p className="text-5xl font-normal text-[#1976D2]">
              <span>Optic</span>
              <span className="text-[#00A3AF]">Smile</span>
              <span className="text-white"> is simple</span>
            </p>
          </div>
        </div>

        {/* Right Side - Form Card */}
        <div className="flex-1 flex items-center justify-center px-4 py-8 lg:pl-0 z-10 relative">
          <div className="w-full max-w-sm bg-white rounded-[20px] md:rounded-[30px] lg:rounded-[40px] shadow-[0px_4px_35px_0px_rgba(0,0,0,0.08)] p-6 md:p-8 lg:p-10">
            {/* Welcome Header */}
            <div className="mb-6 md:mb-8 lg:mb-10">
              <div className="flex items-center gap-2">
                <p className="text-black text-xs md:text-sm font-normal">
                  Welcome to
                </p>
                <Image
                  src="/OpticSmileText.png"
                  width={174}
                  height={50}
                  alt="OpticSmile"
                  className="h-auto w-auto"
                />
              </div>
            </div>

            {/* Login Title */}
            <h2 className="text-[#1976D2] text-3xl md:text-4xl lg:text-5xl font-medium mb-6 md:mb-8">
              Sign In
            </h2>

            {/* Error Message */}
            {error && (
              <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-red-700 text-sm border border-red-200">
                {error}
              </div>
            )}

            {/* Form */}
            <form onSubmit={onSubmit} className="flex flex-col gap-4">
              {/* Email */}
              <div>
                <label className="block text-black text-sm md:text-base font-normal mb-2">
                  Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  name="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  className="w-full h-14 md:h-16 px-6 md:px-7 py-4 md:py-5 border border-[#ADADAD] rounded-lg bg-white text-sm md:text-base placeholder-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] transition-all"
                  required
                />
              </div>

              {/* Password */}
              <div>
                <label className="block text-black text-sm md:text-base font-normal mb-2">
                  Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-14 md:h-16 px-6 md:px-7 py-4 md:py-5 border border-[#ADADAD] rounded-lg bg-white text-sm md:text-base placeholder-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] pr-12 transition-all"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 transform -translate-y-1/2 text-[#808080] hover:text-black transition-colors"
                  >
                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </div>

              {/* Sign In Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 md:h-16 bg-[#1976D2] hover:bg-[#1565c0] text-white font-medium rounded-[10px] shadow-[0px_4px_19px_0px_rgba(119,147,65,0.3)] mt-4 md:mt-6 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Signing in..." : "Sign in"}
              </button>
            </form>

            {/* Registration Link */}
            <p className="text-center text-[#8D8D8D] text-xs md:text-sm mt-4 md:mt-6">
              Don&apos;t have an account?{" "}
              <Link
                href="/register"
                className="text-[#0089ED] hover:underline font-medium"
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
