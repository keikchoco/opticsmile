import Link from "next/link";
import { getSessionOrRedirect } from "@/lib/auth";

export default async function DentistHomePage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "dentist") {
    return <p className="text-red-600">Forbidden</p>;
  }

  return (
    <div>
      <h1 className="text-3xl font-semibold mb-6">Dentist Dashboard</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <Link href="/dashboard/dentist/schedule" className="rounded-xl bg-[#2f6b9a] p-6 text-white shadow">
          My Schedule
        </Link>
        <Link href="/dashboard/dentist/treatments" className="rounded-xl bg-[#4f9a68] p-6 text-white shadow">
          Patient Treatments
        </Link>
      </div>
    </div>
  );
}
