"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";

export default function RegisterPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    fullName: "",
    branch: "",
    mobileNumber: "",
    email: "",
    password: "",
  });
  const router = useRouter();

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (response.ok) {
        router.push("/login");
      }
    } catch (error) {
      console.error("Registration error:", error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-white">
      <Image
        className="object-cover h-full w-full absolute inset-0"
        src="/Auth.png"
        alt=""
        width={1920}
        height={1080}
      />

      <div className="hidden lg:block absolute inset-0 pointer-events-none">
        <div className="absolute -top-64 -left-48 w-96 h-96 bg-linear-to-br from-blue-400/20 to-transparent rounded-full blur-3xl" />
        <div className="absolute -top-96 left-48 w-80 h-80 bg-linear-to-br from-cyan-300/15 to-transparent rounded-full blur-3xl" />
        <div className="absolute -bottom-48 -left-64 w-96 h-96 bg-linear-to-tr from-blue-300/15 to-transparent rounded-full blur-3xl" />
        <div className="absolute -bottom-32 right-1/3 w-80 h-80 bg-linear-to-br from-cyan-200/10 to-transparent rounded-full blur-3xl" />
      </div>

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
            <h1 className="text-5xl lg:text-6xl font-semibold text-[#1976D2] mb-4">
              Signing in to
            </h1>
            <p className="text-4xl lg:text-5xl font-normal text-[#1976D2] leading-tight">
              <span>Optic</span>
              <span className="text-[#00A3AF]">Smile</span>
              <span className="text-white"> is simple</span>
            </p>
          </div>
        </div>

        <div className="hidden lg:flex lg:flex-1 lg:items-center lg:justify-center lg:z-0 relative" />

        <div className="flex-1 flex items-center justify-center px-4 sm:px-6 md:px-8 py-8 lg:py-0 z-10 relative">
          <div className="w-full max-w-xs sm:max-w-sm md:max-w-md lg:max-w-lg bg-white rounded-2xl md:rounded-3xl lg:rounded-[40px] shadow-[0px_4px_35px_0px_rgba(0,0,0,0.08)] p-5 sm:p-6 md:p-8 my-8">
            <div className="mb-6 md:mb-8">
              <div className="flex items-center gap-2">
                <p className="text-black text-xs md:text-sm font-normal">
                  Welcome to
                </p>
                <Image
                  src="/OpticSmileText.png"
                  width={120}
                  height={35}
                  alt="OpticSmile"
                />
              </div>
            </div>

            <h1 className="text-[#1976D2] text-3xl md:text-4xl lg:text-5xl font-bold mb-6 md:mb-8">
              Registration
            </h1>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {[
                {
                  label: "Full Name",
                  name: "fullName",
                  type: "text",
                  placeholder: "e.g Juan De La Cruz",
                },
                {
                  label: "Email",
                  name: "email",
                  type: "email",
                  placeholder: "you@email.com",
                },
                {
                  label: "Mobile Number",
                  name: "mobileNumber",
                  type: "tel",
                  placeholder: "09XX XXX XXXX",
                },
              ].map((field) => (
                <div key={field.name}>
                  <label className="block text-black text-xs md:text-sm font-normal mb-2">
                    {field.label} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type={field.type}
                    name={field.name}
                    value={formData[field.name as keyof typeof formData]}
                    onChange={handleChange}
                    placeholder={field.placeholder}
                    className="w-full h-12 md:h-14 px-5 md:px-6 py-3 border border-[#ADADAD] rounded-lg bg-white text-xs md:text-sm placeholder-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] transition-all"
                    required
                  />
                </div>
              ))}

              <div>
                <label className="block text-black text-xs md:text-sm font-normal mb-2">
                  Preferred Branch <span className="text-red-500">*</span>
                </label>
                <select
                  name="branch"
                  value={formData.branch}
                  onChange={handleChange}
                  className="w-full h-12 md:h-14 px-5 md:px-6 py-3 border border-[#ADADAD] rounded-lg bg-white text-xs md:text-sm text-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] transition-all"
                  required
                >
                  <option value="">Enter your address</option>
                  <option value="branch1">Branch 1</option>
                  <option value="branch2">Branch 2</option>
                </select>
              </div>

              <div>
                <label className="block text-black text-xs md:text-sm font-normal mb-2">
                  Password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="Enter your password"
                    className="w-full h-12 md:h-14 px-5 md:px-6 py-3 border border-[#ADADAD] rounded-lg bg-white text-xs md:text-sm placeholder-[#808080] focus:outline-none focus:ring-2 focus:ring-[#1976D2] pr-12 transition-all"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#808080] hover:text-black"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 md:h-14 bg-[#1976D2] hover:bg-[#1565c0] text-white font-medium text-sm md:text-base rounded-[10px] shadow-[0px_4px_19px_0px_rgba(119,147,65,0.3)] mt-4 md:mt-6 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Signing in..." : "Sign in"}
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
