"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

type ExtensionRequest = {
  id: string;
  appointmentId: string | null;
  proposedDate: string;
  note: string;
  status: string;
  serviceName: string;
  branchName: string;
  dentistName: string;
  requestedByName: string;
  requestedByRole: string;
  createdAt: string;
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function PatientExtensionRequestsPanel() {
  const [rows, setRows] = useState<ExtensionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const router = useRouter();

  async function load() {
    setLoading(true);
    try {
      const response = await fetch("/api/appointments/extension-requests");
      const body = (await response.json().catch(() => [])) as ExtensionRequest[] | { error?: string };
      if (!response.ok || !Array.isArray(body)) {
        const message = !Array.isArray(body) ? body.error : undefined;
        throw new Error(message ?? "Failed to load extension requests.");
      }
      setRows(body);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load extension requests.";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function respond(requestId: string, action: "accept" | "reject") {
    setBusyId(requestId);
    try {
      const response = await fetch(`/api/appointments/extension-requests/${requestId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; appointmentId?: string };
      if (!response.ok) {
        throw new Error(body.error ?? `Failed to ${action} request.`);
      }

      setRows((current) => current.filter((row) => row.id !== requestId));
      if (action === "accept") {
        toast.success("Request accepted. Please complete payment to confirm the booking.");
        if (body.appointmentId) {
          router.push(`/dashboard/patient/billing?appointmentId=${encodeURIComponent(body.appointmentId)}`);
          return;
        }
      } else {
        toast.success("Request rejected.");
      }
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : `Failed to ${action} request.`;
      toast.error(message);
    } finally {
      setBusyId(null);
    }
  }

  const hasRows = useMemo(() => rows.length > 0, [rows.length]);

  return (
    <section className="rounded-xl border border-[#e7eef8] bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5077a1]">Follow-Up Requests</p>
          <h2 className="mt-1 text-lg font-semibold text-[#123e70]">Pending Requests</h2>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          disabled={loading}
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {loading && !hasRows ? (
        <p className="mt-4 text-sm text-slate-500">Loading requests...</p>
      ) : null}

      {!loading && !hasRows ? (
        <p className="mt-4 text-sm text-slate-500">No pending follow-up requests.</p>
      ) : null}

      {hasRows ? (
        <div className="mt-4 space-y-3">
          {rows.map((row) => (
            <article key={row.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {row.serviceName} with {row.dentistName}
                </p>
                <p className="text-xs text-slate-500">Requested by {row.requestedByName} ({row.requestedByRole})</p>
              </div>
              <p className="mt-1 text-sm text-slate-700">Branch: {row.branchName}</p>
              <p className="text-sm text-slate-700">Proposed time: {formatDate(row.proposedDate)}</p>
              {row.note ? <p className="mt-2 text-sm text-slate-600">Note: {row.note}</p> : null}

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void respond(row.id, "accept")}
                  disabled={busyId === row.id}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {busyId === row.id ? "Processing..." : "Accept"}
                </button>
                <button
                  type="button"
                  onClick={() => void respond(row.id, "reject")}
                  disabled={busyId === row.id}
                  className="rounded-md border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  Reject
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
