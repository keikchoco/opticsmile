"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

type DentistListItem = {
  id: string;
  name: string;
  branchId: string;
  branchName: string;
  position: string;
  biography: string;
};

export default function DentistsPage() {
  const [rows, setRows] = useState<DentistListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");

  useEffect(() => {
    let mounted = true;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch("/api/public/dentists", { cache: "no-store" });
        const body = (await response.json().catch(() => [])) as DentistListItem[] | { error?: string };

        if (!response.ok || !Array.isArray(body)) {
          const message = !Array.isArray(body) ? body.error : undefined;
          throw new Error(message ?? "Failed to load dentists.");
        }

        if (mounted) {
          setRows(body);
        }
      } catch (loadError) {
        if (mounted) {
          setRows([]);
          setError(loadError instanceof Error ? loadError.message : "Failed to load dentists.");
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
  }, []);

  const branchOptions = useMemo(() => {
    return Array.from(new Set(rows.map((row) => row.branchName || "Unassigned Branch"))).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return rows.filter((row) => {
      const branchName = row.branchName || "Unassigned Branch";
      const branchMatches = branchFilter === "all" || branchName === branchFilter;
      if (!branchMatches) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      return row.name.toLowerCase().includes(normalizedSearch);
    });
  }, [rows, searchTerm, branchFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, DentistListItem[]>();

    for (const row of filteredRows) {
      const key = row.branchName || "Unassigned Branch";
      const current = map.get(key) ?? [];
      current.push(row);
      map.set(key, current);
    }

    return Array.from(map.entries())
      .sort(([branchA], [branchB]) => branchA.localeCompare(branchB))
      .map(([branchName, dentists]) => ({
        branchName,
        dentists: dentists.sort((a, b) => a.name.localeCompare(b.name)),
      }));
  }, [filteredRows]);

  return (
    <main className="min-h-screen bg-linear-to-b from-[#eaf4ff] to-white px-6 py-12">
      <div className="mx-auto w-full max-w-6xl">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold text-[#1a4f91]">Our Dentists</h1>
          <Link
            href="/"
            className="rounded-lg border border-[#b7d3f2] bg-white px-4 py-2 text-sm font-semibold text-[#1a4f91] hover:bg-[#f3f8ff]"
          >
            Back to Home
          </Link>
        </div>

        <div className="mb-6 grid gap-3 rounded-xl border border-[#d6e6f7] bg-white p-4 md:grid-cols-[2fr_1fr_auto]">
          <input
            type="text"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search by dentist name"
            className="h-10 w-full rounded-lg border border-[#c9def5] bg-white px-3 text-sm text-slate-700 outline-none ring-[#1a73e8] focus:ring-2"
          />
          <select
            value={branchFilter}
            onChange={(event) => setBranchFilter(event.target.value)}
            className="h-10 rounded-lg border border-[#c9def5] bg-white px-3 text-sm text-slate-700 outline-none ring-[#1a73e8] focus:ring-2"
          >
            <option value="all">All branches</option>
            {branchOptions.map((branchName) => (
              <option key={branchName} value={branchName}>
                {branchName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setSearchTerm("");
              setBranchFilter("all");
            }}
            className="h-10 rounded-lg border border-[#c9def5] bg-[#f3f8ff] px-4 text-sm font-semibold text-[#1a4f91] hover:bg-[#e7f1ff]"
          >
            Clear
          </button>
        </div>

        {loading ? (
          <div className="rounded-xl border border-[#d6e6f7] bg-white p-6 text-[#4a678a]">Loading dentists...</div>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>
        ) : null}

        {!loading && !error && grouped.length === 0 ? (
          <div className="rounded-xl border border-[#d6e6f7] bg-white p-6 text-[#4a678a]">No dentists found for your current filters.</div>
        ) : null}

        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.branchName} className="rounded-2xl border border-[#d6e6f7] bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-xl font-semibold text-[#0d3f7a]">{group.branchName}</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {group.dentists.map((dentist) => (
                  <article key={dentist.id} className="rounded-xl border border-[#dce9f8] bg-[#f8fbff] p-4">
                    <p className="text-lg font-semibold text-[#1a4f91]">{dentist.name}</p>
                    <p className="mt-1 text-sm text-[#5b7597]">
                      {dentist.position || "Position not specified"}
                    </p>
                    <div className="mt-4">
                      <Link
                        href={`/dentists/${dentist.id}`}
                        className="inline-flex items-center rounded-lg bg-[#1a73e8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#125fc4]"
                      >
                        View Info
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
