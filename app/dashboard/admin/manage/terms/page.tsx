import { getSessionOrRedirect } from "@/lib/auth";
import { getTermsAndConditions } from "@/lib/terms";
import AdminTermsManager from "@/components/dashboard/AdminTermsManager";

export default async function AdminTermsPage() {
  const session = await getSessionOrRedirect();
  if (session.role !== "admin") {
    return <p className="text-red-600">Forbidden</p>;
  }

  const terms = await getTermsAndConditions();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold text-[#152a49] sm:text-4xl">Terms and Conditions</h1>
        <p className="mt-2 text-sm text-[#6f84a0] sm:text-base">
          Edit the registration Terms and Conditions shown to patients before sign-up.
        </p>
      </header>

      <section className="rounded-2xl border border-[#e7eef8] bg-white p-5 shadow-sm">
        <AdminTermsManager initialContent={terms.content} initialUpdatedAt={terms.updatedAt} />
      </section>
    </div>
  );
}
