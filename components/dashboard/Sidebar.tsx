"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Calendar,
  ClipboardList,
  CreditCard,
  FileBarChart2,
  LayoutDashboard,
  Stethoscope,
  Users,
  Settings,
  LogOut,
  Plus,
  Trash2,
} from "lucide-react";
import type { Role, UserSession } from "@/lib/types";
import Image from "next/image";
import type { FormEvent } from "react";

type NavItem = {
  href: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  children?: Array<{ href: string; label: string }>;
};

const navByRole: Record<Role, NavItem[]> = {
  patient: [
    { href: "/dashboard/patient", label: "Dashboard", icon: LayoutDashboard },
    { href: "/dashboard/profile", label: "Profile", icon: Settings },
    {
      href: "/dashboard/patient/booking",
      label: "Book Appointment",
      icon: Plus,
    },
    {
      href: "/dashboard/patient/appointments",
      label: "My Appointments",
      icon: Calendar,
    },
    { href: "/dashboard/patient/billing", label: "Billing", icon: CreditCard },
    // {
    //   href: "/dashboard/patient/treatments",
    //   label: "Treatments",
    //   icon: Stethoscope,
    // },
  ],
  dentist: [
    { href: "/dashboard/dentist", label: "Dashboard", icon: LayoutDashboard },
    { href: "/dashboard/profile", label: "Profile", icon: Settings },
    { href: "/dashboard/recently-deleted", label: "Recently Deleted", icon: Trash2 },
    { href: "/dashboard/dentist/biography", label: "My Biography", icon: Stethoscope },
    {
      href: "/dashboard/dentist/schedule",
      label: "My Schedule",
      icon: Calendar,
    },
    {
      href: "/dashboard/dentist/patients",
      label: "Patients",
      icon: Users,
    },
    {
      href: "/dashboard/dentist/availability",
      label: "Availability",
      icon: Calendar,
    },
  ],
  staff: [
    { href: "/dashboard/staff", label: "Dashboard", icon: LayoutDashboard },
    { href: "/dashboard/profile", label: "Profile", icon: Settings },
    { href: "/dashboard/recently-deleted", label: "Recently Deleted", icon: Trash2 },
    { href: "/dashboard/staff/dentists", label: "Dentist Profiles", icon: Stethoscope },
    {
      href: "/dashboard/staff/appointments",
      label: "Appointments",
      icon: ClipboardList,
    },
    { href: "/dashboard/staff/patients", label: "Patients", icon: Users },
    {
      href: "/dashboard/staff/reports/revenue",
      label: "Revenue",
      icon: FileBarChart2,
    },
    {
      href: "/dashboard/staff/availability",
      label: "Dentist Availability",
      icon: Calendar,
    },
  ],
  admin: [
    { href: "/dashboard/admin", label: "Dashboard", icon: LayoutDashboard },
    { href: "/dashboard/profile", label: "Profile", icon: Settings },
    { href: "/dashboard/recently-deleted", label: "Recently Deleted", icon: Trash2 },
    { href: "/dashboard/admin/dentists", label: "Dentist Profiles", icon: Stethoscope },
    {
      href: "/dashboard/admin/appointments",
      label: "Appointments",
      icon: Calendar,
    },
    {
      href: "/dashboard/admin/availability",
      label: "Dentist Availability",
      icon: Calendar,
    },
    {
      href: "/dashboard/admin/reports",
      label: "Reports",
      icon: FileBarChart2,
      children: [
        { href: "/dashboard/admin/reports/revenue", label: "Revenue" },
        { href: "/dashboard/admin/reports/services", label: "Services" },
        { href: "/dashboard/admin/reports/appointments", label: "Appointments" },
      ],
    },
    {
      href: "/dashboard/admin/manage",
      label: "Manage",
      icon: Settings,
      children: [
        { href: "/dashboard/admin/branches", label: "Branches" },
        { href: "/dashboard/admin/services", label: "Services" },
        { href: "/dashboard/admin/users", label: "Users" },
        { href: "/dashboard/admin/manage/terms", label: "Terms & Conditions" },
      ],
    },
  ],
};

type SidebarProps = {
  user: UserSession;
  className?: string;
  onNavigate?: () => void;
};

export default function Sidebar({ user, className, onNavigate }: SidebarProps) {
  const router = useRouter();
  const pathname = usePathname();

  const handleLogout = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await fetch("/api/auth/logout", { method: "POST" });
    onNavigate?.();
    router.push("/");
    router.refresh();
  };

  return (
    <aside
      className={[
        "w-full md:w-64 border-r border-[#e5ecf5] bg-[#ffffff] p-5 md:min-h-screen md:sticky md:top-0 flex flex-col",
        className ?? "",
      ].join(" ")}
    >
      <h2 className="mb-10 flex items-center gap-2 text-2xl font-semibold text-[#1a73e8]">
        <span className="relative font-bold text-[#1976D2]">
          Optic<span className="text-[#00A3AF]">Smile</span>
          <Image
            src={"/Smile.svg"}
            width={400}
            height={50}
            alt=""
            className="absolute left-0 -bottom-4 px-2"
          />
        </span>
      </h2>
      <nav className="space-y-1.5">
        {navByRole[user.role].map((item) => (
          <div key={item.href} className="space-y-1">
            <Link
              href={item.href}
              onClick={onNavigate}
              className={[
                "flex items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium transition",
                pathname === item.href ||
                (item.href !== "/dashboard/admin" &&
                  pathname?.startsWith(item.href))
                  ? "bg-[#eff5ff] text-[#1a73e8]"
                  : "text-[#5f7390] hover:bg-[#f5f8fd]",
              ].join(" ")}
            >
              {item.icon ? <item.icon className="h-5 w-5" /> : null}
              {item.label}
            </Link>
            {item.children?.map((child) => (
              <Link
                key={child.href}
                href={child.href}
                onClick={onNavigate}
                className={[
                  "ml-8 block rounded-lg px-3 py-2 text-sm transition",
                  pathname === child.href
                    ? "bg-[#eff5ff] font-medium text-[#1a73e8]"
                    : "text-[#6f84a0] hover:bg-[#f5f8fd]",
                ].join(" ")}
              >
                {child.label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <form
        onSubmit={handleLogout}
        className="mt-auto border-t border-[#e8eef7] pt-5"
      >
        <button className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[#1e2022] hover:bg-[#ff6e6e] hover:cursor-pointer">
          <LogOut className="h-5 w-5" />
          Logout
        </button>
      </form>
    </aside>
  );
}
