"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    <div className="min-h-screen grid place-items-center bg-[radial-gradient(circle_at_top,_#1f4f73,_#102a42)] p-6">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <h1 className="text-3xl font-semibold mb-2">OpticSmile Login</h1>
        <p className="text-slate-600 mb-6">Sign in to access your dashboard.</p>

        {error && <p className="mb-3 rounded bg-red-50 px-3 py-2 text-red-700 text-sm">{error}</p>}

        <input
          type="email"
          placeholder="Email"
          className="mb-3 w-full rounded border px-3 py-2"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Password"
          className="mb-4 w-full rounded border px-3 py-2"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <button disabled={loading} className="w-full rounded bg-[#1e5e8e] px-4 py-2 text-white disabled:opacity-70">
          {loading ? "Signing In..." : "Login"}
        </button>

        <p className="text-sm text-slate-600 mt-4">
          No account yet? <Link href="/register" className="text-[#1e5e8e] underline">Register</Link>
        </p>
      </form>
    </div>
  );
}
