"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Role, UserSession } from "@/lib/types";

type NavItem = { href: string; label: string };

const navByRole: Record<Role, NavItem[]> = {
  patient: [
    { href: "/dashboard/patient", label: "Home" },
    { href: "/dashboard/patient/booking", label: "Book Appointment" },
    { href: "/dashboard/patient/appointments", label: "My Appointments" },
    { href: "/dashboard/patient/billing", label: "Billing" },
    { href: "/dashboard/patient/treatments", label: "Treatments" },
  ],
  dentist: [
    { href: "/dashboard/dentist", label: "Home" },
    { href: "/dashboard/dentist/schedule", label: "My Schedule" },
    { href: "/dashboard/dentist/treatments", label: "Treatments" },
  ],
  staff: [
    { href: "/dashboard/staff", label: "Home" },
    { href: "/dashboard/staff/appointments", label: "Appointments" },
    { href: "/dashboard/staff/patients", label: "Patients" },
  ],
  admin: [
    { href: "/dashboard/admin", label: "Home" },
    { href: "/dashboard/admin/users", label: "Users" },
    { href: "/dashboard/admin/branches", label: "Branches" },
    { href: "/dashboard/admin/services", label: "Services" },
  ],
};

export default function Sidebar({ user }: { user: UserSession }) {
  const router = useRouter();

  const handleLogout = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  };

  return (
    <aside className="w-full md:w-72 bg-[#0f2f4f] text-white p-6 md:min-h-screen">
      <h2 className="text-2xl font-semibold tracking-wide mb-2">OpticSmile</h2>
      <p className="text-sm text-[#9bc4e2] mb-8">{user.name} ({user.role})</p>
      <nav className="space-y-2">
        {navByRole[user.role].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="block rounded-lg px-3 py-2 hover:bg-[#1d4f7b] transition"
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <form onSubmit={handleLogout} className="mt-8">
        <button className="w-full rounded-lg border border-[#78a8ce] px-3 py-2 text-[#d8ecfb] hover:bg-[#143f65]">
          Logout
        </button>
      </form>
    </aside>
  );
}
