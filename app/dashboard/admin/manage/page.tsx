import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";
import { Building2, FileText, Sparkles, Users } from "lucide-react";

export default async function AdminManagePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Manage Clinic Data</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">
          Configure operational records across branches, services, and user accounts.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/dashboard/admin/branches"
          className="group rounded-2xl border border-[#ddefe6] bg-linear-to-br from-[#eefaf5] to-[#f8fffc] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <div className="mb-4 inline-flex rounded-xl bg-[#e3f6ed] p-3 text-[#129a63]">
            <Building2 className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-semibold text-[#184b3a]">Branches</h2>
          <p className="mt-1 text-sm text-[#5f7390]">Edit locations, contact details, and branch-level setup.</p>
          <p className="mt-4 text-sm font-medium text-[#129a63] group-hover:underline">Open Branches</p>
        </Link>

        <Link
          href="/dashboard/admin/services"
          className="group rounded-2xl border border-[#dce8fb] bg-linear-to-br from-[#eff5ff] to-[#f8fbff] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <div className="mb-4 inline-flex rounded-xl bg-[#e8f1ff] p-3 text-[#1a73e8]">
            <Sparkles className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-semibold text-[#15345a]">Services</h2>
          <p className="mt-1 text-sm text-[#5f7390]">Manage service catalog, pricing, and branch availability.</p>
          <p className="mt-4 text-sm font-medium text-[#1a73e8] group-hover:underline">Open Services</p>
        </Link>

        <Link
          href="/dashboard/admin/users"
          className="group rounded-2xl border border-[#e6e0f8] bg-linear-to-br from-[#f4f1ff] to-[#fbfaff] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <div className="mb-4 inline-flex rounded-xl bg-[#ece7ff] p-3 text-[#6f48c9]">
            <Users className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-semibold text-[#3c2f67]">Users</h2>
          <p className="mt-1 text-sm text-[#5f7390]">Review and manage accounts across admin, staff, and clinicians.</p>
          <p className="mt-4 text-sm font-medium text-[#6f48c9] group-hover:underline">Open Users</p>
        </Link>

        <Link
          href="/dashboard/admin/manage/terms"
          className="group rounded-2xl border border-[#f0e2d7] bg-linear-to-br from-[#fff5ee] to-[#fffaf7] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow"
        >
          <div className="mb-4 inline-flex rounded-xl bg-[#fceadd] p-3 text-[#c66a2a]">
            <FileText className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-semibold text-[#6e3f19]">Terms and Conditions</h2>
          <p className="mt-1 text-sm text-[#5f7390]">Edit the registration terms shown to users during sign-up.</p>
          <p className="mt-4 text-sm font-medium text-[#c66a2a] group-hover:underline">Open Terms Editor</p>
        </Link>
      </section>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <h3 className="text-base font-semibold text-[#1d314d]">Tip</h3>
        <p className="mt-2 text-sm text-[#5f7390]">
          Use Branches first, then define Services per branch, and finally validate User assignments.
        </p>
      </section>
    </div>
  );
}
