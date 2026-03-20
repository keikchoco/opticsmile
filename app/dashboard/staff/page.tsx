import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";

export default async function StaffHomePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "staff") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return (
    <div>
      <h1 className="text-3xl font-semibold mb-4">Staff Dashboard</h1>
      <p className="text-slate-600 mb-6">Welcome, {session.name}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Link href="/dashboard/staff/appointments" className="rounded-xl bg-white p-6 shadow hover:shadow-md">
          Appointments
        </Link>
        <Link href="/dashboard/staff/patients" className="rounded-xl bg-white p-6 shadow hover:shadow-md">
          Patients
        </Link>
      </div>
    </div>
  );
}
