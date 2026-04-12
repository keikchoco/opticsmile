"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type DentistProfile = {
  id: string;
  name: string;
  branchId: string;
  branchName: string;
  position: string;
  biography: string;
};

export default function DentistProfilePage() {
  const params = useParams<{ dentistId: string }>();
  const dentistId = String(params?.dentistId ?? "").trim();

  const [profile, setProfile] = useState<DentistProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dentistId) {
      setLoading(false);
      setError("Invalid dentist ID.");
      return;
    }

    let mounted = true;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch(`/api/public/dentists/${dentistId}`, { cache: "no-store" });
        const body = (await response.json().catch(() => ({}))) as DentistProfile | { error?: string };

        if (!response.ok || !("id" in body)) {
          const message = "error" in body ? body.error : undefined;
          throw new Error(message ?? "Failed to load dentist profile.");
        }

        if (mounted) {
          setProfile(body);
        }
      } catch (loadError) {
        if (mounted) {
          setProfile(null);
          setError(loadError instanceof Error ? loadError.message : "Failed to load dentist profile.");
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      mounted = false;
    };
  }, [dentistId]);

  return (
    <main className="min-h-screen bg-linear-to-b from-[#eaf4ff] to-white px-6 py-12">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold text-[#1a4f91]">Dentist Profile</h1>
          <Link
            href="/dentists"
            className="rounded-lg border border-[#b7d3f2] bg-white px-4 py-2 text-sm font-semibold text-[#1a4f91] hover:bg-[#f3f8ff]"
          >
            Back to Dentists
          </Link>
        </div>

        {loading ? (
          <div className="rounded-xl border border-[#d6e6f7] bg-white p-6 text-[#4a678a]">Loading profile...</div>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>
        ) : null}

        {!loading && !error && profile ? (
          <section className="rounded-2xl border border-[#d6e6f7] bg-white p-6 shadow-sm">
            <div className="space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5e7da1]">Name</p>
                <p className="mt-1 text-2xl font-bold text-[#0d3f7a]">{profile.name}</p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5e7da1]">Position</p>
                <p className="mt-1 text-base text-[#1f4f85]">{profile.position || "Not specified"}</p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5e7da1]">Biography</p>
                <p className="mt-1 whitespace-pre-line text-base text-[#1f4f85]">{profile.biography || "No biography available yet."}</p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5e7da1]">Branch</p>
                <p className="mt-1 text-base text-[#1f4f85]">{profile.branchName}</p>
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
