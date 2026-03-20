"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Branch = { id: string; name: string };

export default function RegisterPage() {
  const router = useRouter();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("patient");
  const [branchId, setBranchId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/branches")
      .then((res) => res.json())
      .then((data) => setBranches(data));
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        password,
        phone,
        role,
        branchId: branchId || null,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Registration failed.");
      return;
    }

    router.push("/login");
  }

  return (
    <div className="min-h-screen grid place-items-center bg-[#f1f6fa] p-6">
      <form onSubmit={onSubmit} className="w-full max-w-xl rounded-2xl bg-white p-8 shadow">
        <h1 className="text-3xl font-semibold mb-6">Create Account</h1>

        {error && <p className="mb-3 rounded bg-red-50 px-3 py-2 text-red-700 text-sm">{error}</p>}

        <div className="grid md:grid-cols-2 gap-3">
          <input className="rounded border px-3 py-2" placeholder="Full Name" value={name} onChange={(e) => setName(e.target.value)} required />
          <input className="rounded border px-3 py-2" placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <input type="email" className="rounded border px-3 py-2" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" className="rounded border px-3 py-2" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <select className="rounded border px-3 py-2" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="patient">Patient</option>
            <option value="dentist">Dentist</option>
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
          <select className="rounded border px-3 py-2" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            <option value="">Select Branch</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>{branch.name}</option>
            ))}
          </select>
        </div>

        <button className="mt-5 rounded bg-[#1e5e8e] px-4 py-2 text-white">Register</button>

        <p className="text-sm text-slate-600 mt-4">
          Already registered? <Link href="/login" className="underline text-[#1e5e8e]">Login here</Link>
        </p>
      </form>
    </div>
  );
}
